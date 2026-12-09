# workout-overload-tracker

重訓與飛輪「零阻力漸進超負荷與疲勞預警」紀錄器：免付費（NT$0）、免裝 App、可加入手機主畫面的 **Google Apps Script (GAS) Web App + Google Sheets** 個人訓練系統。

## 核心能力

- **3 秒零阻力紀錄**：選動作自動帶入上次重量／次數／組數與停滯提醒，提供 `-{step}`／`+{step}`、`-1`／`+1` 快捷鍵與組間休息計時器（60s / 90s / 120s）。
- **漸進超負荷引擎**：自動計算訓練量（Volume）、Epley 估算 1RM（`reps > 12` 高次數防呆不計 PR）、破紀錄即時提示與連續 3 次訓練日停滯偵測。
- **雙軌 ACWR 疲勞預警**：重訓（kg）與飛輪 Session-RPE（AU）各自獨立計算 7 日急性 / 28 日慢性週均負荷比，並具備 28 天基準期保護（`CALIBRATING`）。
- **防連點與冪等寫入**：前端按鈕鎖定 + UUID `client_req_id`，後端以 `ScriptLock` 與近 30 筆去重防護避免重複寫列，並防範試算表公式注入。

## 本機驗證

使用 Node.js 24 或以上版執行 `npm test`（Windows PowerShell 請使用 `npm.cmd test`）。測試無須安裝額外套件。

PR 標為 Ready 後，GitHub Actions 會執行候選 HEAD 的測試。

## 專案文件

- 工程治理與驗收流程：[AGENTS.md](AGENTS.md)
- 系統架構與前後端互動：[ARCHITECTURE.md](ARCHITECTURE.md)
- 四表 Schema 與 Script Properties：[DATA_SCHEMA.md](DATA_SCHEMA.md)
- 部署、排程與 GAS Release Skill：[DEPLOYMENT.md](DEPLOYMENT.md)

初始化範本版本：`1.2.0`（來源：`Jerryfreelife/GAS-Project-Template`）。
