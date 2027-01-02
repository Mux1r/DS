export type IconStyle = 'pro' | 'pro-light' | 'mascot';
export type InstallPlatform = 'ios' | 'android' | 'windows';

/** 決定顯示哪一套重新安裝步驟；其他系統（Mac、Linux）沒有準備步驟，回傳 null。 */
export function installPlatform(userAgent: string, maxTouchPoints: number): InstallPlatform | null {
  if (/Android/i.test(userAgent)) return 'android';
  // iPad 的 Safari 會自稱 Mac，用觸控點數分辨
  if (/iPad|iPhone|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)) return 'ios';
  if (/Windows/.test(userAgent)) return 'windows';
  return null;
}

/** 專用連結；iPhone 主畫面 app 與 Safari 的設定不共用，圖示只能靠網址帶過去。 */
export function homeIconLink(href: string, style: IconStyle): string {
  return new URL(`./?icon=${style}`, href).href;
}

/** 舊網址的搬家頁按過來會帶 ?moved=：app 是從已安裝的舊 app 開的，web 是一般瀏覽器；install 是在步驟裡按了「用瀏覽器安裝」。讀完就把參數拿掉。 */
function takeMoved(): 'app' | 'web' | 'install' | null {
  if (typeof window === 'undefined') return null;
  const url = new URL(window.location.href);
  const moved = url.searchParams.get('moved');
  if (moved === null) return null;
  url.searchParams.delete('moved');
  window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  return moved === 'app' || moved === 'web' || moved === 'install' ? moved : null;
}

const OLD_APP_KEY = 'pheluna_from_old_app'; // 這個視窗是舊 app 開的，重新整理後也要記得
const moved = takeMoved();

function fromOldApp(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (moved === 'app') sessionStorage.setItem(OLD_APP_KEY, '1');
    return sessionStorage.getItem(OLD_APP_KEY) !== null;
  } catch {
    return moved === 'app';
  }
}

/** 剛從舊網址按過來，這次載入要協助安裝。 */
export const JUST_MOVED = moved !== null;
/** 這個視窗是舊 app 開的，要教他重新安裝；沒有準備步驟的系統是 null，改走 MOVED_INSTALL。 */
export const MOVED_PLATFORM = fromOldApp() ? installPlatform(navigator.userAgent, navigator.maxTouchPoints) : null;
/** 剛從舊網址過來、還沒裝過的，直接帶他選圖示安裝。 */
export const MOVED_INSTALL = JUST_MOVED && !MOVED_PLATFORM;
/** 自己按「用瀏覽器安裝」來的，選過「不再提醒」也要帶他裝。 */
export const ASKED_INSTALL = moved === 'install';

/** 登入前看過重新安裝步驟，登入後就不再跳一次。 */
export const movedGuide = { seen: false };
