/**
 * 04_Triggers.gs
 * 每週日 21:00 彙整 Weekly_Summary 與選配 Gmail 週報通知。
 */

/**
 * 執行每週負荷與 ACWR 彙整，寫入 Weekly_Summary，並於設定 WEEKLY_REPORT_EMAIL 時寄送週報。
 * @param {string} [referenceDateOverride] YYYY-MM-DD（測試用）
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} [overrideSs]
 * @return {Object}
 */
function runWeeklySummary(referenceDateOverride, overrideSs) {
  var lock = null;
  var lockAcquired = false;
  try {
    lock = LockService.getScriptLock();
    lockAcquired = lock.tryLock(APP_CONFIG.LOCK_TIMEOUT_MS);
    if (!lockAcquired) {
      return errorResponse_('系統忙碌中，無法執行週彙整', 'LOCK_TIMEOUT');
    }

    var ss = getTargetSpreadsheet_(overrideSs);
    ensureSchemaReady_(ss);
    var now = getNowTaipei_();
    var refDate = referenceDateOverride || now.date;
    parseDateOnlyUtcMs_(refDate);

    var strengthLogs = getStrengthLogs_(ss);
    var cardioLogs = getCardioLogs_(ss);
    var weekly = summarizeWeeklyMetrics(strengthLogs, cardioLogs, refDate);
    weekly.updated_at = now.timestamp;

    var upsertResult = upsertWeeklySummary_(ss, weekly);
    var emailSent = false;
    var emailError = null;

    var scriptProps = typeof PropertiesService !== 'undefined'
      ? PropertiesService.getScriptProperties()
      : null;
    var recipient = scriptProps ? scriptProps.getProperty('WEEKLY_REPORT_EMAIL') : '';

    if (recipient && String(recipient).trim() && typeof MailApp !== 'undefined') {
      try {
        var subject = '[訓練週報] ' + weekly.week_start_date + ' 負荷與疲勞狀態：' + weekly.fatigue_status;
        var body = [
          '週起始日（週一）：' + weekly.week_start_date,
          '重訓總訓練量：' + weekly.strength_volume_kg + ' kg（共 ' + weekly.strength_sets + ' 組）',
          '飛輪／有氧總負荷：' + weekly.cardio_load_au + ' AU',
          '重訓 ACWR：' + (weekly.strength_acwr === null ? '基準建立中' : weekly.strength_acwr) + '（' + weekly.strength_acwr_detail.status + '）',
          '飛輪 ACWR：' + (weekly.cardio_acwr === null ? '基準建立中' : weekly.cardio_acwr) + '（' + weekly.cardio_acwr_detail.status + '）',
          '整體疲勞狀態：' + weekly.fatigue_status,
          '更新時間：' + weekly.updated_at
        ].join('\n');
        MailApp.sendEmail(String(recipient).trim(), subject, body);
        emailSent = true;
      } catch (mailErr) {
        emailError = mailErr && mailErr.message ? mailErr.message : String(mailErr);
      }
    }

    return {
      status: 'ok',
      success: true,
      summary: weekly,
      upsert: upsertResult,
      emailSent: emailSent,
      emailError: emailError
    };
  } catch (err) {
    return errorResponse_(err && err.message ? err.message : String(err), 'WEEKLY_SUMMARY_FAILED');
  } finally {
    if (lockAcquired && lock) {
      lock.releaseLock();
    }
  }
}

/**
 * 一鍵建立每週日 21:00 自動觸發器（先清除舊的同名觸發器避免重複）。
 * @return {Object}
 */
function setupWeeklyTrigger() {
  try {
    var triggers = ScriptApp.getProjectTriggers();
    var removed = 0;
    for (var i = 0; i < triggers.length; i++) {
      if (triggers[i].getHandlerFunction() === 'runWeeklySummary') {
        ScriptApp.deleteTrigger(triggers[i]);
        removed++;
      }
    }
    ScriptApp.newTrigger('runWeeklySummary')
      .timeBased()
      .onWeekDay(ScriptApp.WeekDay.SUNDAY)
      .atHour(21)
      .create();

    return {
      status: 'ok',
      success: true,
      removedOldTriggers: removed,
      schedule: 'SUNDAY 21:00 (Asia/Taipei)'
    };
  } catch (err) {
    return errorResponse_(err && err.message ? err.message : String(err), 'SETUP_TRIGGER_FAILED');
  }
}
