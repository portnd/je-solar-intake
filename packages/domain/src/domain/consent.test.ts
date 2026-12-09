import { describe, expect, it } from 'vitest';
import { CONSENT_VERSION, INTAKE_CONSENT_TH, PEA_LOOKUP_CONSENT_TH } from './consent.js';

describe('consent notices', () => {
  it('are dated and name what is collected, why, and how to see, change or delete it', () => {
    // Same rule as the intakes_consent_version_known check (migration 0004).
    expect(CONSENT_VERSION).toMatch(/^\d{4}-\d{2}-\d{2}(\.[2-9]|\.[1-9]\d)?$/u);
    const text = INTAKE_CONSENT_TH.join(' ');
    for (const words of ['ตำแหน่งบ้าน', 'การใช้ไฟฟ้า', 'ประเมิน', 'ลบข้อมูล']) {
      expect(text).toContain(words);
    }
    expect(PEA_LOOKUP_CONSENT_TH).toContain('กฟภ.');
  });
});
