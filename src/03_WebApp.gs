/**
 * 03_WebApp.gs
 * Web App 入口 doGet() 與前後端 RPC 端點（含 LockService 與 client_req_id 冪等防護）。
 */

/**
 * Web App HTTP GET 入口。
 * @return {GoogleAppsScript.HTML.HtmlOutput}
 */
function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle(APP_CONFIG.APP_NAME)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/**
 * 建構結構化錯誤回應。
 * @param {string} message
 * @param {string} [code]
 * @return {Object}
 */
function errorResponse_(message, code) {
  return {
    status: 'error',
    success: false,
    code: code || 'ERROR',
    message: message,
    error: message
  };
}

/**
 * 依據記憶體中的工作表資料組裝前端初始化與更新狀態。
 * @param {Array<Object>} exercises
 * @param {Array<Object>} strengthLogs
 * @param {Array<Object>} cardioLogs
 * @param {string} todayDateStr
 * @return {Object}
 */
function buildClientState_(exercises, strengthLogs, cardioLogs, todayDateStr) {
  var strengthByEx = {};
  for (var i = 0; i < strengthLogs.length; i++) {
    var sLog = strengthLogs[i];
    if (!strengthByEx[sLog.exercise_id]) {
      strengthByEx[sLog.exercise_id] = [];
    }
    strengthByEx[sLog.exercise_id].push(sLog);
  }

  var cardioByEx = {};
  for (var j = 0; j < cardioLogs.length; j++) {
    var cLog = cardioLogs[j];
    if (!cardioByEx[cLog.exercise_id]) {
      cardioByEx[cLog.exercise_id] = [];
    }
    cardioByEx[cLog.exercise_id].push(cLog);
  }

  var strengthStatsByExercise = {};
  var cardioStatsByExercise = {};

  for (var k = 0; k < exercises.length; k++) {
    var ex = exercises[k];
    if (ex.category === CATEGORIES.STRENGTH) {
      var exLogs = strengthByEx[ex.exercise_id] || [];
      var lastLog = exLogs.length > 0 ? exLogs[exLogs.length - 1] : null;
      var bestE1rm = 0;
      for (var m = 0; m < exLogs.length; m++) {
        if (exLogs[m].reps <= APP_CONFIG.HIGH_REP_WARNING_THRESHOLD && exLogs[m].est_1rm_kg > bestE1rm) {
          bestE1rm = exLogs[m].est_1rm_kg;
        }
      }
      var plateau = detectPlateau(exLogs);
      strengthStatsByExercise[ex.exercise_id] = {
        lastLog: lastLog,
        bestE1rm: bestE1rm,
        isPlateau: plateau.isPlateau,
        sessionsCount: plateau.sessionsCount,
        plateauMessage: plateau.isPlateau
          ? '連續 3 次持平，下次可嘗試 +' + (ex.min_weight_step_kg || 2.5) + ' kg 或每組 +1 下'
          : ''
      };
    } else {
      var cLogs = cardioByEx[ex.exercise_id] || [];
      cardioStatsByExercise[ex.exercise_id] = {
        lastLog: cLogs.length > 0 ? cLogs[cLogs.length - 1] : null
      };
    }
  }

  var weekly = summarizeWeeklyMetrics(strengthLogs, cardioLogs, todayDateStr);
  var weeklyMuscleSets = summarizeWeeklyMuscleSets(strengthLogs, todayDateStr);

  // 合併近 5 筆歷史紀錄（支援單筆刪除誤記）
  var merged = [];
  for (var a = 0; a < strengthLogs.length; a++) {
    var sl = strengthLogs[a];
    merged.push({
      category: CATEGORIES.STRENGTH,
      log_id: sl.log_id,
      timestamp: sl.timestamp,
      date: sl.date,
      exercise_name: sl.exercise_name,
      muscle_group: sl.muscle_group,
      is_pr: sl.is_pr,
      summary: sl.weight_kg + ' kg × ' + sl.reps + ' 下 × ' + sl.sets + ' 組（e1RM ' + sl.est_1rm_kg + ' kg）',
      note: sl.note
    });
  }
  for (var b = 0; b < cardioLogs.length; b++) {
    var cl = cardioLogs[b];
    merged.push({
      category: CATEGORIES.SPINNING,
      log_id: cl.log_id,
      timestamp: cl.timestamp,
      date: cl.date,
      exercise_name: cl.exercise_name,
      muscle_group: '有氧',
      is_pr: false,
      summary: cl.duration_min + ' 分鐘 · RPE ' + cl.rpe + '（負荷 ' + cl.session_load_au + ' AU）',
      note: cl.note
    });
  }
  merged.sort(function (x, y) {
    if (x.timestamp === y.timestamp) {
      return x.log_id < y.log_id ? 1 : -1;
    }
    return x.timestamp < y.timestamp ? 1 : -1;
  });

  return {
    today: todayDateStr,
    exercises: exercises,
    strengthStatsByExercise: strengthStatsByExercise,
    cardioStatsByExercise: cardioStatsByExercise,
    acwr: {
      strength: weekly.strength_acwr_detail,
      cardio: weekly.cardio_acwr_detail,
      fatigueStatus: weekly.fatigue_status
    },
    weeklySummary: {
      week_start_date: weekly.week_start_date,
      strength_volume_kg: weekly.strength_volume_kg,
      strength_sets: weekly.strength_sets,
      cardio_load_au: weekly.cardio_load_au,
      fatigue_status: weekly.fatigue_status
    },
    weeklyMuscleSets: weeklyMuscleSets,
    recentLogs: merged.slice(0, APP_CONFIG.RECENT_LOGS_LIMIT)
  };
}

