import { MAX_STAFF_LABEL_CHARS, STAFF_ROLES, type StaffRole } from '@je-solar/domain/contract';
import { useCallback, useEffect, useId, useState, type ReactNode } from 'react';
import { formatThaiDateTime } from '../domain/format.ts';
import { ROLE_LABELS } from '../domain/labels.ts';
import {
  ENROLMENT_CODE,
  textLength,
  type SignedInStaff,
  type StaffMember,
  type StaffMemberPatch,
} from '../domain/staff.ts';
import type { ApiFailure, StaffApi } from '../infrastructure/api-client.ts';
import { Button, FieldError, Notice, Spinner } from './components/controls.tsx';
import { Screen } from './components/Layout.tsx';
import { failureText, teamFailureText, type FailureText } from './messages.ts';

type MembersState =
  | { readonly status: 'loading' }
  | { readonly status: 'failed'; readonly failure: ApiFailure }
  | { readonly status: 'ready'; readonly members: readonly StaffMember[] };

/** A label as the API will store it: one line, outer spaces trimmed. */
function cleanLabel(value: string): string {
  return value.trim().replace(/\s+/gu, ' ');
}

function labelError(label: string): string | undefined {
  if (label === '') return 'ใส่ชื่อ';
  if (textLength(label) > MAX_STAFF_LABEL_CHARS) return 'ชื่อยาวเกิน 60 ตัวอักษร';
  return undefined;
}

function AddMemberForm({
  api,
  onAdded,
}: {
  readonly api: StaffApi;
  readonly onAdded: (members: readonly StaffMember[], label: string) => void;
}): ReactNode {
  const id = useId();
  const [code, setCode] = useState('');
  const [label, setLabel] = useState('');
  const [role, setRole] = useState<StaffRole>('viewer');
  const [errors, setErrors] = useState<{ code?: string; label?: string }>({});
  const [failure, setFailure] = useState<FailureText | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = (): void => {
    const cleanCode = code.trim();
    const cleanName = cleanLabel(label);
    const next: { code?: string; label?: string } = {};
    if (!ENROLMENT_CODE.test(cleanCode)) {
      next.code = cleanCode === '' ? 'ใส่รหัส' : 'รหัสไม่ถูกต้อง ลองคัดลอกมาใหม่';
    }
    const nameError = labelError(cleanName);
    if (nameError !== undefined) next.label = nameError;
    setErrors(next);
    setFailure(null);
    if (Object.keys(next).length > 0) return;
    setBusy(true);
    void api.addMember({ code: cleanCode, label: cleanName, role }).then((result) => {
      setBusy(false);
      if (!result.ok) {
        setFailure(teamFailureText(result.error));
        return;
      }
      setCode('');
      setLabel('');
      setRole('viewer');
      onAdded(result.value, cleanName);
    });
  };

  return (
    <form
      className="form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div className="field">
        <label className="field__label" htmlFor={`${id}-code`}>
          รหัส
        </label>
        <p className="hint" id={`${id}-code-hint`}>
          รหัสที่เขาส่งมาให้
        </p>
        <input
          id={`${id}-code`}
          className="input input--mono"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          value={code}
          aria-invalid={errors.code !== undefined}
          aria-describedby={`${id}-code-hint${errors.code === undefined ? '' : ` ${id}-code-error`}`}
          onChange={(event) => {
            setCode(event.target.value);
          }}
        />
        <FieldError id={`${id}-code-error`} message={errors.code} />
      </div>
      <div className="field">
        <label className="field__label" htmlFor={`${id}-label`}>
          ชื่อที่ใช้เรียก
        </label>
        <input
          id={`${id}-label`}
          className="input"
          autoComplete="off"
          value={label}
          aria-invalid={errors.label !== undefined}
          aria-describedby={errors.label === undefined ? undefined : `${id}-label-error`}
          onChange={(event) => {
            setLabel(event.target.value);
          }}
        />
        <FieldError id={`${id}-label-error`} message={errors.label} />
      </div>
      <div className="field">
        <label className="field__label" htmlFor={`${id}-role`}>
          สิทธิ์
        </label>
        <select
          id={`${id}-role`}
          className="input"
          value={role}
          onChange={(event) => {
            setRole(STAFF_ROLES.find((r) => r === event.target.value) ?? 'viewer');
          }}
        >
          {STAFF_ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]}
            </option>
          ))}
        </select>
      </div>
      {failure === null ? null : (
        <Notice tone="error" title={failure.title}>
          <p>{failure.message}</p>
        </Notice>
      )}
      <Button type="submit" busy={busy}>
        เพิ่มเข้าทีม
      </Button>
    </form>
  );
}

