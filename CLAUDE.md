# CLAUDE.md — DS (值班系統)

## 版本號必升規範

- 每次程式碼或功能更新（非純文件調整），commit / push 前**必須**依 SemVer 更新 [package.json](package.json) 的 `version`（並同步 [package-lock.json](package-lock.json) 頂端兩處 `version`）：
  - 大改／架構變更升 `X.0.0`、新功能升 `x.Y.0`、修 bug／微調升 `x.y.Z`。
- `Header.tsx` 與 `Feedback.tsx` 會直接讀取 `package.json` 的 `version`。
- 每次升版都要在 [src/changelog.ts](src/changelog.ts) 最上面加一筆更新項目（右上角「？」會顯示），用使用者看得懂的話寫。
- 本 repo 附有 `.githooks/pre-push` 防呆檢查（啟用指令：`git config core.hooksPath .githooks`）。

## 院內造字字型（`HospitalEUDC`）統一規範

本專案與 `his-bridge`、`tung-dr-helper`、`ENT-list` 共用同一套院內造字字型規範，調整字型或新增樣式時必須遵守：

1. **字型來源**：統一載入 HIS Bridge 提供的 `/fonts/hospital-eudc.ttf`（主檔位於 `his-bridge/fonts/hospital-eudc.ttf`），不可各自引入不同造字檔。
2. **`@font-face` 宣告**：[src/index.css](src/index.css) 固定使用 `font-family: "HospitalEUDC"; unicode-range: U+E000-F8FF; font-display: swap;`，並依序提供 `wpb005`、`wpb128`、`wpb265`、`wpi018` 與 `127.0.0.1:8080` 備援。
3. **`font-family` 一律排第一順位**：`--font-sans`、`--font-mono` 及任何自訂 `font-family` 都必須把 `"HospitalEUDC"` 放在**第一位**（例如 `"HospitalEUDC", "JetBrains Mono", ...`），不可排在系統字型或 Web Font 後面，避免 `U+E000–U+F8FF` 造字區被系統字型搶先渲染成方框或不一致字形。
4. **造字與缺字**：造字對照、缺字補法的完整規則見 `his-bridge` 的 `HANDOVER.md` 8.3：造字一律由 HIS Bridge 轉成標準字，前端不做對照表；[src/index.css](src/index.css) 另有一行 `text=` 補 Noto Sans TC 缺的字，要和其他專案一致。

## 開啟即更新

- [src/appUpdate.ts](src/appUpdate.ts) 由 Rix、Luna、Vitas 共用同一份，改了三邊要一起改；Syn 是 `his-bridge/web/index.html` 裡的對應版本（比對 `/api/page-version`）。
- 打開、切回來、或閒置時比對 `version.json`，有新版就重新載入；離開滿 30 分鐘回來一律重新載入。有打到一半的內容、處理中、雲端還沒存完，或讀不到版本時不重新載入。
- **新增會自動儲存的輸入欄要標 `data-autosave`**：邊打邊存或搜尋框用 `"live"`，離開欄位才存用 `"blur"`。沒標的會被當成草稿，打過字後就不會自動更新。
- 轉圈圖示用 `animate-spin` 或 `aria-busy="true"`，更新程式靠它判斷是否處理中。