/**
 * 單次 RPC 取得初始化資料（動作清單、上次紀錄、停滯標記、雙軌 ACWR、本週肌群組數與近 5 筆歷史）。
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} [overrideSs]
 * @return {Object}
 */
function getInitState(overrideSs) {
  try {
    var ss = getTargetSpreadsheet_(overrideSs);
    ensureSchemaReady_(ss);
    var now = getNowTaipei_();
    var exercises = getExercises_(ss, true);
    var strengthLogs = getStrengthLogs_(ss);
    var cardioLogs = getCardioLogs_(ss);
    var state = buildClientState_(exercises, strengthLogs, cardioLogs, now.date);
    return {
      status: 'ok',
      success: true,
      data: state
    };
  } catch (err) {
    return errorResponse_(err && err.message ? err.message : String(err), 'INIT_STATE_FAILED');
  }
}

/**
 * 寫入單筆重訓紀錄（具備欄位驗證、ScriptLock 與 client_req_id 冪等去重）。
 * @param {Object} payload
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} [overrideSs]
 * @return {Object}
 */
function logStrengthSet(payload, overrideSs) {
  var lock = null;
  var lockAcquired = false;
  try {
    if (!payload || typeof payload !== 'object') {
      return errorResponse_('請求資料格式錯誤', 'VALIDATION_ERROR');
    }
    var clientReqId = String(payload.client_req_id || '').trim();
    if (!clientReqId) {
      return errorResponse_('缺少 client_req_id', 'VALIDATION_ERROR');
    }
    var exerciseId = String(payload.exercise_id || '').trim();
    if (!exerciseId) {
      return errorResponse_('請選擇重訓動作', 'VALIDATION_ERROR');
    }

    var weightKg = Number(payload.weight_kg);
    var reps = Number(payload.reps);
    var sets = Number(payload.sets);
    var hasRpe = payload.rpe !== '' && payload.rpe !== null && payload.rpe !== undefined;
    var rpe = hasRpe ? Number(payload.rpe) : '';
    var note = payload.note !== undefined && payload.note !== null ? String(payload.note).trim() : '';

    var volumeKg = calcVolume(weightKg, reps, sets);
    var e1rmResult = calcE1RM(weightKg, reps);
    if (hasRpe && (!isFiniteNumber_(rpe) || rpe < 1 || rpe > 10)) {
      return errorResponse_('RPE 須介於 1 至 10 之間', 'VALIDATION_ERROR');
    }

    lock = LockService.getScriptLock();
    lockAcquired = lock.tryLock(APP_CONFIG.LOCK_TIMEOUT_MS);
    if (!lockAcquired) {
      return errorResponse_('系統忙碌中，請稍後再試', 'LOCK_TIMEOUT');
    }

    var ss = getTargetSpreadsheet_(overrideSs);
    ensureSchemaReady_(ss);
    var exercises = getExercises_(ss, false);
    var exercise = null;
    for (var i = 0; i < exercises.length; i++) {
      if (exercises[i].exercise_id === exerciseId && exercises[i].category === CATEGORIES.STRENGTH) {
        exercise = exercises[i];
        break;
      }
    }
    if (!exercise) {
      return errorResponse_('找不到對應的重訓動作：' + exerciseId, 'NOT_FOUND');
    }

    var now = getNowTaipei_();
    var targetDate = payload.date ? String(payload.date).trim() : now.date;
    parseDateOnlyUtcMs_(targetDate);

    var reqSignature = buildStrengthSignature_({
      exercise_id: exerciseId,
      weight_kg: weightKg,
      reps: reps,
      sets: sets,
      rpe: rpe,
      note: note
    });

    var sheet = ss.getSheetByName(SHEET_NAMES.LOG_STRENGTH);
    var existing = findRecentByClientReqId_(sheet, SHEET_SCHEMAS.Log_Strength, clientReqId, APP_CONFIG.DEDUP_SCAN_ROWS);
    var activeExercises = exercises.filter(function (ex) { return ex.active; });

    if (existing) {
      var existingSignature = buildStrengthSignature_({
        exercise_id: existing.exercise_id,
        weight_kg: existing.weight_kg,
        reps: existing.reps,
        sets: existing.sets,
        rpe: existing.rpe,
        note: normalizeTextCell_(existing.note)
      });
      if (existingSignature !== reqSignature) {
        return errorResponse_('重複的 client_req_id 但內容不一致，已拒絕覆蓋', 'IDEMPOTENCY_CONFLICT');
      }
      var dupStrengthLogs = getStrengthLogs_(ss);
      var dupCardioLogs = getCardioLogs_(ss);
      return {
        status: 'ok',
        success: true,
        deduplicated: true,
        record: {
          log_id: String(existing.log_id),
          volume_kg: Number(existing.volume_kg),
          est_1rm_kg: Number(existing.est_1rm_kg),
          is_pr: existing.is_pr === true || String(existing.is_pr).toUpperCase() === 'TRUE',
          highRepWarning: Number(existing.reps) > APP_CONFIG.HIGH_REP_WARNING_THRESHOLD
        },
        data: buildClientState_(activeExercises, dupStrengthLogs, dupCardioLogs, now.date)
      };
    }

    var strengthLogs = getStrengthLogs_(ss);
    var exHistory = strengthLogs.filter(function (row) { return row.exercise_id === exerciseId; });
    var isPr = evaluateStrengthPR(exHistory, e1rmResult.value, e1rmResult.highRepWarning);
    var logId = generateLogId_('STR', targetDate);

    var rowValues = [
      logId,
      clientReqId,
      now.timestamp,
      targetDate,
      exercise.exercise_id,
      sanitizeCellText(exercise.name),
      sanitizeCellText(exercise.muscle_group),
      weightKg,
      reps,
      sets,
      rpe,
      volumeKg,
      e1rmResult.value,
      isPr,
      sanitizeCellText(note)
    ];

    appendRowBatch_(sheet, rowValues);

    var newRecord = {
      log_id: logId,
      client_req_id: clientReqId,
      timestamp: now.timestamp,
      date: targetDate,
      exercise_id: exercise.exercise_id,
      exercise_name: exercise.name,
      muscle_group: exercise.muscle_group,
      weight_kg: weightKg,
      reps: reps,
      sets: sets,
      rpe: rpe,
      volume_kg: volumeKg,
      est_1rm_kg: e1rmResult.value,
      is_pr: isPr,
      note: note
    };
    strengthLogs.push(newRecord);
    var cardioLogs = getCardioLogs_(ss);

    return {
      status: 'ok',
      success: true,
      deduplicated: false,
      record: {
        log_id: logId,
        volume_kg: volumeKg,
        est_1rm_kg: e1rmResult.value,
        is_pr: isPr,
        highRepWarning: e1rmResult.highRepWarning
      },
      data: buildClientState_(activeExercises, strengthLogs, cardioLogs, now.date)
    };
  } catch (err) {
    return errorResponse_(err && err.message ? err.message : String(err), 'LOG_STRENGTH_FAILED');
  } finally {
    if (lockAcquired && lock) {
      lock.releaseLock();
    }
  }
}

