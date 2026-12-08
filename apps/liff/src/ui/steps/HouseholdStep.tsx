import {
  BATTERY_INTEREST,
  PLANNED_LOADS,
  type BatteryInterest,
  type PlannedLoad,
} from '@je-solar/domain/contract';
import type { ReactNode } from 'react';
import { BATTERY_LABELS, PLANNED_LOAD_LABELS } from '../../domain/labels.ts';
import { CheckGroup, ChoiceGroup, StepActions, type Choice } from '../components/controls.tsx';
import { BatteryIcon, CarIcon, CrossIcon, QuestionIcon, SnowIcon } from '../components/icons.tsx';
import { Screen } from '../components/Layout.tsx';
import type { StepProps } from './step-props.ts';

const LOAD_ICONS: Readonly<Record<PlannedLoad, ReactNode>> = {
  ev: <CarIcon />,
  air_conditioner: <SnowIcon />,
};

const LOAD_CHOICES: readonly Choice<PlannedLoad>[] = PLANNED_LOADS.map((value) => ({
  value,
  label: PLANNED_LOAD_LABELS[value],
  icon: LOAD_ICONS[value],
}));

const BATTERY_ICONS: Readonly<Record<BatteryInterest, ReactNode>> = {
  yes: <BatteryIcon />,
  no: <CrossIcon />,
  unsure: <QuestionIcon />,
};

const BATTERY_CHOICES: readonly Choice<BatteryInterest>[] = BATTERY_INTEREST.map((value) => ({
  value,
  label: BATTERY_LABELS[value],
  icon: BATTERY_ICONS[value],
}));

/** Step 5: loads the household plans to add, and interest in a battery. */
export function HouseholdStep({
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
      title="แผนการใช้ไฟในอนาคต"
      lead="เผื่อขนาดระบบไว้ให้พอดีกับการใช้ไฟที่จะเพิ่มขึ้น"
      footer={<StepActions onBack={back} onNext={next} />}
    >
      <CheckGroup
        legend="มีแผนเพิ่มเครื่องใช้ไฟฟ้าเหล่านี้ไหม"
        hint="เลือกได้มากกว่า 1 ข้อ ถ้าไม่มีให้ข้ามได้เลย"
        choices={LOAD_CHOICES}
        values={draft.plannedLoads}
        onChange={(plannedLoads) => {
          update({ plannedLoads });
        }}
      />
      <ChoiceGroup
        legend="สนใจติดแบตเตอรี่เก็บไฟไว้ใช้ตอนกลางคืนไหม"
        hint="แบตเตอรี่ช่วยให้ใช้ไฟจากแดดได้ตอนกลางคืนและตอนไฟดับ แต่ราคาระบบจะสูงขึ้น"
        name="batteryInterest"
        choices={BATTERY_CHOICES}
        value={draft.batteryInterest}
        error={errors.batteryInterest}
        onChange={(batteryInterest) => {
          update({ batteryInterest });
        }}
      />
    </Screen>
  );
}
