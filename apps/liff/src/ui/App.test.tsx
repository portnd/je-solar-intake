import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { describe, expect, it, vi, type Mock } from 'vitest';
import { MESSAGES } from '../domain/draft.ts';
import type { ApiResult, SurveyApi } from '../infrastructure/api-client.ts';
import type { LocatePosition, PositionResult } from '../infrastructure/geolocation.ts';
import type { LiffPort } from '../infrastructure/liff-port.ts';
import type { IntakeCreated, SurveyConfig } from '../domain/survey.ts';
import { CONFIG, ESTIMATE } from '../test/fixtures.ts';
import { App } from './App.tsx';
import { STREETS } from './map/basemaps.ts';

// Leaflet needs a real layout; the map is tested on its own (map/MapPicker.test.tsx).
vi.mock('./map/MapPicker.tsx', () => ({
  MapPicker: ({ onMove }: { onMove: (center: { lat: number; lng: number }) => void }) => (
    <button
      type="button"
      onClick={() => {
        onMove({ lat: 18.33818849, lng: 99.5429385 });
      }}
    >
      ย้ายแผนที่
    </button>
  ),
}));

const CREATED: IntakeCreated = { referenceCode: 'JE-7K3QX', estimate: ESTIMATE };
const ok = <T,>(value: T): Promise<ApiResult<T>> => Promise.resolve({ ok: true, value });

/** Every method of a port as a typed mock. */
type Fake<T> = {
  [K in keyof T]: T[K] extends (...args: infer A) => infer R ? Mock<(...args: A) => R> : never;
};

function fakeApi(overrides: Partial<Fake<SurveyApi>> = {}): Fake<SurveyApi> {
  return {
    getConfig: vi.fn<SurveyApi['getConfig']>(() => ok(CONFIG)),
    estimate: vi.fn<SurveyApi['estimate']>(() => ok(ESTIMATE)),
    submitIntake: vi.fn<SurveyApi['submitIntake']>(() => ok(CREATED)),
    ...overrides,
  };
}

function fakeLiff(overrides: Partial<Fake<LiffPort>> = {}): Fake<LiffPort> {
  return {
    init: vi.fn<LiffPort['init']>(() => Promise.resolve()),
    isLoggedIn: vi.fn<LiffPort['isLoggedIn']>(() => true),
    isInClient: vi.fn<LiffPort['isInClient']>(() => true),
    login: vi.fn<LiffPort['login']>(),
    getIDToken: vi.fn<LiffPort['getIDToken']>(() => 'id-token'),
    sendText: vi.fn<LiffPort['sendText']>(() => Promise.resolve()),
    closeWindow: vi.fn<LiffPort['closeWindow']>(),
    ...overrides,
  };
}

function setup(
  options: {
    api?: ReturnType<typeof fakeApi>;
    liff?: ReturnType<typeof fakeLiff>;
    locate?: LocatePosition;
    copy?: ((text: string) => Promise<void>) | undefined;
  } = {},
) {
  const api = options.api ?? fakeApi();
  const liff = options.liff ?? fakeLiff();
  const reload = vi.fn<() => void>();
  const user = userEvent.setup();
  render(
    <App
      liff={liff}
      api={api}
      locate={options.locate ?? (() => Promise.resolve({ ok: false, reason: 'denied' }))}
      basemaps={[STREETS]}
      source={() => 'richmenu'}
      currentUrl={() => 'https://liff.example/?src=richmenu'}
      reload={reload}
      copy={'copy' in options ? options.copy : undefined}
    />,
  );
  return { api, liff, reload, user };
}

const click = async (user: UserEvent, name: string | RegExp): Promise<void> => {
  await user.click(screen.getByRole('button', { name }));
};

async function passConsent(user: UserEvent): Promise<void> {
  await screen.findByRole('heading', { name: 'ประเมินระบบโซล่าเซลล์ฟรี' });
  await user.click(screen.getByRole('checkbox'));
  await click(user, 'เริ่มเลย');
}

async function passLocation(user: UserEvent): Promise<void> {
  await user.click(await screen.findByRole('button', { name: 'ย้ายแผนที่' }));
  await click(user, 'ถัดไป');
}

