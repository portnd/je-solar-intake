import { SYSTEM_TYPES, type DaytimeUse, type PlannedLoad } from '@je-solar/domain/contract';
import type { ReactNode } from 'react';
import {
  MAX_OFFERS,
  MAX_TARIFF_TIERS,
  MIN_OFFERS,
  MIN_TARIFF_TIERS,
  emptyOffer,
  focusField,
  nextRowId,
  tierRangeText,
  type FieldProblem,
  type OfferRow,
  type SettingsForm,
  type TierRow,
} from '../domain/settings.ts';
import { Button, FieldError } from './components/controls.tsx';

/**
 * The boxes of the price settings page, one card per topic. Each box's id is the page's id plus
 * the API's field name, so a problem from the browser check or from the API finds its box.
 */

export interface FieldsContext {
  /** The page's `useId()`. */
  readonly id: string;
  readonly problem: FieldProblem | null;
}

const boxId = (context: FieldsContext, field: string): string => `${context.id}-${field}`;
const errorId = (context: FieldsContext, field: string): string => `${boxId(context, field)}-error`;

/** The problem's message when it is about exactly `field` (a box, a row or a group). */
function messageAt(context: FieldsContext, field: string): string | undefined {
  return context.problem?.field === field ? context.problem.message : undefined;
}

/** `aria-invalid` and `aria-describedby` for the box a problem points at. */
function invalidProps(context: FieldsContext, field: string) {
  const problem = context.problem;
  const invalid = problem !== null && focusField(problem.field) === field;
  return {
    'aria-invalid': invalid,
    'aria-describedby': invalid ? errorId(context, problem.field) : undefined,
  };
}

/** Where a row-level or group-level problem shows. */
function GroupError({
  context,
  field,
}: {
  readonly context: FieldsContext;
  readonly field: string;
}): ReactNode {
  return <FieldError id={errorId(context, field)} message={messageAt(context, field)} />;
}

function NumberBox({
  context,
  field,
  label,
  hint,
  value,
  onChange,
  signed = false,
}: {
  readonly context: FieldsContext;
  readonly field: string;
  readonly label: ReactNode;
  readonly hint?: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  /** A minus sign is allowed: the phone shows the full keyboard, since the decimal pad has none. */
  readonly signed?: boolean;
}): ReactNode {
  const id = boxId(context, field);
  const invalid = invalidProps(context, field);
  const describedBy = [hint === undefined ? undefined : `${id}-hint`, invalid['aria-describedby']]
    .filter((part) => part !== undefined)
    .join(' ');
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      {hint === undefined ? null : (
        <p className="hint" id={`${id}-hint`}>
          {hint}
        </p>
      )}
      <input
        id={id}
        className="input"
        inputMode={signed ? 'text' : 'decimal'}
        autoComplete="off"
        value={value}
        aria-invalid={invalid['aria-invalid']}
        aria-describedby={describedBy === '' ? undefined : describedBy}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
      <FieldError id={errorId(context, field)} message={messageAt(context, field)} />
    </div>
  );
}

/** A visible label with the row's number for screen readers ("ขนาด (kW) แพ็กเกจ 2"). */
function RowLabel({ text, row }: { readonly text: string; readonly row: string }): ReactNode {
  return (
    <>
      {text}
      <span className="sr-only"> {row}</span>
    </>
  );
}

interface SectionProps {
  readonly context: FieldsContext;
  readonly form: SettingsForm;
  readonly onChange: (form: SettingsForm) => void;
}

const SYSTEM_NAMES = { on_grid: 'On-grid', hybrid: 'Hybrid' } as const;