function MemberRow({
  api,
  member,
  isMe,
  onUpdated,
}: {
  readonly api: StaffApi;
  readonly member: StaffMember;
  readonly isMe: boolean;
  readonly onUpdated: (member: StaffMember) => void;
}): ReactNode {
  const id = useId();
  const [editing, setEditing] = useState(false);
  const [label, setLabel] = useState(member.label);
  const [labelProblem, setLabelProblem] = useState<string | undefined>(undefined);
  const [failure, setFailure] = useState<FailureText | null>(null);
  const [busy, setBusy] = useState(false);

  const update = (patch: StaffMemberPatch, done?: () => void): void => {
    setFailure(null);
    setBusy(true);
    void api.updateMember(member.id, patch).then((result) => {
      setBusy(false);
      if (!result.ok) {
        setFailure(teamFailureText(result.error));
        return;
      }
      onUpdated(result.value);
      done?.();
    });
  };

  const saveLabel = (): void => {
    const clean = cleanLabel(label);
    const problem = labelError(clean);
    setLabelProblem(problem);
    if (problem !== undefined) return;
    update({ label: clean }, () => {
      setEditing(false);
    });
  };

  return (
    <li className={member.active ? 'member' : 'member member--inactive'}>
      <div className="member__head">
        <span className="member__name">
          {member.label}
          {isMe ? <span className="muted"> (คุณ)</span> : null}
        </span>
        <span className={`badge badge--role-${member.role}`}>{ROLE_LABELS[member.role]}</span>
        <span className={member.active ? 'badge badge--active' : 'badge badge--inactive'}>
          {member.active ? 'ใช้งานอยู่' : 'ปิดอยู่'}
        </span>
      </div>
      <p className="muted member__since">เพิ่มเมื่อ {formatThaiDateTime(member.createdAt)}</p>

      {editing ? (
        <div className="field">
          <label className="field__label" htmlFor={`${id}-label`}>
            ชื่อใหม่
          </label>
          <input
            id={`${id}-label`}
            className="input"
            value={label}
            aria-invalid={labelProblem !== undefined}
            aria-describedby={labelProblem === undefined ? undefined : `${id}-label-error`}
            onChange={(event) => {
              setLabel(event.target.value);
            }}
          />
          <FieldError id={`${id}-label-error`} message={labelProblem} />
          <div className="row">
            <Button small onClick={saveLabel} busy={busy}>
              บันทึกชื่อ
            </Button>
            <Button
              small
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setEditing(false);
                setLabel(member.label);
                setLabelProblem(undefined);
              }}
            >
              ยกเลิก
            </Button>
          </div>
        </div>
      ) : (
        <div className="row member__actions">
          <Button
            small
            variant="secondary"
            disabled={busy}
            onClick={() => {
              setEditing(true);
            }}
          >
            แก้ชื่อ
          </Button>
          {isMe ? null : (
            <>
              <label className="sr-only" htmlFor={`${id}-role`}>
                สิทธิ์ของ {member.label}
              </label>
              <select
                id={`${id}-role`}
                className="input input--inline"
                value={member.role}
                disabled={busy}
                onChange={(event) => {
                  const role = STAFF_ROLES.find((r) => r === event.target.value);
                  if (role !== undefined && role !== member.role) update({ role });
                }}
              >
                {STAFF_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
              <Button
                small
                variant={member.active ? 'danger' : 'secondary'}
                busy={busy}
                onClick={() => {
                  update({ active: !member.active });
                }}
              >
                {member.active ? 'ปิดการใช้งาน' : 'เปิดใช้งาน'}
              </Button>
            </>
          )}
        </div>
      )}

      {failure === null ? null : (
        <Notice tone="error" title={failure.title}>
          <p>{failure.message}</p>
        </Notice>
      )}
    </li>
  );
}

/** The team list (managers only): add people by their code, rename, change role, switch off. */
export function TeamPage({
  nav,
  api,
  me,
}: {
  readonly nav: ReactNode;
  readonly api: StaffApi;
  readonly me: SignedInStaff;
}): ReactNode {
  const [state, setState] = useState<MembersState>({ status: 'loading' });
  const [added, setAdded] = useState<string | null>(null);

  const fetchMembers = useCallback(async (): Promise<MembersState> => {
    const result = await api.listMembers();
    return result.ok
      ? { status: 'ready', members: result.value }
      : { status: 'failed', failure: result.error };
  }, [api]);

  useEffect(() => {
    let active = true;
    void fetchMembers().then((next) => {
      if (active) setState(next);
    });
    return () => {
      active = false;
    };
  }, [fetchMembers]);

  return (
    <Screen title="ทีมงาน" nav={nav}>
      <section className="card">
        <h2 className="card__title">เพิ่มคนในทีม</h2>
        {added === null ? null : <Notice tone="success" title={`เพิ่ม ${added} แล้ว`} />}
        <AddMemberForm
          api={api}
          onAdded={(members, label) => {
            setState({ status: 'ready', members });
            setAdded(label);
          }}
        />
      </section>

      <section className="card">
        <h2 className="card__title">รายชื่อ</h2>
        {state.status === 'loading' ? <Spinner /> : null}
        {state.status === 'failed' ? (
          <Notice tone="error" title={failureText(state.failure).title}>
            <p>{failureText(state.failure).message}</p>
            <Button
              small
              variant="secondary"
              onClick={() => {
                setState({ status: 'loading' });
                void fetchMembers().then(setState);
              }}
            >
              ลองใหม่
            </Button>
          </Notice>
        ) : null}
        {state.status === 'ready' ? (
          <ul className="members">
            {state.members.map((member) => (
              <MemberRow
                key={member.id}
                api={api}
                member={member}
                isMe={member.id === me.id}
                onUpdated={(next) => {
                  setState((current) =>
                    current.status === 'ready'
                      ? {
                          status: 'ready',
                          members: current.members.map((m) => (m.id === next.id ? next : m)),
                        }
                      : current,
                  );
                }}
              />
            ))}
          </ul>
        ) : null}
      </section>
    </Screen>
  );
}
