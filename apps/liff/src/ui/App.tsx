import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { loginReturnUrl } from '../domain/source.ts';
import type { SurveyConfig } from '../domain/survey.ts';
import type { ApiFailure, SurveyApi } from '../infrastructure/api-client.ts';
import type { LocatePosition } from '../infrastructure/geolocation.ts';
import type { LiffPort } from '../infrastructure/liff-port.ts';
import type { Basemap } from './map/basemaps.ts';
import { Button, Notice, PhoneLink, Spinner } from './components/controls.tsx';
import { Screen } from './components/Layout.tsx';
import { failureText } from './messages.ts';
import { Wizard } from './Wizard.tsx';

/**
 * Shown while the config is unknown (a failed config load has no business details). JE's
 * public contact, from docs/api.md.
 */
export const FALLBACK_BUSINESS = { name: 'JE Solar', phone: '0935982979' } as const;

export interface AppDeps {
  readonly liff: LiffPort;
  readonly api: SurveyApi;
  readonly locate: LocatePosition;
  readonly basemaps: readonly Basemap[];
  readonly source: () => string | null;
  /** The page's address, for LINE Login to return to. */
  readonly currentUrl: () => string;
  readonly reload: () => void;
  readonly copy: ((text: string) => Promise<void>) | undefined;
}

type Boot = 'starting' | 'redirecting' | 'failed' | 'ready';
type ConfigState =
  | { readonly status: 'loading' }
  | { readonly status: 'failed'; readonly failure: ApiFailure }
  | { readonly status: 'ready'; readonly config: SurveyConfig };

/**
 * Starts LIFF and loads the survey config in parallel. Outside LINE without a session the SDK
 * sends the customer to LINE Login first; inside LINE they are always logged in.
 */
export function App({
  liff,
  api,
  locate,
  basemaps,
  source,
  currentUrl,
  reload,
  copy,
}: AppDeps): ReactNode {
  const [boot, setBoot] = useState<Boot>('starting');
  const [configState, setConfigState] = useState<ConfigState>({ status: 'loading' });

  const fetchConfig = useCallback(async (): Promise<ConfigState> => {
    const result = await api.getConfig();
    return result.ok
      ? { status: 'ready', config: result.value }
      : { status: 'failed', failure: result.error };
  }, [api]);

  const retryConfig = (): void => {
    setConfigState({ status: 'loading' });
    void fetchConfig().then(setConfigState);
  };

  useEffect(() => {
    let active = true;
    liff.init().then(
      () => {
        if (!active) return;
        if (!liff.isLoggedIn() && !liff.isInClient()) {
          setBoot('redirecting');
          liff.login(loginReturnUrl(currentUrl(), source()));
          return;
        }
        setBoot('ready');
      },
      () => {
        if (active) setBoot('failed');
      },
    );
    void fetchConfig().then((state) => {
      if (active) setConfigState(state);
    });
    return () => {
      active = false;
    };
  }, [liff, fetchConfig, currentUrl, source]);

  const relogin = useCallback(() => {
    setBoot('redirecting');
    liff.login(loginReturnUrl(currentUrl(), source()));
  }, [liff, currentUrl, source]);

  if (boot === 'redirecting') {
    return (
      <Screen brandName={FALLBACK_BUSINESS.name} title="กำลังเข้าสู่ระบบ LINE">
        <Spinner label="กำลังพาไปเข้าสู่ระบบ LINE…" />
      </Screen>
    );
  }

  const business = configState.status === 'ready' ? configState.config.business : FALLBACK_BUSINESS;

  if (boot === 'failed') {
    return (
      <Screen
        brandName={business.name}
        title="เปิดหน้านี้ไม่สำเร็จ"
        footer={
          <div className="actions__row">
            <Button onClick={reload} wide>
              ลองอีกครั้ง
            </Button>
          </div>
        }
      >
        <Notice tone="error" title="เชื่อมต่อ LINE ไม่สำเร็จ">
          <p>กรุณาเปิดหน้านี้จากแชต LINE ของ {business.name} อีกครั้ง หรือโทรหาเรา</p>
          <div className="notice__actions">
            <PhoneLink phone={business.phone} />
          </div>
        </Notice>
      </Screen>
    );
  }

  if (configState.status === 'failed') {
    const text = failureText(configState.failure);
    return (
      <Screen
        brandName={business.name}
        title="โหลดข้อมูลไม่สำเร็จ"
        footer={
          <div className="actions__row">
            <Button onClick={retryConfig} wide>
              ลองอีกครั้ง
            </Button>
          </div>
        }
      >
        <Notice tone="error" title={text.title}>
          <p>{text.message}</p>
          <p>หรือโทรหาวิศวกรของเราได้โดยตรง</p>
          <div className="notice__actions">
            <PhoneLink phone={business.phone} />
          </div>
        </Notice>
      </Screen>
    );
  }

  if (boot === 'starting' || configState.status === 'loading') {
    return (
      <Screen brandName={business.name} title="ประเมินโซล่าเซลล์ฟรี">
        <Spinner label="กำลังโหลด…" />
      </Screen>
    );
  }

  return (
    <Wizard
      config={configState.config}
      api={api}
      liff={liff}
      locate={locate}
      basemaps={basemaps}
      source={source}
      relogin={relogin}
      copy={copy}
    />
  );
}
