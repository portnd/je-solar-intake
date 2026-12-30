import { describe, expect, it } from 'vitest';
import { DETAIL } from '../test/fixtures.ts';
import { designerUrl } from './designer.ts';
import type { IntakeDetail } from './staff.ts';

describe('designerUrl', () => {
  it('carries the pin, bill, roof and daytime use after the #', () => {
    expect(designerUrl(DETAIL)).toBe(
      'http://localhost:8765/#survey=JE-7K3QX&lat=18.338188&lon=99.542938&roof=metal_sheet&day=most&bill=2500',
    );
  });

  it('leaves the bill out when the customer gave no number', () => {
    expect(designerUrl({ ...DETAIL, billAmountSatang: null })).not.toContain('bill');
  });

  it('never carries what people typed', () => {
    const typed: IntakeDetail = {
      ...DETAIL,
      addressNote: 'บ้านสีขาว',
      customerNote: 'สะดวกช่วงเย็น',
      staffNote: 'โทรแล้ว',
    };
    const url = decodeURIComponent(designerUrl(typed));
    for (const text of ['บ้านสีขาว', 'สะดวกช่วงเย็น', 'โทรแล้ว']) {
      expect(url).not.toContain(text);
    }
  });
});
