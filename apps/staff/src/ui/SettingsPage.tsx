import { useCallback, useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import { formatThaiDateTime } from '../domain/format.ts';
import {
  STARTING_FORM,
  focusField,
  formField,
  formFromSettings,
  isFormField,
  problemText,
  sectionOf,
  settingsFromForm,
  type FieldProblem,
  type SettingsForm,
} from '../domain/settings.ts';
import type { SettingsVersion, SettingsView } from '../domain/staff.ts';
import type { ApiFailure, StaffApi } from '../infrastructure/api-client.ts';
import { Button, Notice, Spinner } from './components/controls.tsx';
import { Screen } from './components/Layout.tsx';
import { failureText, type FailureText } from './messages.ts';
import {
  ExportSection,
  OffersSection,
  ProductionSection,
  TariffSection,
  UsageSection,
  type FieldsContext,
} from './SettingsFields.tsx';
import { SettingsPreview } from './SettingsPreview.tsx';

type ViewState =
  | { readonly status: 'loading' }
  | { readonly status: 'failed'; readonly failure: ApiFailure }
  | { readonly status: 'ready'; readonly view: SettingsView };

interface SaveFailure {
  readonly text: FailureText;
  /** Someone saved in between: the only way on is to load their version. */
  readonly stale: boolean;
}

function SettingsEditor({
  api,
  view,
  onSaved,
  onReload,
}: {
  readonly api: StaffApi;
  readonly view: SettingsView;
  readonly onSaved: () => void;
  readonly onReload: () => void;
}): ReactNode {
  const id = useId();
  const stored = view.current?.estimator ?? null;
  const [form, setForm] = useState<SettingsForm>(() =>
    stored === null ? STARTING_FORM : formFromSettings(stored),
  );
  const [basedOn, setBasedOn] = useState<number | null>(view.current?.version ?? null);
  const [problem, setProblem] = useState<FieldProblem | null>(null);
  const [failure, setFailure] = useState<SaveFailure | null>(null);
  const [saved, setSaved] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const build = useMemo(() => settingsFromForm(form), [form]);
  const context: FieldsContext = { id, problem };

  // Take the person to the box that needs fixing.
  useEffect(() => {
    if (problem !== null) document.getElementById(`${id}-${focusField(problem.field)}`)?.focus();
  }, [id, problem]);

  const change = (next: SettingsForm): void => {
    setForm(next);
    setSaved(null);
  };

  const save = (): void => {
    setFailure(null);
    setSaved(null);
    if (!build.ok) {
      setProblem({ field: build.field, message: build.message });
      return;
    }
    setProblem(null);
    setBusy(true);
    void api.saveSettings(basedOn, build.settings).then((result) => {
      setBusy(false);
      if (result.ok) {
        setBasedOn(result.value.version);
        setSaved(result.value.version);
        onSaved();
        return;
      }
      const error = result.error;
      const field =
        error.kind === 'validation' && error.field !== null ? formField(error.field) : '';
      if (isFormField(field)) {
        setProblem({ field, message: problemText(field) });
        return;
      }
      setFailure({
        text: failureText(error),
        stale: error.kind === 'conflict' && error.reason === 'settings_changed',
      });
    });
  };

  return (
    <>
      {view.current !== null && stored === null ? (
        <Notice tone="error" title="ราคาที่บันทึกไว้ใช้ไม่ได้แล้ว">
          <p>ใส่ค่าตั้งต้นไว้ให้แทน ตรวจแล้วบันทึกใหม่</p>
        </Notice>
      ) : null}
      {stored === null ? (
        <Notice tone="info">
          <p>ใส่ค่าที่ใช้กันทั่วไปไว้ให้ก่อน ตรวจให้ถูกแล้วค่อยบันทึก ส่วนค่า Ft ขนาดแผง และแพ็กเกจ ต้องใส่เอง</p>
        </Notice>
      ) : null}
      <form
        className="form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <OffersSection context={context} form={form} onChange={change} />
        <TariffSection context={context} form={form} onChange={change} />
        <ProductionSection context={context} form={form} onChange={change} />
        <UsageSection context={context} form={form} onChange={change} />
        <ExportSection context={context} form={form} onChange={change} />
        <SettingsPreview build={build} />
        <section className="card">
          {problem === null ? null : (
            <Notice tone="error" title="ยังบันทึกไม่ได้">
              <p>
                {sectionOf(problem.field)}: {problem.message}
              </p>
            </Notice>
          )}
          {failure === null ? null : (
            <Notice tone="error" title={failure.text.title}>
              <p>{failure.text.message}</p>
              {failure.stale ? (
                <Button small variant="secondary" onClick={onReload}>
                  โหลดราคาล่าสุด
                </Button>
              ) : null}
            </Notice>
          )}
          {saved === null ? null : (
            <Notice tone="success" title="บันทึกแล้ว ลูกค้าจะเห็นราคาใหม่ทันที">
              <p>เวอร์ชัน {saved}</p>
            </Notice>
          )}
          <Button type="submit" busy={busy}>
            บันทึกราคา
          </Button>
        </section>
      </form>
    </>
  );
}

function History({ versions }: { readonly versions: readonly SettingsVersion[] }): ReactNode {
  return (
    <section className="card">
      <h2 className="card__title">ประวัติการแก้ไข</h2>
      {versions.length === 0 ? (
        <p className="muted">ยังไม่เคยบันทึก</p>
      ) : (
        <ul className="history">
          {versions.map((entry) => (
            <li key={entry.version} className="history__item">
              <span className="history__version">เวอร์ชัน {entry.version}</span>
              <span className="muted">
                {formatThaiDateTime(entry.savedAt)} · {entry.savedBy}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function leadFor(view: SettingsView): string {
  const current = view.current;
  if (current === null) return 'ยังไม่ได้ตั้งราคา ลูกค้าจะยังไม่เห็นราคาประเมินจนกว่าจะบันทึก';
  return `ใช้อยู่ตอนนี้: เวอร์ชัน ${String(current.version)} บันทึกเมื่อ ${formatThaiDateTime(current.savedAt)} โดย ${current.savedBy}`;
}

/**
 * The figures the estimator uses (managers only, ADR 0003 §7). Staff type normal units; the page
 * checks them with the domain, shows what customers would see, and saves a new version.
 */
export function SettingsPage({
  nav,
  api,
}: {
  readonly nav: ReactNode;
  readonly api: StaffApi;
}): ReactNode {
  const [state, setState] = useState<ViewState>({ status: 'loading' });

  const fetchView = useCallback(async (): Promise<ViewState> => {
    const result = await api.getSettings();
    return result.ok
      ? { status: 'ready', view: result.value }
      : { status: 'failed', failure: result.error };
  }, [api]);

  useEffect(() => {
    let active = true;
    void fetchView().then((next) => {
      if (active) setState(next);
    });
    return () => {
      active = false;
    };
  }, [fetchView]);

  const reload = (): void => {
    setState({ status: 'loading' });
    void fetchView().then(setState);
  };

  // After a save the form already holds what was saved; only the version line and history move.
  const refresh = (): void => {
    void fetchView().then((next) => {
      if (next.status === 'ready') setState(next);
    });
  };

  return (
    <Screen
      title="ตั้งค่าราคา"
      nav={nav}
      lead={state.status === 'ready' ? leadFor(state.view) : undefined}
    >
      {state.status === 'loading' ? <Spinner /> : null}
      {state.status === 'failed' ? (
        <Notice tone="error" title={failureText(state.failure).title}>
          <p>{failureText(state.failure).message}</p>
          <Button small variant="secondary" onClick={reload}>
            ลองใหม่
          </Button>
        </Notice>
      ) : null}
      {state.status === 'ready' ? (
        <>
          <SettingsEditor api={api} view={state.view} onSaved={refresh} onReload={reload} />
          <History versions={state.view.history} />
        </>
      ) : null}
    </Screen>
  );
}
