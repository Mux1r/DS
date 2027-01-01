// 不打斷自動更新提示（方案 A）。Rix、Luna、Vitas 共用同一份，Syn 是 web/index.html 裡的對應版本。
// - 絕不自動強制 location.reload()、也不因離開 30 分鐘就踢回開場畫面
// - 偵測到新版本時背景預先啟用新 Service Worker，並在頂部中央以動態島風格跳出「有新版本 [立即更新]」通知膠囊由使用者決定何時套用

const JUST_UPDATED = "app_just_updated";
const CHECK_COOLDOWN_MS = 60_000;
const PERIODIC_CHECK_MS = 15 * 60_000;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** 剛因新版本重新載入過就回傳 true（只回報一次），讓畫面可以跳「已更新」提示。 */
export function consumeJustUpdated(): boolean {
  const hit = sessionStorage.getItem(JUST_UPDATED) === __BUILD_ID__;
  if (hit) sessionStorage.removeItem(JUST_UPDATED);
  return hit;
}

/** 伺服器上的版本；離線或讀不到回 null。 */
async function latestBuild(): Promise<string | null> {
  try {
    const res = await fetch(`./version.json?t=${Date.now()}`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    return res.ok ? ((await res.json()).buildId ?? null) : null;
  } catch {
    return null;
  }
}

/** 背景先讓新的 Service Worker 接手，點更新時立刻就能換到新版。 */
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
    // ignore SW update failures
  }
}

function ensureIslandStyles() {
  const styleId = "mediva-update-pill-style";
  if (document.getElementById(styleId)) return;
  const st = document.createElement("style");
  st.id = styleId;
  st.textContent = `
@keyframes mediva-island-in {
  0% { opacity: 0; transform: translate(-50%, -22px) scale(0.72); }
  100% { opacity: 1; transform: translate(-50%, 0) scale(1); }
}
@keyframes mediva-island-out {
  0% { opacity: 1; transform: translate(-50%, 0) scale(1); }
  100% { opacity: 0; transform: translate(-50%, -16px) scale(0.84); }
}
@keyframes mediva-island-pulse {
  0%, 100% { box-shadow: 0 0 0 0 rgba(56, 189, 248, 0.55); }
  50% { box-shadow: 0 0 0 6px rgba(56, 189, 248, 0); }
}
#mediva-update-pill {
  position: fixed;
  top: calc(10px + env(safe-area-inset-top));
  left: 50%;
  transform: translate(-50%, 0);
  z-index: 9999;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  max-width: calc(100vw - 24px);
  padding: 7px 8px 7px 14px;
  border-radius: 999px;
  background: rgba(15, 20, 28, 0.94);
  -webkit-backdrop-filter: blur(20px) saturate(1.6);
  backdrop-filter: blur(20px) saturate(1.6);
  border: 1px solid rgba(136, 202, 221, 0.36);
  box-shadow: 0 12px 34px rgba(0, 0, 0, 0.34), 0 0 0 1px rgba(255, 255, 255, 0.08) inset;
  color: #f8fafc;
  font-size: 13px;
  font-weight: 600;
  font-family: inherit;
  animation: mediva-island-in 0.42s cubic-bezier(0.22, 1.28, 0.36, 1) both;
}
#mediva-update-pill.closing {
  animation: mediva-island-out 0.18s ease-in forwards;
  pointer-events: none;
}
#mediva-update-pill .mediva-island-dot {
  width: 8px;
  height: 8px;
  border-radius: 999px;
  background: #38bdf8;
  flex-shrink: 0;
  animation: mediva-island-pulse 2s ease-in-out infinite;
}
#mediva-update-pill .mediva-island-label {
  white-space: nowrap;
  letter-spacing: 0.01em;
}
#mediva-update-pill .mediva-island-btn {
  height: 30px;
  padding: 0 14px;
  border: none;
  border-radius: 999px;
  background: var(--main, var(--primary, #128098));
  color: #ffffff;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  font-family: inherit;
  white-space: nowrap;
  flex-shrink: 0;
}
#mediva-update-pill .mediva-island-btn:disabled {
  opacity: 0.7;
  cursor: default;
}
#mediva-update-pill .mediva-island-close {
  width: 26px;
  height: 26px;
  border: none;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  color: rgba(248, 250, 252, 0.78);
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
  display: grid;
  place-items: center;
  flex-shrink: 0;
}
@media (prefers-reduced-motion: reduce) {
  #mediva-update-pill, #mediva-update-pill.closing, #mediva-update-pill .mediva-island-dot {
    animation: none;
  }
}
`;
  document.head.appendChild(st);
}

