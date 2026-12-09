/**
 * 02_MetricsEngine.gs
 * 運動科學純計算引擎（Pure Functions），不直接呼叫 SpreadsheetApp，便於本機與 GAS 單元測試。
 */

/**
 * 四捨五入至指定小數位。
 * @param {number} value
 * @param {number} decimals
 * @return {number}
 */
function roundTo_(value, decimals) {
  var factor = Math.pow(10, decimals);
  return Math.round((Number(value) + Number.EPSILON) * factor) / factor;
}

/**
 * 驗證是否為有限數值。
 * @param {*} value
 * @return {boolean}
 */
function isFiniteNumber_(value) {
  return typeof value === 'number' && isFinite(value);
}

/**
 * 解析 YYYY-MM-DD 為 UTC 午夜毫秒數。
 * @param {string} dateStr
 * @return {number}
 */
function parseDateOnlyUtcMs_(dateStr) {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    throw new Error('無效日期格式（須為 YYYY-MM-DD）：' + dateStr);
  }
  var parts = dateStr.split('-');
  var year = Number(parts[0]);
  var month = Number(parts[1]);
  var day = Number(parts[2]);
  var ms = Date.UTC(year, month - 1, day);
  var check = new Date(ms);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    throw new Error('無效日曆日期：' + dateStr);
  }
  return ms;
}

/**
 * 將 UTC Date 格式化為 YYYY-MM-DD。
 * @param {Date} dateObj
 * @return {string}
 */
function formatUtcDateOnly_(dateObj) {
  var y = dateObj.getUTCFullYear();
  var m = String(dateObj.getUTCMonth() + 1).padStart(2, '0');
  var d = String(dateObj.getUTCDate()).padStart(2, '0');
  return y + '-' + m + '-' + d;
}

/**
 * 計算兩日期（YYYY-MM-DD）相隔天數（end - start）。
 * @param {string} startDateStr
 * @param {string} endDateStr
 * @return {number}
 */
function diffCalendarDays_(startDateStr, endDateStr) {
  var startMs = parseDateOnlyUtcMs_(startDateStr);
  var endMs = parseDateOnlyUtcMs_(endDateStr);
  return Math.round((endMs - startMs) / 86400000);
}

/**
 * 取得指定日期所屬週一（YYYY-MM-DD）。
 * @param {string} dateStr
 * @return {string}
 */
function getWeekStartDate(dateStr) {
  var ms = parseDateOnlyUtcMs_(dateStr);
  var d = new Date(ms);
  var dayOfWeek = d.getUTCDay(); // 0=Sun, 1=Mon, ...
  var diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  return formatUtcDateOnly_(new Date(ms + diffToMonday * 86400000));
}

/**
 * 防範 Google Sheets 公式注入（Sheets Safety）。
 * 若不可信字串以 =, +, -, @, Tab, CR 開頭，前綴單引號強制視為純文字。
 * @param {*} value
 * @return {string}
 */
function sanitizeCellText(value) {
  if (value === null || value === undefined) {
    return '';
  }
  var text = String(value);
  if (text.length === 0) {
    return '';
  }
  if (/^[=+\-@\t\r]/.test(text)) {
    return "'" + text;
  }
  return text;
}

/**
 * 計算單筆重訓訓練量（Volume = weight_kg * reps * sets）。
 * @param {number} weightKg
 * @param {number} reps
 * @param {number} sets
 * @return {number}
 */
function calcVolume(weightKg, reps, sets) {
  var w = Number(weightKg);
  var r = Number(reps);
  var s = Number(sets);
  if (!isFiniteNumber_(w) || w < 0) {
    throw new Error('weight_kg 須為大於等於 0 的數字');
  }
  if (!isFiniteNumber_(r) || r < 1 || Math.floor(r) !== r) {
    throw new Error('reps 須為大於等於 1 的整數');
  }
  if (!isFiniteNumber_(s) || s < 1 || Math.floor(s) !== s) {
    throw new Error('sets 須為大於等於 1 的整數');
  }
  return roundTo_(w * r * s, 1);
}

/**
 * 以 Epley 公式計算估算最大肌力（e1RM）。
 * r = 1 -> w；r > 1 -> w * (1 + r / 30)，四捨五入至小數第 1 位。
 * 當 r > 12 時標記 highRepWarning: true（不觸發 PR 認定）。
 * @param {number} weightKg
 * @param {number} reps
 * @return {{ value: number, highRepWarning: boolean }}
 */