export function OffersSection({ context, form, onChange }: SectionProps): ReactNode {
  const setRow = (index: number, patch: Partial<OfferRow>): void => {
    onChange({
      ...form,
      offers: form.offers.map((row, i) => (i === index ? { ...row, ...patch } : row)),
    });
  };
  return (
    <section className="card">
      <h2 className="card__title">แพ็กเกจที่ขาย</h2>
      <p className="hint">ระบบจะเลือกขนาดที่เหมาะกับบ้านลูกค้าจากรายการนี้</p>
      <ol className="row-list">
        {form.offers.map((row, index) => {
          const name = `แพ็กเกจ ${String(index + 1)}`;
          const field = `offers.${String(index)}`;
          const systemId = boxId(context, `${field}.systemType`);
          return (
            <li key={row.id} className="row-card">
              <div className="row-card__head">
                <span className="row-card__title">{name}</span>
                <Button
                  small
                  variant="ghost"
                  disabled={form.offers.length <= MIN_OFFERS}
                  onClick={() => {
                    onChange({ ...form, offers: form.offers.filter((_, i) => i !== index) });
                  }}
                >
                  ลบ <span className="sr-only">{name}</span>
                </Button>
              </div>
              <div className="grid">
                <div className="field">
                  <label className="field__label" htmlFor={systemId}>
                    <RowLabel text="ระบบ" row={name} />
                  </label>
                  <select
                    id={systemId}
                    className="input"
                    value={row.systemType}
                    {...invalidProps(context, `${field}.systemType`)}
                    onChange={(event) => {
                      const systemType = SYSTEM_TYPES.find((type) => type === event.target.value);
                      if (systemType !== undefined) setRow(index, { systemType });
                    }}
                  >
                    {SYSTEM_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {SYSTEM_NAMES[type]}
                      </option>
                    ))}
                  </select>
                  <FieldError
                    id={errorId(context, `${field}.systemType`)}
                    message={messageAt(context, `${field}.systemType`)}
                  />
                </div>
                <NumberBox
                  context={context}
                  field={`${field}.watt`}
                  label={<RowLabel text="ขนาด (kW)" row={name} />}
                  value={row.kw}
                  onChange={(kw) => {
                    setRow(index, { kw });
                  }}
                />
                <NumberBox
                  context={context}
                  field={`${field}.priceMinSatang`}
                  label={<RowLabel text="ราคาต่ำสุด (บาท)" row={name} />}
                  value={row.priceMin}
                  onChange={(priceMin) => {
                    setRow(index, { priceMin });
                  }}
                />
                <NumberBox
                  context={context}
                  field={`${field}.priceMaxSatang`}
                  label={<RowLabel text="ราคาสูงสุด (บาท)" row={name} />}
                  value={row.priceMax}
                  onChange={(priceMax) => {
                    setRow(index, { priceMax });
                  }}
                />
              </div>
              <GroupError context={context} field={field} />
            </li>
          );
        })}
      </ol>
      <GroupError context={context} field="offers" />
      <Button
        small
        variant="secondary"
        disabled={form.offers.length >= MAX_OFFERS}
        onClick={() => {
          onChange({ ...form, offers: [...form.offers, emptyOffer(nextRowId(form.offers))] });
        }}
      >
        เพิ่มแพ็กเกจ
      </Button>
    </section>
  );
}

export function TariffSection({ context, form, onChange }: SectionProps): ReactNode {
  const setTier = (index: number, patch: Partial<TierRow>): void => {
    onChange({
      ...form,
      tiers: form.tiers.map((row, i) => (i === index ? { ...row, ...patch } : row)),
    });
  };
  return (
    <section className="card">
      <h2 className="card__title">ค่าไฟการไฟฟ้า</h2>
      <NumberBox
        context={context}
        field="tariff.serviceChargeSatang"
        label="ค่าบริการรายเดือน (บาท)"
        value={form.serviceCharge}
        onChange={(serviceCharge) => {
          onChange({ ...form, serviceCharge });
        }}
      />
      <h3 className="subtitle">อัตราค่าไฟแต่ละขั้น</h3>
      <ol className="row-list">
        {form.tiers.map((row, index) => {
          const name = `ขั้น ${String(index + 1)}`;
          const field = `tariff.tiers.${String(index)}`;
          const last = index === form.tiers.length - 1;
          return (
            <li key={row.id} className="row-card">
              <div className="row-card__head">
                <span className="row-card__title">{tierRangeText(form.tiers, index)}</span>
                <Button
                  small
                  variant="ghost"
                  disabled={form.tiers.length <= MIN_TARIFF_TIERS}
                  onClick={() => {
                    onChange({ ...form, tiers: form.tiers.filter((_, i) => i !== index) });
                  }}
                >
                  ลบ <span className="sr-only">{name}</span>
                </Button>
              </div>
              <div className="grid">
                {last ? (
                  <p className="tier-open">ขึ้นไป</p>
                ) : (
                  <NumberBox
                    context={context}
                    field={`${field}.uptoKwh`}
                    label={<RowLabel text="ถึงหน่วยที่" row={name} />}
                    value={row.upto}
                    onChange={(upto) => {
                      setTier(index, { upto });
                    }}
                  />
                )}
                <NumberBox
                  context={context}
                  field={`${field}.centisatangPerKwh`}
                  label={<RowLabel text="บาท/หน่วย" row={name} />}
                  value={row.rate}
                  onChange={(rate) => {
                    setTier(index, { rate });
                  }}
                />
              </div>
              <GroupError context={context} field={field} />
            </li>
          );
        })}
      </ol>
      <GroupError context={context} field="tariff.tiers" />
      <Button
        small
        variant="secondary"
        disabled={form.tiers.length >= MAX_TARIFF_TIERS}
        onClick={() => {
          // A new tier goes before the open-ended last one, which keeps "ขึ้นไป".
          const tiers = [...form.tiers];
          tiers.splice(tiers.length - 1, 0, { id: nextRowId(tiers), upto: '', rate: '' });
          onChange({ ...form, tiers });
        }}
      >
        เพิ่มขั้น
      </Button>
      <div className="grid section-gap">
        <NumberBox
          context={context}
          field="tariff.ftCentisatangPerKwh"
          label="ค่า Ft (บาท/หน่วย)"
          hint="ติดลบได้"
          signed
          value={form.ft}
          onChange={(ft) => {
            onChange({ ...form, ft });
          }}
        />
        <NumberBox
          context={context}
          field="tariff.vatBasisPoints"
          label="VAT (%)"
          value={form.vat}
          onChange={(vat) => {
            onChange({ ...form, vat });
          }}
        />
      </div>
    </section>
  );
}

