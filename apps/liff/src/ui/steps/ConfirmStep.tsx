import type { ReactNode } from 'react';
import type { Step } from '../../domain/draft.ts';
import type { SurveyConfig } from '../../domain/survey.ts';
import { failureText } from '../messages.ts';
import type { SubmissionState } from '../state.ts';
import { Notice, PhoneLink, StepActions } from '../components/controls.tsx';
import { Screen, type ProgressProps } from '../components/Layout.tsx';

const EDIT_LINKS: readonly { readonly step: Step; readonly label: string }[] = [
  { step: 'location', label: 'ตำแหน่ง' },
  { step: 'roof', label: 'หลังคา' },
  { step: 'usage', label: 'ค่าไฟ' },
  { step: 'household', label: 'แผนในบ้าน' },
  { step: 'estimate', label: 'ฝากถึงวิศวกร' },
];

/**
 * The last step: the customer reads the exact message that will go into the chat (it is how JE's staff
 * receive the survey in v1), may jump back to change an answer, and submits once.
 */
export function ConfirmStep({
  config,
  progress,
  chatPreview,
  submission,
  submit,
  back,
  goto,
}: {
  readonly config: SurveyConfig;
  readonly progress: ProgressProps | undefined;
  readonly chatPreview: string;
  readonly submission: SubmissionState;
  readonly submit: () => void;
  readonly back: () => void;
  readonly goto: (step: Step) => void;
}): ReactNode {
  const pending = submission.status === 'pending';
  const failure = submission.status === 'failed' ? failureText(submission.failure) : null;
  return (
    <Screen
      brandName={config.business.name}
      progress={progress}
      title="ตรวจสอบก่อนส่ง"
      lead={`ข้อความนี้จะถูกส่งในแชตถึง ${config.business.name}`}
      footer={
        <StepActions
          onBack={back}
          onNext={submit}
          nextLabel={pending ? 'กำลังส่ง…' : 'ยืนยันและส่ง'}
          busy={pending}
        />
      }
    >
      <div className="chat-preview">
        <p className="chat-preview__label">ตัวอย่างข้อความในแชต</p>
        <div className="chat-preview__bubble" aria-label="ข้อความที่จะส่ง">
          {chatPreview}
        </div>
      </div>

      <nav className="edit-links" aria-label="แก้ไขคำตอบ">
        <span className="edit-links__title">ต้องการแก้ไข?</span>
        {EDIT_LINKS.map((link) => (
          <button
            key={link.step}
            type="button"
            className="chip"
            disabled={pending}
            onClick={() => {
              goto(link.step);
            }}
          >
            {link.label}
          </button>
        ))}
      </nav>

      {failure === null ? null : (
        <Notice tone="error" title={failure.title}>
          <p>{failure.message}</p>
          <div className="notice__actions">
            <PhoneLink phone={config.business.phone} />
          </div>
        </Notice>
      )}
      <p className="fineprint">ข้อความจะส่งจากบัญชี LINE ของคุณเข้าแชตนี้ ไม่มีชื่อหรือเบอร์โทรของคุณในแบบสำรวจ</p>
    </Screen>
  );
}
