import {
  MAX_CUSTOMER_NOTE_CHARS,
  SURVEY_WINDOWS,
  type SurveySlot,
  type SurveyWindow,
} from '@je-solar/domain/contract';
import { useId, useMemo, useState, type ReactNode } from 'react';
import { surveyDateOptions, thaiDateLabel, thaiDateParts } from '../../domain/dates.ts';
import { maxSlots } from '../../domain/draft.ts';
import { WINDOW_LABELS } from '../../domain/labels.ts';
import { FieldError, StepActions, TextAreaField } from '../components/controls.tsx';
import { CalendarIcon } from '../components/icons.tsx';
import { Screen } from '../components/Layout.tsx';
import type { StepProps } from './step-props.ts';

const sameSlot = (a: SurveySlot, b: SurveySlot): boolean =>
  a.date === b.date && a.window === b.window;

function sortSlots(slots: readonly SurveySlot[]): SurveySlot[] {
  const order = (slot: SurveySlot): string =>
    `${slot.date}:${String(SURVEY_WINDOWS.indexOf(slot.window))}`;
  return [...slots].sort((a, b) => order(a).localeCompare(order(b)));
}

/**
 * Step 7: up to three preferred visits, each a date and a morning or afternoon. Dates run from
 * tomorrow to the API's limit, counted from the API's Bangkok date, not the phone's.
 */
export function ScheduleStep({
  config,
  draft,
  errors,
  progress,
  update,
  next,
  back,
}: StepProps): ReactNode {
  const id = useId();
  const dates = useMemo(
    () => surveyDateOptions(config.today, config.maxSurveyDaysAhead),
    [config.today, config.maxSurveyDaysAhead],
  );
  const [selectedDate, setSelectedDate] = useState<string | null>(
    () => draft.surveySlots[0]?.date ?? null,
  );
  const limit = maxSlots(config);
  const slots = draft.surveySlots;
  const full = slots.length >= limit;

  const toggle = (slot: SurveySlot): void => {
    const chosen = slots.some((existing) => sameSlot(existing, slot));
    if (chosen) {
      update({ surveySlots: slots.filter((existing) => !sameSlot(existing, slot)) });
    } else if (!full) {
      update({ surveySlots: sortSlots([...slots, slot]) });
    }
  };

  return (
    <Screen
      brandName={config.business.name}
      progress={progress}
      title="วันที่สะดวกให้เข้าสำรวจ"
      lead={`เลือกได้สูงสุด ${String(limit)} ช่วงเวลา วิศวกรจะยืนยันวันนัดในแชต`}
      footer={<StepActions onBack={back} onNext={next} nextLabel="ตรวจสอบข้อมูล" />}
    >
      <fieldset className="group">
        <legend className="group__legend">1. เลือกวัน</legend>
        <div className="dates" role="list">
          {dates.map((date) => {
            const parts = thaiDateParts(date);
            const count = slots.filter((slot) => slot.date === date).length;
            return (
              <div role="listitem" key={date}>
                <button
                  type="button"
                  className={date === selectedDate ? 'date date--selected' : 'date'}
                  aria-pressed={date === selectedDate}
                  aria-label={`${thaiDateLabel(date)}${count > 0 ? ` (เลือกแล้ว ${String(count)} ช่วง)` : ''}`}
                  onClick={() => {
                    setSelectedDate(date);
                  }}
                >
                  <span className="date__weekday">{parts.weekday}</span>
                  <span className="date__day">{parts.day}</span>
                  <span className="date__month">{parts.month}</span>
                  {count > 0 ? <span className="date__dot" aria-hidden="true" /> : null}
                </button>
              </div>
            );
          })}
        </div>
      </fieldset>

      <fieldset className="group" disabled={selectedDate === null}>
        <legend className="group__legend">
          2. เลือกช่วงเวลา
          {selectedDate === null ? null : (
            <span className="group__sub"> {thaiDateLabel(selectedDate)}</span>
          )}
        </legend>
        {selectedDate === null ? <p className="group__hint">แตะเลือกวันด้านบนก่อน</p> : null}
        <div className="windows">
          {SURVEY_WINDOWS.map((window: SurveyWindow) => {
            const slot = { date: selectedDate ?? '', window };
            const chosen =
              selectedDate !== null && slots.some((existing) => sameSlot(existing, slot));
            return (
              <button
                key={window}
                type="button"
                className={chosen ? 'window window--chosen' : 'window'}
                aria-pressed={chosen}
                disabled={selectedDate === null || (full && !chosen)}
                onClick={() => {
                  toggle(slot);
                }}
              >
                {WINDOW_LABELS[window]}
              </button>
            );
          })}
        </div>
        {full ? (
          <p className="group__hint">เลือกครบ {limit} ช่วงแล้ว ลบช่วงที่เลือกด้านล่างเพื่อเปลี่ยน</p>
        ) : null}
      </fieldset>

      <section className="chosen" aria-labelledby={`${id}-chosen`}>
        <h2 className="chosen__title" id={`${id}-chosen`}>
          <CalendarIcon /> ช่วงที่เลือก ({slots.length}/{limit})
        </h2>
        {slots.length === 0 ? (
          <p className="chosen__empty">ยังไม่ได้เลือก</p>
        ) : (
          <ul className="chosen__list">
            {slots.map((slot) => (
              <li key={`${slot.date}:${slot.window}`} className="chosen__item">
                <span>
                  {thaiDateLabel(slot.date)} · {WINDOW_LABELS[slot.window]}
                </span>
                <button
                  type="button"
                  className="chosen__remove"
                  aria-label={`ลบ ${thaiDateLabel(slot.date)} ${WINDOW_LABELS[slot.window]}`}
                  onClick={() => {
                    toggle(slot);
                  }}
                >
                  ลบ
                </button>
              </li>
            ))}
          </ul>
        )}
        <FieldError id={`${id}-slots-error`} message={errors.surveySlots} />
      </section>

      <TextAreaField
        label="หมายเหตุถึงวิศวกร"
        value={draft.note}
        max={MAX_CUSTOMER_NOTE_CHARS}
        placeholder="เช่น โทรหาก่อนเข้าบ้าน มีสุนัข หรือที่จอดรถ"
        error={errors.note}
        onChange={(note) => {
          update({ note });
        }}
      />
    </Screen>
  );
}
