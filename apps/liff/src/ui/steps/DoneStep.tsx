import { useState, type ReactNode } from 'react';
import type { SurveyConfig } from '../../domain/survey.ts';
import type { Delivery } from '../state.ts';
import { Button, Notice, PhoneLink, Spinner } from '../components/controls.tsx';
import { Screen } from '../components/Layout.tsx';

/**
 * After a 201: the reference code, big, and whether the summary reached the chat. If it did not
 * (outside LINE, or sendMessages failed), the code stays on screen to be saved as a screenshot.
 * A customer who chose to send the bill photo is told to send it in the chat now.
 */
export function DoneStep({
  config,
  referenceCode,
  chatText,
  delivery,
  inClient,
  billPhoto,
  wantsVisit,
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
  /** The customer asked for a site visit; otherwise they asked for the estimate only. */
  readonly wantsVisit: boolean;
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
            <Button onClick={close} wide>
              {billPhoto ? 'ไปส่งรูปบิลในแชต' : 'กลับไปที่แชต'}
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
      {delivery === 'sent' ? (
        <Notice tone="success" title="ส่งข้อมูลเข้าแชตแล้ว">
          <p>
            {wantsVisit
              ? 'รอวิศวกรตอบกลับในแชตนี้ เพื่อยืนยันวันนัดสำรวจ'
              : 'วิศวกรจะตรวจข้อมูลและส่งผลประเมินให้ในแชตนี้ ภายใน 1 วันทำการ'}
          </p>
        </Notice>
      ) : null}
      {billPhoto ? (
        <Notice tone="info" title="อย่าลืมส่งรูปบิลค่าไฟ">
          <p>
            {inClient
              ? 'กดปุ่มด้านล่างเพื่อกลับไปที่แชต แล้ว'
              : `เปิดแชต LINE ของ ${config.business.name} แล้ว`}
            ถ่ายหรือเลือกรูปบิลค่าไฟเดือนล่าสุดส่งมาได้เลย
          </p>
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
    </Screen>
  );
}
