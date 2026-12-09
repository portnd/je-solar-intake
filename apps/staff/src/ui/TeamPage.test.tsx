import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { StaffMember } from '../domain/staff.ts';
import {
  ENROLMENT_CODE,
  MANAGER,
  MANAGER_MEMBER,
  MEMBERS,
  VIEWER_MEMBER,
} from '../test/fixtures.ts';
import { fail, fakeApi, ok } from '../test/fakes.ts';
import { StaffPages } from './StaffPages.tsx';

async function openTeam(api = fakeApi()) {
  const user = userEvent.setup();
  render(<StaffPages me={MANAGER} api={api} />);
  await user.click(await screen.findByRole('button', { name: 'ทีมงาน' }));
  await screen.findByRole('heading', { name: 'ทีมงาน' });
  return { api, user };
}

/** The list item of a member, found by their name. */
function row(name: string): HTMLElement {
  const item = screen.getByText(name, { selector: '.member__name' }).closest('li');
  if (item === null) throw new Error(`no row for ${name}`);
  return item;
}

const NEW_MEMBER: StaffMember = {
  id: '01936b2e-0000-7000-8000-000000000003',
  label: 'ช่างซี',
  role: 'viewer',
  active: true,
  createdAt: '2026-12-09T07:00:00.000Z',
};

