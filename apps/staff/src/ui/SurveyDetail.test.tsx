import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { designerUrl } from '../domain/designer.ts';
import type { IntakeDetail } from '../domain/staff.ts';
import { DETAIL, MANAGER, VIEWER } from '../test/fixtures.ts';
import { fail, fakeApi, ok } from '../test/fakes.ts';
import { StaffPages } from './StaffPages.tsx';
import { buildStatusChange } from './StatusForm.tsx';

const CHANGED: IntakeDetail = {
  ...DETAIL,
  status: 'contacted',
  staffNote: 'โทรแล้ว นัดวันเสาร์',
  statusChangedAt: '2026-12-09T08:30:00.000Z',
  statusChangedBy: 'คุณเอ',
  history: [
    ...DETAIL.history,
    {
      at: '2026-12-09T08:30:00.000Z',
      action: 'intake.status_changed',
      by: 'คุณเอ',
      from: 'new',
      to: 'contacted',
    },
  ],
};

async function openDetail(options: { me?: typeof MANAGER; api?: ReturnType<typeof fakeApi> } = {}) {
  const api = options.api ?? fakeApi();
  const user = userEvent.setup();
  render(<StaffPages me={options.me ?? MANAGER} api={api} />);
  await user.click(await screen.findByRole('button', { name: /JE-7K3QX/u }));
  await screen.findByText('คำตอบของลูกค้า');
  return { api, user };
}