/**
 * 寫入單筆飛輪／有氧紀錄（具備欄位驗證、ScriptLock 與 client_req_id 冪等去重）。
 * @param {Object} payload
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} [overrideSs]
 * @return {Object}
 */
function logCardioSession(payload, overrideSs) {
  var lock = null;
  var lockAcquired = false;
  try {
    if (!payload || typeof payload !== 'object') {
      return errorResponse_('請求資料格式錯誤', 'VALIDATION_ERROR');
    }
    var clientReqId = String(payload.client_req_id || '').trim();
    if (!clientReqId) {
      return errorResponse_('缺少 client_req_id', 'VALIDATION_ERROR');
    }
    var exerciseId = String(payload.exercise_id || '').trim();
    if (!exerciseId) {
      return errorResponse_('請選擇飛輪／有氧項目', 'VALIDATION_ERROR');
    }

    var durationMin = Number(payload.duration_min);
    var rpe = Number(payload.rpe);
    var hasAvgHr = payload.avg_hr !== '' && payload.avg_hr !== null && payload.avg_hr !== undefined;
    var hasMaxHr = payload.max_hr !== '' && payload.max_hr !== null && payload.max_hr !== undefined;
    var avgHr = hasAvgHr ? Number(payload.avg_hr) : '';
    var maxHr = hasMaxHr ? Number(payload.max_hr) : '';
    var note = payload.note !== undefined && payload.note !== null ? String(payload.note).trim() : '';

    var sessionLoadAu = calcCardioLoad(durationMin, rpe);
    if (hasAvgHr && (!isFiniteNumber_(avgHr) || avgHr < 30 || avgHr > 240)) {
      return errorResponse_('平均心率須介於 30 至 240 之間', 'VALIDATION_ERROR');
    }
    if (hasMaxHr && (!isFiniteNumber_(maxHr) || maxHr < 30 || maxHr > 250)) {
      return errorResponse_('最大心率須介於 30 至 250 之間', 'VALIDATION_ERROR');
    }

    lock = LockService.getScriptLock();
    lockAcquired = lock.tryLock(APP_CONFIG.LOCK_TIMEOUT_MS);
    if (!lockAcquired) {
      return errorResponse_('系統忙碌中，請稍後再試', 'LOCK_TIMEOUT');
    }

    var ss = getTargetSpreadsheet_(overrideSs);
    ensureSchemaReady_(ss);
    var exercises = getExercises_(ss, false);
    var exercise = null;
    for (var i = 0; i < exercises.length; i++) {
      if (exercises[i].exercise_id === exerciseId && exercises[i].category === CATEGORIES.SPINNING) {
        exercise = exercises[i];
        break;
      }
    }
    if (!exercise) {
      return errorResponse_('找不到對應的飛輪／有氧項目：' + exerciseId, 'NOT_FOUND');
    }

    var now = getNowTaipei_();
    var targetDate = payload.date ? String(payload.date).trim() : now.date;
    parseDateOnlyUtcMs_(targetDate);

    var reqSignature = buildCardioSignature_({
      exercise_id: exerciseId,
      duration_min: durationMin,
      rpe: rpe,
      avg_hr: avgHr,
      max_hr: maxHr,
      note: note
    });

    var sheet = ss.getSheetByName(SHEET_NAMES.LOG_CARDIO);
    var existing = findRecentByClientReqId_(sheet, SHEET_SCHEMAS.Log_Cardio, clientReqId, APP_CONFIG.DEDUP_SCAN_ROWS);
    var activeExercises = exercises.filter(function (ex) { return ex.active; });

    if (existing) {
      var existingSignature = buildCardioSignature_({
        exercise_id: existing.exercise_id,
        duration_min: existing.duration_min,
        rpe: existing.rpe,
        avg_hr: existing.avg_hr,
        max_hr: existing.max_hr,
        note: normalizeTextCell_(existing.note)
      });
      if (existingSignature !== reqSignature) {
        return errorResponse_('重複的 client_req_id 但內容不一致，已拒絕覆蓋', 'IDEMPOTENCY_CONFLICT');
      }
      var dupStrengthLogs = getStrengthLogs_(ss);
      var dupCardioLogs = getCardioLogs_(ss);
      return {
        status: 'ok',
        success: true,
        deduplicated: true,
        record: {
          log_id: String(existing.log_id),
          session_load_au: Number(existing.session_load_au)
        },
        data: buildClientState_(activeExercises, dupStrengthLogs, dupCardioLogs, now.date)
      };
    }

    var logId = generateLogId_('CRD', targetDate);
    var rowValues = [
      logId,
      clientReqId,
      now.timestamp,
      targetDate,
      exercise.exercise_id,
      sanitizeCellText(exercise.name),
      durationMin,
      rpe,
      avgHr,
      maxHr,
      sessionLoadAu,
      sanitizeCellText(note)
    ];

    appendRowBatch_(sheet, rowValues);

    var strengthLogs = getStrengthLogs_(ss);
    var cardioLogs = getCardioLogs_(ss);

    return {
      status: 'ok',
      success: true,
      deduplicated: false,
      record: {
        log_id: logId,
        session_load_au: sessionLoadAu
      },
      data: buildClientState_(activeExercises, strengthLogs, cardioLogs, now.date)
    };
  } catch (err) {
    return errorResponse_(err && err.message ? err.message : String(err), 'LOG_CARDIO_FAILED');
  } finally {
    if (lockAcquired && lock) {
      lock.releaseLock();
    }
  }
}

