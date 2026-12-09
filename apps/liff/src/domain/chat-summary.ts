import { SURVEY_WINDOWS } from '@je-solar/domain/contract';
import { thaiDateLabel } from './dates.ts';
import {
  BATTERY_LABELS,
  DAYTIME_USE_LABELS,
  PHASE_LABELS,
  PLANNED_LOAD_LABELS,
  ROOF_LABELS,
  WINDOW_LABELS,
} from './labels.ts';
import { formatBaht, formatBahtRange, formatKw } from './money.ts';
import type { IntakeBody, EstimateResult } from './survey.ts';

/**
 * The text the customer sends into JE Solar's OA chat after submitting (ADR 0001 §9). In v1 there
 * are no staff pages, so this message is how JE's staff receive the survey: it carries everything
 * they need, in Thai. The customer sees the exact same text before they submit, so nothing goes
 * out that they did not read. It never carries a LINE id or any PEA number.
 */

/** LINE's limit for one text message (Messaging API, text message object). */
export const LINE_TEXT_LIMIT = 5000;

/** Shown in place of the reference code on the preview, before the API has issued one. */
export const REFERENCE_PLACEHOLDER = '(ได้รับหลังกดส่ง)';

const ELLIPSIS = '…';

export interface ChatSummaryInput {
  /** `null` on the preview before submitting. */
  readonly referenceCode: string | null;
  readonly body: IntakeBody;
  /** The estimate the customer was shown, if any. */
  readonly estimate: EstimateResult | null;
}

/** A Google Maps link staff can tap; coordinates already rounded to six decimals. */
export function mapLink(location: { readonly lat: number; readonly lng: number }): string {
  return `https://maps.google.com/?q=${location.lat.toFixed(6)},${location.lng.toFixed(6)}`;
}

function slotOrder(slot: { readonly date: string; readonly window: string }): string {
  const window = SURVEY_WINDOWS.findIndex((value) => value === slot.window);
  return `${slot.date}:${String(window)}`;
}

function slotLine(slot: { readonly date: string; readonly window: string }): string {
  return `- ${thaiDateLabel(slot.date)} ${labelOf(WINDOW_LABELS, slot.window)}`;
}

function labelOf<T extends string>(labels: Readonly<Record<T, string>>, value: string): string {
  return Object.hasOwn(labels, value) ? labels[value as T] : value;
}

/** Shortens to at most `max` UTF-16 units (LINE's count), never splitting a character. */
function cut(text: string, max: number): string {
  if (text.length <= max) return text;
  let out = '';
  for (const char of text) {
    if (out.length + char.length > max - ELLIPSIS.length) break;
    out += char;
  }
  return out === '' ? '' : `${out}${ELLIPSIS}`;
}

function usageLine(usage: IntakeBody['usage']): string {
  switch (usage.kind) {
    case 'bill_amount':
      return `ประมาณ ${formatBaht(usage.amountSatang)} บาท`;
    case 'bill_photo':
      return 'จะส่งรูปบิลค่าไฟในแชตนี้';
    case 'unsure':
      return 'ไม่แน่ใจ';
  }
}

function compose(input: ChatSummaryInput, addressNote: string | null, note: string | null): string {
  const { body, estimate } = input;
  const lines = [
    body.surveySlots.length === 0 ? 'ขอประเมินระบบโซล่าเซลล์' : 'ขอประเมินและนัดสำรวจหน้างานโซล่าเซลล์',
    `รหัสอ้างอิง: ${input.referenceCode ?? REFERENCE_PLACEHOLDER}`,
    '',
    `ตำแหน่งบ้าน: ${mapLink(body.location)}`,
  ];
  if (addressNote !== null) lines.push(`รายละเอียดที่อยู่: ${addressNote}`);
  lines.push(
    `หลังคา: ${labelOf(ROOF_LABELS, body.roofType)}`,
    `ระบบไฟ: ${labelOf(PHASE_LABELS, body.phase)}`,
    `ค่าไฟต่อเดือน: ${usageLine(body.usage)}`,
    `การใช้ไฟกลางวัน: ${labelOf(DAYTIME_USE_LABELS, body.daytimeUse)}`,
    `แผนเพิ่มอุปกรณ์: ${
      body.plannedLoads.length === 0
        ? 'ไม่มี'
        : body.plannedLoads.map((load) => labelOf(PLANNED_LOAD_LABELS, load)).join(', ')
    }`,
    `แบตเตอรี่: ${labelOf(BATTERY_LABELS, body.batteryInterest)}`,
    '',
  );
  if (body.surveySlots.length === 0) {
    lines.push('นัดสำรวจหน้างาน: ยังไม่นัด ขอผลประเมินในแชตก่อน');
  } else {
    lines.push(
      'วันที่สะดวกให้สำรวจ:',
      ...[...body.surveySlots]
        .sort((a, b) => slotOrder(a).localeCompare(slotOrder(b)))
        .map(slotLine),
    );
  }
  if (note !== null) lines.push('', `หมายเหตุ: ${note}`);
  if (estimate?.kind === 'estimate') {
    lines.push(
      '',
      `ราคาเบื้องต้นที่แสดง: ระบบ ${formatKw(estimate.watt)} (${String(estimate.panelCount)} แผง) ${formatBahtRange(estimate.priceSatang)}`,
    );
  }
  lines.push('', 'รอวิศวกรตอบกลับในแชตนี้');
  return lines.join('\n');
}

/**
 * Builds the message. If it would pass LINE's limit, the customer's note is shortened first and
 * then the address note, each ending with "…"; the facts staff need are never cut.
 */
export function buildChatSummary(input: ChatSummaryInput): string {
  let note = input.body.note;
  let addressNote = input.body.addressNote;
  let text = compose(input, addressNote, note);
  let over = text.length - LINE_TEXT_LIMIT;
  if (over > 0 && note !== null) {
    note = cut(note, note.length - over);
    text = compose(input, addressNote, note === '' ? null : note);
    over = text.length - LINE_TEXT_LIMIT;
  }
  if (over > 0 && addressNote !== null) {
    addressNote = cut(addressNote, addressNote.length - over);
    text = compose(input, addressNote === '' ? null : addressNote, note === '' ? null : note);
  }
  return text;
}