async function passRoof(user: UserEvent): Promise<void> {
  await user.click(screen.getByRole('radio', { name: /เมทัลชีท/u }));
  await user.click(screen.getByRole('radio', { name: /ไฟ 1 เฟส/u }));
  await click(user, 'ถัดไป');
}

/** How the walk answers the bill: typed text, "not sure" (`null`) or a photo in the chat. */
const PHOTO = Symbol('photo');
type BillAnswer = string | null | typeof PHOTO;

async function passUsage(user: UserEvent, bill: BillAnswer = '2,500'): Promise<void> {
  if (bill === null) {
    await user.click(screen.getByRole('radio', { name: /^ไม่แน่ใจ/u }));
  } else if (bill === PHOTO) {
    await user.click(screen.getByRole('radio', { name: /ส่งรูปบิลค่าไฟในแชต/u }));
  } else {
    await user.click(screen.getByRole('radio', { name: /เลือกค่าไฟเฉลี่ยต่อเดือน/u }));
    await user.type(screen.getByRole('textbox', { name: 'หรือพิมพ์ค่าไฟตามบิล' }), bill);
  }
  await user.click(screen.getByRole('radio', { name: /บางส่วน/u }));
  await click(user, 'ถัดไป');
}

async function passHousehold(user: UserEvent): Promise<void> {
  await user.click(screen.getByRole('checkbox', { name: /รถยนต์ไฟฟ้า/u }));
  await user.click(screen.getByRole('radio', { name: /ไม่แน่ใจ/u }));
  await click(user, 'ถัดไป');
}

async function passSchedule(user: UserEvent): Promise<void> {
  await user.click(screen.getByRole('button', { name: /^เสาร์ 12 ธ.ค. 2569/u }));
  await click(user, 'ช่วงเช้า');
  await user.click(screen.getByRole('button', { name: /^จันทร์ 14 ธ.ค. 2569/u }));
  await click(user, 'ช่วงบ่าย');
  await click(user, 'ตรวจสอบข้อมูล');
}

async function walkToEstimate(user: UserEvent, bill: BillAnswer = '2,500'): Promise<void> {
  await passConsent(user);
  await passLocation(user);
  await passRoof(user);
  await passUsage(user, bill);
  await passHousehold(user);
}

async function walkToConfirm(user: UserEvent, bill: BillAnswer = '2,500'): Promise<void> {
  await walkToEstimate(user, bill);
  await click(user, 'นัดสำรวจหน้างาน');
  await passSchedule(user);
  await screen.findByRole('heading', { name: 'ตรวจสอบก่อนส่ง' });
}

const preview = (): string => screen.getByLabelText('ข้อความที่จะส่ง').textContent;