/**
 * 刪除誤記之單筆訓練紀錄。
 * @param {string} category 'STRENGTH' 或 'SPINNING' / 'CARDIO'
 * @param {string} logId
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} [overrideSs]
 * @return {Object}
 */
function deleteLastLog(category, logId, overrideSs) {
  var lock = null;
  var lockAcquired = false;
  try {
    var cat = String(category || '').trim().toUpperCase();
    var targetLogId = String(logId || '').trim();
    if (!targetLogId) {
      return errorResponse_('缺少 logId', 'VALIDATION_ERROR');
    }

    var sheetName;
    var headers;
    if (cat === CATEGORIES.STRENGTH) {
      sheetName = SHEET_NAMES.LOG_STRENGTH;
      headers = SHEET_SCHEMAS.Log_Strength;
    } else if (cat === CATEGORIES.SPINNING || cat === 'CARDIO') {
      sheetName = SHEET_NAMES.LOG_CARDIO;
      headers = SHEET_SCHEMAS.Log_Cardio;
    } else {
      return errorResponse_('無效的紀錄分類：' + category, 'VALIDATION_ERROR');
    }

    lock = LockService.getScriptLock();
    lockAcquired = lock.tryLock(APP_CONFIG.LOCK_TIMEOUT_MS);
    if (!lockAcquired) {
      return errorResponse_('系統忙碌中，請稍後再試', 'LOCK_TIMEOUT');
    }

    var ss = getTargetSpreadsheet_(overrideSs);
    ensureSchemaReady_(ss);
    var sheet = ss.getSheetByName(sheetName);
    var deleted = deleteRowByLogId_(sheet, headers, targetLogId);
    if (!deleted) {
      return errorResponse_('找不到指定紀錄：' + targetLogId, 'NOT_FOUND');
    }

    var now = getNowTaipei_();
    var exercises = getExercises_(ss, true);
    var strengthLogs = getStrengthLogs_(ss);
    var cardioLogs = getCardioLogs_(ss);

    return {
      status: 'ok',
      success: true,
      deletedLogId: targetLogId,
      data: buildClientState_(exercises, strengthLogs, cardioLogs, now.date)
    };
  } catch (err) {
    return errorResponse_(err && err.message ? err.message : String(err), 'DELETE_LOG_FAILED');
  } finally {
    if (lockAcquired && lock) {
      lock.releaseLock();
    }
  }
}

/**
 * 統一 RPC 分派器（與 GAS-Project-Template 慣例相容）。
 * @param {string} action
 * @param {Object} [payload]
 * @return {Object}
 */
function apiDispatcher(action, payload) {
  try {
    if (action === 'PING') {
      return {
        status: 'ok',
        success: true,
        message: 'PONG',
        timestamp: new Date().toISOString()
      };
    }
    if (action === 'GET_INIT_STATE') {
      return getInitState();
    }
    if (action === 'LOG_STRENGTH') {
      return logStrengthSet(payload);
    }
    if (action === 'LOG_CARDIO') {
      return logCardioSession(payload);
    }
    if (action === 'DELETE_LOG') {
      return deleteLastLog(payload && payload.category, payload && payload.logId);
    }
    return errorResponse_('Unknown action: ' + action, 'UNKNOWN_ACTION');
  } catch (err) {
    return errorResponse_(err && err.message ? err.message : String(err), 'DISPATCHER_ERROR');
  }
}