function calcE1RM(weightKg, reps) {
  var w = Number(weightKg);
  var r = Number(reps);
  if (!isFiniteNumber_(w) || w < 0) {
    throw new Error('weight_kg 須為大於等於 0 的數字');
  }
  if (!isFiniteNumber_(r) || r < 1 || Math.floor(r) !== r) {
    throw new Error('reps 須為大於等於 1 的整數');
  }
  var raw = r === 1 ? w : w * (1 + r / 30);
  return {
    value: roundTo_(raw, 1),
    highRepWarning: r > APP_CONFIG.HIGH_REP_WARNING_THRESHOLD
  };
}

/**
 * 以 Foster Session-RPE 計算飛輪／有氧負荷（duration_min * RPE）。
 * @param {number} durationMin
 * @param {number} rpe
 * @return {number}
 */
function calcCardioLoad(durationMin, rpe) {
  var d = Number(durationMin);
  var r = Number(rpe);
  if (!isFiniteNumber_(d) || d < 1) {
    throw new Error('duration_min 須大於等於 1');
  }
  if (!isFiniteNumber_(r) || r < 1 || r > 10) {
    throw new Error('rpe 須介於 1 至 10 之間');
  }
  return roundTo_(d * r, 1);
}

/**
 * 計算單軌急慢性負荷比（ACWR）與疲勞狀態分級。
 * - 急性負荷：[T-6, T]（7 天）總負荷
 * - 慢性負荷：[T-27, T]（28 天）總負荷 / 4
 * - 基準期保護：最早紀錄距今日少於 28 個日曆日，或慢性週均為 0 -> CALIBRATING
 * @param {Array<{ date: string, load: number }>} records
 * @param {string} referenceDateStr YYYY-MM-DD
 * @return {{ acwr: (number|null), acuteLoad: number, chronicWeeklyAvg: number, spanDays: number, status: string }}
 */
function calcACWR(records, referenceDateStr) {
  if (!Array.isArray(records)) {
    throw new Error('records 須為陣列');
  }
  parseDateOnlyUtcMs_(referenceDateStr);

  var acuteLoad = 0;
  var chronicTotal = 0;
  var earliestDate = null;

  for (var i = 0; i < records.length; i++) {
    var rec = records[i];
    if (!rec || typeof rec.date !== 'string') {
      continue;
    }
    var load = Number(rec.load);
    if (!isFiniteNumber_(load) || load < 0) {
      continue;
    }
    var diff = diffCalendarDays_(rec.date, referenceDateStr);
    if (diff < 0) {
      continue; // 忽略未來日期
    }
    if (load > 0 && (earliestDate === null || rec.date < earliestDate)) {
      earliestDate = rec.date;
    }
    if (diff <= APP_CONFIG.ACWR_ACUTE_DAYS - 1) {
      acuteLoad += load;
    }
    if (diff <= APP_CONFIG.ACWR_CHRONIC_DAYS - 1) {
      chronicTotal += load;
    }
  }

  var acuteRounded = roundTo_(acuteLoad, 1);
  var chronicWeeklyAvg = roundTo_(chronicTotal / 4, 1);
  var spanDays = earliestDate === null ? 0 : diffCalendarDays_(earliestDate, referenceDateStr) + 1;

  if (earliestDate === null || spanDays < APP_CONFIG.ACWR_CALIBRATION_DAYS || chronicWeeklyAvg <= 0) {
    return {
      acwr: chronicWeeklyAvg > 0 ? roundTo_(acuteLoad / (chronicTotal / 4), 2) : null,
      acuteLoad: acuteRounded,
      chronicWeeklyAvg: chronicWeeklyAvg,
      spanDays: spanDays,
      status: FATIGUE_STATUS.CALIBRATING
    };
  }

  var acwr = roundTo_(acuteLoad / (chronicTotal / 4), 2);
  var status;
  if (acwr < APP_CONFIG.ACWR_THRESHOLDS.UNDERLOAD_MAX) {
    status = FATIGUE_STATUS.UNDERLOAD;
  } else if (acwr <= APP_CONFIG.ACWR_THRESHOLDS.OPTIMAL_MAX) {
    status = FATIGUE_STATUS.OPTIMAL;
  } else if (acwr <= APP_CONFIG.ACWR_THRESHOLDS.CAUTION_MAX) {
    status = FATIGUE_STATUS.CAUTION;
  } else {
    status = FATIGUE_STATUS.OVERLOAD_WARNING;
  }

  return {
    acwr: acwr,
    acuteLoad: acuteRounded,
    chronicWeeklyAvg: chronicWeeklyAvg,
    spanDays: spanDays,
    status: status
  };
}

/**
 * 合併重訓與飛輪兩軌疲勞狀態，取較嚴重之等級。
 * @param {string} strengthStatus
 * @param {string} cardioStatus
 * @return {string}
 */
