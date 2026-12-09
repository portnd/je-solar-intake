/**
 * The notices a customer agrees to in the LIFF app (ADR 0001 §10). The version is stored with
 * every intake, so changing a word means a new version and a new review. The brand's name and
 * contact come from the channel at display time; the text never names a brand.
 *
 * A version is the date, with `.2`, `.3`… for a second change on the same day.
 *
 * 2026-12-09.2: the founder removed the "not sold, deleted within 12 months" line, which read as
 * alarming to customers. The retention period is no longer on this screen (ADR 0001 §10).
 *
 * TO VERIFY (owner: founder, before go-live): the wording.
 */
export const CONSENT_VERSION = '2026-12-09.2';

export const INTAKE_CONSENT_TH = [
  'เราจะเก็บตำแหน่งบ้าน ข้อมูลหลังคา การใช้ไฟฟ้า และคำตอบของคุณ เพื่อให้วิศวกรประเมินระบบโซล่าเซลล์และติดต่อกลับทาง LINE เท่านั้น',
  'คุณขอดู แก้ไข หรือลบข้อมูลได้ทุกเมื่อ โดยพิมพ์แจ้งในแชตนี้',
] as const;

export const PEA_LOOKUP_CONSENT_TH =
  'อนุญาตให้ใช้หมายเลขผู้ใช้ไฟฟ้า (CA) และรหัสเครื่องวัด (PEA No) ดึงประวัติการใช้ไฟฟ้าย้อนหลังจากเว็บไซต์ของการไฟฟ้าส่วนภูมิภาค (กฟภ.) เพื่อใช้ประเมินระบบนี้';
