export type IconStyle = 'pro' | 'mascot';
export type InstallPlatform = 'ios' | 'android' | 'windows';

/** 決定顯示哪一套重新安裝步驟；其他系統（Mac、Linux）沒有準備步驟，回傳 null。 */
export function installPlatform(userAgent: string, maxTouchPoints: number): InstallPlatform | null {
  if (/Android/i.test(userAgent)) return 'android';
  // iPad 的 Safari 會自稱 Mac，用觸控點數分辨
  if (/iPad|iPhone|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)) return 'ios';
  if (/Windows/.test(userAgent)) return 'windows';
  return null;
}

/** 已安裝成 app 才需要引導重新安裝；一般瀏覽器分頁回傳 null。 */
export function installedPlatform(): InstallPlatform | null {
  const standalone = (navigator as any).standalone === true || window.matchMedia('(display-mode: standalone)').matches;
  return standalone ? installPlatform(navigator.userAgent, navigator.maxTouchPoints) : null;
}

/** 專用連結；iPhone 主畫面 app 與 Safari 的設定不共用，圖示只能靠網址帶過去。 */
export function homeIconLink(href: string, style: IconStyle): string {
  return new URL(`./?icon=${style}`, href).href;
}

/** 從舊網址的已安裝 app 跳轉過來（跳轉頁會帶 ?moved=app）才要提示重新安裝；讀完就把參數拿掉，按過「之後再說」七天內不再提示。 */
export function takeMovedPlatform(laterKey: string): InstallPlatform | null {
  if (typeof window === 'undefined') return null;
  const url = new URL(window.location.href);
  const moved = url.searchParams.get('moved');
  if (moved === null) return null;
  url.searchParams.delete('moved');
  window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  if (moved !== 'app') return null;
  const later = Number(localStorage.getItem(laterKey)) || 0;
  return Date.now() - later < 7 * 86400000 ? null : installPlatform(navigator.userAgent, navigator.maxTouchPoints);
}
