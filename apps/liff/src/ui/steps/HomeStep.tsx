import {
  DAYTIME_USE,
  PLANNED_LOADS,
  ROOF_TYPES,
  type PlannedLoad,
  type RoofType,
} from '@je-solar/domain/contract';
import { useId, type ReactNode } from 'react';
import {
  DAYTIME_USE_LABELS,
  PLANNED_LOAD_LABELS,
  ROOF_HINTS,
  ROOF_LABELS,
} from '../../domain/labels.ts';
import {
  BILL_SLIDER,
  billFromSlider,
  billSliderPosition,
  parseBillBaht,
} from '../../domain/money.ts';
import {
  CheckGroup,
  ChoiceGroup,
  FieldError,
  StepActions,
  type Choice,
} from '../components/controls.tsx';
import {
  BatteryIcon,
  CarIcon,
  QuestionIcon,
  RoofFlatIcon,
  RoofMetalIcon,
  RoofTileIcon,
  SnowIcon,
} from '../components/icons.tsx';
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

type Extra = PlannedLoad | 'battery';

const LOAD_ICONS: Readonly<Record<PlannedLoad, ReactNode>> = {
  ev: <CarIcon />,
  air_conditioner: <SnowIcon />,
};

const EXTRA_CHOICES: readonly Choice<Extra>[] = [
  { value: 'battery', label: 'แบตเตอรี่เก็บไฟ', icon: <BatteryIcon /> },
  ...PLANNED_LOADS.map((value) => ({
    value,
    label: PLANNED_LOAD_LABELS[value],
    icon: LOAD_ICONS[value],
  })),
];

/**
 * Everything about the home on one screen: roof, bill, daytime use and optional extras. The
 * electrical phase is not asked; the engineer reads it from the board photo (ADR 0001 §8).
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
  const parsed = parseBillBaht(draft.billBaht);
  const chosen = parsed.ok ? parsed.satang / 100 : null;
  const extras: readonly Extra[] = [
    ...(draft.batteryInterest === 'yes' ? (['battery'] as const) : []),
    ...draft.plannedLoads,
  ];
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
            // Tapping the thumb where it rests fires no change event, yet the customer has chosen.
            onClick={(event) => {
              if (chosen === null) {
                update({ billBaht: billFromSlider(Number(event.currentTarget.value)) });
              }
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
      <CheckGroup
        legend="อุปกรณ์ที่สนใจหรือมีแผนเพิ่ม"
        hint="เลือกได้มากกว่า 1 ข้อ หากไม่มีข้ามได้"
        choices={EXTRA_CHOICES}
        values={extras}
        onChange={(values) => {
          update({
            batteryInterest: values.includes('battery') ? 'yes' : 'unsure',
            plannedLoads: values.filter((value) => value !== 'battery'),
          });
        }}
      />
    </Screen>
  );
}
