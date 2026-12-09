import type { Estimate } from '@je-solar/domain/contract';
import type { ReactNode } from 'react';
import { formatBahtRange, formatKw, formatPayback } from '../../domain/money.ts';
import type { SurveyConfig } from '../../domain/survey.ts';
import { failureText } from '../messages.ts';
import type { EstimateState } from '../state.ts';
import { Button, Notice, PhoneLink, Spinner } from '../components/controls.tsx';
import { ChatIcon } from '../components/icons.tsx';
import { Screen, type ProgressProps } from '../components/Layout.tsx';

export const DISCLAIMER = 'ราคาเบื้องต้น ยืนยันหลังสำรวจหน้างาน';

const SYSTEM_LABELS: Readonly<Record<Estimate['systemType'], string>> = {
  on_grid: 'ระบบออนกริด (ใช้ไฟจากแผงตอนกลางวัน)',
  hybrid: 'ระบบไฮบริด พร้อมแบตเตอรี่',
};

/** Why there is no number, in words for the customer; every case ends with the reply promise. */
export function unavailableText(reason: string): string {
  switch (reason) {
    case 'no_usage':
      return 'เมื่อทราบค่าไฟของบ้าน วิศวกรจะคำนวณขนาดระบบและราคาให้';
    case 'no_offer':
      return 'บ้านของคุณอาจต้องการระบบที่ออกแบบเฉพาะ วิศวกรจะคำนวณให้';
    default:
      return 'วิศวกรจะคำนวณขนาดระบบและราคาที่เหมาะกับบ้านของคุณ';
  }
}

function EngineerWillReply({ reason }: { readonly reason: string }): ReactNode {
  return (
    <div className="reply-card">
      <span className="reply-card__icon" aria-hidden="true">
        <ChatIcon />
      </span>
      <p className="reply-card__title">วิศวกรจะประเมินและตอบกลับใน LINE</p>
      <p className="reply-card__text">{unavailableText(reason)} แล้วตอบกลับในแชตนี้</p>
    </div>
  );
}

function EstimateCard({ estimate }: { readonly estimate: Estimate }): ReactNode {
  const payback = formatPayback(estimate.paybackMonths);
  return (
    <section className="estimate" aria-label="ราคาเบื้องต้น">
      <div className="estimate__hero">
        <p className="estimate__kicker">ขนาดระบบที่แนะนำ</p>
        <p className="estimate__size">{formatKw(estimate.watt)}</p>
        <p className="estimate__meta">
          แผงโซล่าเซลล์ {estimate.panelCount} แผง · {SYSTEM_LABELS[estimate.systemType]}
        </p>
      </div>
      <dl className="estimate__rows">
        <div className="estimate__row">
          <dt>ประหยัดค่าไฟ</dt>
          <dd>
            {formatBahtRange(estimate.monthlySavingSatang)}
            <span className="estimate__unit">ต่อเดือน</span>
          </dd>
        </div>
        <div className="estimate__row estimate__row--price">
          <dt>ราคาติดตั้ง</dt>
          <dd>{formatBahtRange(estimate.priceSatang)}</dd>
        </div>
        {payback === null ? null : (
          <div className="estimate__row">
            <dt>คืนทุนใน</dt>
            <dd>{payback}</dd>
          </div>
        )}
      </dl>
      <p className="estimate__disclaimer">{DISCLAIMER}</p>
    </section>
  );
}

/** Step 6: the preliminary estimate, or the reply promise when there is no number. */
export function EstimateStep({
  config,
  progress,
  estimate,
  back,
  choose,
  retry,
}: {
  readonly config: SurveyConfig;
  readonly progress: ProgressProps | undefined;
  readonly estimate: EstimateState;
  readonly back: () => void;
  /** Goes on: `false` sends the answers for a free estimate, `true` books a site visit first. */
  readonly choose: (wantsVisit: boolean) => void;
  readonly retry: () => void;
}): ReactNode {
  let body: ReactNode;
  if (!config.estimatorAvailable) {
    body = <EngineerWillReply reason="not_configured" />;
  } else if (estimate.status === 'ready') {
    body =
      estimate.result.kind === 'estimate' ? (
        <EstimateCard estimate={estimate.result} />
      ) : (
        <EngineerWillReply reason={estimate.result.reason} />
      );
  } else if (estimate.status === 'failed') {
    const text = failureText(estimate.failure);
    body = (
      <Notice tone="error" title={text.title}>
        <p>{text.message}</p>
        <p>ข้ามไปก่อนก็ได้ วิศวกรจะแจ้งราคาในแชต</p>
        <div className="notice__actions">
          <Button variant="secondary" onClick={retry}>
            ลองอีกครั้ง
          </Button>
          <PhoneLink phone={config.business.phone} />
        </div>
      </Notice>
    );
  } else {
    body = <Spinner label="กำลังคำนวณราคาเบื้องต้น…" />;
  }
  const loading =
    config.estimatorAvailable && (estimate.status === 'loading' || estimate.status === 'idle');
  return (
    <Screen
      brandName={config.business.name}
      progress={progress}
      title="ประเมินเบื้องต้น"
      lead="จากข้อมูลที่คุณตอบ"
      footer={
        <div className="actions__stack">
          <Button
            onClick={() => {
              choose(false);
            }}
            disabled={loading}
            wide
          >
            ส่งให้วิศวกรประเมินฟรี
          </Button>
          <div className="actions__row">
            <Button variant="secondary" onClick={back}>
              <span aria-hidden="true">‹</span> ย้อนกลับ
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                choose(true);
              }}
              disabled={loading}
              wide
            >
              นัดสำรวจหน้างาน
            </Button>
          </div>
        </div>
      }
    >
      {body}
      <p className="next-hint">
        ส่งข้อมูลนี้ให้วิศวกรตรวจและตอบกลับในแชตได้เลยโดยไม่ต้องนัด หรือถ้าพร้อมแล้ว จะนัดวิศวกรเข้าสำรวจหน้างานก็ได้
      </p>
    </Screen>
  );
}
