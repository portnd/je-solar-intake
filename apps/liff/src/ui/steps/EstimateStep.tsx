import type { Estimate } from '@je-solar/domain/contract';
import type { ReactNode } from 'react';
import { formatBahtRange, formatKw, formatPayback } from '../../domain/money.ts';
import type { SurveyConfig } from '../../domain/survey.ts';
import { failureText } from '../messages.ts';
import type { EstimateState, SubmissionState } from '../state.ts';
import { MAX_CUSTOMER_NOTE_CHARS } from '@je-solar/domain/contract';
import {
  Button,
  Notice,
  PhoneLink,
  Spinner,
  StepActions,
  TextAreaField,
} from '../components/controls.tsx';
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

/**
 * The last step: the preliminary estimate (or the reply promise when there is no number), an
 * optional note, and one tap to send. The exact chat message can be opened and read first.
 */
export function EstimateStep({
  config,
  progress,
  estimate,
  back,
  submit,
  submission,
  chatPreview,
  retry,
  note,
  noteError,
  onNoteChange,
}: {
  readonly config: SurveyConfig;
  readonly progress: ProgressProps | undefined;
  readonly estimate: EstimateState;
  readonly back: () => void;
  readonly submit: () => void;
  readonly submission: SubmissionState;
  /** The message that will go into the chat; `null` while an answer is invalid. */
  readonly chatPreview: string | null;
  readonly retry: () => void;
  /** The customer's optional note to the engineer, sent with the answers. */
  readonly note: string;
  readonly noteError: string | undefined;
  readonly onNoteChange: (note: string) => void;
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
        <p>หรือส่งข้อมูลต่อได้ วิศวกรจะแจ้งราคาในแชต</p>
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
  const pending = submission.status === 'pending';
  const failure = submission.status === 'failed' ? failureText(submission.failure) : null;
  const loading =
    config.estimatorAvailable && (estimate.status === 'loading' || estimate.status === 'idle');
  return (
    <Screen
      brandName={config.business.name}
      progress={progress}
      title="ประเมินเบื้องต้น"
      lead="กรุณาตรวจสอบข้อมูลก่อนส่งให้วิศวกร"
      footer={
        <StepActions
          onBack={back}
          onNext={submit}
          nextLabel={pending ? 'กำลังส่ง…' : 'ส่งให้วิศวกร'}
          nextDisabled={loading}
          busy={pending}
        />
      }
    >
      {body}
      <TextAreaField
        label="ฝากถึงวิศวกร"
        value={note}
        max={MAX_CUSTOMER_NOTE_CHARS}
        placeholder="เช่น สนใจแบตเตอรี่ หรือสะดวกคุยช่วงเย็น"
        error={noteError}
        onChange={onNoteChange}
      />
      {failure === null ? null : (
        <Notice tone="error" title={failure.title}>
          <p>{failure.message}</p>
          <div className="notice__actions">
            <PhoneLink phone={config.business.phone} />
          </div>
        </Notice>
      )}
      <p className="fineprint">
        เมื่อกดส่ง ข้อความสรุปและการ์ดสำหรับถ่ายรูปจะเข้าแชต {config.business.name} จากบัญชี LINE ของคุณ
      </p>
      {chatPreview === null ? null : (
        <details className="preview">
          <summary>ดูข้อความที่จะส่ง</summary>
          <div className="chat-preview">
            <div className="chat-preview__bubble" aria-label="ข้อความที่จะส่ง">
              {chatPreview}
            </div>
          </div>
        </details>
      )}
    </Screen>
  );
}