export function ProductionSection({ context, form, onChange }: SectionProps): ReactNode {
  return (
    <section className="card">
      <h2 className="card__title">การผลิตไฟ</h2>
      <div className="grid">
        <NumberBox
          context={context}
          field="yieldWhPerKwpDay"
          label="ผลิตไฟเฉลี่ย (kWh ต่อ kWp ต่อวัน)"
          value={form.yieldKwh}
          onChange={(yieldKwh) => {
            onChange({ ...form, yieldKwh });
          }}
        />
        <NumberBox
          context={context}
          field="yieldVariationBp"
          label="ความผันผวนรายเดือน (%)"
          hint="เดือนที่แดดดีหรือแย่ต่างจากค่าเฉลี่ยได้เท่าไร"
          value={form.variation}
          onChange={(variation) => {
            onChange({ ...form, variation });
          }}
        />
        <NumberBox
          context={context}
          field="panelWatt"
          label="ขนาดแผงต่อแผ่น (W)"
          value={form.panelWatt}
          onChange={(panelWatt) => {
            onChange({ ...form, panelWatt });
          }}
        />
      </div>
    </section>
  );
}

const SHARE_LABELS: Readonly<Record<DaytimeUse, string>> = {
  most: 'ใช้ไฟกลางวันมาก (%)',
  some: 'ใช้ไฟกลางวันปานกลาง (%)',
  little: 'ใช้ไฟกลางวันน้อย (%)',
};

const LOAD_LABELS: Readonly<Record<PlannedLoad, string>> = {
  ev: 'รถยนต์ไฟฟ้า (kWh/เดือน)',
  air_conditioner: 'แอร์เพิ่ม (kWh/เดือน)',
};

export function UsageSection({ context, form, onChange }: SectionProps): ReactNode {
  return (
    <section className="card">
      <h2 className="card__title">พฤติกรรมการใช้ไฟ</h2>
      <h3 className="subtitle">ไฟที่ใช้ตอนกลางวัน เทียบกับทั้งเดือน</h3>
      <div className="grid">
        {(['most', 'some', 'little'] as const).map((use) => (
          <NumberBox
            key={use}
            context={context}
            field={`daytimeShareBp.${use}`}
            label={SHARE_LABELS[use]}
            value={form.shares[use]}
            onChange={(value) => {
              onChange({ ...form, shares: { ...form.shares, [use]: value } });
            }}
          />
        ))}
      </div>
      <GroupError context={context} field="daytimeShareBp" />
      <h3 className="subtitle">ไฟที่เพิ่มต่อเดือน</h3>
      <div className="grid">
        {(['ev', 'air_conditioner'] as const).map((load) => (
          <NumberBox
            key={load}
            context={context}
            field={`plannedLoadKwh.${load}`}
            label={LOAD_LABELS[load]}
            value={form.loads[load]}
            onChange={(value) => {
              onChange({ ...form, loads: { ...form.loads, [load]: value } });
            }}
          />
        ))}
      </div>
    </section>
  );
}

export function ExportSection({ context, form, onChange }: SectionProps): ReactNode {
  return (
    <section className="card">
      <h2 className="card__title">ราคารับซื้อไฟคืน</h2>
      <NumberBox
        context={context}
        field="exportCentisatangPerKwh"
        label="ราคารับซื้อ (บาท/หน่วย)"
        value={form.exportRate}
        onChange={(exportRate) => {
          onChange({ ...form, exportRate });
        }}
      />
    </section>
  );
}
