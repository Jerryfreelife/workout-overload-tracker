/**
 * 00_Config.gs
 * 系統常數、工作表結構、ACWR 門檻、停滯偵測設定與預設動作種子資料。
 */

var APP_CONFIG = {
  APP_NAME: '重訓與飛輪紀錄器',
  TIMEZONE: 'Asia/Taipei',
  LOCK_TIMEOUT_MS: 10000,
  DEDUP_SCAN_ROWS: 30,
  HIGH_REP_WARNING_THRESHOLD: 12,
  ACWR_CALIBRATION_DAYS: 28,
  ACWR_ACUTE_DAYS: 7,
  ACWR_CHRONIC_DAYS: 28,
  ACWR_THRESHOLDS: {
    UNDERLOAD_MAX: 0.80,
    OPTIMAL_MAX: 1.30,
    CAUTION_MAX: 1.50
  },
  PLATEAU_SESSIONS: 3,
  RECENT_LOGS_LIMIT: 5
};

var SHEET_NAMES = {
  CONFIG_EXERCISES: 'Config_Exercises',
  LOG_STRENGTH: 'Log_Strength',
  LOG_CARDIO: 'Log_Cardio',
  WEEKLY_SUMMARY: 'Weekly_Summary'
};

var SHEET_SCHEMAS = {
  Config_Exercises: [
    'exercise_id',
    'name',
    'category',
    'muscle_group',
    'min_weight_step_kg',
    'active'
  ],
  Log_Strength: [
    'log_id',
    'client_req_id',
    'timestamp',
    'date',
    'exercise_id',
    'exercise_name',
    'muscle_group',
    'weight_kg',
    'reps',
    'sets',
    'rpe',
    'volume_kg',
    'est_1rm_kg',
    'is_pr',
    'note'
  ],
  Log_Cardio: [
    'log_id',
    'client_req_id',
    'timestamp',
    'date',
    'exercise_id',
    'exercise_name',
    'duration_min',
    'rpe',
    'avg_hr',
    'max_hr',
    'session_load_au',
    'note'
  ],
  Weekly_Summary: [
    'week_start_date',
    'strength_volume_kg',
    'strength_sets',
    'cardio_load_au',
    'strength_acwr',
    'cardio_acwr',
    'fatigue_status',
    'updated_at'
  ]
};

var CATEGORIES = {
  STRENGTH: 'STRENGTH',
  SPINNING: 'SPINNING'
};

var FATIGUE_STATUS = {
  CALIBRATING: 'CALIBRATING',
  UNDERLOAD: 'UNDERLOAD',
  OPTIMAL: 'OPTIMAL',
  CAUTION: 'CAUTION',
  OVERLOAD_WARNING: 'OVERLOAD_WARNING'
};

var FATIGUE_SEVERITY = {
  CALIBRATING: 0,
  OPTIMAL: 1,
  UNDERLOAD: 2,
  CAUTION: 3,
  OVERLOAD_WARNING: 4
};

var DEFAULT_EXERCISES = [
  ['STR_CHEST_PRESS', '器械推胸', 'STRENGTH', '胸', 2.5, true],
  ['STR_LAT_PULLDOWN', '高位下拉', 'STRENGTH', '背', 5, true],
  ['STR_SEATED_ROW', '坐姿划船', 'STRENGTH', '背', 5, true],
  ['STR_LEG_PRESS', '腿推機', 'STRENGTH', '腿', 5, true],
  ['STR_SHOULDER_PRESS', '器械肩推', 'STRENGTH', '肩', 2.5, true],
  ['STR_LEG_EXTENSION', '腿屈伸', 'STRENGTH', '腿', 2.5, true],
  ['STR_LEG_CURL', '腿後勾', 'STRENGTH', '腿', 2.5, true],
  ['CRD_SPINNING', '室內飛輪', 'SPINNING', '有氧', 0, true],
  ['CRD_TREADMILL', '跑步機慢跑', 'SPINNING', '有氧', 0, true]
];
