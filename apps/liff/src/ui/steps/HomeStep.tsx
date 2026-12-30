import { DAYTIME_USE, ROOF_TYPES, type RoofType } from '@je-solar/domain/contract';
import { useId, type ReactNode } from 'react';
import { DAYTIME_USE_LABELS, ROOF_HINTS, ROOF_LABELS } from '../../domain/labels.ts';
import { BillPicker } from '../components/BillPicker.tsx';
import { ChoiceGroup, FieldError, StepActions, type Choice } from '../components/controls.tsx';
import { QuestionIcon, RoofFlatIcon, RoofMetalIcon, RoofTileIcon } from '../components/icons.tsx';
import { Screen } from '../components/Layout.tsx';
import type { StepProps } from './step-props.ts';

const ROOF_ICONS: Readonly<Record<RoofType, ReactNode>> = {
  tile: <RoofTileIcon />,
  metal_sheet: <RoofMetalIcon />,
  concrete_deck: <RoofFlatIcon />,
  unsure: <QuestionIcon />,
};

const ROOF_CHOICES: readonly Choice<RoofType>[] = ROOF_TYPES.map((value) => ({
  value,
  label: ROOF_LABELS[value],
  hint: ROOF_HINTS[value],
  icon: ROOF_ICONS[value],
}));

const DAYTIME_CHOICES = DAYTIME_USE.map((value) => ({ value, label: DAYTIME_USE_LABELS[value] }));

/**
 * Everything about the home on one screen: roof, bill and daytime use. Extra equipment and the
 * electrical phase are not asked; the engineer reads it from the board photo (ADR 0001 §8).
 * The PEA usage lookup (§5) stays hidden while the API's `peaLookupEnabled` is false; its flow is
 * not built yet. A bill photo goes in the LINE chat after submitting, never to the server (§6).
 */
export function HomeStep({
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
      title="บ้านและค่าไฟ"
      lead="ตอบโดยประมาณได้ วิศวกรจะตรวจสอบให้อีกครั้ง"
      footer={<StepActions onBack={back} onNext={next} nextLabel="ดูผลประเมิน" />}
    >
      <ChoiceGroup
        legend="หลังคาบ้านเป็นแบบไหน"
        name="roofType"
        choices={ROOF_CHOICES}
        value={draft.roofType}
        error={errors.roofType}
        columns={2}
        onChange={(roofType) => {
          update({ roofType });
        }}
      />
      {draft.usageKind === 'bill_amount' ? (
        <div className="field bill">
          <p className="field__label" id={`${id}-bill-label`}>
            ค่าไฟเฉลี่ยต่อเดือน (บาท)
          </p>
          <p className="group__hint">เลือกช่วงค่าไฟ แล้วเลื่อนปรับยอดให้ใกล้เคียง</p>
          <BillPicker
            labelledBy={`${id}-bill-label`}
            billBaht={draft.billBaht}
            onChange={(billBaht) => {
              update({ billBaht });
            }}
          />
          <label className="field__label field__label--minor" htmlFor={`${id}-bill`}>
            หรือพิมพ์ยอดตามบิล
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
          <FieldError id={`${id}-bill-error`} message={errors.billBaht ?? errors.usage} />
          <div className="bill__other">
            <button
              type="button"
              className="chip"
              onClick={() => {
                update({ usageKind: 'bill_photo' });
              }}
            >
              ส่งรูปบิลแทน
            </button>
            <button
              type="button"
              className="chip"
              onClick={() => {
                update({ usageKind: 'unsure' });
              }}
            >
              ไม่แน่ใจค่าไฟ
            </button>
          </div>
        </div>
      ) : (
        <div className="field bill">
          <p className="field__label">ค่าไฟเฉลี่ยต่อเดือน</p>
          <p className="bill__photo-hint" role="status">
            {draft.usageKind === 'bill_photo'
              ? 'กรุณาส่งรูปบิลในแชตหลังส่งแบบสำรวจ รูปจะอยู่ในแชตเท่านั้น ไม่ถูกเก็บในระบบนี้'
              : 'ประเมินต่อได้ วิศวกรจะสอบถามเพิ่มเติมในแชต'}
          </p>
          <button
            type="button"
            className="chip"
            onClick={() => {
              update({ usageKind: 'bill_amount' });
            }}
          >
            เลือกค่าไฟเอง
          </button>
        </div>
      )}
      <ChoiceGroup
        legend="ช่วงกลางวันมีคนอยู่บ้านมากน้อยเพียงใด"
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
