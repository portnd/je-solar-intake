import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { SettingsView } from '../domain/staff.ts';
import { ESTIMATOR, MANAGER } from '../test/fixtures.ts';
import { fail, fakeApi, ok } from '../test/fakes.ts';
import { StaffPages } from './StaffPages.tsx';

const SAVED_AT = '2026-12-09T07:05:00.000Z'; // 14:05 in Bangkok

const STORED: SettingsView = {
  current: { version: 3, savedAt: SAVED_AT, savedBy: 'คุณเอ', estimator: ESTIMATOR },
  history: [
    { version: 3, savedAt: SAVED_AT, savedBy: 'คุณเอ' },
    { version: 2, savedAt: '2026-12-01T02:00:00.000Z', savedBy: 'คุณดี' },
  ],
};

async function openSettings(api = fakeApi()) {
  const user = userEvent.setup();
  render(<StaffPages me={MANAGER} api={api} />);
  await user.click(await screen.findByRole('button', { name: 'ราคา' }));
  await screen.findByRole('heading', { name: 'ตั้งค่าราคา' });
  await screen.findByRole('button', { name: 'บันทึกราคา' });
  return { api, user };
}

const box = (name: string): HTMLInputElement => screen.getByLabelText<HTMLInputElement>(name);

/** The preview card, found by its heading. */
function preview(): HTMLElement {
  const card = screen.getByRole('heading', { name: 'ลูกค้าจะเห็นแบบนี้' }).closest('section');
  if (card === null) throw new Error('no preview');
  return card;
}

async function replace(user: ReturnType<typeof userEvent.setup>, name: string, text: string) {
  await user.clear(box(name));
  if (text !== '') await user.type(box(name), text);
}

/** Fills in what the starting values leave for JE. */
async function fillTheRest(user: ReturnType<typeof userEvent.setup>) {
  await user.type(box('ขนาด (kW) แพ็กเกจ 1'), '5');
  await user.type(box('ราคาต่ำสุด (บาท) แพ็กเกจ 1'), '139,000');
  await user.type(box('ราคาสูงสุด (บาท) แพ็กเกจ 1'), '159000');
  await user.type(box('ค่า Ft (บาท/หน่วย)'), '0.1972');
  await user.type(box('ขนาดแผงต่อแผ่น (W)'), '580');
}