describe('the survey', () => {
  it('collects every answer, submits once and sends the summary into the chat', async () => {
    const { api, liff, user } = setup();
    await walkToEstimate(user);
    expect(await screen.findByText('5 kW')).toBeInTheDocument();
    expect(screen.getByText('120,000–140,000 บาท')).toBeInTheDocument();
    expect(screen.getByText('ราคาเบื้องต้น ยืนยันหลังสำรวจหน้างาน')).toBeInTheDocument();
    expect(api.estimate).toHaveBeenCalledWith({
      usage: { kind: 'bill_amount', amountSatang: 250_000 },
      daytimeUse: 'some',
      plannedLoads: ['ev'],
      batteryInterest: 'unsure',
    });
    await click(user, 'นัดสำรวจหน้างาน');
    await passSchedule(user);
    await screen.findByRole('heading', { name: 'ตรวจสอบก่อนส่ง' });
    expect(screen.getByText('ข้อความนี้จะถูกส่งในแชตถึง JE Solar')).toBeInTheDocument();
    const shown = preview();
    expect(shown).toContain('ราคาเบื้องต้นที่แสดง: ระบบ 5 kW');

    await click(user, 'ยืนยันและส่ง');
    expect(await screen.findByText('JE-7K3QX')).toBeInTheDocument();
    expect(api.submitIntake).toHaveBeenCalledTimes(1);
    expect(api.submitIntake).toHaveBeenCalledWith({
      consentVersion: CONFIG.consentVersion,
      location: { lat: 18.338188, lng: 99.542939 },
      addressNote: null,
      roofType: 'metal_sheet',
      daytimeUse: 'some',
      plannedLoads: ['ev'],
      batteryInterest: 'unsure',
      phase: 'single',
      usage: { kind: 'bill_amount', amountSatang: 250_000 },
      surveySlots: [
        { date: '2026-12-12', window: 'morning' },
        { date: '2026-12-14', window: 'afternoon' },
      ],
      note: null,
      source: 'richmenu',
    });
    expect(await screen.findByText('ส่งข้อมูลเข้าแชตแล้ว')).toBeInTheDocument();
    // What reached the chat is what the customer read, with the code filled in.
    const sent = liff.sendText.mock.calls[0]?.[0] ?? '';
    expect(sent).toBe(shown.replace('(ได้รับหลังกดส่ง)', 'JE-7K3QX'));
    await click(user, 'กลับไปที่แชต');
    expect(liff.closeWindow).toHaveBeenCalled();
  });

  it('sends a free estimate request with no visit, straight from the estimate', async () => {
    const { api, liff, user } = setup();
    await walkToEstimate(user);
    expect(await screen.findByText('5 kW')).toBeInTheDocument();
    await click(user, 'ส่งให้วิศวกรประเมินฟรี');
    await screen.findByRole('heading', { name: 'ตรวจสอบก่อนส่ง' });
    const shown = preview();
    expect(shown).toContain('ขอประเมินระบบโซล่าเซลล์');
    expect(shown).toContain('นัดสำรวจหน้างาน: ยังไม่นัด ขอผลประเมินในแชตก่อน');
    expect(shown).not.toContain('วันที่สะดวกให้สำรวจ');
    // Back from the confirm screen skips the schedule the customer never saw.
    await click(user, 'ย้อนกลับ');
    expect(screen.getByRole('heading', { name: 'ประเมินเบื้องต้น' })).toBeInTheDocument();
    await click(user, 'ส่งให้วิศวกรประเมินฟรี');
    await click(user, 'ยืนยันและส่ง');
    expect(await screen.findByText('JE-7K3QX')).toBeInTheDocument();
    expect(api.submitIntake).toHaveBeenCalledWith(expect.objectContaining({ surveySlots: [] }));
    expect(
      await screen.findByText('วิศวกรจะตรวจข้อมูลและส่งผลประเมินให้ในแชตนี้ ภายใน 1 วันทำการ'),
    ).toBeInTheDocument();
    expect(liff.sendText.mock.calls[0]?.[0]).toContain('ยังไม่นัด');
  });

  it('drops dates picked for a visit when the customer then asks for the estimate only', async () => {
    const { api, user } = setup();
    await walkToEstimate(user);
    await screen.findByText('5 kW');
    await click(user, 'นัดสำรวจหน้างาน');
    await passSchedule(user);
    await screen.findByRole('heading', { name: 'ตรวจสอบก่อนส่ง' });
    expect(preview()).toContain('วันที่สะดวกให้สำรวจ:');
    await click(user, 'ย้อนกลับ');
    await click(user, 'ย้อนกลับ');
    expect(screen.getByRole('heading', { name: 'ประเมินเบื้องต้น' })).toBeInTheDocument();
    await click(user, 'ส่งให้วิศวกรประเมินฟรี');
    await click(user, 'ยืนยันและส่ง');
    await screen.findByText('JE-7K3QX');
    expect(api.submitIntake).toHaveBeenCalledWith(expect.objectContaining({ surveySlots: [] }));
  });

  it('takes the bill from the slider, and the box follows it', async () => {
    const { api, user } = setup();
    await passConsent(user);
    await passLocation(user);
    await passRoof(user);
    await user.click(screen.getByRole('radio', { name: /เลือกค่าไฟเฉลี่ยต่อเดือน/u }));
    const slider = screen.getByRole('slider', { name: 'ค่าไฟเฉลี่ยต่อเดือน' });
    expect(slider).toHaveAttribute('aria-valuetext', 'ยังไม่ได้เลือก');
    expect(screen.getByText('เลื่อนแถบเพื่อเลือก')).toBeInTheDocument();
    fireEvent.change(slider, { target: { value: '3700' } });
    expect(screen.getByRole('textbox', { name: 'หรือพิมพ์ค่าไฟตามบิล' })).toHaveValue('3,700');
    expect(slider).toHaveAttribute('aria-valuetext', '3,700 บาทต่อเดือน');
    // A bill above the slider's range is typed; the slider rests at its end.
    await user.clear(screen.getByRole('textbox', { name: 'หรือพิมพ์ค่าไฟตามบิล' }));
    await user.type(screen.getByRole('textbox', { name: 'หรือพิมพ์ค่าไฟตามบิล' }), '45000');
    expect(slider).toHaveValue('20000');
    expect(slider).toHaveAttribute('aria-valuetext', '45,000 บาทต่อเดือน');
    await user.click(screen.getByRole('radio', { name: /บางส่วน/u }));
    await click(user, 'ถัดไป');
    await passHousehold(user);
    await waitFor(() => {
      expect(api.estimate).toHaveBeenCalledWith(
        expect.objectContaining({ usage: { kind: 'bill_amount', amountSatang: 4_500_000 } }),
      );
    });
  });

  it('lets the customer send the bill photo in the chat instead, and reminds them at the end', async () => {
    const { api, liff, user } = setup();
    await passConsent(user);
    await passLocation(user);
    await passRoof(user);
    await user.click(screen.getByRole('radio', { name: /ส่งรูปบิลค่าไฟในแชต/u }));
    expect(screen.getByText(/ไม่ถูกเก็บในระบบนี้/u)).toBeInTheDocument();
    expect(screen.queryByRole('slider')).toBeNull();
    await user.click(screen.getByRole('radio', { name: /บางส่วน/u }));
    await click(user, 'ถัดไป');
    await passHousehold(user);
    await click(user, 'นัดสำรวจหน้างาน');
    await passSchedule(user);
    await screen.findByRole('heading', { name: 'ตรวจสอบก่อนส่ง' });
    expect(preview()).toContain('ค่าไฟต่อเดือน: จะส่งรูปบิลค่าไฟในแชตนี้');
    expect(api.estimate).toHaveBeenCalledWith(
      expect.objectContaining({ usage: { kind: 'bill_photo' } }),
    );

    await click(user, 'ยืนยันและส่ง');
    expect(await screen.findByText('อย่าลืมส่งรูปบิลค่าไฟ')).toBeInTheDocument();
    expect(api.submitIntake).toHaveBeenCalledWith(
      expect.objectContaining({ usage: { kind: 'bill_photo' } }),
    );
    await click(user, 'ไปส่งรูปบิลในแชต');
    expect(liff.closeWindow).toHaveBeenCalled();
  });

  it('never sends twice, however often the button is tapped', async () => {
    let resolve: (value: ApiResult<IntakeCreated>) => void = () => undefined;
    const api = fakeApi({
      submitIntake: vi.fn<SurveyApi['submitIntake']>(
        () =>
          new Promise((done) => {
            resolve = done;
          }),
      ),
    });
    const { user } = setup({ api });
    await walkToConfirm(user);
    const button = screen.getByRole('button', { name: 'ยืนยันและส่ง' });
    await user.click(button);
    await user.click(button);
    expect(screen.getByRole('button', { name: /กำลังส่ง/u })).toBeDisabled();
    expect(screen.getByRole('button', { name: /ย้อนกลับ/u })).toBeDisabled();
    resolve({ ok: true, value: CREATED });
    expect(await screen.findByText('JE-7K3QX')).toBeInTheDocument();
    expect(api.submitIntake).toHaveBeenCalledTimes(1);
  });

  it('keeps the code on screen and offers to copy when outside LINE', async () => {
    const copy = vi.fn<(text: string) => Promise<void>>(() => Promise.resolve());
    const liff = fakeLiff({ isInClient: vi.fn<LiffPort['isInClient']>(() => false) });
    const { user } = setup({ liff, copy });
    await walkToConfirm(user);
    await click(user, 'ยืนยันและส่ง');
    expect(await screen.findByText('กรุณาบันทึกหน้าจอนี้ไว้')).toBeInTheDocument();
    expect(liff.sendText).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'กลับไปที่แชต' })).toBeNull();
    await click(user, 'คัดลอกข้อความ');
    expect(copy.mock.calls[0]?.[0]).toContain('JE-7K3QX');
    expect(await screen.findByRole('button', { name: 'คัดลอกแล้ว' })).toBeInTheDocument();
  });

  it('asks for a screenshot when sendMessages fails, and when copying fails too', async () => {
    const liff = fakeLiff({
      sendText: vi.fn<LiffPort['sendText']>(() => Promise.reject(new Error('scope'))),
    });
    const copy = vi.fn<(text: string) => Promise<void>>(() => Promise.reject(new Error('denied')));
    const { user } = setup({ liff, copy });
    await walkToConfirm(user);
    await click(user, 'ยืนยันและส่ง');
    expect(await screen.findByText('กรุณาบันทึกหน้าจอนี้ไว้')).toBeInTheDocument();
    expect(screen.getByText('JE-7K3QX')).toBeInTheDocument();
    await click(user, 'คัดลอกข้อความ');
    expect(await screen.findByText('คัดลอกไม่สำเร็จ กรุณาแคปหน้าจอแทน')).toBeInTheDocument();
  });

  it('sends a field the API rejects back to its step', async () => {
    const api = fakeApi({
      submitIntake: vi.fn<SurveyApi['submitIntake']>(() =>
        Promise.resolve({
          ok: false as const,
          error: { kind: 'validation' as const, field: 'surveySlots.0.date' },
        }),
      ),
    });
    const { user } = setup({ api });
    await walkToConfirm(user);
    await click(user, 'ยืนยันและส่ง');
    expect(await screen.findByRole('heading', { name: 'วันที่สะดวกให้เข้าสำรวจ' })).toBeInTheDocument();
    expect(screen.getByText(MESSAGES.surveySlotsInvalid)).toBeInTheDocument();
  });

  it.each([
    [{ kind: 'validation' as const, field: null }, 'ข้อมูลบางส่วนไม่ถูกต้อง'],
    [{ kind: 'validation' as const, field: 'source' }, 'ข้อมูลบางส่วนไม่ถูกต้อง'],
    [
      { kind: 'rate_limited' as const, retryAfterSeconds: 3600 },
      'กรุณารอ ประมาณ 1 ชั่วโมง แล้วลองอีกครั้ง',
    ],
    [{ kind: 'unavailable' as const }, 'เชื่อมต่อระบบไม่สำเร็จ'],
  ])(
    'shows a submit failure on the confirm screen and allows a retry (%#)',
    async (error, text) => {
      const api = fakeApi({
        submitIntake: vi.fn<SurveyApi['submitIntake']>(() =>
          Promise.resolve({ ok: false as const, error }),
        ),
      });
      const { user } = setup({ api });
      await walkToConfirm(user);
      await click(user, 'ยืนยันและส่ง');
      expect(await screen.findByText(text)).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /โทร/u })).toHaveAttribute('href', 'tel:0935982979');
      api.submitIntake.mockImplementation(() => ok(CREATED));
      await click(user, 'ยืนยันและส่ง');
      expect(await screen.findByText('JE-7K3QX')).toBeInTheDocument();
    },
  );

  it('sends the customer to LINE Login when the token has expired', async () => {
    const api = fakeApi({
      submitIntake: vi.fn<SurveyApi['submitIntake']>(() =>
        Promise.resolve({ ok: false as const, error: { kind: 'unauthenticated' as const } }),
      ),
    });
    const { liff, user } = setup({ api });
    await walkToConfirm(user);
    await click(user, 'ยืนยันและส่ง');
    expect(await screen.findByText('กำลังพาไปเข้าสู่ระบบ LINE…')).toBeInTheDocument();
    expect(liff.login).toHaveBeenCalledWith('https://liff.example/?src=richmenu');
  });

  it('lets the customer jump back from the confirm screen to change an answer', async () => {
    const { user } = setup();
    await walkToConfirm(user);
    await click(user, 'หลังคา');
    expect(screen.getByRole('heading', { name: 'หลังคาและระบบไฟ' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /เมทัลชีท/u })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: /กระเบื้อง/u }));
  });

  it('goes back to the consent screen if the API serves a newer notice than this build', async () => {
    const api = fakeApi({
      getConfig: vi.fn<SurveyApi['getConfig']>(() =>
        ok<SurveyConfig>({ ...CONFIG, consentVersion: '2099-01-01' }),
      ),
    });
    const { user } = setup({ api });
    await walkToEstimate(user);
    await click(user, 'นัดสำรวจหน้างาน');
    await passSchedule(user);
    expect(await screen.findByText(MESSAGES.consentOutdated)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'ประเมินระบบโซล่าเซลล์ฟรี' })).toBeInTheDocument();
  });
});

