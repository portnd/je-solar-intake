import { DAYTIME_USE } from '@je-solar/domain/contract';
import { useId, type ReactNode } from 'react';
import type { UsageChoice } from '../../domain/draft.ts';
import { DAYTIME_USE_LABELS } from '../../domain/labels.ts';
import { ChoiceGroup, FieldError, StepActions, type Choice } from '../components/controls.tsx';
import { Screen } from '../components/Layout.tsx';
import type { StepProps } from './step-props.ts';

/**
 * v1 offers only the bill amount or "not sure". The PEA usage lookup (ADR 0001 §5) stays hidden
 * while the API's `peaLookupEnabled` is false; its flow is not built yet.
 */
const USAGE_CHOICES: readonly Choice<UsageChoice>[] = [
  { value: 'bill_amount', label: 'ค่าไฟต่อเดือนโดยประมาณ', hint: 'ดูจากบิลค่าไฟเดือนล่าสุดได้' },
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
        <div className="field">
          <label className="field__label" htmlFor={`${id}-bill`}>
            ค่าไฟต่อเดือนโดยประมาณ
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
