# AI 工程治理

- **GitHub Issue 為任務入口。** 接手時核對最新 `origin/main`、Issue 指示與既有 PR。在 Issue 記錄唯一目標、BASE、Scope Lock、執行模式、授權及驗收條件。沿用等效任務。
- **KISS／No Rule Stacking。** 選最直接的做法，根因有缺陷就修正原規則。只改目標與直接依賴，該領域的架構、資料及操作規範依專案文件。
- **Minimum Sufficient Evidence。** 驗證受影響的行為與必要失敗案例。已記錄的 PASS 在來源、行為及驗證範圍仍適用時可沿用。CI 必須對應候選 PR 的 exact HEAD SHA。依實際觀測區分本機測試、CI 與遠端執行，未取得證據標為 PENDING 或 BLOCKED。
- **AUTO_NONPROD／REPO_ONLY／RELEASE_HOLD。** AUTO_NONPROD 可自主完成任務內的 repo 修改與必要測試。隔離非正式環境須有相應授權與目標證據。REPO_ONLY 限該 repo、授權的 GitHub 動作及本機驗證。RELEASE_HOLD 暫停發布。Production 寫入、設定、部署及會觸發正式副作用的合併須有現行、明確、對應目標和動作的人工授權。
- **機敏資料。** 憑證、私有目標綁定與資料留在授權環境。提交及驗收收據使用脫敏資訊，測試優先使用合成資料。
- **STOP_ONCE。** 達到驗收即停止。發現實際阻塞時，以最小證據定位，完成其他可做項目後集中回報一次，交代唯一下一步。避免重複測試與疊加審查。

以 Issue／PR 記錄驗收結果和可重現證據。標準回報如下。

- TASK｜任務識別
- RESULT｜實際裁定
- HANDOFF｜GitHub URL／候選 HEAD SHA／測試與收據
- NEXT｜實際阻塞與唯一下一步
