/**
 * 01_SheetRepo.gs
 * 4 張工作表一鍵初始化與批次讀寫封裝（嚴禁在迴圈中呼叫 SpreadsheetApp API）。
 */

/**
 * 取得目標 Google Spreadsheet（優先讀取 Script Properties 的 SPREADSHEET_ID）。
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} [overrideSs]
 * @return {GoogleAppsScript.Spreadsheet.Spreadsheet}
 */
function getTargetSpreadsheet_(overrideSs) {
  if (overrideSs) {
    return overrideSs;
  }
  var scriptProps = typeof PropertiesService !== 'undefined'
    ? PropertiesService.getScriptProperties()
    : null;
  var ssId = scriptProps ? scriptProps.getProperty('SPREADSHEET_ID') : null;
  if (ssId && String(ssId).trim()) {
    return SpreadsheetApp.openById(String(ssId).trim());
  }
  var active = SpreadsheetApp.getActiveSpreadsheet();
  if (!active) {
    throw new Error('找不到綁定的試算表，請先綁定試算表或在 Script Properties 設定 SPREADSHEET_ID。');
  }
  return active;
}

/**
 * 取得目前 Asia/Taipei 日期字串（YYYY-MM-DD）與 ISO 時間戳記。
 * @param {Date} [nowDate]
 * @return {{ date: string, timestamp: string }}
 */
function getNowTaipei_(nowDate) {
  var now = nowDate || new Date();
  if (typeof Utilities !== 'undefined' && Utilities.formatDate) {
    return {
      date: Utilities.formatDate(now, APP_CONFIG.TIMEZONE, 'yyyy-MM-dd'),
      timestamp: Utilities.formatDate(now, APP_CONFIG.TIMEZONE, "yyyy-MM-dd'T'HH:mm:ssXXX")
    };
  }
  var taipeiMs = now.getTime() + 8 * 3600 * 1000;
  var d = new Date(taipeiMs);
  var dateStr = formatUtcDateOnly_(d);
  var hh = String(d.getUTCHours()).padStart(2, '0');
  var mm = String(d.getUTCMinutes()).padStart(2, '0');
  var ss = String(d.getUTCSeconds()).padStart(2, '0');
  return {
    date: dateStr,
    timestamp: dateStr + 'T' + hh + ':' + mm + ':' + ss + '+08:00'
  };
}

/**
 * 生成唯一 log_id。
 * @param {string} prefix
 * @param {string} dateStr
 * @return {string}
 */
function generateLogId_(prefix, dateStr) {
  var compactDate = String(dateStr || '').replace(/-/g, '');
  var rand = typeof Utilities !== 'undefined' && Utilities.getUuid
    ? Utilities.getUuid().replace(/-/g, '').slice(0, 8).toUpperCase()
    : Math.random().toString(36).slice(2, 10).toUpperCase();
  return prefix + '-' + compactDate + '-' + rand;
}

/**
 * 將工作表儲存格值正規化為 YYYY-MM-DD 字串。
 * @param {*} cellVal
 * @return {string}
 */
function normalizeDateCell_(cellVal) {
  if (cellVal instanceof Date) {
    return getNowTaipei_(cellVal).date;
  }
  var str = String(cellVal || '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    return str.slice(0, 10);
  }
  return str;
}

/**
 * 將工作表儲存格值正規化為字串（去除前置防注入單引號時供邏輯比對使用）。
 * @param {*} cellVal
 * @return {string}
 */
function normalizeTextCell_(cellVal) {
  if (cellVal === null || cellVal === undefined) {
    return '';
  }
  var str = String(cellVal);
  if (str.length > 1 && str.charAt(0) === "'" && /^[=+\-@\t\r]/.test(str.charAt(1))) {
    return str.slice(1);
  }
  return str;
}

/**
 * 一鍵初始化 4 張工作表與預設種子動作（冪等，不覆寫既有資料）。
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} [overrideSs]
 * @return {Object}
 */
function initSpreadsheet(overrideSs) {
  var ss = getTargetSpreadsheet_(overrideSs);
  var names = [
    SHEET_NAMES.CONFIG_EXERCISES,
    SHEET_NAMES.LOG_STRENGTH,
    SHEET_NAMES.LOG_CARDIO,
    SHEET_NAMES.WEEKLY_SUMMARY
  ];
  var created = [];
  var seeded = false;

  for (var i = 0; i < names.length; i++) {
    var sheetName = names[i];
    var headers = SHEET_SCHEMAS[sheetName];
    var sheet = ss.getSheetByName(sheetName);
    if (!sheet) {
      sheet = ss.insertSheet(sheetName);
      created.push(sheetName);
    }
    if (sheet.getLastRow() === 0) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      if (typeof sheet.setFrozenRows === 'function') {
        sheet.setFrozenRows(1);
      }
    }
  }

  var configSheet = ss.getSheetByName(SHEET_NAMES.CONFIG_EXERCISES);
  if (configSheet.getLastRow() < 2 && DEFAULT_EXERCISES.length > 0) {
    configSheet
      .getRange(2, 1, DEFAULT_EXERCISES.length, SHEET_SCHEMAS.Config_Exercises.length)
      .setValues(DEFAULT_EXERCISES);
    seeded = true;
  }

  if (typeof SpreadsheetApp !== 'undefined' && SpreadsheetApp.flush) {
    SpreadsheetApp.flush();
  }

  return {
    status: 'ok',
    success: true,
    createdSheets: created,
    seededExercises: seeded,
    sheets: names
  };
}

