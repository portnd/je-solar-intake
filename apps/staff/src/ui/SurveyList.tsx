import { INTAKE_STATUSES } from '@je-solar/domain/contract';
import type { ReactNode } from 'react';
import { billText, estimateText, formatBaht, formatThaiDateTime } from '../domain/format.ts';
import { ROOF_LABELS, STATUS_LABELS } from '../domain/labels.ts';
import type { IntakeSummary } from '../domain/staff.ts';
import { Button, Notice, Spinner, StatusBadge } from './components/controls.tsx';
import { Screen } from './components/Layout.tsx';
import { failureText } from './messages.ts';
import type { SurveyList as SurveyListModel } from './use-survey-list.ts';

const FILTERS = [null, ...INTAKE_STATUSES] as const;

function SurveyCard({
  survey,
  onOpen,
}: {
  readonly survey: IntakeSummary;
  readonly onOpen: () => void;
}): ReactNode {
  return (
    <li>
      <button type="button" className="survey-card" onClick={onOpen}>
        <span className="survey-card__head">
          <span className="ref">{survey.referenceCode}</span>
          <StatusBadge status={survey.status} />
        </span>
        <span className="survey-card__time">{formatThaiDateTime(survey.createdAt)}</span>
        <span className="facts">
          <span className="facts__row">
            <span className="facts__label">ค่าไฟ</span>
            <span>{billText(survey.usageKind, survey.billAmountSatang)}</span>
          </span>
          <span className="facts__row">
            <span className="facts__label">หลังคา</span>
            <span>{ROOF_LABELS[survey.roofType]}</span>
          </span>
          <span className="facts__row">
            <span className="facts__label">ราคาประเมิน</span>
            <span>{estimateText(survey.estimate)}</span>
          </span>
          {survey.quoteSatang === null ? null : (
            <span className="facts__row">
              <span className="facts__label">ราคาที่เสนอ</span>
              <span>{formatBaht(survey.quoteSatang)} บาท</span>
            </span>
          )}
        </span>
      </button>
    </li>
  );
}

/** Every survey, newest first, filtered by status (ADR 0003 §4: the list holds no location). */
export function SurveyList({
  nav,
  list,
  onOpen,
}: {
  readonly nav: ReactNode;
  readonly list: SurveyListModel;
  readonly onOpen: (reference: string) => void;
}): ReactNode {
  const firstFailed = list.failure?.page === 'first';
  return (
    <Screen title="งานสำรวจ" nav={nav}>
      <div className="chips" role="group" aria-label="กรองตามสถานะ">
        {FILTERS.map((status) => (
          <button
            key={status ?? 'all'}
            type="button"
            className="chip"
            aria-pressed={list.filter === status}
            onClick={() => {
              list.setFilter(status);
            }}
          >
            {status === null ? 'ทั้งหมด' : STATUS_LABELS[status]}
          </button>
        ))}
      </div>

      {list.loading === 'first' ? <Spinner /> : null}

      {list.failure === null ? null : (
        <Notice tone="error" title={failureText(list.failure.error).title}>
          <p>{failureText(list.failure.error).message}</p>
          <Button small variant="secondary" onClick={list.retry}>
            ลองใหม่
          </Button>
        </Notice>
      )}

      {list.loading === null && !firstFailed && list.items.length === 0 ? (
        <p className="empty">{list.filter === null ? 'ยังไม่มีงานสำรวจ' : 'ไม่มีงานในสถานะนี้'}</p>
      ) : null}

      {list.items.length === 0 ? null : (
        <ul className="survey-list">
          {list.items.map((survey) => (
            <SurveyCard
              key={survey.referenceCode}
              survey={survey}
              onOpen={() => {
                onOpen(survey.referenceCode);
              }}
            />
          ))}
        </ul>
      )}

      {list.nextCursor !== null && list.failure === null ? (
        <div className="row row--center">
          <Button variant="secondary" onClick={list.loadMore} busy={list.loading === 'more'}>
            โหลดเพิ่ม
          </Button>
        </div>
      ) : null}
    </Screen>
  );
}