function combineFatigueStatus(strengthStatus, cardioStatus) {
  var s = FATIGUE_SEVERITY[strengthStatus] !== undefined ? strengthStatus : FATIGUE_STATUS.CALIBRATING;
  var c = FATIGUE_SEVERITY[cardioStatus] !== undefined ? cardioStatus : FATIGUE_STATUS.CALIBRATING;
  return FATIGUE_SEVERITY[s] >= FATIGUE_SEVERITY[c] ? s : c;
}

/**
 * 判斷單一重訓動作是否觸發 PR（破紀錄）。
 * 高次數警告（reps > 12）不觸發 PR；無歷史紀錄時視為建立基準（不誤報 PR）。
 * @param {Array<Object>} existingExerciseLogs 該動作既有紀錄
 * @param {number} candidateE1RM 本次計算之 e1RM
 * @param {boolean} highRepWarning 是否為高次數警告
 * @return {boolean}
 */
function evaluateStrengthPR(existingExerciseLogs, candidateE1RM, highRepWarning) {
  if (highRepWarning || !isFiniteNumber_(candidateE1RM) || candidateE1RM <= 0) {
    return false;
  }
  if (!Array.isArray(existingExerciseLogs) || existingExerciseLogs.length === 0) {
    return false;
  }
  var maxValidE1rm = 0;
  var validCount = 0;
  for (var i = 0; i < existingExerciseLogs.length; i++) {
    var item = existingExerciseLogs[i];
    var itemReps = Number(item.reps);
    var itemE1rm = Number(item.est_1rm_kg);
    if (
      isFiniteNumber_(itemReps) &&
      itemReps <= APP_CONFIG.HIGH_REP_WARNING_THRESHOLD &&
      isFiniteNumber_(itemE1rm) &&
      itemE1rm > 0
    ) {
      validCount++;
      if (itemE1rm > maxValidE1rm) {
        maxValidE1rm = itemE1rm;
      }
    }
  }
  if (validCount === 0) {
    return false;
  }
  return candidateE1RM > maxValidE1rm;
}

/**
 * 漸進超負荷停滯偵測（Plateau Detection）。
 * 針對單一動作彙總最近 3 個不同訓練日期：
 * 若 latest.max_e1rm <= prev1.max_e1rm <= prev2.max_e1rm 且
 * latest.day_volume <= prev1.day_volume <= prev2.day_volume，則回傳 isPlateau: true。
 * @param {Array<Object>} exerciseLogs
 * @return {{ isPlateau: boolean, sessionsCount: number, recentDays: Array<Object> }}
 */
function detectPlateau(exerciseLogs) {
  if (!Array.isArray(exerciseLogs) || exerciseLogs.length === 0) {
    return { isPlateau: false, sessionsCount: 0, recentDays: [] };
  }

  var byDate = {};
  for (var i = 0; i < exerciseLogs.length; i++) {
    var row = exerciseLogs[i];
    if (!row || typeof row.date !== 'string') {
      continue;
    }
    var dateKey = row.date;
    var e1rm = Number(row.est_1rm_kg);
    var vol = Number(row.volume_kg);
    if (!isFiniteNumber_(e1rm)) {
      e1rm = 0;
    }
    if (!isFiniteNumber_(vol)) {
      vol = 0;
    }
    if (!byDate[dateKey]) {
      byDate[dateKey] = {
        date: dateKey,
        max_e1rm: e1rm,
        day_volume: vol
      };
    } else {
      if (e1rm > byDate[dateKey].max_e1rm) {
        byDate[dateKey].max_e1rm = e1rm;
      }
      byDate[dateKey].day_volume = roundTo_(byDate[dateKey].day_volume + vol, 1);
    }
  }

  var dates = Object.keys(byDate).sort();
  if (dates.length < APP_CONFIG.PLATEAU_SESSIONS) {
    return {
      isPlateau: false,
      sessionsCount: dates.length,
      recentDays: dates.map(function (d) { return byDate[d]; })
    };
  }

  var recent3 = dates.slice(dates.length - APP_CONFIG.PLATEAU_SESSIONS).map(function (d) {
    return byDate[d];
  });
  var prev2 = recent3[0];
  var prev1 = recent3[1];
  var latest = recent3[2];

  var e1rmStalled = latest.max_e1rm <= prev1.max_e1rm && prev1.max_e1rm <= prev2.max_e1rm;
  var volumeStalled = latest.day_volume <= prev1.day_volume && prev1.day_volume <= prev2.day_volume;

  return {
    isPlateau: e1rmStalled && volumeStalled,
    sessionsCount: dates.length,
    recentDays: recent3
  };
}

/**
 * 統計本週（週一至週日）各肌群重訓總組數與總訓練量。
 * @param {Array<Object>} strengthLogs
 * @param {string} referenceDateStr YYYY-MM-DD
 * @return {Array<{ muscleGroup: string, sets: number, volumeKg: number }>}
 */