/**
 * 確認 4 張工作表存在；若任一張缺少則自動初始化。
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} ss
 */
function ensureSchemaReady_(ss) {
  var required = [
    SHEET_NAMES.CONFIG_EXERCISES,
    SHEET_NAMES.LOG_STRENGTH,
    SHEET_NAMES.LOG_CARDIO,
    SHEET_NAMES.WEEKLY_SUMMARY
  ];
  for (var i = 0; i < required.length; i++) {
    if (!ss.getSheetByName(required[i])) {
      initSpreadsheet(ss);
      return;
    }
  }
}

/**
 * 單次批次讀取工作表所有資料列，並在記憶體中轉為物件陣列。
 * @param {GoogleAppsScript.Spreadsheet.Sheet} sheet
 * @param {Array<string>} headers
 * @return {Array<Object>}
 */
function readSheetObjects_(sheet, headers) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    return [];
  }
  var values = sheet.getRange(2, 1, lastRow - 1, headers.length).getValues();
  var result = [];
  for (var r = 0; r < values.length; r++) {
    var row = values[r];
    var obj = {};
    var hasAny = false;
    for (var c = 0; c < headers.length; c++) {
      var val = row[c];
      if (val !== '' && val !== null && val !== undefined) {
        hasAny = true;
      }
      obj[headers[c]] = val;
    }
    if (hasAny) {
      result.push(obj);
    }
  }
  return result;
}

/**
 * 讀取動作清單。
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} ss
 * @param {boolean} onlyActive
 * @return {Array<Object>}
 */
function getExercises_(ss, onlyActive) {
  var sheet = ss.getSheetByName(SHEET_NAMES.CONFIG_EXERCISES);
  var rows = readSheetObjects_(sheet, SHEET_SCHEMAS.Config_Exercises);
  var list = [];
  for (var i = 0; i < rows.length; i++) {
    var item = rows[i];
    var isActive = item.active === true || String(item.active).toUpperCase() === 'TRUE';
    if (onlyActive && !isActive) {
      continue;
    }
    list.push({
      exercise_id: String(item.exercise_id || '').trim(),
      name: normalizeTextCell_(item.name).trim(),
      category: String(item.category || '').trim().toUpperCase(),
      muscle_group: normalizeTextCell_(item.muscle_group).trim(),
      min_weight_step_kg: Number(item.min_weight_step_kg) || 0,
      active: isActive
    });
  }
  return list;
}

/**
 * 讀取重訓明細紀錄。
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} ss
 * @return {Array<Object>}
 */
function getStrengthLogs_(ss) {
  var sheet = ss.getSheetByName(SHEET_NAMES.LOG_STRENGTH);
  var rows = readSheetObjects_(sheet, SHEET_SCHEMAS.Log_Strength);
  return rows.map(function (item) {
    return {
      log_id: String(item.log_id || '').trim(),
      client_req_id: String(item.client_req_id || '').trim(),
      timestamp: String(item.timestamp || '').trim(),
      date: normalizeDateCell_(item.date),
      exercise_id: String(item.exercise_id || '').trim(),
      exercise_name: normalizeTextCell_(item.exercise_name),
      muscle_group: normalizeTextCell_(item.muscle_group),
      weight_kg: Number(item.weight_kg) || 0,
      reps: Number(item.reps) || 0,
      sets: Number(item.sets) || 0,
      rpe: item.rpe === '' || item.rpe === null || item.rpe === undefined ? '' : Number(item.rpe),
      volume_kg: Number(item.volume_kg) || 0,
      est_1rm_kg: Number(item.est_1rm_kg) || 0,
      is_pr: item.is_pr === true || String(item.is_pr).toUpperCase() === 'TRUE',
      note: normalizeTextCell_(item.note)
    };
  });
}

/**
 * 讀取飛輪／有氧明細紀錄。
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} ss
 * @return {Array<Object>}
 */