describe('price settings page', () => {
  it('starts from typical values when nothing is saved yet', async () => {
    await openSettings();
    expect(screen.getByText(/ยังไม่ได้ตั้งราคา/u)).toBeInTheDocument();
    expect(screen.getByText(/ใส่ค่าที่ใช้กันทั่วไปไว้ให้ก่อน/u)).toBeInTheDocument();
    expect(box('ค่าบริการรายเดือน (บาท)')).toHaveValue('24.62');
    expect(box('ถึงหน่วยที่ ขั้น 1')).toHaveValue('150');
    expect(box('บาท/หน่วย ขั้น 2')).toHaveValue('4.2218');
    expect(box('บาท/หน่วย ขั้น 3')).toHaveValue('4.4217');
    expect(screen.queryByLabelText('ถึงหน่วยที่ ขั้น 3')).not.toBeInTheDocument();
    expect(screen.getByText('หน่วยที่ 401 ขึ้นไป')).toBeInTheDocument();
    expect(box('VAT (%)')).toHaveValue('7');
    expect(box('ราคารับซื้อ (บาท/หน่วย)')).toHaveValue('2.2');
    expect(box('ผลิตไฟเฉลี่ย (kWh ต่อ kWp ต่อวัน)')).toHaveValue('4');
    expect(box('ความผันผวนรายเดือน (%)')).toHaveValue('10');
    expect(box('ใช้ไฟกลางวันมาก (%)')).toHaveValue('70');
    expect(box('ใช้ไฟกลางวันปานกลาง (%)')).toHaveValue('50');
    expect(box('ใช้ไฟกลางวันน้อย (%)')).toHaveValue('30');
    expect(box('รถยนต์ไฟฟ้า (kWh/เดือน)')).toHaveValue('250');
    expect(box('แอร์เพิ่ม (kWh/เดือน)')).toHaveValue('150');
    // JE's own figures are left empty.
    expect(box('ค่า Ft (บาท/หน่วย)')).toHaveValue('');
    expect(box('ขนาดแผงต่อแผ่น (W)')).toHaveValue('');
    expect(box('ขนาด (kW) แพ็กเกจ 1')).toHaveValue('');
    expect(within(preview()).getByText('ยังคำนวณไม่ได้')).toBeInTheDocument();
    expect(within(preview()).getByText('แพ็กเกจที่ขาย: ใส่ตัวเลข')).toBeInTheDocument();
    expect(screen.getByText('ยังไม่เคยบันทึก')).toBeInTheDocument();
  });

  it('saves the first version in the API units, then shows it in the history', async () => {
    const saved: SettingsView = {
      current: { version: 1, savedAt: SAVED_AT, savedBy: 'คุณเอ', estimator: ESTIMATOR },
      history: [{ version: 1, savedAt: SAVED_AT, savedBy: 'คุณเอ' }],
    };
    const getSettings = vi
      .fn()
      .mockImplementationOnce(() => ok({ current: null, history: [] }))
      .mockImplementation(() => ok(saved));
    const api = fakeApi({ getSettings, saveSettings: vi.fn(() => ok({ version: 1 })) });
    const { user } = await openSettings(api);
    await fillTheRest(user);
    await user.click(screen.getByRole('button', { name: 'บันทึกราคา' }));
    expect(api.saveSettings).toHaveBeenCalledWith(null, {
      ...ESTIMATOR,
      offers: [
        {
          systemType: 'on_grid',
          watt: 5_000,
          priceMinSatang: 13_900_000,
          priceMaxSatang: 15_900_000,
        },
      ],
    });
    expect(await screen.findByText('บันทึกแล้ว ลูกค้าจะเห็นราคาใหม่ทันที')).toBeInTheDocument();
    expect(screen.getByText('เวอร์ชัน 1', { selector: '.notice p' })).toBeInTheDocument();
    expect(await screen.findByText(/ใช้อยู่ตอนนี้: เวอร์ชัน 1/u)).toBeInTheDocument();
    expect(screen.getByText('เวอร์ชัน 1', { selector: '.history__version' })).toBeInTheDocument();
    // The form keeps what was typed; the next save builds on version 1.
    expect(box('ค่า Ft (บาท/หน่วย)')).toHaveValue('0.1972');
    await user.click(screen.getByRole('button', { name: 'บันทึกราคา' }));
    expect(api.saveSettings).toHaveBeenLastCalledWith(1, expect.anything());
    // Editing again clears the "saved" message.
    await user.type(box('VAT (%)'), '0');
    expect(screen.queryByText('บันทึกแล้ว ลูกค้าจะเห็นราคาใหม่ทันที')).not.toBeInTheDocument();
  });

  it('shows the first problem at its box, in Thai, and sends nothing', async () => {
    const { api, user } = await openSettings();
    await user.click(screen.getByRole('button', { name: 'บันทึกราคา' }));
    const kw = box('ขนาด (kW) แพ็กเกจ 1');
    expect(kw).toHaveAttribute('aria-invalid', 'true');
    expect(kw).toHaveFocus();
    expect(kw).toHaveAccessibleDescription('ใส่ตัวเลข');
    expect(screen.getByText('ยังบันทึกไม่ได้')).toBeInTheDocument();
    expect(api.saveSettings).not.toHaveBeenCalled();

    await fillTheRest(user);
    await replace(user, 'บาท/หน่วย ขั้น 2', '4.22181');
    await user.click(screen.getByRole('button', { name: 'บันทึกราคา' }));
    expect(box('บาท/หน่วย ขั้น 2')).toHaveAccessibleDescription('ทศนิยมไม่เกิน 4 ตำแหน่ง');
    expect(kw).toHaveAttribute('aria-invalid', 'false');

    // A problem with a whole row shows under the row and points at its first price.
    await replace(user, 'บาท/หน่วย ขั้น 2', '4.2218');
    await replace(user, 'ราคาต่ำสุด (บาท) แพ็กเกจ 1', '200000');
    await user.click(screen.getByRole('button', { name: 'บันทึกราคา' }));
    const minimum = box('ราคาต่ำสุด (บาท) แพ็กเกจ 1');
    expect(minimum).toHaveFocus();
    expect(minimum).toHaveAccessibleDescription('ราคาต่ำสุดต้องไม่เกินราคาสูงสุด');

    // Shares that rise as fewer people are home.
    await replace(user, 'ราคาต่ำสุด (บาท) แพ็กเกจ 1', '139000');
    await replace(user, 'ใช้ไฟกลางวันน้อย (%)', '60');
    await user.click(screen.getByRole('button', { name: 'บันทึกราคา' }));
    expect(box('ใช้ไฟกลางวันมาก (%)')).toHaveAccessibleDescription(
      'ช่องมากต้องไม่น้อยกว่าปานกลาง และปานกลางต้องไม่น้อยกว่าน้อย',
    );
    expect(api.saveSettings).not.toHaveBeenCalled();
  });

  it('loads the saved figures, and offers to reload when someone saved in between', async () => {
    const newer: SettingsView = {
      current: {
        version: 4,
        savedAt: SAVED_AT,
        savedBy: 'คุณดี',
        estimator: { ...ESTIMATOR, panelWatt: 610 },
      },
      history: STORED.history,
    };
    const getSettings = vi
      .fn()
      .mockImplementationOnce(() => ok(STORED))
      .mockImplementation(() => ok(newer));
    const api = fakeApi({
      getSettings,
      saveSettings: vi.fn(() => fail({ kind: 'conflict', reason: 'settings_changed' })),
    });
    const { user } = await openSettings(api);
    expect(
      screen.getByText('ใช้อยู่ตอนนี้: เวอร์ชัน 3 บันทึกเมื่อ 9 ธ.ค. 69 14:05 โดย คุณเอ'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/ใส่ค่าที่ใช้กันทั่วไป/u)).not.toBeInTheDocument();
    expect(box('ขนาด (kW) แพ็กเกจ 3')).toHaveValue('10');
    expect(box('ราคาสูงสุด (บาท) แพ็กเกจ 4')).toHaveValue('259000');
    expect(screen.getByLabelText('ระบบ แพ็กเกจ 4')).toHaveValue('hybrid');
    expect(box('ค่า Ft (บาท/หน่วย)')).toHaveValue('0.1972');
    expect(
      screen.getByText('คุณดี', { exact: false, selector: '.history .muted' }),
    ).toBeInTheDocument();

    await replace(user, 'ขนาดแผงต่อแผ่น (W)', '600');
    await user.click(screen.getByRole('button', { name: 'บันทึกราคา' }));
    expect(api.saveSettings).toHaveBeenCalledWith(3, { ...ESTIMATOR, panelWatt: 600 });
    expect(await screen.findByText('มีคนบันทึกราคาใหม่ระหว่างนี้')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'โหลดราคาล่าสุด' }));
    expect(await screen.findByText(/ใช้อยู่ตอนนี้: เวอร์ชัน 4/u)).toBeInTheDocument();
    expect(box('ขนาดแผงต่อแผ่น (W)')).toHaveValue('610');
    expect(screen.queryByText('มีคนบันทึกราคาใหม่ระหว่างนี้')).not.toBeInTheDocument();
  });

  it('shows a field the API refused at its box, and other failures as a notice', async () => {
    const saveSettings = vi
      .fn()
      .mockImplementationOnce(() => fail({ kind: 'validation', field: 'tiers.1' }))
      .mockImplementationOnce(() => fail({ kind: 'validation', field: 'basedOnVersion' }))
      .mockImplementationOnce(() => fail({ kind: 'forbidden', reason: 'not_manager' }));
    const api = fakeApi({ getSettings: vi.fn(() => ok(STORED)), saveSettings });
    const { user } = await openSettings(api);
    const save = screen.getByRole('button', { name: 'บันทึกราคา' });

    await user.click(save);
    const rate = box('บาท/หน่วย ขั้น 2');
    expect(await screen.findByText('ค่าไฟขั้นนี้รวมค่า Ft แล้วต้องมากกว่า 0')).toBeInTheDocument();
    expect(rate).toHaveFocus();
    expect(rate).toHaveAccessibleDescription('ค่าไฟขั้นนี้รวมค่า Ft แล้วต้องมากกว่า 0');

    await user.click(save);
    expect(await screen.findByText('ข้อมูลไม่ถูกต้อง')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'โหลดราคาล่าสุด' })).not.toBeInTheDocument();

    await user.click(save);
    expect(await screen.findByText('สิทธิ์ของคุณเปลี่ยนไปแล้ว ลองโหลดหน้าใหม่')).toBeInTheDocument();
  });

  it('says so when the stored figures no longer pass, and starts from the typical values', async () => {
    const broken: SettingsView = {
      current: { version: 5, savedAt: SAVED_AT, savedBy: 'คุณเอ', estimator: null },
      history: [{ version: 5, savedAt: SAVED_AT, savedBy: 'คุณเอ' }],
    };
    const api = fakeApi({ getSettings: vi.fn(() => ok(broken)) });
    const { user } = await openSettings(api);
    expect(screen.getByText('ราคาที่บันทึกไว้ใช้ไม่ได้แล้ว')).toBeInTheDocument();
    expect(box('ค่าบริการรายเดือน (บาท)')).toHaveValue('24.62');
    await fillTheRest(user);
    await user.click(screen.getByRole('button', { name: 'บันทึกราคา' }));
    expect(api.saveSettings).toHaveBeenCalledWith(5, expect.anything());
  });

  it('sends every box in the API units', async () => {
    const api = fakeApi({ getSettings: vi.fn(() => ok(STORED)) });
    const { user } = await openSettings(api);
    await replace(user, 'ค่าบริการรายเดือน (บาท)', '38.22');
    await replace(user, 'ถึงหน่วยที่ ขั้น 2', '500');
    await replace(user, 'ค่า Ft (บาท/หน่วย)', '-0.0123');
    await replace(user, 'VAT (%)', '7.5');
    await replace(user, 'ผลิตไฟเฉลี่ย (kWh ต่อ kWp ต่อวัน)', '4.25');
    await replace(user, 'ความผันผวนรายเดือน (%)', '12.5');
    await replace(user, 'ใช้ไฟกลางวันมาก (%)', '80');
    await replace(user, 'ใช้ไฟกลางวันปานกลาง (%)', '55.5');
    await replace(user, 'รถยนต์ไฟฟ้า (kWh/เดือน)', '300');
    await replace(user, 'แอร์เพิ่ม (kWh/เดือน)', '120');
    await replace(user, 'ราคารับซื้อ (บาท/หน่วย)', '2.6875');
    await user.click(screen.getByRole('button', { name: 'บันทึกราคา' }));
    expect(api.saveSettings).toHaveBeenCalledWith(3, {
      ...ESTIMATOR,
      yieldWhPerKwpDay: 4_250,
      yieldVariationBp: 1_250,
      daytimeShareBp: { most: 8_000, some: 5_550, little: 3_000 },
      plannedLoadKwh: { ev: 300, air_conditioner: 120 },
      tariff: {
        serviceChargeSatang: 3_822,
        tiers: [
          { uptoKwh: 150, centisatangPerKwh: 32_484 },
          { uptoKwh: 500, centisatangPerKwh: 42_218 },
          { uptoKwh: null, centisatangPerKwh: 44_217 },
        ],
        ftCentisatangPerKwh: -123,
        vatBasisPoints: 750,
      },
      exportCentisatangPerKwh: 26_875,
    });
  });

  it('retries a failed load', async () => {
    const getSettings = vi
      .fn()
      .mockImplementationOnce(() => fail({ kind: 'unavailable' }))
      .mockImplementation(() => ok(STORED));
    const user = userEvent.setup();
    render(<StaffPages me={MANAGER} api={fakeApi({ getSettings })} />);
    await user.click(await screen.findByRole('button', { name: 'ราคา' }));
    expect(await screen.findByText('เชื่อมต่อไม่ได้')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'ลองใหม่' }));
    expect(await screen.findByRole('button', { name: 'บันทึกราคา' })).toBeInTheDocument();
  });

  it('adds and removes offers and tiers within their limits', async () => {
    const { user } = await openSettings();
    const removeOffer = screen.getByRole('button', { name: 'ลบ แพ็กเกจ 1' });
    expect(removeOffer).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'เพิ่มแพ็กเกจ' }));
    expect(box('ขนาด (kW) แพ็กเกจ 2')).toHaveValue('');
    expect(screen.getByLabelText('ระบบ แพ็กเกจ 2')).toHaveValue('on_grid');
    await user.selectOptions(screen.getByLabelText('ระบบ แพ็กเกจ 2'), 'hybrid');
    await user.type(box('ขนาด (kW) แพ็กเกจ 1'), '3');
    await user.click(screen.getByRole('button', { name: 'ลบ แพ็กเกจ 1' }));
    expect(screen.queryByLabelText('ขนาด (kW) แพ็กเกจ 2')).not.toBeInTheDocument();
    expect(screen.getByLabelText('ระบบ แพ็กเกจ 1')).toHaveValue('hybrid');
    expect(box('ขนาด (kW) แพ็กเกจ 1')).toHaveValue('');

    // A new tier goes before the open-ended one.
    await user.click(screen.getByRole('button', { name: 'เพิ่มขั้น' }));
    expect(box('ถึงหน่วยที่ ขั้น 3')).toHaveValue('');
    expect(box('บาท/หน่วย ขั้น 4')).toHaveValue('4.4217');
    await user.type(box('ถึงหน่วยที่ ขั้น 3'), '700');
    expect(screen.getByText('หน่วยที่ 401–700')).toBeInTheDocument();
    expect(screen.getByText('หน่วยที่ 701 ขึ้นไป')).toBeInTheDocument();
    for (const tier of [4, 3, 2]) {
      await user.click(screen.getByRole('button', { name: `ลบ ขั้น ${String(tier)}` }));
    }
    expect(screen.getByRole('button', { name: 'ลบ ขั้น 1' })).toBeDisabled();
    expect(screen.queryByLabelText('ถึงหน่วยที่ ขั้น 1')).not.toBeInTheDocument();
    expect(screen.getByText('หน่วยที่ 0 ขึ้นไป')).toBeInTheDocument();
  });

  it('caps offers at 30 and tiers at 10', async () => {
    const { user } = await openSettings();
    const addOffer = screen.getByRole('button', { name: 'เพิ่มแพ็กเกจ' });
    for (let rows = 1; rows < 30; rows += 1) await user.click(addOffer);
    expect(addOffer).toBeDisabled();
    const addTier = screen.getByRole('button', { name: 'เพิ่มขั้น' });
    for (let tiers = 3; tiers < 10; tiers += 1) await user.click(addTier);
    expect(addTier).toBeDisabled();
  });
});

