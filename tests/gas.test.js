const assert = require('node:assert/strict');
const { existsSync, readFileSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const sourceRoot = path.join(__dirname, '..', 'src');
const GS_FILES = [
  '00_Config.gs',
  '01_SheetRepo.gs',
  '02_MetricsEngine.gs',
  '03_WebApp.gs',
  '04_Triggers.gs',
  '99_Tests.gs'
];

function createMockLockService(shouldAcquire = true) {
  let active = false;
  let releaseCount = 0;
  return {
    get releaseCount() {
      return releaseCount;
    },
    getScriptLock() {
      return {
        tryLock() {
          if (!shouldAcquire) return false;
          active = true;
          return true;
        },
        releaseLock() {
          if (active) {
            active = false;
            releaseCount++;
          }
        }
      };
    }
  };
}

function loadGas(overrides = {}) {
  const lockService = overrides.LockService || createMockLockService(true);
  const propsStore = overrides.scriptProperties || {};
  const sentEmails = [];
  let flushCount = 0;

  const baseGlobals = {
    console,
    Date,
    Math,
    JSON,
    Number,
    String,
    Boolean,
    Array,
    Object,
    RegExp,
    Error,
    isFinite,
    isNaN,
    LockService: lockService,
    Logger: { log() {} },
    PropertiesService: {
      getScriptProperties() {
        return {
          getProperty(key) {
            return Object.prototype.hasOwnProperty.call(propsStore, key) ? propsStore[key] : null;
          }
        };
      }
    },
    MailApp: {
      sendEmail(to, subject, body) {
        sentEmails.push({ to, subject, body });
      }
    },
    SpreadsheetApp: {
      flush() {
        flushCount++;
      },
      getActiveSpreadsheet() {
        return overrides.activeSpreadsheet || null;
      },
      openById() {
        return overrides.activeSpreadsheet || null;
      }
    },
    __testMeta: {
      get sentEmails() {
        return sentEmails;
      },
      get flushCount() {
        return flushCount;
      },
      lockService
    }
  };

  const context = vm.createContext({ ...baseGlobals, ...overrides });
  for (const file of GS_FILES) {
    const code = readFileSync(path.join(sourceRoot, file), 'utf8');
    vm.runInContext(code, context, { filename: 'src/' + file });
  }
  return context;
}

test('GAS 99_Tests.gs runAllTests passes all 5 acceptance tests', () => {
  const gas = loadGas();
  const summary = gas.runAllTests();
  assert.equal(summary.allPassed, true);
  assert.equal(summary.total, 5);
  assert.equal(summary.passed, 5);
  assert.equal(summary.failed, 0);
});

test('initSpreadsheet is idempotent and preserves existing user rows', () => {
  const gas = loadGas();
  const ss = gas.createInMemoryTestSpreadsheet_();

  const first = gas.initSpreadsheet(ss);
  assert.equal(first.success, true);
  assert.equal(first.createdSheets.length, 4);
  assert.equal(first.seededExercises, true);

  const cfgSheet = ss.getSheetByName('Config_Exercises');
  const initialRows = cfgSheet.getLastRow();
  assert.ok(initialRows >= 9);

  const second = gas.initSpreadsheet(ss);
  assert.equal(second.createdSheets.length, 0);
  assert.equal(second.seededExercises, false);
  assert.equal(cfgSheet.getLastRow(), initialRows);
});

test('Sheets Safety: conflicting client_req_id rejects overwrite with zero extra rows', () => {
  const gas = loadGas();
  const ss = gas.createInMemoryTestSpreadsheet_();
  gas.initSpreadsheet(ss);

  const res1 = gas.logStrengthSet({
    client_req_id: 'REQ-CONFLICT-1',
    exercise_id: 'STR_CHEST_PRESS',
    weight_kg: 60,
    reps: 10,
    sets: 3,
    date: '2026-05-10'
  }, ss);
  assert.equal(res1.success, true);

  const sheet = ss.getSheetByName('Log_Strength');
  const rowsAfterFirst = sheet.getLastRow();

  const res2 = gas.logStrengthSet({
    client_req_id: 'REQ-CONFLICT-1',
    exercise_id: 'STR_CHEST_PRESS',
    weight_kg: 70,
    reps: 10,
    sets: 3,
    date: '2026-05-10'
  }, ss);
  assert.equal(res2.success, false);
  assert.equal(res2.code, 'IDEMPOTENCY_CONFLICT');
  assert.equal(sheet.getLastRow(), rowsAfterFirst);
});

test('Sheets Safety: failed ScriptLock acquisition writes zero rows', () => {
  const gas = loadGas({ LockService: createMockLockService(false) });
  const ss = gas.createInMemoryTestSpreadsheet_();
  gas.initSpreadsheet(ss);

  const res = gas.logStrengthSet({
    client_req_id: 'REQ-LOCK-FAIL',
    exercise_id: 'STR_CHEST_PRESS',
    weight_kg: 50,
    reps: 8,
    sets: 3
  }, ss);

  assert.equal(res.success, false);
  assert.equal(res.code, 'LOCK_TIMEOUT');
  assert.equal(ss.getSheetByName('Log_Strength').getLastRow(), 1);
});

test('Sheets Safety: formula-like note "=1+1" is stored as literal text and read back safely', () => {
  const gas = loadGas();
  const ss = gas.createInMemoryTestSpreadsheet_();
  gas.initSpreadsheet(ss);

  const res = gas.logStrengthSet({
    client_req_id: 'REQ-FORMULA-1',
    exercise_id: 'STR_CHEST_PRESS',
    weight_kg: 50,
    reps: 10,
    sets: 3,
    date: '2026-05-11',
    note: '=1+1'
  }, ss);
  assert.equal(res.success, true);

  const sheet = ss.getSheetByName('Log_Strength');
  const rawCell = sheet.getRange(2, 15, 1, 1).getValues()[0][0];
  assert.equal(rawCell, "'=1+1");

  const logs = gas.getStrengthLogs_(ss);
  assert.equal(logs[0].note, '=1+1');
});

test('logStrengthSet PR detection, high-rep guard, cardio logging, and deleteLastLog', () => {
  const gas = loadGas();
  const ss = gas.createInMemoryTestSpreadsheet_();
  gas.initSpreadsheet(ss);

  // 第 1 筆建立基準（不誤報 PR）
  const s1 = gas.logStrengthSet({
    client_req_id: 'REQ-S1',
    exercise_id: 'STR_CHEST_PRESS',
    weight_kg: 60,
    reps: 10,
    sets: 3,
    date: '2026-05-01'
  }, ss);
  assert.equal(s1.success, true);
  assert.equal(s1.record.est_1rm_kg, 80.0);
  assert.equal(s1.record.is_pr, false);

  // 第 2 筆突破 e1RM -> 觸發 PR
  const s2 = gas.logStrengthSet({
    client_req_id: 'REQ-S2',
    exercise_id: 'STR_CHEST_PRESS',
    weight_kg: 65,
    reps: 10,
    sets: 3,
    date: '2026-05-04'
  }, ss);
  assert.equal(s2.success, true);
  assert.equal(s2.record.is_pr, true);

  // 第 3 筆 reps=15 高次數即使 e1RM 更高也不觸發 PR
  const s3 = gas.logStrengthSet({
    client_req_id: 'REQ-S3',
    exercise_id: 'STR_CHEST_PRESS',
    weight_kg: 70,
    reps: 15,
    sets: 3,
    date: '2026-05-07'
  }, ss);
  assert.equal(s3.success, true);
  assert.equal(s3.record.highRepWarning, true);
  assert.equal(s3.record.is_pr, false);

  // 飛輪紀錄 + 冪等重送
  const c1 = gas.logCardioSession({
    client_req_id: 'REQ-C1',
    exercise_id: 'CRD_SPINNING',
    duration_min: 45,
    rpe: 7,
    avg_hr: 145,
    date: '2026-05-08'
  }, ss);
  assert.equal(c1.success, true);
  assert.equal(c1.record.session_load_au, 315);

  const c1Dup = gas.logCardioSession({
    client_req_id: 'REQ-C1',
    exercise_id: 'CRD_SPINNING',
    duration_min: 45,
    rpe: 7,
    avg_hr: 145,
    date: '2026-05-08'
  }, ss);
  assert.equal(c1Dup.success, true);
  assert.equal(c1Dup.deduplicated, true);
  assert.equal(ss.getSheetByName('Log_Cardio').getLastRow(), 2);

  // 刪除剛剛的飛輪紀錄
  const del = gas.deleteLastLog('SPINNING', c1.record.log_id, ss);
  assert.equal(del.success, true);
  assert.equal(ss.getSheetByName('Log_Cardio').getLastRow(), 1);
});

test('runWeeklySummary upserts Weekly_Summary idempotently and sends optional email', () => {
  const gas = loadGas({
    scriptProperties: { WEEKLY_REPORT_EMAIL: 'athlete@example.com' }
  });
  const ss = gas.createInMemoryTestSpreadsheet_();
  gas.initSpreadsheet(ss);

  gas.logStrengthSet({
    client_req_id: 'REQ-W1',
    exercise_id: 'STR_LEG_PRESS',
    weight_kg: 100,
    reps: 10,
    sets: 4,
    date: '2026-05-12'
  }, ss);
  gas.logCardioSession({
    client_req_id: 'REQ-WC1',
    exercise_id: 'CRD_SPINNING',
    duration_min: 40,
    rpe: 6,
    date: '2026-05-14'
  }, ss);

  const r1 = gas.runWeeklySummary('2026-05-17', ss);
  assert.equal(r1.success, true);
  assert.equal(r1.summary.week_start_date, '2026-05-11');
  assert.equal(r1.summary.strength_volume_kg, 4000);
  assert.equal(r1.summary.strength_sets, 4);
  assert.equal(r1.summary.cardio_load_au, 240);
  assert.equal(r1.emailSent, true);
  assert.equal(gas.__testMeta.sentEmails.length, 1);

  // 同一週重跑應 update 而非新增第二列
  const r2 = gas.runWeeklySummary('2026-05-17', ss);
  assert.equal(r2.success, true);
  assert.equal(r2.upsert.updated, true);
  assert.equal(ss.getSheetByName('Weekly_Summary').getLastRow(), 2);
});

test('apiDispatcher PING and unknown action contract', () => {
  const gas = loadGas();
  const pong = gas.apiDispatcher('PING');
  assert.equal(pong.success, true);
  assert.equal(pong.message, 'PONG');

  const unknown = gas.apiDispatcher('NO_SUCH_ACTION');
  assert.equal(unknown.success, false);
  assert.equal(unknown.code, 'UNKNOWN_ACTION');
});

test('doGet renders Index.html with zoomable viewport and valid client script', () => {
  let renderedFile;
  const output = {
    setTitle(title) {
      assert.equal(title, '重訓與飛輪紀錄器');
      return this;
    },
    addMetaTag(name, value) {
      assert.equal(name, 'viewport');
      assert.equal(value, 'width=device-width, initial-scale=1');
      return this;
    },
    setXFrameOptionsMode() {
      return this;
    }
  };

  const gas = loadGas({
    HtmlService: {
      XFrameOptionsMode: { ALLOWALL: 'ALLOWALL' },
      createHtmlOutputFromFile(name) {
        renderedFile = name;
        return output;
      }
    }
  });

  assert.equal(gas.doGet(), output);
  assert.equal(renderedFile, 'Index');
  const htmlPath = path.join(sourceRoot, 'Index.html');
  assert.ok(existsSync(htmlPath));

  const html = readFileSync(htmlPath, 'utf8');
  assert.ok(html.includes('name="color-scheme"'));
  assert.ok(html.includes('id="strengthForm"'));
  assert.ok(html.includes('id="cardioForm"'));
  assert.ok(html.includes('id="restTimerPanel"'));
  assert.ok(!/\sonclick=/.test(html), 'Index.html must not use inline onclick handlers');

  const scriptMatch = html.match(/<script>([\s\S]+?)<\/script>/);
  assert.ok(scriptMatch, 'Index.html must contain client script');
  // 驗證前端 JS 語法完全可編譯
  new vm.Script(scriptMatch[1], { filename: 'src/Index.html' });
});
