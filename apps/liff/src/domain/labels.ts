import type {
  BatteryInterest,
  DaytimeUse,
  ElectricalPhase,
  PlannedLoad,
  RoofType,
} from '@je-solar/domain/contract';

/**
 * The Thai words customers and JE's staff read for each closed-list value. One table, so the
 * screen, the summary and the chat message never disagree.
 */

export const ROOF_LABELS: Readonly<Record<RoofType, string>> = {
  tile: 'กระเบื้อง',
  metal_sheet: 'เมทัลชีท',
  concrete_deck: 'ดาดฟ้าคอนกรีต',
  unsure: 'ไม่แน่ใจ',
};

export const ROOF_HINTS: Readonly<Record<RoofType, string>> = {
  tile: 'ซีเมนต์หรือดินเผา',
  metal_sheet: 'แผ่นเหล็กลอนยาว',
  concrete_deck: 'หลังคาเรียบ',
  unsure: 'วิศวกรจะตรวจสอบให้',
};

export const PHASE_LABELS: Readonly<Record<ElectricalPhase, string>> = {
  single: 'ไฟ 1 เฟส',
  three: 'ไฟ 3 เฟส',
  unsure: 'ไม่แน่ใจ',
};

export const DAYTIME_USE_LABELS: Readonly<Record<DaytimeUse, string>> = {
  most: 'กลางวันมีคนอยู่บ้านเกือบตลอด',
  some: 'กลางวันมีคนอยู่บ้านบางส่วน',
  little: 'กลางวันมีคนอยู่บ้านน้อย',
};

export const PLANNED_LOAD_LABELS: Readonly<Record<PlannedLoad, string>> = {
  ev: 'รถยนต์ไฟฟ้า EV',
  air_conditioner: 'แอร์เพิ่ม',
};

export const BATTERY_LABELS: Readonly<Record<BatteryInterest, string>> = {
  yes: 'สนใจแบตเตอรี่',
  no: 'ไม่สนใจ',
  unsure: 'ไม่แน่ใจ',
};

/** Photos the customer may send in the chat; the server stores none (ADR 0001 §6). */
export const PHOTOS = ['bill', 'board_close', 'board_wide'] as const;
export type Photo = (typeof PHOTOS)[number];

export const PHOTO_LABELS: Readonly<Record<Photo, string>> = {
  bill: 'บิลค่าไฟเดือนล่าสุด',
  board_close: 'ตู้ไฟระยะใกล้',
  board_wide: 'ตู้ไฟระยะไกล ให้เห็นบริเวณรอบตู้',
};
