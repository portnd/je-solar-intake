import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { designerUrl } from '../domain/designer.ts';
import {
  billText,
  formatBaht,
  formatBahtRange,
  formatKw,
  formatThaiDateTime,
  mapsUrl,
} from '../domain/format.ts';
import {
  BATTERY_LABELS,
  DAYTIME_USE_LABELS,
  PHASE_LABELS,
  PLANNED_LOAD_LABELS,
  ROOF_LABELS,
  STATUS_LABELS,
  SYSTEM_LABELS,
} from '../domain/labels.ts';
import type { IntakeDetail, IntakeHistoryEntry, IntakeSummary } from '../domain/staff.ts';
import type { ApiFailure, StaffApi } from '../infrastructure/api-client.ts';
import { Button, Notice, Spinner, StatusBadge } from './components/controls.tsx';
import { Screen } from './components/Layout.tsx';
import { failureText } from './messages.ts';
import { StatusForm } from './StatusForm.tsx';

type DetailState =
  | { readonly status: 'loading' }
  | { readonly status: 'failed'; readonly failure: ApiFailure }
  | { readonly status: 'ready'; readonly detail: IntakeDetail; readonly saved: boolean };

function summaryOf(detail: IntakeDetail): IntakeSummary {
  return {
    referenceCode: detail.referenceCode,
    createdAt: detail.createdAt,
    status: detail.status,
    usageKind: detail.usageKind,
    billAmountSatang: detail.billAmountSatang,
    roofType: detail.roofType,
    estimate: detail.estimate,
    source: detail.source,
    quoteSatang: detail.quoteSatang,
  };
}

