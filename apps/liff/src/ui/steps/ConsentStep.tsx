import { useEffect, useId, type ReactNode } from 'react';
import { FieldError, StepActions } from '../components/controls.tsx';
import { BoltIcon, ChatIcon, ShieldIcon, SunIcon } from '../components/icons.tsx';
import { Screen } from '../components/Layout.tsx';
import { preloadMap } from './LocationStep.tsx';
import type { StepProps } from './step-props.ts';

/** Step 1: what this is, the consent notice and the tick box. */
export function ConsentStep({ config, draft, errors, update, next }: StepProps): ReactNode {
  const id = useId();
  const name = config.business.name;
  useEffect(preloadMap, []);
  return (
    <Screen
      brandName={name}
      title="นัดสำรวจหน้างานติดตั้งโซล่าเซลล์ฟรี"
      lead={`ตอบคำถามสั้น ๆ ประมาณ 2 นาที แล้ววิศวกรของ ${name.replaceAll(' ', '\u00a0')} จะตอบกลับในแชต LINE นี้`}
      footer={<StepActions onNext={next} nextLabel="เริ่มเลย" />}
    >
      <ul className="promise">
        <li>
          <SunIcon />
          <span>สำรวจหน้างานฟรี ไม่มีค่าใช้จ่าย</span>
        </li>
        {config.estimatorAvailable ? (
          <li>
            <BoltIcon />
            <span>ดูขนาดระบบและราคาเบื้องต้นได้ทันที</span>
          </li>
        ) : null}
        <li>
          <ChatIcon />
          <span>วิศวกรตอบกลับและนัดวันในแชต LINE</span>
        </li>
      </ul>

      <section className="card consent" aria-labelledby={`${id}-title`}>
        <h2 className="card__title" id={`${id}-title`}>
          <ShieldIcon /> การเก็บและใช้ข้อมูล
        </h2>
        <ul className="consent__list">
          {config.consentText.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <label className={draft.consent ? 'tick tick--on' : 'tick'}>
          <input
            type="checkbox"
            checked={draft.consent}
            aria-describedby={errors.consent === undefined ? undefined : `${id}-error`}
            onChange={(event) => {
              update({ consent: event.target.checked });
            }}
          />
          <span className="tick__box" aria-hidden="true" />
          <span>
            <strong>ยินยอม</strong> ให้ {name} เก็บและใช้ข้อมูลตามข้างต้น
          </span>
        </label>
        <FieldError id={`${id}-error`} message={errors.consent} />
      </section>
    </Screen>
  );
}
