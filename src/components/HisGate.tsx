import { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { auth, googleProvider } from '../firebase';
import BrandName from './BrandName';
import UnlockScreen, { GoogleButton, PinForm } from './UnlockScreen';
import { ScopePicker } from './HisModals';
import { isBedFillOn, isHisPinKept, loadHisConfig, needsHisPin, saveHisConfig, skipHisPin, verifyHisAccess } from '../services/hisService';

export type GateStep = 'login' | 'pin' | 'scope';

/** 進到主畫面之前的幾步：Google 登入 → PIN → 選擇要帶入的病人。同一頁只換內容，最後標誌才飛回頁首 */
export default function HisGate({ step, mascot, onStep, onDone }: { step: GateStep; mascot: boolean; onStep: (step: GateStep) => void; onDone: () => void; key?: string }) {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const login = async () => {
    setIsLoading(true);
    setError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (e: any) {
      if (e.code !== 'auth/popup-closed-by-user') setError('登入失敗，請再試一次');
    } finally {
      setIsLoading(false);
    }
  };

  const name = <><BrandName /><small>值班</small></>;
  if (step === 'login') return (
    <UnlockScreen mascot={mascot} title={name}>
      <GoogleButton onClick={login} disabled={isLoading} />
      <div className="pin-error" role="alert">{error}</div>
      {import.meta.env.DEV && <button type="button" className="pin-skip" onClick={() => { window.location.search = '?preview&his=1'; }}>本機測試帳號（假資料）</button>}
    </UnlockScreen>
  );
  if (step === 'pin') return (
    <UnlockScreen mascot={mascot} title={name}>
      <PinForm
        probe={needsHisPin()}
        kept={isHisPinKept()}
        verify={(pin, keep) => verifyHisAccess(loadHisConfig().baseUrl, pin, keep)}
        onDone={() => (isBedFillOn() ? onDone() : onStep('scope'))}
      >
        <button type="button" className="pin-skip" onClick={() => { skipHisPin(); onDone(); }}>略過</button>
      </PinForm>
    </UnlockScreen>
  );
  return (
    <UnlockScreen mascot={mascot} wide title="要帶入哪些病人？" note="新增時輸入床號就會帶入。之後在「設定 → 院內連線」更改。">
      <ScopeForm onDone={onDone} />
    </UnlockScreen>
  );
}

function ScopeForm({ onDone }: { onDone: () => void }) {
  const [cfg, setCfg] = useState(loadHisConfig);
  return (
    <>
      <ScopePicker cfg={cfg} onChange={patch => setCfg(c => ({ ...c, ...patch }))} />
      <button
        type="button"
        className="btn-main w-full h-12 mt-5 rounded-full text-sm font-medium disabled:opacity-45"
        disabled={!cfg.depts.length && !cfg.wards.length}
        onClick={() => { saveHisConfig({ ...cfg, bedFill: true }); onDone(); }}
      >
        完成
      </button>
      <button type="button" className="pin-skip" onClick={onDone}>略過</button>
    </>
  );
}
