---
name: gas-release
description: Use when a task needs to connect to Google Apps Script, read or synchronize source, change deployments or settings, execute functions, or verify live data or UI.
---

# GAS Release

依 [AGENTS.md](../../../AGENTS.md) 確認任務模式與授權。從 [DEPLOYMENT.md](../../../DEPLOYMENT.md) 及當次任務取得專案設定與範圍。實際 Script ID、部署及資料綁定只從已授權的專案資料取得。`REPO_ONLY` 到 GitHub 候選與本機驗證為止。

## 選擇通道與登入

- 依當次授權、目標及所需能力選用最短的合法通道。沿用目前仍有效的同目標證據，只核對本次操作。缺少某項能力時，繼續完成其他獨立工作。
- Work 使用當次可用的 [Google 官方 Apps Script Editor](https://script.google.com/home) 或已授權的 [Apps Script API](https://developers.google.com/apps-script/api/reference/rest)。以專案私下提供的 Script ID 核實目標，避免依同名判定。已登入且權限符合即可繼續。
- 遇正常登入頁、session 過期、2FA 或 OAuth 時，使用平台支援的官方瀏覽器安全接手，讓 PO 親自輸入秘密並決定授權。回到代理後核實帳戶、Script ID 與實際操作權限。只要求任務必要的權限。勿要求經聊天傳遞秘密，勿搬移 tokens、cookies 或憑證。
- 僅在持續 CAPTCHA、明確拒絕、缺少必要的合法安全接手介面、無法核實目標，或通道確實無法執行必要操作時，依 `STOP_ONCE` 停止該路徑並記錄原因。正常登入挑戰先走安全接手。遇安全限制不得繞過或反覆送出被拒的請求。
- Windows PowerShell 使用 `clasp.cmd`，維持 ExecutionPolicy 與現有憑證保護。需要登入時由 PO 在授權的 Windows 環境循 clasp 官方登入流程操作，完成後以同一合法通道續行。執行命令與 TEMP workspace 依 [Windows 技術參考](../../../CODEX_GAS_INTEGRATION_SPEC_20261020.md)。如需交接，只交付候選 SHA、未完成操作與已有證據。

## 授權與證據

按實際副作用分類。每項遠端操作須符合當次任務、目標及權限。登入或 OAuth 成功只建立通道身分，唯讀授權仍只允許讀取。測試連線時維持原有存取設定，只讀取任務所需項目，避免開啟可能觸發寫入的 Web App 或執行函式。

| 操作 | 所需證據 |
| --- | --- |
| 唯讀 | 從核實的 Script ID 取得所需的原始碼或既有部署中繼資料。工具版本、登入或顯示帳號僅供診斷。 |
| Source 寫入 | 核實候選 SHA、寫入範圍與有效授權。寫入後核對同目標的 HEAD 原始碼，完整更新時包含 manifest 與未改檔。 |
| 版本與部署 | 依各動作的授權讀回目標版本、部署與受影響的執行身分或存取設定。Source HEAD equality 只證明原始碼。 |
| Runtime | 查明實際執行路徑、副作用與 HEAD 或版本。以獲准的執行紀錄及實際結果證明。 |
| 設定與資料 | 核實實際使用者及綁定。依授權讀回受影響的 Properties、Trigger 或資料。編輯器可讀僅證明專案讀取。 |
| UI | 在正確目標及帳號觀察本次涉及的畫面或互動。先核對 UI 動作是否會觸發執行或寫入。 |

## 寫入與回報

1. 在獲准寫入前核對目標、候選與寫入範圍。保留相應前像，寫前重新確認無意外變動。若完整替換 source，保留未改檔與 manifest；缺少候選 manifest 時沿用同目標已確認的前像，沒有可靠前像就暫停。確認 HEAD 寫入對既有 runtime 的實際影響及授權。
2. 完成寫入後從同一目標獨立讀回必要內容，與候選或預期狀態比對。可信的 Editor 或 API 讀回已覆蓋範圍即足夠。需要檔案比對時沿用專案 equality 工具，另核對該工具未涵蓋的 manifest。
3. 失敗、中斷或結果未知時先讀回，核對實際狀態再決定是否仍需操作。若無法核對，記錄結果未知並停止該路徑。
4. 只驗收受影響行為及必要失敗情境。回報操作、脫敏目標、候選 SHA、通道、讀回及實測範圍。未執行填 `NOT_RUN`，實際阻塞填 `BLOCKED` 並附原因。