function getCardioLogs_(ss) {
  var sheet = ss.getSheetByName(SHEET_NAMES.LOG_CARDIO);
  var rows = readSheetObjects_(sheet, SHEET_SCHEMAS.Log_Cardio);
  return rows.map(function (item) {
    return {
      log_id: String(item.log_id || '').trim(),
      client_req_id: String(item.client_req_id || '').trim(),
      timestamp: String(item.timestamp || '').trim(),
      date: normalizeDateCell_(item.date),
      exercise_id: String(item.exercise_id || '').trim(),
      exercise_name: normalizeTextCell_(item.exercise_name),
      duration_min: Number(item.duration_min) || 0,
      rpe: Number(item.rpe) || 0,
      avg_hr: item.avg_hr === '' || item.avg_hr === null || item.avg_hr === undefined ? '' : Number(item.avg_hr),
      max_hr: item.max_hr === '' || item.max_hr === null || item.max_hr === undefined ? '' : Number(item.max_hr),
      session_load_au: Number(item.session_load_au) || 0,
      note: normalizeTextCell_(item.note)
    };
  });
}

/**
 * 檢查工作表最近 N 筆紀錄是否已存在相同 client_req_id（單次批次讀取）。
 * @param {GoogleAppsScript.Spreadsheet.Sheet} sheet
 * @param {Array<string>} headers
 * @param {string} clientReqId
 * @param {number} [scanRows]
 * @return {Object|null}
 */
function findRecentByClientReqId_(sheet, headers, clientReqId, scanRows) {
  var limit = scanRows || APP_CONFIG.DEDUP_SCAN_ROWS;
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    return null;
  }
  var startRow = Math.max(2, lastRow - limit + 1);
  var numRows = lastRow - startRow + 1;
  var values = sheet.getRange(startRow, 1, numRows, headers.length).getValues();
  var reqIdx = headers.indexOf('client_req_id');

  for (var i = values.length - 1; i >= 0; i--) {
    if (String(values[i][reqIdx] || '').trim() === clientReqId) {
      var obj = {};
      for (var c = 0; c < headers.length; c++) {
        obj[headers[c]] = values[i][c];
      }
      return obj;
    }
  }
  return null;
}

/**
 * 以批次 setValues 追加單列資料並 flush。
 * @param {GoogleAppsScript.Spreadsheet.Sheet} sheet
 * @param {Array<*>} rowValues
 */
function appendRowBatch_(sheet, rowValues) {
  var nextRow = Math.max(2, sheet.getLastRow() + 1);
  sheet.getRange(nextRow, 1, 1, rowValues.length).setValues([rowValues]);
  if (typeof SpreadsheetApp !== 'undefined' && SpreadsheetApp.flush) {
    SpreadsheetApp.flush();
  }
}

/**
 * 依 log_id 刪除單筆紀錄（從最新一筆開始搜尋）。
 * @param {GoogleAppsScript.Spreadsheet.Sheet} sheet
 * @param {Array<string>} headers
 * @param {string} logId
 * @return {boolean} 是否找到並刪除
 */
function deleteRowByLogId_(sheet, headers, logId) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    return false;
  }
  var idCol = headers.indexOf('log_id') + 1;
  var ids = sheet.getRange(2, idCol, lastRow - 1, 1).getValues();
  for (var i = ids.length - 1; i >= 0; i--) {
    if (String(ids[i][0] || '').trim() === logId) {
      sheet.deleteRow(i + 2);
      if (typeof SpreadsheetApp !== 'undefined' && SpreadsheetApp.flush) {
        SpreadsheetApp.flush();
      }
      return true;
    }
  }
  return false;
}

/**
 * 依 week_start_date 更新或新增 Weekly_Summary 列（冪等 upsert）。
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} ss
 * @param {Object} summary
 */
function upsertWeeklySummary_(ss, summary) {
  var sheet = ss.getSheetByName(SHEET_NAMES.WEEKLY_SUMMARY);
  var headers = SHEET_SCHEMAS.Weekly_Summary;
  var rowValues = [
    summary.week_start_date,
    summary.strength_volume_kg,
    summary.strength_sets,
    summary.cardio_load_au,
    summary.strength_acwr === null ? '' : summary.strength_acwr,
    summary.cardio_acwr === null ? '' : summary.cardio_acwr,
    summary.fatigue_status,
    summary.updated_at
  ];

  var lastRow = sheet.getLastRow();
  if (lastRow >= 2) {
    var weeks = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (var i = 0; i < weeks.length; i++) {
      if (normalizeDateCell_(weeks[i][0]) === summary.week_start_date) {
        sheet.getRange(i + 2, 1, 1, headers.length).setValues([rowValues]);
        if (typeof SpreadsheetApp !== 'undefined' && SpreadsheetApp.flush) {
          SpreadsheetApp.flush();
        }
        return { updated: true, row: i + 2 };
      }
    }
  }

  appendRowBatch_(sheet, rowValues);
  return { updated: false, row: sheet.getLastRow() };
}
