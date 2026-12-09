import {
  BATTERY_INTEREST,
  DAYTIME_USE,
  ELECTRICAL_PHASES,
  INTAKE_STATUSES,
  PLANNED_LOADS,
  ROOF_TYPES,
  STAFF_ROLES,
  SYSTEM_TYPES,
} from '@je-solar/domain/contract';
import { describe, expect, it } from 'vitest';
import {
  BATTERY_LABELS,
  DAYTIME_USE_LABELS,
  PHASE_LABELS,
  PLANNED_LOAD_LABELS,
  ROLE_LABELS,
  ROOF_LABELS,
  STATUS_LABELS,
  SYSTEM_LABELS,
} from './labels.ts';

describe('labels', () => {
  it.each([
    [STATUS_LABELS, INTAKE_STATUSES],
    [ROLE_LABELS, STAFF_ROLES],
    [ROOF_LABELS, ROOF_TYPES],
    [PHASE_LABELS, ELECTRICAL_PHASES],
    [DAYTIME_USE_LABELS, DAYTIME_USE],
    [PLANNED_LOAD_LABELS, PLANNED_LOADS],
    [BATTERY_LABELS, BATTERY_INTEREST],
    [SYSTEM_LABELS, SYSTEM_TYPES],
  ] as const)('names every value of the domain list in Thai (%#)', (labels, values) => {
    expect(Object.keys(labels).sort()).toEqual([...values].sort());
    for (const label of Object.values(labels)) expect(label).toMatch(/[฀-๿0-9]/u);
  });

  it('uses the agreed words for statuses and roles', () => {
    expect(STATUS_LABELS.survey_scheduled).toBe('นัดสำรวจแล้ว');
    expect(STATUS_LABELS.withdrawn).toBe('ลูกค้ายกเลิก');
    expect(ROLE_LABELS.manager).toBe('ผู้ดูแล');
  });
});