function summarizeWeeklyMuscleSets(strengthLogs, referenceDateStr) {
  var weekStart = getWeekStartDate(referenceDateStr);
  var map = {};
  var order = ['胸', '背', '腿', '肩', '手臂', '核心'];

  for (var i = 0; i < order.length; i++) {
    map[order[i]] = { muscleGroup: order[i], sets: 0, volumeKg: 0 };
  }

  if (Array.isArray(strengthLogs)) {
    for (var j = 0; j < strengthLogs.length; j++) {
      var log = strengthLogs[j];
      if (!log || typeof log.date !== 'string') {
        continue;
      }
      var diff = diffCalendarDays_(weekStart, log.date);
      if (diff < 0 || diff > 6) {
        continue;
      }
      var mg = log.muscle_group || '其他';
      if (!map[mg]) {
        map[mg] = { muscleGroup: mg, sets: 0, volumeKg: 0 };
        order.push(mg);
      }
      map[mg].sets += Number(log.sets) || 0;
      map[mg].volumeKg = roundTo_(map[mg].volumeKg + (Number(log.volume_kg) || 0), 1);
    }
  }

  return order.map(function (k) { return map[k]; });
}

/**
 * 計算本週彙總資料（供 Weekly_Summary 寫入與儀表板顯示）。
 * @param {Array<Object>} strengthLogs
 * @param {Array<Object>} cardioLogs
 * @param {string} referenceDateStr YYYY-MM-DD
 * @return {Object}
 */
function summarizeWeeklyMetrics(strengthLogs, cardioLogs, referenceDateStr) {
  var weekStart = getWeekStartDate(referenceDateStr);
  var strengthVolumeKg = 0;
  var strengthSets = 0;
  var cardioLoadAu = 0;
  var strengthRecords = [];
  var cardioRecords = [];

  for (var i = 0; i < strengthLogs.length; i++) {
    var s = strengthLogs[i];
    if (!s || typeof s.date !== 'string') {
      continue;
    }
    var vol = Number(s.volume_kg) || 0;
    strengthRecords.push({ date: s.date, load: vol });
    var diffS = diffCalendarDays_(weekStart, s.date);
    if (diffS >= 0 && diffS <= 6) {
      strengthVolumeKg += vol;
      strengthSets += Number(s.sets) || 0;
    }
  }

  for (var j = 0; j < cardioLogs.length; j++) {
    var c = cardioLogs[j];
    if (!c || typeof c.date !== 'string') {
      continue;
    }
    var load = Number(c.session_load_au) || 0;
    cardioRecords.push({ date: c.date, load: load });
    var diffC = diffCalendarDays_(weekStart, c.date);
    if (diffC >= 0 && diffC <= 6) {
      cardioLoadAu += load;
    }
  }

  var strengthAcwrObj = calcACWR(strengthRecords, referenceDateStr);
  var cardioAcwrObj = calcACWR(cardioRecords, referenceDateStr);
  var fatigueStatus = combineFatigueStatus(strengthAcwrObj.status, cardioAcwrObj.status);

  return {
    week_start_date: weekStart,
    strength_volume_kg: roundTo_(strengthVolumeKg, 1),
    strength_sets: strengthSets,
    cardio_load_au: roundTo_(cardioLoadAu, 1),
    strength_acwr: strengthAcwrObj.acwr,
    cardio_acwr: cardioAcwrObj.acwr,
    strength_acwr_detail: strengthAcwrObj,
    cardio_acwr_detail: cardioAcwrObj,
    fatigue_status: fatigueStatus
  };
}

/**
 * 產生重訓寫入請求之正規化簽章（用於同 client_req_id 衝突偵測）。
 * @param {Object} data
 * @return {string}
 */
function buildStrengthSignature_(data) {
  return JSON.stringify([
    String(data.exercise_id || ''),
    Number(data.weight_kg),
    Number(data.reps),
    Number(data.sets),
    data.rpe === '' || data.rpe === null || data.rpe === undefined ? '' : Number(data.rpe),
    String(data.note || '')
  ]);
}

/**
 * 產生飛輪／有氧寫入請求之正規化簽章（用於同 client_req_id 衝突偵測）。
 * @param {Object} data
 * @return {string}
 */
function buildCardioSignature_(data) {
  return JSON.stringify([
    String(data.exercise_id || ''),
    Number(data.duration_min),
    Number(data.rpe),
    data.avg_hr === '' || data.avg_hr === null || data.avg_hr === undefined ? '' : Number(data.avg_hr),
    data.max_hr === '' || data.max_hr === null || data.max_hr === undefined ? '' : Number(data.max_hr),
    String(data.note || '')
  ]);
}
