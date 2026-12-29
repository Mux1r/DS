import { useSyncExternalStore } from 'react';
import { JUST_MOVED, MOVED_PLATFORM } from './homeIcon';

// 有沒有裝成 app，設定按鈕和安裝提醒都看這裡。Rixvia、Pheluna、Vitas 同一份，Synaphis 在 his-bridge/web/index.html，要一起改。
const standalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true;

let installed = typeof window !== 'undefined' && !JUST_MOVED && !MOVED_PLATFORM && standalone(); // 從舊圖示過來的視窗（包含裡面再開的）也是 standalone，但新網址還沒裝
const listeners = new Set<() => void>();
const set = (value: boolean) => {
  installed = value;
  listeners.forEach(run => run());
};

if (typeof window !== 'undefined') {
  window.addEventListener('appinstalled', () => set(true));
  window.addEventListener('beforeinstallprompt', () => set(false)); // 瀏覽器說還能裝，就是沒裝
  // 裝過了又用瀏覽器打開：Chrome 查得到（manifest 要列 related_applications），iPhone 查不到
  if (!installed && !(window as any).__installPrompt) {
    (navigator as any).getInstalledRelatedApps?.().then((apps: unknown[]) => { if (apps.length) set(true); }).catch(() => {});
  }
}

const subscribe = (run: () => void) => {
  listeners.add(run);
  return () => { listeners.delete(run); };
};
export const useInstalled = () => useSyncExternalStore(subscribe, () => installed);

/** 選過「不再提醒」就不再自動跳出，設定裡的「安裝 App」還在。 */
export const INSTALL_OFF_KEY = 'pheluna_install_off';
export const isInstallOff = () => {
  try { return localStorage.getItem(INSTALL_OFF_KEY) === '1'; } catch { return false; }
};
