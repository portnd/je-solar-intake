import { useState, type ReactNode } from 'react';
import { Button } from './components/controls.tsx';
import { Screen } from './components/Layout.tsx';

type CopyState = 'idle' | 'copied' | 'failed';

/** Someone signed in with LINE who is not on the team list yet (ADR 0003 §3). */
export function NotStaff({
  enrolmentCode,
  copy,
}: {
  readonly enrolmentCode: string;
  readonly copy: ((text: string) => Promise<void>) | undefined;
}): ReactNode {
  const [state, setState] = useState<CopyState>('idle');

  const onCopy = (): void => {
    if (copy === undefined) {
      setState('failed');
      return;
    }
    copy(enrolmentCode).then(
      () => {
        setState('copied');
      },
      () => {
        setState('failed');
      },
    );
  };

  return (
    <Screen title="ยังไม่มีชื่อในทีม" lead="บัญชี LINE นี้ยังไม่อยู่ในรายชื่อทีมงาน">
      <section className="card">
        <p>ส่งรหัสนี้ให้ผู้ดูแล เพื่อเพิ่มชื่อคุณเข้าทีม</p>
        <p className="code-box" aria-label="รหัสของคุณ">
          {enrolmentCode}
        </p>
        <div className="row">
          <Button onClick={onCopy} variant={state === 'copied' ? 'secondary' : 'primary'}>
            {state === 'copied' ? 'คัดลอกแล้ว' : 'คัดลอกรหัส'}
          </Button>
        </div>
        {state === 'failed' ? (
          <p className="hint" role="alert">
            คัดลอกไม่ได้ กดค้างที่รหัสเพื่อคัดลอกเอง
          </p>
        ) : null}
        <p className="hint">พอผู้ดูแลเพิ่มชื่อแล้ว เปิดหน้านี้ใหม่อีกครั้ง</p>
      </section>
    </Screen>
  );
}