describe('team page', () => {
  it('lists members with role and status, and marks you', async () => {
    await openTeam();
    expect(await screen.findByText('(คุณ)')).toBeInTheDocument();
    const me = row('คุณเอ');
    expect(within(me).getByText('ผู้ดูแล')).toBeInTheDocument();
    expect(within(me).getByText('ใช้งานอยู่')).toBeInTheDocument();
    // Your own role and access are not offered: the API refuses them anyway.
    expect(within(me).queryByRole('combobox')).not.toBeInTheDocument();
    expect(within(me).queryByRole('button', { name: 'ปิดการใช้งาน' })).not.toBeInTheDocument();
    const viewer = row('ช่างบี');
    expect(within(viewer).getByRole('combobox', { name: 'สิทธิ์ของ ช่างบี' })).toHaveValue('viewer');
  });

  it('adds a member by code, trimmed, then shows the new list', async () => {
    const api = fakeApi({ addMember: vi.fn(() => ok([...MEMBERS, NEW_MEMBER])) });
    const { user } = await openTeam(api);
    await user.type(screen.getByLabelText('รหัส'), `  ${ENROLMENT_CODE} `);
    await user.type(screen.getByLabelText('ชื่อที่ใช้เรียก'), ' ช่าง   ซี ');
    await user.selectOptions(screen.getByLabelText('สิทธิ์'), 'manager');
    await user.click(screen.getByRole('button', { name: 'เพิ่มเข้าทีม' }));
    expect(api.addMember).toHaveBeenCalledWith({
      code: ENROLMENT_CODE,
      label: 'ช่าง ซี',
      role: 'manager',
    });
    expect(await screen.findByText('เพิ่ม ช่าง ซี แล้ว')).toBeInTheDocument();
    expect(screen.getByText('ช่างซี', { selector: '.member__name' })).toBeInTheDocument();
    expect(screen.getByLabelText('รหัส')).toHaveValue('');
  });

  it('checks the code and name before asking the API', async () => {
    const { api, user } = await openTeam();
    await user.click(screen.getByRole('button', { name: 'เพิ่มเข้าทีม' }));
    expect(screen.getByText('ใส่รหัส')).toBeInTheDocument();
    expect(screen.getByText('ใส่ชื่อ')).toBeInTheDocument();
    await user.type(screen.getByLabelText('รหัส'), 'not-a-code');
    await user.type(screen.getByLabelText('ชื่อที่ใช้เรียก'), 'ก'.repeat(61));
    await user.click(screen.getByRole('button', { name: 'เพิ่มเข้าทีม' }));
    expect(screen.getByText('รหัสไม่ถูกต้อง ลองคัดลอกมาใหม่')).toBeInTheDocument();
    expect(screen.getByText('ชื่อยาวเกิน 60 ตัวอักษร')).toBeInTheDocument();
    expect(api.addMember).not.toHaveBeenCalled();
  });

  it.each([
    [{ kind: 'conflict', reason: 'already_staff' }, 'คนนี้อยู่ในทีมแล้ว'],
    [{ kind: 'validation', field: 'code' }, 'รหัสไม่ถูกต้อง'],
  ] as const)('shows the API refusing an addition in Thai (%#)', async (error, title) => {
    const api = fakeApi({ addMember: vi.fn(() => fail(error)) });
    const { user } = await openTeam(api);
    await user.type(screen.getByLabelText('รหัส'), ENROLMENT_CODE);
    await user.type(screen.getByLabelText('ชื่อที่ใช้เรียก'), 'ช่างซี');
    await user.click(screen.getByRole('button', { name: 'เพิ่มเข้าทีม' }));
    expect(await screen.findByText(title)).toBeInTheDocument();
    expect(screen.getByLabelText('รหัส')).toHaveValue(ENROLMENT_CODE);
  });

  it('switches a member off and on', async () => {
    const api = fakeApi({
      updateMember: vi
        .fn()
        .mockImplementationOnce(() => ok({ ...VIEWER_MEMBER, active: false }))
        .mockImplementationOnce(() => ok(VIEWER_MEMBER)),
    });
    const { user } = await openTeam(api);
    await user.click(within(row('ช่างบี')).getByRole('button', { name: 'ปิดการใช้งาน' }));
    expect(api.updateMember).toHaveBeenLastCalledWith(VIEWER_MEMBER.id, { active: false });
    expect(await within(row('ช่างบี')).findByText('ปิดอยู่')).toBeInTheDocument();
    await user.click(within(row('ช่างบี')).getByRole('button', { name: 'เปิดใช้งาน' }));
    expect(api.updateMember).toHaveBeenLastCalledWith(VIEWER_MEMBER.id, { active: true });
    expect(await within(row('ช่างบี')).findByText('ใช้งานอยู่')).toBeInTheDocument();
  });

  it('changes a role', async () => {
    const api = fakeApi({
      updateMember: vi.fn(() => ok({ ...VIEWER_MEMBER, role: 'manager' as const })),
    });
    const { user } = await openTeam(api);
    await user.selectOptions(within(row('ช่างบี')).getByRole('combobox'), 'manager');
    expect(api.updateMember).toHaveBeenCalledWith(VIEWER_MEMBER.id, { role: 'manager' });
    expect(
      await within(row('ช่างบี')).findByText('ผู้ดูแล', { selector: '.badge' }),
    ).toBeInTheDocument();
  });

  it('renames a member, yourself included, and can cancel', async () => {
    const api = fakeApi({
      updateMember: vi.fn(() => ok({ ...MANAGER_MEMBER, label: 'คุณเอ (เจ้าของ)' })),
    });
    const { user } = await openTeam(api);
    await user.click(within(row('คุณเอ')).getByRole('button', { name: 'แก้ชื่อ' }));
    const input = screen.getByLabelText('ชื่อใหม่');
    await user.clear(input);
    await user.click(screen.getByRole('button', { name: 'บันทึกชื่อ' }));
    expect(screen.getByText('ใส่ชื่อ')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'ยกเลิก' }));
    expect(screen.queryByLabelText('ชื่อใหม่')).not.toBeInTheDocument();
    await user.click(within(row('คุณเอ')).getByRole('button', { name: 'แก้ชื่อ' }));
    await user.clear(screen.getByLabelText('ชื่อใหม่'));
    await user.type(screen.getByLabelText('ชื่อใหม่'), 'คุณเอ (เจ้าของ)');
    await user.click(screen.getByRole('button', { name: 'บันทึกชื่อ' }));
    expect(api.updateMember).toHaveBeenCalledWith(MANAGER_MEMBER.id, { label: 'คุณเอ (เจ้าของ)' });
    expect(
      await screen.findByText('คุณเอ (เจ้าของ)', { selector: '.member__name' }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText('ชื่อใหม่')).not.toBeInTheDocument();
  });

  it.each([
    [{ kind: 'conflict', reason: 'last_manager' }, 'ต้องมีผู้ดูแลอย่างน้อย 1 คน'],
    [{ kind: 'forbidden', reason: 'cannot_change_own_access' }, 'เปลี่ยนสิทธิ์ของตัวเองไม่ได้'],
    [{ kind: 'not_found' }, 'ไม่พบคนนี้ในทีม'],
  ] as const)('shows the API refusing a change in Thai (%#)', async (error, title) => {
    const api = fakeApi({ updateMember: vi.fn(() => fail(error)) });
    const { user } = await openTeam(api);
    await user.click(within(row('ช่างบี')).getByRole('button', { name: 'ปิดการใช้งาน' }));
    expect(await within(row('ช่างบี')).findByText(title)).toBeInTheDocument();
    expect(within(row('ช่างบี')).getByText('ใช้งานอยู่')).toBeInTheDocument();
  });

  it('goes back to the survey list from the menu', async () => {
    const { user } = await openTeam();
    await user.click(screen.getByRole('button', { name: 'งานสำรวจ' }));
    expect(await screen.findByRole('heading', { name: 'งานสำรวจ' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'งานสำรวจ' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('retries a list that failed to load', async () => {
    const api = fakeApi({ listMembers: vi.fn(() => fail({ kind: 'unavailable' })) });
    const { user } = await openTeam(api);
    expect(await screen.findByText('เชื่อมต่อไม่ได้')).toBeInTheDocument();
    api.listMembers.mockImplementation(() => ok(MEMBERS));
    await user.click(screen.getByRole('button', { name: 'ลองใหม่' }));
    expect(await screen.findByText('(คุณ)')).toBeInTheDocument();
  });
});
