import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { ReloginGuard } from '../infrastructure/relogin-guard.ts';
import { ENROLMENT_CODE, VIEWER } from '../test/fixtures.ts';
import { fail, fakeApi, fakeLiff, ok } from '../test/fakes.ts';
import { App } from './App.tsx';

function setup(
  options: {
    api?: ReturnType<typeof fakeApi>;
    liff?: ReturnType<typeof fakeLiff>;
    guard?: ReloginGuard;
    copy?: ((text: string) => Promise<void>) | undefined;
  } = {},
) {
  const api = options.api ?? fakeApi();
  const liff = options.liff ?? fakeLiff();
  const reload = vi.fn<() => void>();
  const guard = options.guard ?? { claim: vi.fn<() => boolean>(() => true) };
  const user = userEvent.setup();
  render(
    <App
      liff={liff}
      api={api}
      reloginGuard={guard}
      currentUrl={() => 'https://staff.example/'}
      reload={reload}
      copy={'copy' in options ? options.copy : undefined}
    />,
  );
  return { api, liff, reload, guard, user };
}

describe('signing in', () => {
  it('sends someone signed out to LINE Login, back to this page', async () => {
    const liff = fakeLiff({ isLoggedIn: vi.fn(() => false) });
    const { api } = setup({ liff });
    expect(await screen.findByText('กำลังไปหน้าเข้าสู่ระบบ LINE…')).toBeInTheDocument();
    expect(liff.login).toHaveBeenCalledWith('https://staff.example/');
    expect(api.me).not.toHaveBeenCalled();
  });

  it('says so when LIFF cannot start, and reloads on request', async () => {
    const liff = fakeLiff({ init: vi.fn(() => Promise.reject(new Error('bad liff id'))) });
    const { reload, user } = setup({ liff });
    expect(await screen.findByText('เชื่อมต่อ LINE ไม่ได้')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'ลองใหม่' }));
    expect(reload).toHaveBeenCalledOnce();
  });

  it('shows a failed first call with a retry', async () => {
    const api = fakeApi({ me: vi.fn(() => fail({ kind: 'unavailable' })) });
    const { user } = setup({ api });
    expect(await screen.findByText('เชื่อมต่อไม่ได้')).toBeInTheDocument();
    api.me.mockImplementation(() => ok(VIEWER));
    await user.click(screen.getByRole('button', { name: 'ลองใหม่' }));
    expect(await screen.findByRole('heading', { name: 'งานสำรวจ' })).toBeInTheDocument();
  });

  it('signs in again once on a 401: log out, then LINE Login', async () => {
    const api = fakeApi({ me: vi.fn(() => fail({ kind: 'unauthenticated' })) });
    const { liff, guard } = setup({ api });
    expect(await screen.findByText('กำลังไปหน้าเข้าสู่ระบบ LINE…')).toBeInTheDocument();
    expect(guard.claim).toHaveBeenCalledOnce();
    expect(liff.logout).toHaveBeenCalledOnce();
    expect(liff.login).toHaveBeenCalledWith('https://staff.example/');
  });

  it('reloads instead inside LINE, where LIFF signs in by itself', async () => {
    const api = fakeApi({ me: vi.fn(() => fail({ kind: 'unauthenticated' })) });
    const liff = fakeLiff({ isInClient: vi.fn(() => true) });
    const { reload } = setup({ api, liff });
    await waitFor(() => {
      expect(reload).toHaveBeenCalledOnce();
    });
    expect(liff.logout).not.toHaveBeenCalled();
    expect(liff.login).not.toHaveBeenCalled();
  });

  it('stops instead of looping when it has just signed in again', async () => {
    const api = fakeApi({ me: vi.fn(() => fail({ kind: 'unauthenticated' })) });
    const { liff, reload, user } = setup({ api, guard: { claim: () => false } });
    expect(await screen.findByText('LINE ยืนยันตัวตนไม่ผ่าน')).toBeInTheDocument();
    expect(liff.login).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'ลองใหม่' }));
    expect(reload).toHaveBeenCalledOnce();
  });

  it('signs in again from any page, and only once however many calls fail', async () => {
    const api = fakeApi({
      listIntakes: vi.fn(() => fail({ kind: 'unauthenticated' })),
    });
    const { liff, guard } = setup({ api });
    expect(await screen.findByText('กำลังไปหน้าเข้าสู่ระบบ LINE…')).toBeInTheDocument();
    expect(guard.claim).toHaveBeenCalledOnce();
    expect(liff.login).toHaveBeenCalledOnce();
  });
});

describe('not on the team list', () => {
  const notStaff = () =>
    fakeApi({ me: vi.fn(() => ok({ kind: 'not_staff', enrolmentCode: ENROLMENT_CODE })) });

  it('shows the code to send to a manager, and copies it', async () => {
    const copy = vi.fn<(text: string) => Promise<void>>(() => Promise.resolve());
    const { user } = setup({ api: notStaff(), copy });
    expect(await screen.findByRole('heading', { name: 'ยังไม่มีชื่อในทีม' })).toBeInTheDocument();
    expect(screen.getByText(/ส่งรหัสนี้ให้ผู้ดูแล/u)).toBeInTheDocument();
    expect(screen.getByLabelText('รหัสของคุณ')).toHaveTextContent(ENROLMENT_CODE);
    await user.click(screen.getByRole('button', { name: 'คัดลอกรหัส' }));
    expect(copy).toHaveBeenCalledWith(ENROLMENT_CODE);
    expect(await screen.findByRole('button', { name: 'คัดลอกแล้ว' })).toBeInTheDocument();
  });

  it('says how to copy by hand when the clipboard fails or is missing', async () => {
    const copy = vi.fn<(text: string) => Promise<void>>(() => Promise.reject(new Error('denied')));
    const { user } = setup({ api: notStaff(), copy });
    await user.click(await screen.findByRole('button', { name: 'คัดลอกรหัส' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('กดค้างที่รหัสเพื่อคัดลอกเอง');
  });

  it('says how to copy by hand without a clipboard', async () => {
    const { user } = setup({ api: notStaff(), copy: undefined });
    await user.click(await screen.findByRole('button', { name: 'คัดลอกรหัส' }));
    expect(screen.getByRole('alert')).toHaveTextContent('กดค้างที่รหัสเพื่อคัดลอกเอง');
  });
});

describe('roles', () => {
  it('shows the team and price links to managers only', async () => {
    setup();
    expect(await screen.findByRole('button', { name: 'ทีมงาน' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ราคา' })).toBeInTheDocument();
    expect(screen.getByText('คุณเอ · ผู้ดูแล')).toBeInTheDocument();
  });

  it('hides them from viewers', async () => {
    const { api } = setup({ api: fakeApi({ me: vi.fn(() => ok(VIEWER)) }) });
    expect(await screen.findByText('ช่างบี · ดูอย่างเดียว')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'ทีมงาน' })).not.toBeInTheDocument();
    // No way to the price settings: no link, and the page never asks for them.
    expect(screen.queryByRole('button', { name: 'ราคา' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'ตั้งค่าราคา' })).not.toBeInTheDocument();
    expect(api.getSettings).not.toHaveBeenCalled();
  });
});