describe('the estimate step', () => {
  it('skips the call and promises a reply when JE has not set its figures', async () => {
    const api = fakeApi({
      getConfig: vi.fn<SurveyApi['getConfig']>(() =>
        ok<SurveyConfig>({ ...CONFIG, estimatorAvailable: false }),
      ),
    });
    const { user } = setup({ api });
    await walkToEstimate(user);
    expect(screen.getByText('วิศวกรจะประเมินและตอบกลับใน LINE')).toBeInTheDocument();
    expect(api.estimate).not.toHaveBeenCalled();
    await click(user, 'นัดสำรวจหน้างาน');
    await passSchedule(user);
    await screen.findByRole('heading', { name: 'ตรวจสอบก่อนส่ง' });
    expect(preview()).not.toContain('ราคาเบื้องต้น');
  });

  it.each([
    ['no_usage', 'เมื่อทราบค่าไฟของบ้าน'],
    ['no_offer', 'ระบบที่ออกแบบเฉพาะ'],
    ['something_new', 'วิศวกรจะคำนวณขนาดระบบและราคาที่เหมาะกับบ้านของคุณ'],
  ])('shows no number when the estimate is unavailable (%s)', async (reason, text) => {
    const api = fakeApi({
      estimate: vi.fn<SurveyApi['estimate']>(() => ok({ kind: 'unavailable' as const, reason })),
    });
    const { user } = setup({ api });
    await walkToEstimate(user, null);
    expect(await screen.findByText((content) => content.includes(text))).toBeInTheDocument();
    expect(screen.queryByText(/kW/u)).toBeNull();
  });

  it('offers a retry or a skip when the estimate fails', async () => {
    const api = fakeApi({
      estimate: vi.fn<SurveyApi['estimate']>(() =>
        Promise.resolve({ ok: false as const, error: { kind: 'unavailable' as const } }),
      ),
    });
    const { user } = setup({ api });
    await walkToEstimate(user);
    expect(await screen.findByText('เชื่อมต่อระบบไม่สำเร็จ')).toBeInTheDocument();
    api.estimate.mockImplementation(() => ok(ESTIMATE));
    await click(user, 'ลองอีกครั้ง');
    expect(await screen.findByText('5 kW')).toBeInTheDocument();
    expect(api.estimate).toHaveBeenCalledTimes(2);
  });

  it('does not call again when the customer comes back without changes, but does after a change', async () => {
    const { api, user } = setup();
    await walkToEstimate(user);
    await screen.findByText('5 kW');
    await click(user, /ย้อนกลับ/u);
    await click(user, 'ถัดไป');
    await screen.findByText('5 kW');
    expect(api.estimate).toHaveBeenCalledTimes(1);
    await click(user, /ย้อนกลับ/u);
    await user.click(screen.getByRole('radio', { name: /สนใจแบตเตอรี่/u }));
    await click(user, 'ถัดไป');
    await screen.findByText('5 kW');
    expect(api.estimate).toHaveBeenCalledTimes(2);
  });

  it('sends the customer to LINE Login on a 401', async () => {
    const api = fakeApi({
      estimate: vi.fn<SurveyApi['estimate']>(() =>
        Promise.resolve({ ok: false as const, error: { kind: 'unauthenticated' as const } }),
      ),
    });
    const { liff, user } = setup({ api });
    await walkToEstimate(user);
    await waitFor(() => {
      expect(liff.login).toHaveBeenCalledWith('https://liff.example/?src=richmenu');
    });
  });
});

