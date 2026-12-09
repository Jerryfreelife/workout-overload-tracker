# GAS 系統架構

## 模組結構（`src/` 為 GAS 執行期目錄）

- `src/appsscript.json`：GAS V8 設定、時區 `Asia/Taipei`、Web App 執行身分（`USER_DEPLOYING`）與存取權限（`MYSELF`）。
- `src/00_Config.gs`：工作表名稱、4 表欄位 Schema、ACWR 門檻、停滯門檻與預設動作種子清單。
- `src/01_SheetRepo.gs`：`initSpreadsheet()` 一鍵初始化與批次讀寫封裝（嚴禁於迴圈內呼叫 `SpreadsheetApp`）。
- `src/02_MetricsEngine.gs`：無副作用純計算引擎（`calcVolume`、`calcE1RM`、`calcCardioLoad`、`calcACWR`、`combineFatigueStatus`、`evaluateStrengthPR`、`detectPlateau`、`summarizeWeeklyMuscleSets`、`summarizeWeeklyMetrics`、`sanitizeCellText`）。
- `src/03_WebApp.gs`：`doGet()` 入口與前後端 RPC 端點（`getInitState`、`logStrengthSet`、`logCardioSession`、`deleteLastLog`、`apiDispatcher`）。
- `src/04_Triggers.gs`：每週日 21:00 自動彙整 `Weekly_Summary`（`runWeeklySummary`、`setupWeeklyTrigger`）與選配 Gmail 週報。
- `src/Index.html`：純原生 HTML5 + CSS + Vanilla JS 手機優先單頁介面（無建置步驟、零外部 CDN）。
- `src/99_Tests.gs`：GAS 內建單元測試套件（`runAllTests()`，涵蓋 5 項驗收案例）。

## 寫入安全與防重複路徑

1. 前端在提交前鎖定按鈕並為該筆表單產生唯一 `client_req_id`（網路失敗重試沿用同一 ID，成功或修改內容後重置）。
2. 後端於 `LockService.getScriptLock().tryLock(10000)` 內檢查最近 30 筆紀錄：
   - 同 `client_req_id` 且輸入簽章一致：冪等回傳既有紀錄，不重複寫列。
   - 同 `client_req_id` 但輸入簽章不同：回傳 `IDEMPOTENCY_CONFLICT` 錯誤且零寫入。
3. 文字欄位經 `sanitizeCellText()` 防範試算表公式注入，寫入後於 `finally` 釋放鎖前執行 `SpreadsheetApp.flush()`。
4. 相關資料規範見 [DATA_SCHEMA.md](DATA_SCHEMA.md)，部署與讀回流程見 [DEPLOYMENT.md](DEPLOYMENT.md)。
