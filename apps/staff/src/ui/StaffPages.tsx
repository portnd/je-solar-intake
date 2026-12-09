import { useState, type ReactNode } from 'react';
import { ROLE_LABELS } from '../domain/labels.ts';
import type { SignedInStaff } from '../domain/staff.ts';
import type { StaffApi } from '../infrastructure/api-client.ts';
import { SettingsPage } from './SettingsPage.tsx';
import { SurveyDetail } from './SurveyDetail.tsx';
import { SurveyList } from './SurveyList.tsx';
import { TeamPage } from './TeamPage.tsx';
import { useSurveyList } from './use-survey-list.ts';

type View =
  | { readonly name: 'list' }
  | { readonly name: 'detail'; readonly reference: string }
  | { readonly name: 'team' }
  | { readonly name: 'settings' };

/** The signed-in pages. The list keeps its filter and pages while a survey is open. */
export function StaffPages({
  me,
  api,
}: {
  readonly me: SignedInStaff;
  readonly api: StaffApi;
}): ReactNode {
  const [view, setView] = useState<View>({ name: 'list' });
  const list = useSurveyList(api);
  const manager = me.role === 'manager';

  const nav = (
    <nav className="nav" aria-label="เมนู">
      <button
        type="button"
        className="nav__link"
        aria-current={view.name === 'list' || view.name === 'detail' ? 'page' : undefined}
        onClick={() => {
          setView({ name: 'list' });
        }}
      >
        งานสำรวจ
      </button>
      {manager ? (
        <button
          type="button"
          className="nav__link"
          aria-current={view.name === 'team' ? 'page' : undefined}
          onClick={() => {
            setView({ name: 'team' });
          }}
        >
          ทีมงาน
        </button>
      ) : null}
      {manager ? (
        <button
          type="button"
          className="nav__link"
          aria-current={view.name === 'settings' ? 'page' : undefined}
          onClick={() => {
            setView({ name: 'settings' });
          }}
        >
          ราคา
        </button>
      ) : null}
      <span className="nav__me">
        {me.label} · {ROLE_LABELS[me.role]}
      </span>
    </nav>
  );

  switch (view.name) {
    case 'list':
      return (
        <SurveyList
          nav={nav}
          list={list}
          onOpen={(reference) => {
            setView({ name: 'detail', reference });
          }}
        />
      );
    case 'detail':
      return (
        <SurveyDetail
          nav={nav}
          api={api}
          reference={view.reference}
          canChangeStatus={manager}
          onBack={() => {
            setView({ name: 'list' });
          }}
          onChanged={list.replace}
        />
      );
    case 'team':
      return <TeamPage nav={nav} api={api} me={me} />;
    case 'settings':
      return <SettingsPage nav={nav} api={api} />;
  }
}