describe('the steps', () => {
  it('blocks each step until it is answered, with messages at the fields', async () => {
    const { user } = setup();
    await screen.findByRole('heading', { name: 'ประเมินระบบโซล่าเซลล์ฟรี' });
    await click(user, 'เริ่มเลย');
    expect(screen.getByText(MESSAGES.consent)).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox'));
    expect(screen.queryByText(MESSAGES.consent)).toBeNull();
    await click(user, 'เริ่มเลย');
    await screen.findByRole('button', { name: 'ย้ายแผนที่' });
    await click(user, 'ถัดไป');
    expect(screen.getByText(MESSAGES.locationMissing)).toBeInTheDocument();
    await passLocation(user);
    await click(user, 'ถัดไป');
    expect(screen.getByText(MESSAGES.roofType)).toBeInTheDocument();
    expect(screen.getByText(MESSAGES.phase)).toBeInTheDocument();
    await passRoof(user);
    await user.click(screen.getByRole('radio', { name: /เลือกค่าไฟเฉลี่ยต่อเดือน/u }));
    await user.type(screen.getByRole('textbox', { name: 'หรือพิมพ์ค่าไฟตามบิล' }), '12.5');
    await click(user, 'ถัดไป');
    expect(screen.getByText(MESSAGES.billNotWhole)).toBeInTheDocument();
    expect(screen.getByText(MESSAGES.daytimeUse)).toBeInTheDocument();
    await user.clear(screen.getByRole('textbox', { name: 'หรือพิมพ์ค่าไฟตามบิล' }));
    await user.type(screen.getByRole('textbox', { name: 'หรือพิมพ์ค่าไฟตามบิล' }), '3000');
    await user.click(screen.getByRole('radio', { name: /เกือบตลอด/u }));
    await click(user, 'ถัดไป');
    await click(user, 'ถัดไป');
    expect(screen.getByText(MESSAGES.batteryInterest)).toBeInTheDocument();
    await passHousehold(user);
    await click(user, 'นัดสำรวจหน้างาน');
    await click(user, 'ตรวจสอบข้อมูล');
    expect(screen.getByText(MESSAGES.surveySlots)).toBeInTheDocument();
  });

  it('keeps answers when going back', async () => {
    const { user } = setup();
    await passConsent(user);
    await passLocation(user);
    await passRoof(user);
    await click(user, /ย้อนกลับ/u);
    expect(screen.getByRole('radio', { name: /ไฟ 1 เฟส/u })).toBeChecked();
    await click(user, /ย้อนกลับ/u);
    expect(screen.getByText('ปักหมุดแล้ว')).toBeInTheDocument();
    await click(user, /ย้อนกลับ/u);
    expect(screen.getByRole('checkbox')).toBeChecked();
  });

  it.each<[PositionResult, string]>([
    [{ ok: false, reason: 'denied' }, 'ไม่ได้รับอนุญาตให้ใช้ตำแหน่ง เลื่อนแผนที่ไปที่บ้านของคุณได้เลย'],
    [{ ok: false, reason: 'unavailable' }, 'หาตำแหน่งปัจจุบันไม่สำเร็จ เลื่อนแผนที่ไปที่บ้านของคุณได้เลย'],
    [{ ok: false, reason: 'unsupported' }, 'อุปกรณ์นี้ใช้ตำแหน่งปัจจุบันไม่ได้ เลื่อนแผนที่ไปที่บ้านของคุณได้เลย'],
    [{ ok: true, lat: 35.68, lng: 139.69 }, 'ตำแหน่งปัจจุบันอยู่นอกประเทศไทย กรุณาเลื่อนแผนที่ไปที่บ้านของคุณ'],
  ])('explains when "use my position" cannot place the pin (%#)', async (position, message) => {
    const { user } = setup({ locate: () => Promise.resolve(position) });
    await passConsent(user);
    await click(user, /ใช้ตำแหน่งปัจจุบัน/u);
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByText('ยังไม่ได้ปักหมุด')).toBeInTheDocument();
  });

  it('places the pin from the phone position, rounded to six decimals', async () => {
    const { api, user } = setup({
      locate: () => Promise.resolve({ ok: true, lat: 18.30000049, lng: 99.5 }),
    });
    await passConsent(user);
    await click(user, /ใช้ตำแหน่งปัจจุบัน/u);
    expect(await screen.findByText('ปักหมุดแล้ว')).toBeInTheDocument();
    await click(user, 'ถัดไป');
    await passRoof(user);
    await passUsage(user);
    await passHousehold(user);
    await click(user, 'นัดสำรวจหน้างาน');
    await passSchedule(user);
    await click(user, 'ยืนยันและส่ง');
    await screen.findByText('JE-7K3QX');
    expect(api.submitIntake.mock.calls[0]?.[0].location).toEqual({ lat: 18.3, lng: 99.5 });
  });

  it('limits survey slots to three and lets the customer remove one', async () => {
    const { user } = setup();
    await walkToEstimate(user);
    await click(user, 'นัดสำรวจหน้างาน');
    expect(screen.getByText('แตะเลือกวันด้านบนก่อน')).toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: /^พฤหัสบดี 10 ธ.ค. 2569|^พฤหัส 10 ธ.ค. 2569/u }),
    );
    await click(user, 'ช่วงเช้า');
    await click(user, 'ช่วงบ่าย');
    await user.click(screen.getByRole('button', { name: /^ศุกร์ 11 ธ.ค. 2569/u }));
    await click(user, 'ช่วงเช้า');
    expect(screen.getByText(/เลือกครบ 3 ช่วงแล้ว/u)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ช่วงบ่าย' })).toBeDisabled();
    expect(
      screen.getByRole('button', { name: /^ศุกร์ 11 ธ.ค. 2569 \(เลือกแล้ว 1 ช่วง\)/u }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^ลบ/u })).toHaveLength(3);
    await user.click(screen.getAllByRole('button', { name: /^ลบ/u })[0] ?? document.body);
    expect(screen.getByRole('button', { name: 'ช่วงบ่าย' })).toBeEnabled();
    await click(user, 'ช่วงเช้า');
    expect(screen.getAllByRole('button', { name: /^ลบ/u })).toHaveLength(1);
  });

  it('refuses a note that is too long', async () => {
    const { user } = setup();
    await walkToEstimate(user);
    await click(user, 'นัดสำรวจหน้างาน');
    await user.click(screen.getByRole('button', { name: /^เสาร์ 12 ธ.ค. 2569/u }));
    await click(user, 'ช่วงเช้า');
    await user.click(screen.getByRole('textbox', { name: /หมายเหตุถึงวิศวกร/u }));
    await user.paste('ก'.repeat(501));
    expect(screen.getByText('501/500')).toBeInTheDocument();
    await click(user, 'ตรวจสอบข้อมูล');
    expect(screen.getByText(MESSAGES.note)).toBeInTheDocument();
  });
});