function Fact({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="facts__row">
      <dt className="facts__label">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** Text a person typed, or a dash when there is none. Always rendered as text. */
function Typed({ value }: { readonly value: string | null }): ReactNode {
  return value === null ? <span className="muted">—</span> : <span className="typed">{value}</span>;
}

function historyText(entry: IntakeHistoryEntry): string {
  if (entry.action === 'intake.submitted') return 'ลูกค้าส่งแบบสำรวจ';
  if (entry.from !== null && entry.to !== null) {
    return `${STATUS_LABELS[entry.from]} → ${STATUS_LABELS[entry.to]}`;
  }
  return entry.to === null ? 'เปลี่ยนข้อมูล' : `เปลี่ยนเป็น ${STATUS_LABELS[entry.to]}`;
}

function historyBy(entry: IntakeHistoryEntry): string {
  if (entry.by !== null) return entry.by;
  return entry.action === 'intake.submitted' ? 'ลูกค้า' : 'ระบบ';
}

function Answers({ detail }: { readonly detail: IntakeDetail }): ReactNode {
  const estimate = detail.estimate;
  return (
    <dl className="facts">
      <Fact label="ส่งเมื่อ">{formatThaiDateTime(detail.createdAt)}</Fact>
      <Fact label="ค่าไฟ">{billText(detail.usageKind, detail.billAmountSatang)}</Fact>
      <Fact label="ใช้ไฟกลางวัน">{DAYTIME_USE_LABELS[detail.daytimeUse]}</Fact>
      <Fact label="จะเพิ่มอุปกรณ์">
        {detail.plannedLoads.length === 0
          ? 'ไม่ได้ระบุ'
          : detail.plannedLoads.map((load) => PLANNED_LOAD_LABELS[load]).join(', ')}
      </Fact>
      <Fact label="แบตเตอรี่">{BATTERY_LABELS[detail.batteryInterest]}</Fact>
      <Fact label="หลังคา">{ROOF_LABELS[detail.roofType]}</Fact>
      <Fact label="ระบบไฟ">{PHASE_LABELS[detail.phase]}</Fact>
      <Fact label="ราคาประเมิน">
        {estimate.kind === 'estimate'
          ? `${formatKw(estimate.watt)} ${SYSTEM_LABELS[estimate.systemType]} · ${String(estimate.panelCount)} แผง · ${formatBahtRange(estimate.priceSatang)}`
          : 'ยังไม่มีราคา'}
      </Fact>
      {estimate.kind === 'estimate' ? (
        <Fact label="ประหยัดได้">{`${formatBahtRange(estimate.monthlySavingSatang)}/เดือน`}</Fact>
      ) : null}
      <Fact label="ราคาที่เสนอ">
        {detail.quoteSatang === null ? 'ยังไม่ได้เสนอ' : `${formatBaht(detail.quoteSatang)} บาท`}
      </Fact>
      <Fact label="มาจาก">
        <Typed value={detail.source} />
      </Fact>
    </dl>
  );
}

/** One survey: every answer, the pin, the notes and the history. Opening it is audited. */
export function SurveyDetail({
  nav,
  api,
  reference,
  canChangeStatus,
  onBack,
  onChanged,
}: {
  readonly nav: ReactNode;
  readonly api: StaffApi;
  readonly reference: string;
  readonly canChangeStatus: boolean;
  readonly onBack: () => void;
  readonly onChanged: (summary: IntakeSummary) => void;
}): ReactNode {
  const [state, setState] = useState<DetailState>({ status: 'loading' });

  const fetchDetail = useCallback(async (): Promise<DetailState> => {
    const result = await api.getIntake(reference);
    return result.ok
      ? { status: 'ready', detail: result.value, saved: false }
      : { status: 'failed', failure: result.error };
  }, [api, reference]);

  useEffect(() => {
    let active = true;
    void fetchDetail().then((next) => {
      if (active) setState(next);
    });
    return () => {
      active = false;
    };
  }, [fetchDetail]);

  const back = (
    <Button variant="ghost" small onClick={onBack}>
      <span aria-hidden="true">‹</span> กลับไปรายการ
    </Button>
  );

  if (state.status === 'loading') {
    return (
      <Screen title={reference} nav={nav}>
        {back}
        <Spinner />
      </Screen>
    );
  }

  if (state.status === 'failed') {
    const text = failureText(state.failure);
    return (
      <Screen title={reference} nav={nav}>
        {back}
        <Notice tone="error" title={state.failure.kind === 'not_found' ? 'ไม่พบงานนี้' : text.title}>
          <p>{text.message}</p>
          <Button
            small
            variant="secondary"
            onClick={() => {
              setState({ status: 'loading' });
              void fetchDetail().then(setState);
            }}
          >
            ลองใหม่
          </Button>
        </Notice>
      </Screen>
    );
  }

  const { detail } = state;
  return (
    <Screen title={detail.referenceCode} nav={nav}>
      {back}
      <div className="detail-status">
        <StatusBadge status={detail.status} />
        {detail.statusChangedAt === null ? null : (
          <span className="muted">
            {formatThaiDateTime(detail.statusChangedAt)}
            {detail.statusChangedBy === null ? '' : ` โดย ${detail.statusChangedBy}`}
          </span>
        )}
      </div>

      <section className="card">
        <h2 className="card__title">คำตอบของลูกค้า</h2>
        <Answers detail={detail} />
        <div className="designer">
          <a
            className="btn btn--primary"
            href={designerUrl(detail)}
            target="_blank"
            rel="noopener noreferrer"
          >
            เปิดในโปรแกรมออกแบบ
          </a>
          <p className="muted">ใช้ได้บนเครื่องที่เปิดโปรแกรมออกแบบไว้</p>
        </div>
      </section>

      <section className="card">
        <h2 className="card__title">ตำแหน่ง</h2>
        <p>
          <a
            className="map-link"
            href={mapsUrl(detail.location)}
            target="_blank"
            rel="noopener noreferrer"
          >
            เปิดแผนที่
          </a>{' '}
          <span className="muted">
            {detail.location.lat}, {detail.location.lng}
          </span>
        </p>
        <dl className="facts">
          <Fact label="รายละเอียดที่อยู่">
            <Typed value={detail.addressNote} />
          </Fact>
        </dl>
      </section>

      <section className="card">
        <h2 className="card__title">ข้อความ</h2>
        <dl className="facts facts--stack">
          <Fact label="จากลูกค้า">
            <Typed value={detail.customerNote} />
          </Fact>
          <Fact label="บันทึกทีมงาน">
            <Typed value={detail.staffNote} />
          </Fact>
        </dl>
      </section>

      {canChangeStatus ? (
        <section className="card">
          <h2 className="card__title">เปลี่ยนสถานะ</h2>
          {/* Here, not at the top: the manager is looking at the form when it saves. */}
          {state.saved ? <Notice tone="success" title="บันทึกแล้ว" /> : null}
          <StatusForm
            key={`${detail.status}-${String(detail.history.length)}`}
            api={api}
            detail={detail}
            onSaved={(next) => {
              setState({ status: 'ready', detail: next, saved: true });
              onChanged(summaryOf(next));
            }}
          />
        </section>
      ) : null}

      <section className="card">
        <h2 className="card__title">ประวัติ</h2>
        <ol className="timeline">
          {detail.history.map((entry, index) => (
            <li key={`${entry.at}-${String(index)}`} className="timeline__item">
              <span className="timeline__what">{historyText(entry)}</span>
              <span className="muted">
                {formatThaiDateTime(entry.at)} · {historyBy(entry)}
              </span>
            </li>
          ))}
        </ol>
      </section>
    </Screen>
  );
}
