import type { ReactNode } from 'react';
import {
  formatBaht,
  formatCount,
  formatKw,
  formatPayback,
  formatWholeBahtRange,
} from '../domain/format.ts';
import { previewHomes, previewUnavailableText } from '../domain/preview.ts';
import { sectionOf, type SettingsBuild } from '../domain/settings.ts';
import { Notice } from './components/controls.tsx';

function Fact({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="facts__row">
      <dt className="facts__label">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/**
 * What a customer would see with the figures on screen, for three sample homes, rounded to whole
 * baht as the customer page rounds them. Worked out in the page with the domain's own estimator;
 * nothing is saved or sent.
 */
export function SettingsPreview({ build }: { readonly build: SettingsBuild }): ReactNode {
  return (
    <section className="card">
      <h2 className="card__title">ลูกค้าจะเห็นแบบนี้</h2>
      <p className="hint">บ้านตัวอย่าง ใช้ไฟกลางวันปานกลาง ระบบ On-grid คิดจากตัวเลขบนหน้านี้</p>
      {build.ok ? (
        <ul className="preview-list">
          {previewHomes(build.settings).map((home) => (
            <li key={home.billSatang} className="preview">
              <p className="preview__bill">
                ค่าไฟ {formatBaht(home.billSatang)} บาท/เดือน{' '}
                <span className="muted">(ประมาณ {formatCount(home.monthlyKwh)} หน่วย)</span>
              </p>
              {home.result.kind === 'estimate' ? (
                <dl className="facts">
                  <Fact label="ขนาดที่แนะนำ">
                    {formatKw(home.result.watt)} · {home.result.panelCount} แผง
                  </Fact>
                  <Fact label="ราคา">{formatWholeBahtRange(home.result.priceSatang)}</Fact>
                  <Fact label="ประหยัด">
                    {`${formatWholeBahtRange(home.result.monthlySavingSatang)}/เดือน`}
                  </Fact>
                  <Fact label="คืนทุน">{formatPayback(home.result.paybackMonths)}</Fact>
                </dl>
              ) : (
                <p className="muted">ยังคำนวณไม่ได้ · {previewUnavailableText(home.result.reason)}</p>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <Notice tone="info" title="ยังคำนวณไม่ได้">
          <p>
            {sectionOf(build.field)}: {build.message}
          </p>
        </Notice>
      )}
    </section>
  );
}
