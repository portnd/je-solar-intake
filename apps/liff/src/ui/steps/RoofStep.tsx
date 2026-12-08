import { ELECTRICAL_PHASES, ROOF_TYPES, type RoofType } from '@je-solar/domain/contract';
import type { ReactNode } from 'react';
import { PHASE_LABELS, ROOF_HINTS, ROOF_LABELS } from '../../domain/labels.ts';
import { ChoiceGroup, StepActions, type Choice } from '../components/controls.tsx';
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

const PHASE_CHOICES = ELECTRICAL_PHASES.map((value) => ({ value, label: PHASE_LABELS[value] }));

export const PHASE_HINT =
  'ดูที่มิเตอร์ไฟฟ้าหน้าบ้าน: มีสายไฟเข้ามิเตอร์ 2 เส้นคือ 1 เฟส มี 4 เส้นคือ 3 เฟส บ้านพักอาศัยส่วนใหญ่เป็น 1 เฟส';

/** Step 3: roof type and the house's electrical phase. */
export function RoofStep({
  config,
  draft,
  errors,
  progress,
  update,
  next,
  back,
}: StepProps): ReactNode {
  return (
    <Screen
      brandName={config.business.name}
      progress={progress}
      title="หลังคาและระบบไฟ"
      lead="ช่วยให้วิศวกรเตรียมอุปกรณ์ยึดแผงและระบบไฟได้ถูกต้อง"
      footer={<StepActions onBack={back} onNext={next} />}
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
      <ChoiceGroup
        legend="ระบบไฟของบ้าน"
        hint={PHASE_HINT}
        name="phase"
        choices={PHASE_CHOICES}
        value={draft.phase}
        error={errors.phase}
        onChange={(phase) => {
          update({ phase });
        }}
      />
    </Screen>
  );
}
