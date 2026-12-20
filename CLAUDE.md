# CLAUDE.md — DS (值班系統)

## 院內造字字型（`HospitalEUDC`）統一規範

本專案與 `his-bridge`、`tung-dr-helper`、`ENT-list` 共用同一套院內造字字型規範，調整字型或新增樣式時必須遵守：

1. **字型來源**：統一載入 HIS Bridge 提供的 `/fonts/hospital-eudc.ttf`（主檔位於 `his-bridge/fonts/hospital-eudc.ttf`），不可各自引入不同造字檔。
2. **`@font-face` 宣告**：[src/index.css](src/index.css) 固定使用 `font-family: "HospitalEUDC"; unicode-range: U+E000-F8FF; font-display: swap;`，並依序提供 `wpb005`、`wpb128`、`wpb265`、`wpi018` 與 `127.0.0.1:8080` 備援。
3. **`font-family` 一律排第一順位**：`--font-sans`、`--font-mono` 及任何自訂 `font-family` 都必須把 `"HospitalEUDC"` 放在**第一位**（例如 `"HospitalEUDC", "JetBrains Mono", ...`），不可排在系統字型或 Web Font 後面，避免 `U+E000–U+F8FF` 造字區被系統字型搶先渲染成方框或不一致字形。
