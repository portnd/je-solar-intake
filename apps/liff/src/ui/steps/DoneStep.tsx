import { useState, type ReactNode } from 'react';
import type { SurveyConfig } from '../../domain/survey.ts';
import type { Delivery } from '../state.ts';
import { Button, Notice, PhoneLink, Spinner } from '../components/controls.tsx';
import { PhotoGuide } from '../components/PhotoGuide.tsx';
import { Screen } from '../components/Layout.tsx';

/**
 * After a 201: the reference code, big, and whether the summary reached the chat. If it did not
 * (outside LINE, or sendMessages failed), the code stays on screen to be saved as a screenshot.
 * Below it, sample pictures show which photos help the engineer; sending them is optional.
 */
export function DoneStep({
  config,
  referenceCode,
  chatText,
  delivery,
  inClient,
  billPhoto,
  close,
  copy,
}: {
  readonly config: SurveyConfig;
  readonly referenceCode: string;
  readonly chatText: string;
  readonly delivery: Delivery;
  readonly inClient: boolean;
  /** The customer chose to send a photo of the bill in the chat. */
  readonly billPhoto: boolean;
  readonly close: () => void;
  /** Copies text to the clipboard; absent where the browser has no clipboard API. */
  readonly copy: ((text: string) => Promise<void>) | undefined;
}): ReactNode {
  const [copied, setCopied] = useState<'idle' | 'done' | 'failed'>('idle');
  return (
    <Screen
      brandName={config.business.name}
      title="ส่งข้อมูลให้วิศวกรแล้ว"
      lead="ขอบคุณที่สนใจติดตั้งโซล่าเซลล์กับเรา"
      footer={
        inClient ? (
          <div className="actions__row">
            {/* Leaving before the card is posted would lose it. */}
            <Button onClick={close} disabled={delivery === 'sending'} wide>
              ไปส่งรูปในแชต
            </Button>
          </div>
        ) : undefined
      }
    >
      <div className="reference">
        <p className="reference__label">รหัสอ้างอิง</p>
        <p className="reference__code" aria-live="polite">
          {referenceCode}
        </p>
        <p className="reference__hint">ใช้รหัสนี้เมื่อติดต่อวิศวกร</p>
      </div>
      {delivery === 'sending' ? <Spinner label="กำลังส่งข้อมูลเข้าแชต…" /> : null}
      {delivery === 'sent' || delivery === 'sent_with_card' ? (
        <Notice tone="success" title="ส่งข้อมูลเข้าแชตแล้ว">
          <p>วิศวกรจะส่งผลประเมินมาในแชตนี้ ภายใน 1 วันทำการ</p>
        </Notice>
      ) : null}
      {delivery === 'not_sent' ? (
        <Notice tone="warning" title="กรุณาบันทึกหน้าจอนี้ไว้">
          <p>
            เราได้รับแบบสำรวจแล้ว แต่ส่งข้อความเข้าแชตไม่สำเร็จ กรุณาแคปหน้าจอรหัสอ้างอิงนี้ แล้วส่งในแชต LINE ของ{' '}
            {config.business.name} หรือโทรหาเรา
          </p>
          <div className="notice__actions">
            {copy === undefined ? null : (
              <Button
                variant="secondary"
                onClick={() => {
                  copy(chatText).then(
                    () => {
                      setCopied('done');
                    },
                    () => {
                      setCopied('failed');
                    },
                  );
                }}
              >
                {copied === 'done' ? 'คัดลอกแล้ว' : 'คัดลอกข้อความ'}
              </Button>
            )}
            <PhoneLink phone={config.business.phone} />
          </div>
          {copied === 'failed' ? <p className="field-hint">คัดลอกไม่สำเร็จ กรุณาแคปหน้าจอแทน</p> : null}
        </Notice>
      ) : null}
      <PhotoGuide
        billPhoto={billPhoto}
        way={inClient ? delivery : 'outside'}
        brandName={config.business.name}
      />
    </Screen>
  );
}
