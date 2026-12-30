import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
    sendPhotoCard: vi.fn<LiffPort['sendPhotoCard']>(() => Promise.resolve()),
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

/** How the walk answers the bill: typed text, "not sure" (`null`) or a photo in the chat. */
const PHOTO = Symbol('photo');
type BillAnswer = string | null | typeof PHOTO;

async function passHome(user: UserEvent, bill: BillAnswer = '2,500'): Promise<void> {
  await user.click(screen.getByRole('radio', { name: /เมทัลชีท/u }));
  if (bill === null) {
    await click(user, 'ไม่แน่ใจค่าไฟ');
  } else if (bill === PHOTO) {
    await click(user, 'ส่งรูปบิลแทน');
  } else {
    const box = screen.getByRole('textbox', { name: 'หรือพิมพ์ยอดตามบิล' });
    await user.clear(box);
    await user.type(box, bill);
  }
  await user.click(screen.getByRole('radio', { name: /บางส่วน/u }));
  await click(user, 'ดูผลประเมิน');
}

async function walkToEstimate(user: UserEvent, bill: BillAnswer = '2,500'): Promise<void> {
  await passConsent(user);
  await passLocation(user);
  await passHome(user, bill);
}

/** The last screen, once the estimate has settled and sending is allowed. */
async function walkToSend(user: UserEvent, bill: BillAnswer = '2,500'): Promise<void> {
  await walkToEstimate(user, bill);
  await waitFor(() => {
    expect(screen.getByRole('button', { name: 'ส่งให้วิศวกร' })).toBeEnabled();
  });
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
      plannedLoads: [],
      batteryInterest: 'unsure',
    });
    // A visit is arranged later in the chat, so the app offers no booking.
    expect(screen.queryByRole('button', { name: /นัดสำรวจ/u })).toBeNull();
    expect(
      screen.getByText('เมื่อกดส่ง ข้อความสรุปและการ์ดสำหรับถ่ายรูปจะเข้าแชต JE Solar จากบัญชี LINE ของคุณ'),
    ).toBeInTheDocument();
    const shown = preview();
    expect(shown).toContain('ขอประเมินระบบโซล่าเซลล์');
    expect(shown).toContain('ราคาเบื้องต้นที่แสดง: ระบบ 5 kW');
    expect(shown).not.toContain('นัดสำรวจ');

    await click(user, 'ส่งให้วิศวกร');
    expect(await screen.findByText('JE-7K3QX')).toBeInTheDocument();
    expect(api.submitIntake).toHaveBeenCalledTimes(1);
    expect(api.submitIntake).toHaveBeenCalledWith({
      consentVersion: CONFIG.consentVersion,
      location: { lat: 18.338188, lng: 99.542939 },
      addressNote: null,
      roofType: 'metal_sheet',
      daytimeUse: 'some',
      plannedLoads: [],
      batteryInterest: 'unsure',
      phase: 'unsure',
      usage: { kind: 'bill_amount', amountSatang: 250_000 },
      surveySlots: [],
      note: null,
      source: 'richmenu',
    });
    expect(await screen.findByText('ส่งข้อมูลเข้าแชตแล้ว')).toBeInTheDocument();
    expect(screen.getByText('วิศวกรจะส่งผลประเมินมาในแชตนี้ ภายใน 1 วันทำการ')).toBeInTheDocument();
    // What reached the chat is what the customer read, with the code filled in.
    const sent = liff.sendText.mock.calls[0]?.[0] ?? '';
    expect(sent).toBe(shown.replace('(ได้รับหลังกดส่ง)', 'JE-7K3QX'));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'ไปส่งรูปในแชต' })).toBeEnabled();
    });
    await click(user, 'ไปส่งรูปในแชต');
    expect(liff.closeWindow).toHaveBeenCalled();
  });

  it('carries a note to the engineer from the estimate step into the chat', async () => {
    const { api, user } = setup();
    await walkToEstimate(user);
    await screen.findByText('5 kW');
    await user.type(screen.getByRole('textbox', { name: /ฝากถึงวิศวกร/u }), 'สะดวกคุยช่วงเย็น');
    expect(preview()).toContain('หมายเหตุ: สะดวกคุยช่วงเย็น');
    await click(user, 'ส่งให้วิศวกร');
    await screen.findByText('JE-7K3QX');
    expect(api.submitIntake).toHaveBeenCalledWith(
      expect.objectContaining({ note: 'สะดวกคุยช่วงเย็น', surveySlots: [] }),
    );
  });

  it('takes the bill from a range, then the slider within it, and the box follows', async () => {
    const { api, user } = setup();
    await passConsent(user);
    await passLocation(user);
    await user.click(screen.getByRole('radio', { name: /เมทัลชีท/u }));
    const ranges = within(screen.getByRole('group', { name: /ค่าไฟเฉลี่ยต่อเดือน/u }));
    const box = screen.getByRole('textbox', { name: 'หรือพิมพ์ยอดตามบิล' });
    expect(ranges.queryByRole('button', { pressed: true })).toBeNull();
    expect(screen.queryByRole('slider')).toBeNull();

    // The range's middle is already an answer.
    await user.click(ranges.getByRole('button', { name: '1,500–3,000' }));
    expect(box).toHaveValue('2,250');
    const slider = screen.getByRole('slider', { name: 'เลื่อนเพื่อปรับยอด' });
    expect(slider).toHaveAttribute('aria-valuetext', '2,250 บาทต่อเดือน');

    // The shared end stays in the range the customer is sliding in.
    fireEvent.change(slider, { target: { value: '1500' } });
    expect(box).toHaveValue('1,500');
    expect(ranges.getByRole('button', { pressed: true })).toHaveTextContent('1,500–3,000');

    // Tapping the marked range again keeps the adjusted amount.
    await user.click(ranges.getByRole('button', { name: '1,500–3,000' }));
    expect(box).toHaveValue('1,500');

    // A typed amount moves the picker, even past its last stop.
    await user.clear(box);
    expect(screen.queryByRole('slider')).toBeNull();
    await user.type(box, '65000');
    expect(ranges.getByRole('button', { pressed: true })).toHaveTextContent('20,000 ขึ้นไป');
    expect(screen.getByRole('slider')).toHaveValue('50000');
    await user.click(screen.getByRole('radio', { name: /บางส่วน/u }));
    await click(user, 'ดูผลประเมิน');
    await waitFor(() => {
      expect(api.estimate).toHaveBeenCalledWith(
        expect.objectContaining({ usage: { kind: 'bill_amount', amountSatang: 6_500_000 } }),
      );
    });
  });

  it('lets the customer send the bill photo in the chat instead, and shows it among the photos', async () => {
    const { api, liff, user } = setup();
    await passConsent(user);
    await passLocation(user);
    await click(user, 'ส่งรูปบิลแทน');
    expect(screen.getByText(/ไม่ถูกเก็บในระบบนี้/u)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '1,500–3,000' })).toBeNull();
    // Changing their mind brings the amounts back.
    await click(user, 'เลือกค่าไฟเอง');
    expect(screen.getByRole('button', { name: '1,500–3,000' })).toBeInTheDocument();
    await passHome(user, PHOTO);
    expect(preview()).toContain('ค่าไฟต่อเดือน: จะส่งรูปบิลค่าไฟในแชตนี้');
    expect(api.estimate).toHaveBeenCalledWith(
      expect.objectContaining({ usage: { kind: 'bill_photo' } }),
    );

    await click(user, 'ส่งให้วิศวกร');
    expect(await screen.findByText('บิลค่าไฟเดือนล่าสุด')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'รบกวนขอรูปบิลและตู้ไฟเพิ่มเติม' })).toBeInTheDocument();
    expect(api.submitIntake).toHaveBeenCalledWith(
      expect.objectContaining({ usage: { kind: 'bill_photo' } }),
    );
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'ไปส่งรูปในแชต' })).toBeEnabled();
    });
    await click(user, 'ไปส่งรูปในแชต');
    expect(liff.closeWindow).toHaveBeenCalled();
  });

  it('shows which photos of the board help, as an option, with the safety line', async () => {
    const { liff, user } = setup();
    await walkToSend(user);
    await click(user, 'ส่งให้วิศวกร');
    expect(await screen.findByText('ตู้ไฟระยะใกล้')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'รบกวนขอรูปตู้ไฟเพิ่มเติม' })).toBeInTheDocument();
    expect(screen.getByText('ตู้ไฟระยะไกล ให้เห็นบริเวณรอบตู้')).toBeInTheDocument();
    expect(screen.getByText(/กรุณาอย่าไขหรือถอดฝาตู้ไฟ/u)).toBeInTheDocument();
    expect(await screen.findByText(/กลับมากดที่การ์ดภายหลังได้/u)).toBeInTheDocument();
    expect(screen.getByText(/แล้วกด “ถ่ายรูปตู้ไฟ” ที่การ์ดล่าสุด/u)).toBeInTheDocument();
    const card = liff.sendPhotoCard.mock.calls[0]?.[0];
    expect(card?.buttons.map(({ label }) => label)).toEqual(['ถ่ายรูปตู้ไฟ', 'เลือกจากอัลบั้ม']);
    // The bill was given as an amount, so it is not asked for again.
    expect(screen.queryByText('บิลค่าไฟเดือนล่าสุด')).toBeNull();
  });

  it('explains the camera icon when the card is refused; the summary still counts as sent', async () => {
    const liff = fakeLiff({
      sendPhotoCard: vi.fn<LiffPort['sendPhotoCard']>(() => Promise.reject(new Error('flex'))),
    });
    const { user } = setup({ liff });
    await walkToSend(user);
    await click(user, 'ส่งให้วิศวกร');
    expect(await screen.findByText('ส่งข้อมูลเข้าแชตแล้ว')).toBeInTheDocument();
    expect(screen.getByText(/แล้วกดไอคอนกล้องเพื่อส่งรูป/u)).toBeInTheDocument();
    expect(screen.getByText(/ส่งในแชตนี้ภายหลังได้/u)).toBeInTheDocument();
  });

  it('holds the way back to the chat until the card is posted', async () => {
    let posted: () => void = () => undefined;
    const liff = fakeLiff({
      sendPhotoCard: vi.fn<LiffPort['sendPhotoCard']>(
        () =>
          new Promise((done) => {
            posted = done;
          }),
      ),
    });
    const { user } = setup({ liff });
    await walkToSend(user);
    await click(user, 'ส่งให้วิศวกร');
    const back = await screen.findByRole('button', { name: 'ไปส่งรูปในแชต' });
    expect(back).toBeDisabled();
    posted();
    await waitFor(() => {
      expect(back).toBeEnabled();
    });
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
    await walkToSend(user);
    const button = screen.getByRole('button', { name: 'ส่งให้วิศวกร' });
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
    await walkToSend(user);
    await click(user, 'ส่งให้วิศวกร');
    expect(await screen.findByText('กรุณาบันทึกหน้าจอนี้ไว้')).toBeInTheDocument();
    expect(liff.sendText).not.toHaveBeenCalled();
    expect(liff.sendPhotoCard).not.toHaveBeenCalled();
    expect(screen.getByText(/ได้ทั้งตอนนี้และภายหลัง/u)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'ไปส่งรูปในแชต' })).toBeNull();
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
    await walkToSend(user);
    await click(user, 'ส่งให้วิศวกร');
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
          error: { kind: 'validation' as const, field: 'usage.amountSatang' },
        }),
      ),
    });
    const { user } = setup({ api });
    await walkToSend(user);
    await click(user, 'ส่งให้วิศวกร');
    expect(await screen.findByRole('heading', { name: 'บ้านและค่าไฟ' })).toBeInTheDocument();
    expect(screen.getByText(MESSAGES.billRange)).toBeInTheDocument();
  });

  it.each([
    [{ kind: 'validation' as const, field: null }, 'ข้อมูลบางส่วนไม่ถูกต้อง'],
    [{ kind: 'validation' as const, field: 'source' }, 'ข้อมูลบางส่วนไม่ถูกต้อง'],
    [
      { kind: 'rate_limited' as const, retryAfterSeconds: 3600 },
      'กรุณารอ ประมาณ 1 ชั่วโมง แล้วลองอีกครั้ง',
    ],
    [{ kind: 'unavailable' as const }, 'เชื่อมต่อระบบไม่สำเร็จ'],
  ])('shows a submit failure on the last screen and allows a retry (%#)', async (error, text) => {
    const api = fakeApi({
      submitIntake: vi.fn<SurveyApi['submitIntake']>(() =>
        Promise.resolve({ ok: false as const, error }),
      ),
    });
    const { user } = setup({ api });
    await walkToSend(user);
    await click(user, 'ส่งให้วิศวกร');
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /โทร/u })).toHaveAttribute('href', 'tel:0935982979');
    api.submitIntake.mockImplementation(() => ok(CREATED));
    await click(user, 'ส่งให้วิศวกร');
    expect(await screen.findByText('JE-7K3QX')).toBeInTheDocument();
  });

  it('sends the customer to LINE Login when the token has expired', async () => {
    const api = fakeApi({
      submitIntake: vi.fn<SurveyApi['submitIntake']>(() =>
        Promise.resolve({ ok: false as const, error: { kind: 'unauthenticated' as const } }),
      ),
    });
    const { liff, user } = setup({ api });
    await walkToSend(user);
    await click(user, 'ส่งให้วิศวกร');
    expect(await screen.findByText('กำลังพาไปเข้าสู่ระบบ LINE…')).toBeInTheDocument();
    expect(liff.login).toHaveBeenCalledWith('https://liff.example/?src=richmenu');
  });

  it('goes back to the consent screen if the API serves a newer notice than this build', async () => {
    const api = fakeApi({
      getConfig: vi.fn<SurveyApi['getConfig']>(() =>
        ok<SurveyConfig>({ ...CONFIG, consentVersion: '2099-01-01' }),
      ),
    });
    const { user } = setup({ api });
    await walkToSend(user);
    await click(user, 'ส่งให้วิศวกร');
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
    await click(user, 'ดูผลประเมิน');
    await screen.findByText('5 kW');
    expect(api.estimate).toHaveBeenCalledTimes(1);
    await click(user, /ย้อนกลับ/u);
    await user.click(screen.getByRole('radio', { name: /เกือบตลอด/u }));
    await click(user, 'ดูผลประเมิน');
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
    await click(user, 'ดูผลประเมิน');
    expect(screen.getByText(MESSAGES.roofType)).toBeInTheDocument();
    expect(screen.getByText(MESSAGES.billEmpty)).toBeInTheDocument();
    expect(screen.getByText(MESSAGES.daytimeUse)).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: 'หรือพิมพ์ยอดตามบิล' }), '12.5');
    await click(user, 'ดูผลประเมิน');
    expect(screen.getByText(MESSAGES.billNotWhole)).toBeInTheDocument();
    await passHome(user, '3000');
    expect(screen.getByRole('heading', { name: 'ประเมินเบื้องต้น' })).toBeInTheDocument();
  });

  it('counts three steps after the consent screen', async () => {
    const { user } = setup();
    await passConsent(user);
    expect(screen.getByText('ขั้นตอน 1 จาก 3')).toBeInTheDocument();
    await passLocation(user);
    await passHome(user);
    expect(screen.getByText('ขั้นตอน 3 จาก 3')).toBeInTheDocument();
  });

  it('keeps answers when going back', async () => {
    const { user } = setup();
    await passConsent(user);
    await passLocation(user);
    await passHome(user);
    await click(user, /ย้อนกลับ/u);
    expect(screen.getByRole('radio', { name: /เมทัลชีท/u })).toBeChecked();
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
    await passHome(user);
    await screen.findByText('5 kW');
    await click(user, 'ส่งให้วิศวกร');
    await screen.findByText('JE-7K3QX');
    expect(api.submitIntake.mock.calls[0]?.[0].location).toEqual({ lat: 18.3, lng: 99.5 });
  });

  it('refuses a note that is too long', async () => {
    const { user } = setup();
    await walkToEstimate(user);
    await screen.findByText('5 kW');
    await user.click(screen.getByRole('textbox', { name: /ฝากถึงวิศวกร/u }));
    await user.paste('ก'.repeat(501));
    expect(screen.getByText('501/500')).toBeInTheDocument();
    await click(user, 'ส่งให้วิศวกร');
    expect(screen.getByText(MESSAGES.note)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'ประเมินเบื้องต้น' })).toBeInTheDocument();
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
