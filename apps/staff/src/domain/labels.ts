import type {
  BatteryInterest,
  DaytimeUse,
  ElectricalPhase,
  IntakeStatus,
  PlannedLoad,
  RoofType,
  StaffRole,
  SystemType,
} from '@je-solar/domain/contract';

/** The Thai words staff read for each closed-list value. One table, so no two screens disagree. */

export const STATUS_LABELS: Readonly<Record<IntakeStatus, string>> = {
  new: 'ใหม่',
  contacted: 'ติดต่อแล้ว',
  survey_scheduled: 'นัดสำรวจแล้ว',
  surveyed: 'สำรวจแล้ว',
  quoted: 'เสนอราคาแล้ว',
  won: 'ปิดการขายได้',
  lost: 'ไม่สำเร็จ',
  withdrawn: 'ลูกค้ายกเลิก',
};

export const ROLE_LABELS: Readonly<Record<StaffRole, string>> = {
  viewer: 'ดูอย่างเดียว',
  manager: 'ผู้ดูแล',
};

export const ROOF_LABELS: Readonly<Record<RoofType, string>> = {
  tile: 'กระเบื้อง',
  metal_sheet: 'เมทัลชีท',
  concrete_deck: 'ดาดฟ้าคอนกรีต',
  unsure: 'ไม่แน่ใจ',
};

export const PHASE_LABELS: Readonly<Record<ElectricalPhase, string>> = {
  single: '1 เฟส',
  three: '3 เฟส',
  unsure: 'ไม่แน่ใจ',
};

export const DAYTIME_USE_LABELS: Readonly<Record<DaytimeUse, string>> = {
  most: 'ใช้ไฟกลางวันมาก',
  some: 'ปานกลาง',
  little: 'น้อย',
};

export const PLANNED_LOAD_LABELS: Readonly<Record<PlannedLoad, string>> = {
  ev: 'รถยนต์ไฟฟ้า',
  air_conditioner: 'แอร์เพิ่ม',
};

export const BATTERY_LABELS: Readonly<Record<BatteryInterest, string>> = {
  yes: 'สนใจ',
  no: 'ไม่สนใจ',
  unsure: 'ยังไม่แน่ใจ',
};

export const SYSTEM_LABELS: Readonly<Record<SystemType, string>> = {
  on_grid: 'ออนกริด',
  hybrid: 'ไฮบริด',
};
