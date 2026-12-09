---
name: sheets-safety
description: Use to design, review, or perform Google Sheets writes that must prevent duplicate operations, keep related tabs or files consistent, or recover safely after interruption.
---

# Sheets Safety

## 寫入前

- 依 [AGENTS.md](../../../AGENTS.md) 核對當次授權、身分、環境、試算表 ID、工作表 ID、欄位版本與允許的範圍。唯讀或 `REPO_ONLY` 不寫入、不新建測試表。只讀必要欄列；測試用合成資料，不把憑證、真實資料或未脫敏前像放進 Git 或回報。
- 先定義權威表、主鍵及跨表不變條件（例如每筆主資料只對應一筆明細且金額相符）。核對鍵唯一、欄位型別及受影響資料版本。不可用列號、執行時間或每次重生的 UUID 辨識同一業務操作。用重試間固定的操作鍵綁定正規化輸入或其摘要，並讓各步驟可由穩定鍵讀回。
- 在共用寫入鎖內重讀鍵、版本與目標，再比對和寫入。Apps Script 同一專案的共用寫入可用 [ScriptLock](https://developers.google.com/apps-script/reference/lock/lock-service)；未取得鎖不寫。使用 SpreadsheetApp 時，釋放前完成必要的 `flush()`，並在 `finally` 清理鎖。鎖不涵蓋人工編輯、其他專案或外部 API；若無法排除其他 writer 或實作可驗證的並行保護，不自動續寫。
- 僅更新允許的最小欄位，不覆寫相鄰資料或公式。不可信輸入寫成文字，例如值 API 的 [RAW](https://developers.google.com/workspace/sheets/api/reference/rest/v4/ValueInputOption) 或 `UpdateCells` 的 `stringValue`；只有明確允許的欄位可產生程式控制的公式。以公式與原始型別讀回，不只看顯示值。

## 提交與續跑

1. 同一操作鍵與相同內容已完成：讀回一致就回傳既有結果，不追加、不再次套用增量。同鍵不同內容、重複鍵、版本衝突或預期範圍外差異：停止且不覆蓋。
2. 若變更可全部放進同一試算表的一次 [`spreadsheets.batchUpdate`](https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets/batchUpdate)，可在該請求內提交，仍須讀回。原子範圍只限該請求；它不是版本比較鎖。多次 `setValues()`、`flush()` 或跨試算表請求不構成交易。
3. 無單一原子請求而業務需要跨表一致時，先建立並讀回持久的 `PENDING` 操作紀錄，再寫各表。優先沿用現有紀錄，不重造流程。紀錄操作鍵、輸入摘要、必要的前版本、預期結果和步驟識別；可依核准的來源重建，避免多存私密內容。以穩定鍵執行可重入步驟，不盲目 append 或重算增量。各表全部獨立讀回符合不變條件後才標為 `COMMITTED` 並核對該標記；未完成資料不得呈現為成功，依賴一致性的讀者須辨識或忽略 `PENDING`。若現有讀者無法安全處理暫態，不採用此寫入路徑。
4. 中斷或結果未知：用同一操作鍵重讀紀錄與所有受影響範圍，不依進度欄或逾時推測結果。已達預期的步驟跳過；只有可確認請求已終止、仍是已知前像且操作可重入時才補缺步驟。若無法確認操作結果、讀回失敗、版本漂移、出現無紀錄殘留或同鍵不同值，保留現場並停止，回報 `NEEDS_RECONCILIATION`；不盲目重送、回滾或刪除。

## 最小驗收

以相同寫入入口測合成資料，驗證資料實際狀態而非只驗成功訊息：

| 情境 | 驗收結果 |
| --- | --- |
| 新操作及雙重送出同鍵同輸入 | 主表與明細各一筆、內容相符，只有一次更新 |
| 同鍵不同內容、鎖未取得、版本或設定錯誤、唯讀要求 | 相關資料零寫入，回傳可辨識原因 |
| 先寫主表後中斷，或寫成但回應遺失 | 不回報成功；可安全續跑時只補缺項，最後兩表與紀錄讀回一致 |
| 資料衝突、無法讀回或遠端結果仍未知 | 不重試或覆寫，只回報需核對的步驟 |
| 合成文字 `=1+1` 與相鄰原有公式 | 寫入的是原樣文字，相鄰公式未變 |

回報脫敏目標、操作鍵或安全指紋、變更範圍、讀回與阻塞；區分本機模擬與實際 Sheets 觀察。GAS 登入、部署及 runtime 操作另依 [GAS Release Skill](../gas-release/SKILL.md)。