describe('preview', () => {
  it('shows what a customer would see for three homes, live as figures change', async () => {
    const { user } = await openSettings(fakeApi({ getSettings: vi.fn(() => ok(STORED)) }));
    const card = within(preview());
    const homes = card.getAllByRole('listitem');
    expect(homes).toHaveLength(3);
    const first = within(homes[0] ?? document.body);
    expect(first.getByText('ค่าไฟ 1,500 บาท/เดือน', { exact: false })).toBeInTheDocument();
    expect(first.getByText('(ประมาณ 344 หน่วย)')).toBeInTheDocument();
    expect(first.getByText('3 kW · 6 แผง')).toBeInTheDocument();
    expect(first.getByText('99,000–119,000 บาท')).toBeInTheDocument();
    expect(first.getByText('1,156–1,317 บาท/เดือน')).toBeInTheDocument();
    expect(first.getByText('6 ปี 4 เดือน – 8 ปี 7 เดือน')).toBeInTheDocument();
    const third = within(homes[2] ?? document.body);
    expect(third.getByText('5 kW · 9 แผง')).toBeInTheDocument();
    expect(third.getByText('(ประมาณ 1,257 หน่วย)')).toBeInTheDocument();

    // Only hybrid offers left: no on-grid size to suggest.
    for (const row of [3, 2, 1]) {
      await user.click(screen.getByRole('button', { name: `ลบ แพ็กเกจ ${String(row)}` }));
    }
    expect(card.getAllByText('ยังคำนวณไม่ได้ · ยังไม่มีแพ็กเกจ On-grid')).toHaveLength(3);

    await replace(user, 'ขนาดแผงต่อแผ่น (W)', '');
    expect(card.getByText('การผลิตไฟ: ใส่ตัวเลข')).toBeInTheDocument();
  });
});
