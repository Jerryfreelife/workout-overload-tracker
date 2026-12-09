# Windows clasp 技術參考

原 GAS Integration Spec 路徑保留供既有文件及工具引用。共用選路、登入、授權、寫後讀回及驗收依 [GAS Release Skill](.agents/skills/gas-release/SKILL.md)。本頁提供 Windows PowerShell 的命令與隔離工作區做法。

## Windows PowerShell

- 使用 `clasp.cmd` 並維持現行 ExecutionPolicy。需診斷時，按已安裝版本使用 `clasp.cmd --version`、`clasp.cmd show-authorized-user`。檢查 `%USERPROFILE%\.clasprc.json` 是否可讀時只開啟／關閉，不讀出或複製內容。命令使用可取消、有界的執行通道，避免未指定目標的互動選單、clone 或 watch。
- 在 `$env:TEMP` 另建本次專屬工作區。主儲存庫不放 `.clasp.json`，不在主儲存庫 push。以已核對的 Script ID 在本次 pull 或部署用的子目錄建立本機綁定。避免將私有綁定、備份或憑證提交 Git。
- 以獨立子目錄執行 `clasp.cmd pull`。寫入時使用 `before` 保留完整前像（含 manifest），以 `prepush` 做寫前重新比對，並在寫後以 `readback` 拉取。寫前比對只反映比對當下的狀態。
- 在部署區按候選 source root 保持 runtime 檔的相對路徑，只納入 `.gs`、`.js`、`.html` 與 `appsscript.json`。若部署區已是 runtime root，不沿用原始 repo 的 rootDir。使用 `.claspignore` 排除 `before/**`、`prepush/**`、`readback/**`，用 `clasp.cmd status` 核對僅包含候選 runtime 與 manifest。
- 已確認可進行完整 source 替換時，在 TEMP 部署區執行 `clasp.cmd push --force` 並檢查 exit code。結果未知時依 Skill 先讀回。
- 清理前確認絕對路徑在本次 TEMP 工作區內。在 PowerShell 用 `Remove-Item -LiteralPath <已驗證路徑> -Recurse`，再確認路徑不存在。若清理被拒絕，記錄原因及殘留路徑。

## Source equality

候選 source root 見 [DEPLOYMENT.md](DEPLOYMENT.md)。從獨立 `readback` 目錄執行，將路徑換成本次候選的實際路徑。

```powershell
$repoRoot = 'C:\path\to\your-project'
& node (Join-Path $repoRoot 'tools/gas-workspace-equality.mjs') --candidate (Join-Path $repoRoot 'src') --gas .
if ($LASTEXITCODE -ne 0) { throw "GAS_EQUALITY_FAILED" }
```

工具比對 runtime 檔名與內容，正規化 `.js`／`.gs`、BOM 與換行，保留其他空白。missing／extra／mismatch／error 任一非空即 FAIL。另核對候選及讀回的 `appsscript.json`。需要記錄完整比對時，附上脫敏結果與兩側 aggregate SHA-256。
