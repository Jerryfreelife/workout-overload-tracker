# DATA_SCHEMA.md - Google Sheets 四表 Schema 規格

所有 4 張工作表皆由 `initSpreadsheet()` 一鍵建立（僅建立缺少的工作表與空白標題，不覆寫既有資料）。

## 1. 工作表結構

### 1.1 `Config_Exercises`（個人常用動作清單）
| 欄 | 欄位名稱 | 型別 | 說明 |
| :--- | :--- | :--- | :--- |
| A | `exercise_id` | String | 唯一動作代碼（如 `STR_CHEST_PRESS`、`CRD_SPINNING`） |
| B | `name` | String | 動作顯示名稱 |
| C | `category` | String | `STRENGTH` 或 `SPINNING` |
| D | `muscle_group` | String | `胸` / `背` / `腿` / `肩` / `手臂` / `核心` / `有氧` |
| E | `min_weight_step_kg` | Number | 器材最小加重級距（如 `2.5`、`5`；有氧為 `0`） |
| F | `active` | Boolean | `TRUE` / `FALSE` |

### 1.2 `Log_Strength`（器材重訓明細）
欄位順序：`log_id`, `client_req_id`, `timestamp`, `date`, `exercise_id`, `exercise_name`, `muscle_group`, `weight_kg`, `reps`, `sets`, `rpe`, `volume_kg`, `est_1rm_kg`, `is_pr`, `note`

### 1.3 `Log_Cardio`（飛輪與有氧明細）
欄位順序：`log_id`, `client_req_id`, `timestamp`, `date`, `exercise_id`, `exercise_name`, `duration_min`, `rpe`, `avg_hr`, `max_hr`, `session_load_au`, `note`

### 1.4 `Weekly_Summary`（每週負荷與 ACWR 紀錄）
欄位順序：`week_start_date`, `strength_volume_kg`, `strength_sets`, `cardio_load_au`, `strength_acwr`, `cardio_acwr`, `fatigue_status`, `updated_at`

## 2. Script Properties 設定（選填）

| Key | 是否必須 | 說明 |
| :--- | :---: | :--- |
| `SPREADSHEET_ID` | 選填 | 指定目標試算表 ID；若為試算表綁定專案留空即可自動讀取 `getActiveSpreadsheet()` |
| `WEEKLY_REPORT_EMAIL` | 選填 | 每週日 21:00 彙整後寄送週報之收件者信箱；留空則不寄信 |

## 3. 安全與一致性

- 不可信文字欄位（如 `note`）透過 `sanitizeCellText()` 防公式注入（開頭為 `=`, `+`, `-`, `@` 時前綴單引號 `'`）。
- 寫入防重覆與並行控制詳見 [Sheets Safety Skill](.agents/skills/sheets-safety/SKILL.md)。
