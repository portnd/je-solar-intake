import { DAYTIME_USE } from '@je-solar/domain/contract';
import { useId, type ReactNode } from 'react';
import type { UsageChoice } from '../../domain/draft.ts';
import { DAYTIME_USE_LABELS } from '../../domain/labels.ts';
import {
  BILL_SLIDER,
  billFromSlider,
  billSliderPosition,
  parseBillBaht,
} from '../../domain/money.ts';
import { ChoiceGroup, FieldError, StepActions, type Choice } from '../components/controls.tsx';
import { Screen } from '../components/Layout.tsx';
import type { StepProps } from './step-props.ts';

/**
 * The PEA usage lookup (ADR 0001 §5) stays hidden while the API's `peaLookupEnabled` is false; its
 * flow is not built yet. A bill photo goes in the LINE chat after submitting, never to the server
 * (§6).
 */
const USAGE_CHOICES: readonly Choice<UsageChoice>[] = [
  {
    value: 'bill_amount',
    label: 'เลือกค่าไฟเฉลี่ยต่อเดือน',
    hint: 'เลื่อนแถบ หรือพิมพ์ตัวเลขจากบิล',
  },
  {
    value: 'bill_photo',
    label: 'ส่งรูปบิลค่าไฟในแชต',
    hint: 'ส่งรูปให้วิศวกรในแชต LINE หลังส่งแบบสำรวจ',
  },
  { value: 'unsure', label: 'ไม่แน่ใจ', hint: 'วิศวกรจะสอบถามเพิ่มเติมในแชต' },
];

const DAYTIME_CHOICES = DAYTIME_USE.map((value) => ({ value, label: DAYTIME_USE_LABELS[value] }));

/** Step 4: the monthly bill and who is home in daylight. */
export function UsageStep({
  config,
  draft,
  errors,
  progress,
  update,
  next,
  back,
}: StepProps): ReactNode {
  const id = useId();
  const parsed = parseBillBaht(draft.billBaht);
  const chosen = parsed.ok ? parsed.satang / 100 : null;
  return (
    <Screen
      brandName={config.business.name}
      progress={progress}
      title="การใช้ไฟฟ้าของบ้าน"
      lead="ใช้ประเมินขนาดระบบที่คุ้มค่าที่สุดสำหรับบ้านของคุณ"
      footer={<StepActions onBack={back} onNext={next} />}
    >
      <ChoiceGroup
        legend="ค่าไฟของบ้าน"
        name="usageKind"
        choices={USAGE_CHOICES}
        value={draft.usageKind}
        error={errors.usage}
        onChange={(usageKind) => {
          update({ usageKind });
        }}
      />
      {draft.usageKind === 'bill_amount' ? (
        <div className="field bill">
          <label className="field__label" htmlFor={`${id}-slider`}>
            ค่าไฟเฉลี่ยต่อเดือน
          </label>
          <p className="bill__readout" aria-hidden="true">
            {chosen === null ? (
              <span className="bill__prompt">เลื่อนแถบเพื่อเลือก</span>
            ) : (
              <>
                <span className="bill__amount">{chosen.toLocaleString('en-US')}</span> บาท/เดือน
              </>
            )}
          </p>
          <input
            id={`${id}-slider`}
            className="bill__slider"
            type="range"
            min={BILL_SLIDER.min}
            max={BILL_SLIDER.max}
            step={BILL_SLIDER.step}
            value={billSliderPosition(draft.billBaht)}
            aria-valuetext={
              chosen === null ? 'ยังไม่ได้เลือก' : `${chosen.toLocaleString('en-US')} บาทต่อเดือน`
            }
            onChange={(event) => {
              update({ billBaht: billFromSlider(Number(event.target.value)) });
            }}
          />
          <div className="bill__scale" aria-hidden="true">
            <span>{BILL_SLIDER.min.toLocaleString('en-US')}</span>
            <span>{BILL_SLIDER.max.toLocaleString('en-US')}+</span>
          </div>
          <label className="field__label field__label--minor" htmlFor={`${id}-bill`}>
            หรือพิมพ์ค่าไฟตามบิล
          </label>
          <div className="input-affix">
            <input
              id={`${id}-bill`}
              className="input input--money"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              enterKeyHint="next"
              placeholder="เช่น 2,500"
              value={draft.billBaht}
              maxLength={12}
              aria-invalid={errors.billBaht !== undefined}
              aria-describedby={errors.billBaht === undefined ? undefined : `${id}-bill-error`}
              onChange={(event) => {
                update({ billBaht: event.target.value });
              }}
            />
            <span className="input-affix__suffix">บาท/เดือน</span>
          </div>
          <FieldError id={`${id}-bill-error`} message={errors.billBaht} />
        </div>
      ) : null}
      {draft.usageKind === 'bill_photo' ? (
        <p className="bill__photo-hint">
          หลังกดส่งแบบสำรวจ ระบบจะพากลับไปที่แชต ถ่ายหรือเลือกรูปบิลค่าไฟเดือนล่าสุดส่งได้เลย
          รูปจะอยู่ในแชตกับวิศวกรเท่านั้น ไม่ถูกเก็บในระบบนี้
        </p>
      ) : null}
      <ChoiceGroup
        legend="ช่วงกลางวันมีคนอยู่บ้านแค่ไหน"
        hint="แผงผลิตไฟตอนกลางวัน ยิ่งใช้ไฟกลางวันมาก ยิ่งประหยัดมาก"
        name="daytimeUse"
        choices={DAYTIME_CHOICES}
        value={draft.daytimeUse}
        error={errors.daytimeUse}
        onChange={(daytimeUse) => {
          update({ daytimeUse });
        }}
      />
    </Screen>
  );
}
