import { describe, expect, it } from 'vitest';
import { BODY, ESTIMATE } from '../test/fixtures.ts';
import {
  LINE_TEXT_LIMIT,
  REFERENCE_PLACEHOLDER,
  buildChatSummary,
  mapLink,
} from './chat-summary.ts';
import type { IntakeBody } from './survey.ts';

const body = (patch: Partial<IntakeBody>): IntakeBody => ({ ...BODY, ...patch });

describe('buildChatSummary', () => {
  it('gives staff everything they need, in Thai', () => {
    const text = buildChatSummary({
      referenceCode: 'JE-7K3QX',
      body: { ...BODY, note: 'โทรก่อน' },
      estimate: ESTIMATE,
    });
    expect(text).toBe(
      [
        'ขอประเมินระบบโซล่าเซลล์',
        'รหัสอ้างอิง: JE-7K3QX',
        '',
        'ตำแหน่งบ้าน: https://maps.google.com/?q=18.338188,99.542938',
        'รายละเอียดที่อยู่: บ้านหลังที่ 2 ซอยวัด',
        'หลังคา: เมทัลชีท',
        'ระบบไฟ: รอดูจากรูปตู้ไฟ',
        'ค่าไฟต่อเดือน: ประมาณ 2,500 บาท',
        'การใช้ไฟกลางวัน: กลางวันมีคนอยู่บ้านบางส่วน',
        'แผนเพิ่มอุปกรณ์: รถยนต์ไฟฟ้า EV',
        'แบตเตอรี่: ยังไม่ได้เลือก',
        '',
        'หมายเหตุ: โทรก่อน',
        '',
        'ราคาเบื้องต้นที่แสดง: ระบบ 5 kW (9 แผง) 120,000–140,000 บาท',
        '',
        'รูปที่ช่วยให้ประเมินแม่นขึ้น (ส่งในแชตนี้ ถ้าสะดวก)',
        '- ตู้ไฟ ถ่ายใกล้ ๆ',
        '- ตู้ไฟ ถอยออกมาให้เห็นผนังรอบ ๆ',
        '',
        'รอวิศวกรตอบกลับในแชตนี้',
      ].join('\n'),
    );
  });

  it('names the phase and the battery when they are known', () => {
    const text = buildChatSummary({
      referenceCode: 'JE-7K3QX',
      body: body({ phase: 'three', batteryInterest: 'yes' }),
      estimate: null,
    });
    expect(text).toContain('ระบบไฟ: ไฟ 3 เฟส');
    expect(text).toContain('แบตเตอรี่: สนใจแบตเตอรี่');
  });

  it('shows a placeholder for the code on the preview', () => {
    const text = buildChatSummary({ referenceCode: null, body: BODY, estimate: null });
    expect(text).toContain(`รหัสอ้างอิง: ${REFERENCE_PLACEHOLDER}`);
  });

  it('leaves out optional lines and the price when no estimate was shown', () => {
    const text = buildChatSummary({
      referenceCode: 'JE-7K3QX',
      body: body({ addressNote: null, note: null, plannedLoads: [], usage: { kind: 'unsure' } }),
      estimate: { kind: 'unavailable', reason: 'not_configured' },
    });
    expect(text).not.toContain('รายละเอียดที่อยู่');
    expect(text).not.toContain('หมายเหตุ');
    expect(text).not.toContain('ราคาเบื้องต้น');
    expect(text).toContain('ค่าไฟต่อเดือน: ไม่แน่ใจ');
    const photo = buildChatSummary({
      referenceCode: 'JE-7K3QX',
      body: body({ usage: { kind: 'bill_photo' } }),
      estimate: { kind: 'unavailable', reason: 'no_usage' },
    });
    expect(photo).toContain('ค่าไฟต่อเดือน: จะส่งรูปบิลค่าไฟในแชตนี้');
    expect(photo).toContain('- บิลค่าไฟเดือนล่าสุด');
    expect(text).not.toContain('- บิลค่าไฟเดือนล่าสุด');
    // No visit is booked from the app, so the message never talks about one.
    expect(text).not.toContain('นัดสำรวจ');
    expect(text).toContain('แผนเพิ่มอุปกรณ์: ไม่มี');
  });

  it('lists planned loads in the order the customer picked them', () => {
    const text = buildChatSummary({
      referenceCode: 'JE-7K3QX',
      body: body({ plannedLoads: ['ev', 'air_conditioner'] }),
      estimate: null,
    });
    expect(text).toContain('แผนเพิ่มอุปกรณ์: รถยนต์ไฟฟ้า EV, แอร์เพิ่ม');
  });

  it('never carries a LINE id, a CA number or other personal data', () => {
    const text = buildChatSummary({ referenceCode: 'JE-7K3QX', body: BODY, estimate: ESTIMATE });
    expect(text).not.toMatch(/U[0-9a-f]{32}/u);
    expect(text).not.toContain('richmenu');
  });

  it('shortens the note, then the address note, to fit LINE’s limit', () => {
    const longNote = 'ห'.repeat(6000);
    const text = buildChatSummary({
      referenceCode: 'JE-7K3QX',
      body: body({ note: longNote }),
      estimate: ESTIMATE,
    });
    expect(text.length).toBe(LINE_TEXT_LIMIT);
    expect(text).toContain('…');
    expect(text).toContain('รอวิศวกรตอบกลับในแชตนี้');

    const both = buildChatSummary({
      referenceCode: 'JE-7K3QX',
      body: body({ note: 'น'.repeat(3000), addressNote: 'ท'.repeat(7000) }),
      estimate: null,
    });
    expect(both.length).toBeLessThanOrEqual(LINE_TEXT_LIMIT);
    expect(both).not.toContain('หมายเหตุ:');
    expect(both).toContain('รายละเอียดที่อยู่: ท');
  });

  it('does not split a character pair when shortening', () => {
    const text = buildChatSummary({
      referenceCode: 'JE-7K3QX',
      body: body({ note: '😀'.repeat(3000) }),
      estimate: null,
    });
    expect(text.length).toBeLessThanOrEqual(LINE_TEXT_LIMIT);
    expect(text).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/u);
  });

  it('keeps unknown values as they are rather than dropping them', () => {
    const text = buildChatSummary({
      referenceCode: 'JE-7K3QX',
      body: body({ roofType: 'thatch' }),
      estimate: null,
    });
    expect(text).toContain('หลังคา: thatch');
  });
});

describe('mapLink', () => {
  it('links to the pin with six decimals', () => {
    expect(mapLink({ lat: 18.3, lng: 99.5 })).toBe(
      'https://maps.google.com/?q=18.300000,99.500000',
    );
  });
});
