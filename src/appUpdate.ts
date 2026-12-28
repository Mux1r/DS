// 開啟即更新。Rix、Luna、Vitas 共用同一份，改了要三邊一起改（Syn 是 web/index.html 裡的對應版本）。
// - 打開、切回來、或放著沒人操作時，比對伺服器上的 version.json，有新版就換上並重新載入
// - 離開超過 30 分鐘再回來，沒有新版也重新載入一次
// - 有打到一半的內容、正在處理、或雲端還沒存完時不重新載入，下次回來再試
//
// 會自動儲存的欄位要標 data-autosave，否則打過字就會被當成草稿而一直不更新：
//   "live" 邊打邊存（或搜尋框這種不必保留的）、"blur" 離開欄位才存

const RELOADED_FOR = "app_reloaded_for";
const JUST_UPDATED = "app_just_updated";
const AWAY_MS = 30 * 60_000;
const IDLE_MS = 5 * 60_000;
const IDLE_CHECK_MS = 10 * 60_000;
/** 回來後這段時間內等不到安全的時機就放棄，免得用到一半突然重整 */
const WINDOW_MS = 15_000;
/** 同一個新版本重載後仍是舊的（快取異常），隔這麼久才再試，避免無限重整 */
const RETRY_MS = 5 * 60_000;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** 剛因新版本重新載入過就回傳 true（只回報一次），讓畫面可以跳「已更新」提示。 */
export function consumeJustUpdated(): boolean {
  const hit = sessionStorage.getItem(JUST_UPDATED) === __BUILD_ID__;
  if (hit) sessionStorage.removeItem(JUST_UPDATED);
  return hit;
}

type Field = HTMLInputElement | HTMLTextAreaElement;
const edited = new Set<Field>();
const NOT_TEXT = new Set(["checkbox", "radio", "file", "range", "button", "submit", "search", "password"]);

function hasDraft(): boolean {
  for (const el of edited) {
    if (!el.isConnected) { edited.delete(el); continue; }
    if (el.dataset.autosave === "blur" && el !== document.activeElement) continue;
    // 自動儲存的欄位清空也是一種修改；草稿欄位清空就沒有東西可以弄丟
    if (el.value.trim() || el.dataset.autosave === "blur") return true;
  }
  return false;
}

const isBusy = () =>
  [...document.querySelectorAll('[aria-busy="true"], .animate-spin')].some((el) => el.getClientRects().length > 0);

const canReload = () => document.visibilityState === "visible" && !hasDraft() && !isBusy();

/** 伺服器上的版本；離線或讀不到回 null（這時不重新載入，免得換成打不開的頁面）。 */
async function latestBuild(): Promise<string | null> {
  try {
    const res = await fetch(`./version.json?t=${Date.now()}`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    return res.ok ? ((await res.json()).buildId ?? null) : null;
  } catch {
    return null;
  }
}

/** 等新的 Service Worker 接手，否則重新載入拿到的還是舊快取。 */
async function activateLatestWorker() {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    await reg?.update();
    const sw = reg?.installing ?? reg?.waiting;
    if (!sw) return;
    await Promise.race([
      sleep(20_000),
      new Promise<void>((done) => {
        const check = () => (sw.state === "activated" || sw.state === "redundant") && done();
        sw.addEventListener("statechange", check);
        check();
      }),
    ]);
  } catch {
    // 更新不了 Service Worker 就直接重新載入，由 RETRY_MS 擋住重複嘗試
  }
}

/** settle：等雲端寫入完成的函式；沒寫完就不重新載入。 */
export function setupAutoUpdate(settle?: () => Promise<unknown>) {
  if (import.meta.env.DEV) return;
  let hiddenAt = 0;
  let lastInput = Date.now();
  let touched = false; // 這次載入後有沒有操作過；沒有就不會有待存的內容
  let running = false;

  async function run(away: boolean) {
    if (running) return;
    running = true;
    try {
      const latest = await latestBuild();
      if (!latest) return;
      const isNew = latest !== __BUILD_ID__;
      if (isNew) {
        const [id, at] = (sessionStorage.getItem(RELOADED_FOR) ?? "").split("|");
        if (id === latest && Date.now() - Number(at) < RETRY_MS) return;
        await activateLatestWorker();
      } else if (!away) return;

      const deadline = Date.now() + WINDOW_MS;
      while (Date.now() < deadline) {
        if (canReload()) {
          if (touched) {
            await sleep(600); // 讓防抖中的儲存先送出去
            const saved = await Promise.race([
              Promise.resolve(settle?.()).then(() => true, () => false),
              sleep(8000).then(() => false),
            ]);
            if (!saved) return;
          }
          if (canReload()) {
            if (isNew) {
              sessionStorage.setItem(RELOADED_FOR, `${latest}|${Date.now()}`);
              sessionStorage.setItem(JUST_UPDATED, latest);
            }
            window.location.reload();
            return;
          }
        }
        await sleep(500);
      }
    } finally {
      running = false;
    }
  }

  document.addEventListener("input", (e) => {
    const el = e.target;
    if (!(el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !NOT_TEXT.has(el.type)))) return;
    if (el.dataset.autosave !== "live") edited.add(el);
  }, true);
  for (const type of ["pointerdown", "keydown", "input"])
    document.addEventListener(type, () => { lastInput = Date.now(); touched = true; }, { capture: true, passive: true });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") { hiddenAt = Date.now(); return; }
    run(hiddenAt > 0 && Date.now() - hiddenAt >= AWAY_MS);
  });
  // 電腦上整天開著、沒有切走的分頁
  setInterval(() => {
    if (document.visibilityState === "visible" && Date.now() - lastInput >= IDLE_MS) run(false);
  }, IDLE_CHECK_MS);

  run(false);
}