describe('survey detail', () => {
  it('shows every answer in Thai, the map link and the notes', async () => {
    await openDetail({ me: VIEWER });
    const answers = screen.getByText('คำตอบของลูกค้า').closest('section');
    if (answers === null) throw new Error('no answers section');
    for (const text of [
      '9 ธ.ค. 69 14:05',
      '2,500 บาท/เดือน',
      'ใช้ไฟกลางวันมาก',
      'รถยนต์ไฟฟ้า',
      'ยังไม่แน่ใจ',
      'เมทัลชีท',
      '1 เฟส',
      '5 kW ออนกริด · 9 แผง · 120,000–140,000 บาท',
      'ยังไม่ได้เสนอ',
      'richmenu',
    ]) {
      expect(within(answers).getByText(text)).toBeInTheDocument();
    }
    const designer = screen.getByRole('link', { name: 'เปิดในโปรแกรมออกแบบ' });
    expect(designer).toHaveAttribute('href', designerUrl(DETAIL));
    expect(designer).toHaveAttribute('rel', 'noopener noreferrer');
    const map = screen.getByRole('link', { name: 'เปิดแผนที่' });
    expect(map).toHaveAttribute('href', 'https://www.google.com/maps?q=18.338188,99.542938');
    expect(map).toHaveAttribute('target', '_blank');
    expect(map).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.getByText('บ้านสีขาว ข้างร้านกาแฟ')).toBeInTheDocument();
    expect(screen.getByText('สะดวกช่วงเย็น')).toBeInTheDocument();
    expect(screen.getByText('ลูกค้าส่งแบบสำรวจ')).toBeInTheDocument();
    expect(screen.getByText('9 ธ.ค. 69 14:05 · ลูกค้า')).toBeInTheDocument();
  });

  it('names every kind of history entry, and who made it', async () => {
    const api = fakeApi({
      getIntake: vi.fn(() =>
        ok({
          ...DETAIL,
          history: [
            {
              at: '2026-12-09T08:00:00.000Z',
              action: 'intake.imported',
              by: null,
              from: null,
              to: 'new',
            },
            {
              at: '2026-12-09T09:00:00.000Z',
              action: 'intake.edited',
              by: 'คุณเอ',
              from: null,
              to: null,
            },
          ],
        }),
      ),
    });
    await openDetail({ api, me: VIEWER });
    expect(screen.getByText('เปลี่ยนเป็น ใหม่')).toBeInTheDocument();
    expect(screen.getByText('9 ธ.ค. 69 15:00 · ระบบ')).toBeInTheDocument();
    expect(screen.getByText('เปลี่ยนข้อมูล')).toBeInTheDocument();
    expect(screen.getByText('9 ธ.ค. 69 16:00 · คุณเอ')).toBeInTheDocument();
  });

  it('shows typed text as text, never as markup', async () => {
    const api = fakeApi({
      getIntake: vi.fn(() => ok({ ...DETAIL, customerNote: '<img src=x onerror=alert(1)>' })),
    });
    await openDetail({ api, me: VIEWER });
    expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeInTheDocument();
    expect(document.querySelector('img')).toBeNull();
  });

  it('is read-only for viewers', async () => {
    await openDetail({ me: VIEWER });
    expect(screen.queryByText('เปลี่ยนสถานะ')).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('offers managers only the moves the lifecycle allows', async () => {
    await openDetail();
    const select = screen.getByLabelText('สถานะใหม่');
    const options = within(select)
      .getAllByRole('option')
      .map((o) => o.textContent);
    expect(options).toEqual(['เลือกสถานะ', 'ติดต่อแล้ว', 'นัดสำรวจแล้ว', 'ไม่สำเร็จ', 'ลูกค้ายกเลิก']);
  });

  it('saves a status change with a note, then shows the updated survey', async () => {
    const api = fakeApi({ changeStatus: vi.fn(() => ok(CHANGED)) });
    const { user } = await openDetail({ api });
    await user.selectOptions(screen.getByLabelText('สถานะใหม่'), 'contacted');
    await user.type(screen.getByLabelText(/บันทึกทีมงาน/u), 'โทรแล้ว นัดวันเสาร์');
    await user.click(screen.getByRole('button', { name: 'บันทึก' }));
    expect(api.changeStatus).toHaveBeenCalledWith('JE-7K3QX', {
      status: 'contacted',
      note: 'โทรแล้ว นัดวันเสาร์',
    });
    expect(await screen.findByText('บันทึกแล้ว')).toBeInTheDocument();
    expect(screen.getByText('ใหม่ → ติดต่อแล้ว')).toBeInTheDocument();
    expect(screen.getByText('9 ธ.ค. 69 15:30 โดย คุณเอ')).toBeInTheDocument();
    // The list shows the new status on the way back.
    await user.click(screen.getByRole('button', { name: /กลับไปรายการ/u }));
    expect(await screen.findByRole('button', { name: /JE-7K3QX/u })).toHaveTextContent('ติดต่อแล้ว');
  });

  it('needs a status first', async () => {
    const { api, user } = await openDetail();
    await user.click(screen.getByRole('button', { name: 'บันทึก' }));
    expect(screen.getByText('เลือกสถานะก่อน')).toBeInTheDocument();
    expect(api.changeStatus).not.toHaveBeenCalled();
  });

  it('needs a quote in baht to mark it quoted, and sends satang', async () => {
    const surveyed = { ...DETAIL, status: 'surveyed' as const };
    const api = fakeApi({
      getIntake: vi.fn(() => ok(surveyed)),
      changeStatus: vi.fn(() =>
        ok({ ...surveyed, status: 'quoted' as const, quoteSatang: 15_900_050 }),
      ),
    });
    const { user } = await openDetail({ api });
    await user.selectOptions(screen.getByLabelText('สถานะใหม่'), 'quoted');
    await user.click(screen.getByRole('button', { name: 'บันทึก' }));
    expect(screen.getByText('ใส่ราคาที่เสนอ')).toBeInTheDocument();
    await user.type(screen.getByLabelText('ราคาที่เสนอ (บาท)'), '159,000.5.0');
    await user.click(screen.getByRole('button', { name: 'บันทึก' }));
    expect(screen.getByText('ใส่เป็นตัวเลข ทศนิยมไม่เกิน 2 ตำแหน่ง')).toBeInTheDocument();
    expect(api.changeStatus).not.toHaveBeenCalled();
    await user.clear(screen.getByLabelText('ราคาที่เสนอ (บาท)'));
    await user.type(screen.getByLabelText('ราคาที่เสนอ (บาท)'), '159,000.50');
    await user.click(screen.getByRole('button', { name: 'บันทึก' }));
    expect(api.changeStatus).toHaveBeenCalledWith('JE-7K3QX', {
      status: 'quoted',
      quoteSatang: 15_900_050,
    });
    expect(await screen.findByText('159,000.50 บาท')).toBeInTheDocument();
  });

  it('shows the API’s refusal in Thai', async () => {
    const api = fakeApi({
      changeStatus: vi.fn(() => fail({ kind: 'validation', field: 'status' })),
    });
    const { user } = await openDetail({ api });
    await user.selectOptions(screen.getByLabelText('สถานะใหม่'), 'lost');
    await user.click(screen.getByRole('button', { name: 'บันทึก' }));
    expect(await screen.findByText('เปลี่ยนเป็นสถานะนี้ไม่ได้')).toBeInTheDocument();
    expect(screen.getByText(/อาจมีคนเปลี่ยนไปก่อนแล้ว/u)).toBeInTheDocument();
  });

  it('says a closed survey cannot move on', async () => {
    const api = fakeApi({
      getIntake: vi.fn(() => ok({ ...DETAIL, status: 'won' as const, quoteSatang: 27_500_000 })),
    });
    await openDetail({ api });
    expect(screen.getByText('งานนี้ปิดแล้ว เปลี่ยนสถานะต่อไม่ได้')).toBeInTheDocument();
    expect(screen.getByText('275,000 บาท')).toBeInTheDocument();
  });

  it('shows a survey that cannot be opened, with a retry', async () => {
    const api = fakeApi({ getIntake: vi.fn(() => fail({ kind: 'not_found' })) });
    const user = userEvent.setup();
    render(<StaffPages me={MANAGER} api={api} />);
    await user.click(await screen.findByRole('button', { name: /JE-7K3QX/u }));
    expect(await screen.findByText('ไม่พบงานนี้')).toBeInTheDocument();
    api.getIntake.mockImplementation(() => ok(DETAIL));
    await user.click(screen.getByRole('button', { name: 'ลองใหม่' }));
    expect(await screen.findByText('คำตอบของลูกค้า')).toBeInTheDocument();
  });
});

describe('buildStatusChange', () => {
  const quoted = { ...DETAIL, status: 'quoted' as const, quoteSatang: 100, staffNote: 'เดิม' };

  it('sends the note only when it changed, and null to clear it', () => {
    expect(buildStatusChange(quoted, { status: 'won', quote: '', note: ' เดิม ' })).toEqual({
      ok: true,
      change: { status: 'won' },
    });
    expect(buildStatusChange(quoted, { status: 'won', quote: '', note: '  ' })).toEqual({
      ok: true,
      change: { status: 'won', note: null },
    });
    expect(buildStatusChange(quoted, { status: 'quoted', quote: '1', note: 'เดิม' })).toEqual({
      ok: true,
      change: { status: 'quoted', quoteSatang: 100 },
    });
  });

  it('refuses an over-long note and a quote out of range', () => {
    expect(
      buildStatusChange(DETAIL, { status: 'contacted', quote: '', note: 'ก'.repeat(2001) }),
    ).toEqual({ ok: false, errors: { note: 'บันทึกยาวเกิน 2,000 ตัวอักษร' } });
    expect(buildStatusChange(quoted, { status: 'quoted', quote: '0', note: '' })).toEqual({
      ok: false,
      errors: { quote: 'ราคานี้ไม่อยู่ในช่วงที่รับได้' },
    });
  });
});