function showUpdatePill(latest: string, onApply: () => Promise<void>, onDismiss: () => void) {
  const id = "mediva-update-pill";
  if (document.getElementById(id)) return;
  ensureIslandStyles();

  const wrap = document.createElement("div");
  wrap.id = id;
  wrap.setAttribute("role", "status");
  wrap.setAttribute("aria-live", "polite");

  const dot = document.createElement("span");
  dot.className = "mediva-island-dot";
  dot.setAttribute("aria-hidden", "true");

  const label = document.createElement("span");
  label.className = "mediva-island-label";
  label.textContent = "有新版本";

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "mediva-island-btn";
  btn.textContent = "立即更新";
  btn.addEventListener("click", async () => {
    btn.disabled = true;
    btn.textContent = "更新中…";
    await onApply();
  });

  const close = document.createElement("button");
  close.type = "button";
  close.className = "mediva-island-close";
  close.setAttribute("aria-label", "關閉更新提示");
  close.textContent = "×";
  close.addEventListener("click", () => {
    wrap.classList.add("closing");
    setTimeout(() => wrap.remove(), 180);
    onDismiss();
  });

  wrap.append(dot, label, btn, close);
  wrap.dataset.ver = latest;
  document.body.appendChild(wrap);
}

export interface PendingAppUpdate {
  latest: string;
  apply: () => Promise<void>;
  dismiss: () => void;
}

type UpdateListener = (update: PendingAppUpdate | null) => void;
const updateListeners = new Set<UpdateListener>();
let currentPendingUpdate: PendingAppUpdate | null = null;

function setPendingUpdate(next: PendingAppUpdate | null) {
  currentPendingUpdate = next;
  for (const fn of updateListeners) fn(next);
}

/** 訂閱新版本狀態：有訂閱者時交由 App 內建 top bar 融合膠囊呈現，不再另外疊加懸浮島。 */
export function subscribeAppUpdate(listener: UpdateListener): () => void {
  updateListeners.add(listener);
  // 若先前的 DOM 備援膠囊已出現，立即移除改由 top bar 動態島接手
  document.getElementById("mediva-update-pill")?.remove();
  listener(currentPendingUpdate);
  return () => {
    updateListeners.delete(listener);
  };
}

/** settle：點「更新」時先等雲端寫入完成再重新載入。 */
export function setupAutoUpdate(settle?: () => Promise<unknown>) {
  if (import.meta.env.DEV) return;
  let running = false;
  let lastCheck = 0;
  let dismissedBuild: string | null = null;

  async function check() {
    if (running || (lastCheck && Date.now() - lastCheck < CHECK_COOLDOWN_MS)) return;
    running = true;
    lastCheck = Date.now();
    try {
      const latest = await latestBuild();
      if (!latest || latest === __BUILD_ID__ || latest === dismissedBuild) return;
      await activateLatestWorker();
      const apply = async () => {
        try {
          await Promise.race([
            Promise.resolve(settle?.()),
            sleep(8000),
          ]);
        } catch {
          // ignore settle error on explicit user reload
        }
        try { sessionStorage.setItem(JUST_UPDATED, latest); } catch { /* ignore */ }
        window.location.reload();
      };
      const dismiss = () => {
        dismissedBuild = latest;
        setPendingUpdate(null);
      };
      setPendingUpdate({ latest, apply, dismiss });
      // 等待 React 掛載訂閱；若 500ms 後仍無訂閱者（如其他共用此檔的 App）才退回獨立 DOM 膠囊
      setTimeout(() => {
        if (updateListeners.size === 0 && currentPendingUpdate?.latest === latest) {
          showUpdatePill(latest, apply, dismiss);
        }
      }, 500);
    } finally {
      running = false;
    }
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") check();
  });
  setInterval(() => {
    if (document.visibilityState === "visible") check();
  }, PERIODIC_CHECK_MS);

  check();
}
