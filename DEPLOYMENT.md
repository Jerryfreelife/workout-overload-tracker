# GAS 部署與維運

本機測試使用 Node.js 24+（`npm.cmd test`），無須 GAS target、clasp 登入或額外服務。

## 共用 Skill

| Skill | 使用時機 | 權威文件及來源 |
| --- | --- | --- |
| GAS Release | 需要連線、讀取或同步 GAS source、調整發布、執行函式或驗收實際資料與 UI 時 | 直接讀取 [GAS Release Skill](.agents/skills/gas-release/SKILL.md)。 |
| Sheets Safety | 設計、審查或執行需防止重複寫入、維持跨表一致或支援中斷續跑的 Google Sheets 操作 | 讀取 [Sheets Safety Skill](.agents/skills/sheets-safety/SKILL.md)；欄位以 [DATA_SCHEMA.md](DATA_SCHEMA.md) 為準。 |

Windows 命令及 source equality 用法見 [技術參考](CODEX_GAS_INTEGRATION_SPEC_20261020.md)。

## 專案部署設定

- **Source Root**：`src/`
- **Web App 權限**：預設 `executeAs: USER_DEPLOYING`、`access: MYSELF`（個人訓練紀錄最小權限，手機登入本人 Google 帳號即可直接加入主畫面使用）。
- **私有綁定隔離**：`.clasp.json` 僅在 `$env:TEMP` 隔離工作區建立，禁止提交至 Git 儲存庫。
- **首次雲端啟用步驟**：
  1. 在 GAS 編輯器執行 `initSpreadsheet()` 建立 4 張工作表與預設種子動作（若未先執行，首次開啟 Web App 亦會自動初始化）。
  2. 執行 `runAllTests()` 驗證 GAS 環境 5 項單元測試全數 PASS。
  3. 選配：執行 `setupWeeklyTrigger()` 啟用每週日 21:00 自動彙整；如需收信週報，於 Script Properties 設定 `WEEKLY_REPORT_EMAIL`。
  4. 部署為 Web App，於手機瀏覽器開啟連結並「加入主畫面」。

## 驗收與發版檢核

- 本機與 GitHub Actions CI 皆以 `npm test`（Node.js 24+）驗證全部單元測試（含 `src/99_Tests.gs` 五項必過案例、Sheets Safety 測試與前端契約）。
- GAS 寫入與部署均須在 `$env:TEMP` 隔離工作區執行，並以 `tools/gas-workspace-equality.mjs` 驗證讀回程式碼與 `appsscript.json` 一致。