describe('starting up', () => {
  it('shows a retry and the phone number when the config fails', async () => {
    const api = fakeApi({
      getConfig: vi.fn<SurveyApi['getConfig']>(() =>
        Promise.resolve({ ok: false as const, error: { kind: 'unavailable' as const } }),
      ),
    });
    const { user } = setup({ api });
    expect(await screen.findByRole('heading', { name: 'โหลดข้อมูลไม่สำเร็จ' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'โทร 093-598-2979' })).toHaveAttribute(
      'href',
      'tel:0935982979',
    );
    api.getConfig.mockImplementation(() => ok(CONFIG));
    await click(user, 'ลองอีกครั้ง');
    expect(
      await screen.findByRole('heading', { name: 'ประเมินระบบโซล่าเซลล์ฟรี' }),
    ).toBeInTheDocument();
  });

  it('shows a retry when LIFF cannot start', async () => {
    const liff = fakeLiff({
      init: vi.fn<LiffPort['init']>(() => Promise.reject(new Error('bad liff id'))),
    });
    const { reload, user } = setup({ liff });
    expect(await screen.findByRole('heading', { name: 'เปิดหน้านี้ไม่สำเร็จ' })).toBeInTheDocument();
    await click(user, 'ลองอีกครั้ง');
    expect(reload).toHaveBeenCalled();
  });

  it('logs in first outside LINE without a session', async () => {
    const liff = fakeLiff({
      isLoggedIn: vi.fn<LiffPort['isLoggedIn']>(() => false),
      isInClient: vi.fn<LiffPort['isInClient']>(() => false),
    });
    setup({ liff });
    expect(await screen.findByText('กำลังพาไปเข้าสู่ระบบ LINE…')).toBeInTheDocument();
    expect(liff.login).toHaveBeenCalledWith('https://liff.example/?src=richmenu');
  });

  it('shows the loading screen until LIFF and the config are ready', async () => {
    const liff = fakeLiff({
      init: vi.fn<LiffPort['init']>(() => new Promise<void>(() => undefined)),
    });
    setup({ liff });
    expect(await screen.findByText('กำลังโหลด…')).toBeInTheDocument();
  });
});
