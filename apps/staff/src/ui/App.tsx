import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { SignedInStaff } from '../domain/staff.ts';
import type { ApiFailure, StaffApi } from '../infrastructure/api-client.ts';
import type { LiffPort } from '../infrastructure/liff-port.ts';
import type { ReloginGuard } from '../infrastructure/relogin-guard.ts';
import { Button, Notice, Spinner } from './components/controls.tsx';
import { Screen } from './components/Layout.tsx';
import { failureText } from './messages.ts';
import { NotStaff } from './NotStaff.tsx';
import { withSignIn } from './session.ts';
import { StaffPages } from './StaffPages.tsx';

export interface AppDeps {
  readonly liff: LiffPort;
  readonly api: StaffApi;
  readonly reloginGuard: ReloginGuard;
  /** The page's address, for LINE Login to return to. */
  readonly currentUrl: () => string;
  readonly reload: () => void;
  readonly copy: ((text: string) => Promise<void>) | undefined;
}

type Phase =
  | { readonly name: 'starting' }
  | { readonly name: 'redirecting' }
  | { readonly name: 'liff_failed' }
  | { readonly name: 'signin_failed' }
  | { readonly name: 'me_failed'; readonly failure: ApiFailure }
  | { readonly name: 'not_staff'; readonly enrolmentCode: string }
  | { readonly name: 'staff'; readonly me: SignedInStaff };

/**
 * Starts LIFF, signs in if needed, then asks the API who this is. Staff get the pages; anyone
 * else gets their enrolment code to send to a manager (ADR 0003 §3).
 */
export function App({ liff, api, reloginGuard, currentUrl, reload, copy }: AppDeps): ReactNode {
  const [phase, setPhase] = useState<Phase>({ name: 'starting' });

  // Called once per load at most (withSignIn reports only the first 401).
  const signInAgain = useCallback(() => {
    if (!reloginGuard.claim()) {
      setPhase({ name: 'signin_failed' });
      return;
    }
    setPhase({ name: 'redirecting' });
    // Inside LINE the SDK signs in by itself on load and `login` is not available there.
    if (liff.isInClient()) {
      reload();
      return;
    }
    liff.logout();
    liff.login(currentUrl());
  }, [liff, reloginGuard, currentUrl, reload]);

  const session = useMemo(() => withSignIn(api, signInAgain), [api, signInAgain]);

  const loadMe = useCallback(async (): Promise<Phase | null> => {
    const result = await session.me();
    if (!result.ok) {
      // A 401 has already started signing in again.
      return result.error.kind === 'unauthenticated'
        ? null
        : { name: 'me_failed', failure: result.error };
    }
    return result.value.kind === 'staff'
      ? { name: 'staff', me: result.value }
      : { name: 'not_staff', enrolmentCode: result.value.enrolmentCode };
  }, [session]);

  useEffect(() => {
    let active = true;
    // Read through a function: the flag changes while the awaits below are pending.
    const isActive = (): boolean => active;
    liff.init().then(
      async () => {
        if (!isActive()) return;
        if (!liff.isLoggedIn()) {
          setPhase({ name: 'redirecting' });
          liff.login(currentUrl());
          return;
        }
        const next = await loadMe();
        if (isActive() && next !== null) setPhase(next);
      },
      () => {
        if (isActive()) setPhase({ name: 'liff_failed' });
      },
    );
    return () => {
      active = false;
    };
  }, [liff, loadMe, currentUrl]);

  const retryMe = (): void => {
    setPhase({ name: 'starting' });
    void loadMe().then((next) => {
      if (next !== null) setPhase(next);
    });
  };

  switch (phase.name) {
    case 'starting':
      return (
        <Screen title="กำลังเปิด">
          <Spinner />
        </Screen>
      );
    case 'redirecting':
      return (
        <Screen title="กำลังเข้าสู่ระบบ">
          <Spinner label="กำลังไปหน้าเข้าสู่ระบบ LINE…" />
        </Screen>
      );
    case 'liff_failed':
      return (
        <Screen title="เปิดหน้านี้ไม่สำเร็จ">
          <Notice tone="error" title="เชื่อมต่อ LINE ไม่ได้">
            <p>ลองเปิดหน้านี้ใหม่อีกครั้ง</p>
          </Notice>
          <Button onClick={reload}>ลองใหม่</Button>
        </Screen>
      );
    case 'signin_failed':
      return (
        <Screen title="เข้าสู่ระบบไม่สำเร็จ">
          <Notice tone="error" title="LINE ยืนยันตัวตนไม่ผ่าน">
            <p>รอสักครู่แล้วลองใหม่ ถ้ายังไม่ได้ให้แจ้งผู้ดูแล</p>
          </Notice>
          <Button onClick={reload}>ลองใหม่</Button>
        </Screen>
      );
    case 'me_failed': {
      const text = failureText(phase.failure);
      return (
        <Screen title="โหลดข้อมูลไม่สำเร็จ">
          <Notice tone="error" title={text.title}>
            <p>{text.message}</p>
          </Notice>
          <Button onClick={retryMe}>ลองใหม่</Button>
        </Screen>
      );
    }
    case 'not_staff':
      return <NotStaff enrolmentCode={phase.enrolmentCode} copy={copy} />;
    case 'staff':
      return <StaffPages me={phase.me} api={session} />;
  }
}
