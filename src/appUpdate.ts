// 不打斷自動更新提示（方案 A）。Rix、Luna、Vitas 共用同一份，Syn 是 web/index.html 裡的對應版本。
// - 絕不自動強制 location.reload()、也不因離開 30 分鐘就踢回開場畫面
// - 偵測到新版本時背景預先啟用新 Service Worker，並在右下角顯示輕量「有新版本 [更新]」膠囊由使用者決定何時套用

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

function showUpdatePill(latest: string, onApply: () => Promise<void>, onDismiss: () => void) {
  const id = "mediva-update-pill";
  if (document.getElementById(id)) return;

  const isDark = () =>
    document.documentElement.dataset.theme === "dark" ||
    document.documentElement.classList.contains("dark");

  const wrap = document.createElement("div");
  wrap.id = id;
  wrap.setAttribute("role", "status");
  wrap.setAttribute("aria-live", "polite");
  const applyThemeStyle = () => {
    const dark = isDark();
    wrap.style.background = dark ? "rgba(28, 32, 38, 0.86)" : "rgba(255, 255, 255, 0.88)";
    wrap.style.border = dark ? "1px solid rgba(255,255,255,0.14)" : "1px solid rgba(15,23,42,0.1)";
    wrap.style.color = dark ? "#f1f5f9" : "#1e293b";
  };
  Object.assign(wrap.style, {
    position: "fixed",
    right: "16px",
    bottom: "calc(16px + env(safe-area-inset-bottom))",
    zIndex: "160",
    display: "inline-flex",
    alignItems: "center",
    gap: "8px",
    padding: "6px 8px 6px 14px",
    borderRadius: "999px",
    backdropFilter: "blur(18px) saturate(1.4)",
    WebkitBackdropFilter: "blur(18px) saturate(1.4)",
    boxShadow: "0 8px 28px rgba(0, 0, 0, 0.16)",
    fontSize: "12px",
    fontWeight: "600",
    fontFamily: "inherit",
    transition: "background-color 0.2s ease, border-color 0.2s ease, color 0.2s ease",
  });
  applyThemeStyle();
  const themeObserver = new MutationObserver(() => {
    if (!wrap.isConnected) {
      themeObserver.disconnect();
      return;
    }
    applyThemeStyle();
  });
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme"] });

  const label = document.createElement("span");
  label.textContent = "有新版本";

  const btn = document.createElement("button");
  btn.type = "button";
  btn.textContent = "更新";
  Object.assign(btn.style, {
    height: "28px",
    padding: "0 12px",
    border: "none",
    borderRadius: "999px",
    background: "var(--main, var(--primary, #128098))",
    color: "#ffffff",
    fontSize: "12px",
    fontWeight: "700",
    cursor: "pointer",
    fontFamily: "inherit",
  });
  btn.addEventListener("click", async () => {
    btn.disabled = true;
    btn.textContent = "更新中…";
    await onApply();
  });

  const close = document.createElement("button");
  close.type = "button";
  close.setAttribute("aria-label", "關閉更新提示");
  close.textContent = "×";
  Object.assign(close.style, {
    width: "26px",
    height: "26px",
    border: "none",
    borderRadius: "999px",
    background: "transparent",
    color: "inherit",
    opacity: "0.65",
    fontSize: "16px",
    lineHeight: "1",
    cursor: "pointer",
    display: "grid",
    placeItems: "center",
  });
  close.addEventListener("click", () => {
    themeObserver.disconnect();
    wrap.remove();
    onDismiss();
  });

  wrap.append(label, btn, close);
  wrap.dataset.ver = latest;
  document.body.appendChild(wrap);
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
      showUpdatePill(
        latest,
        async () => {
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
        },
        () => {
          dismissedBuild = latest;
        },
      );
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
