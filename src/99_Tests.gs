/**
 * 99_Tests.gs
 * GAS 內建單元測試套件（runAllTests），涵蓋規格書 5 項必過驗收測試。
 */

function assertEqual_(actual, expected, message) {
  if (actual !== expected) {
    throw new Error((message || 'Assertion failed') + ' | expected=' + JSON.stringify(expected) + ', actual=' + JSON.stringify(actual));
  }
}

function assertThrows_(fn, message) {
  var threw = false;
  try {
    fn();
  } catch (e) {
    threw = true;
  }
  if (!threw) {
    throw new Error(message || 'Expected function to throw an error');
  }
}

/**
 * 1. test_epley_1rm_and_high_rep_guard
 */
function test_epley_1rm_and_high_rep_guard() {
  var r1 = calcE1RM(100, 1);
  assertEqual_(r1.value, 100.0, 'calcE1RM(100, 1).value');
  assertEqual_(r1.highRepWarning, false, 'calcE1RM(100, 1).highRepWarning');

  var r2 = calcE1RM(60, 10);
  assertEqual_(r2.value, 80.0, 'calcE1RM(60, 10).value');
  assertEqual_(r2.highRepWarning, false, 'calcE1RM(60, 10).highRepWarning');

  var r3 = calcE1RM(30, 15);
  assertEqual_(r3.value, 45.0, 'calcE1RM(30, 15).value');
  assertEqual_(r3.highRepWarning, true, 'calcE1RM(30, 15).highRepWarning');

  // 驗證高次數警告不觸發 PR
  var isPr = evaluateStrengthPR([{ reps: 10, est_1rm_kg: 40.0 }], r3.value, r3.highRepWarning);
  assertEqual_(isPr, false, 'highRepWarning must not trigger PR');
}

/**
 * 2. test_cardio_srpe_load
 */
function test_cardio_srpe_load() {
  assertEqual_(calcCardioLoad(45, 7), 315, 'calcCardioLoad(45, 7)');
  assertThrows_(function () { calcCardioLoad(45, 11); }, 'rpe=11 should throw');
  assertThrows_(function () { calcCardioLoad(0, 7); }, 'duration=0 should throw');
}

/**
 * 3. test_acwr_calibrating_and_overload
 */
function test_acwr_calibrating_and_overload() {
  // 歷史跨度僅 14 天 -> CALIBRATING
  var shortHistory = [
    { date: '2026-05-01', load: 5000 },
    { date: '2026-05-14', load: 5000 }
  ];
  var calResult = calcACWR(shortHistory, '2026-05-14');
  assertEqual_(calResult.status, 'CALIBRATING', '14-day history must be CALIBRATING');

  // 28 天總訓練量 40,000 kg（週均 10,000），近 7 天急性量 16,000 kg -> acwr=1.60, OVERLOAD_WARNING
  // 2026-05-28 往前推 28 天視窗為 [2026-05-01, 2026-05-28]；近 7 天為 [2026-05-22, 2026-05-28]
  var fullHistory = [
    { date: '2026-05-01', load: 8000 },
    { date: '2026-05-08', load: 8000 },
    { date: '2026-05-15', load: 8000 },
    { date: '2026-05-24', load: 8000 },
    { date: '2026-05-28', load: 8000 }
  ];
  var overloadResult = calcACWR(fullHistory, '2026-05-28');
  assertEqual_(overloadResult.acwr, 1.60, '28d=40000 & 7d=16000 must give acwr 1.60');
  assertEqual_(overloadResult.status, 'OVERLOAD_WARNING', 'acwr 1.60 must be OVERLOAD_WARNING');
}

/**
 * 4. test_plateau_detection
 */
function test_plateau_detection() {
  var stalledLogs = [
    { date: '2026-05-01', est_1rm_kg: 80.0, volume_kg: 1800 },
    { date: '2026-05-04', est_1rm_kg: 80.0, volume_kg: 1800 },
    { date: '2026-05-07', est_1rm_kg: 80.0, volume_kg: 1800 }
  ];
  assertEqual_(detectPlateau(stalledLogs).isPlateau, true, '3 identical sessions must be plateau');

  var progressedLogs = [
    { date: '2026-05-01', est_1rm_kg: 80.0, volume_kg: 1800 },
    { date: '2026-05-04', est_1rm_kg: 80.0, volume_kg: 1800 },
    { date: '2026-05-07', est_1rm_kg: 83.3, volume_kg: 1875 }
  ];
  assertEqual_(detectPlateau(progressedLogs).isPlateau, false, 'progressed 3rd session must not be plateau');
}

/**
 * 5. test_idempotent_dedup_write
 * 建立隔離的記憶體假試算表（或傳入的試算表）驗證同 client_req_id 連續寫入兩次僅新增 1 列。
 */
function test_idempotent_dedup_write(overrideSs) {
  var ss = overrideSs || createInMemoryTestSpreadsheet_();
  initSpreadsheet(ss);

  var sheet = ss.getSheetByName(SHEET_NAMES.LOG_STRENGTH);
  var beforeRows = sheet.getLastRow();
  var reqId = 'TEST-REQ-IDEMPOTENT-001';
  var payload = {
    client_req_id: reqId,
    exercise_id: 'STR_CHEST_PRESS',
    weight_kg: 60,
    reps: 10,
    sets: 3,
    rpe: 8,
    date: '2026-05-10',
    note: '冪等測試'
  };

  var first = logStrengthSet(payload, ss);
  assertEqual_(first.success, true, 'first write should succeed');
  assertEqual_(first.deduplicated, false, 'first write should not be deduplicated');

  var second = logStrengthSet(payload, ss);
  assertEqual_(second.success, true, 'second write should succeed idempotently');
  assertEqual_(second.deduplicated, true, 'second write must be deduplicated');

  var afterRows = sheet.getLastRow();
  assertEqual_(afterRows - beforeRows, 1, 'duplicate client_req_id must only append 1 row');
}

/**
 * 輕量記憶體假試算表（供 GAS 內建測試零污染執行）。
 * @return {Object}
 */
function createInMemoryTestSpreadsheet_() {
  var sheets = {};

  function makeSheet(name) {
    var data = [];
    return {
      getName: function () { return name; },
      getLastRow: function () { return data.length; },
      setFrozenRows: function () {},
      getRange: function (row, col, numRows, numCols) {
        return {
          getValues: function () {
            var out = [];
            for (var r = 0; r < numRows; r++) {
              var rowArr = data[row - 1 + r] || [];
              var slice = [];
              for (var c = 0; c < numCols; c++) {
                var v = rowArr[col - 1 + c];
                slice.push(v === undefined ? '' : v);
              }
              out.push(slice);
            }
            return out;
          },
          setValues: function (matrix) {
            for (var r = 0; r < matrix.length; r++) {
              var targetRow = row - 1 + r;
              while (data.length <= targetRow) {
                data.push([]);
              }
              for (var c = 0; c < matrix[r].length; c++) {
                data[targetRow][col - 1 + c] = matrix[r][c];
              }
            }
          }
        };
      },
      deleteRow: function (rowIndex) {
        data.splice(rowIndex - 1, 1);
      }
    };
  }

  return {
    getSheetByName: function (name) { return sheets[name] || null; },
    insertSheet: function (name) {
      sheets[name] = makeSheet(name);
      return sheets[name];
    }
  };
}

/**
 * 執行所有驗收單元測試。
 * @return {Object}
 */
function runAllTests() {
  var tests = [
    { name: 'test_epley_1rm_and_high_rep_guard', fn: test_epley_1rm_and_high_rep_guard },
    { name: 'test_cardio_srpe_load', fn: test_cardio_srpe_load },
    { name: 'test_acwr_calibrating_and_overload', fn: test_acwr_calibrating_and_overload },
    { name: 'test_plateau_detection', fn: test_plateau_detection },
    { name: 'test_idempotent_dedup_write', fn: test_idempotent_dedup_write }
  ];

  var results = [];
  var passed = 0;
  var failed = 0;

  for (var i = 0; i < tests.length; i++) {
    var t = tests[i];
    try {
      t.fn();
      results.push({ name: t.name, status: 'PASS' });
      passed++;
    } catch (err) {
      results.push({
        name: t.name,
        status: 'FAIL',
        error: err && err.message ? err.message : String(err)
      });
      failed++;
    }
  }

  var summary = {
    total: tests.length,
    passed: passed,
    failed: failed,
    allPassed: failed === 0,
    results: results
  };

  if (typeof Logger !== 'undefined' && Logger.log) {
    Logger.log(JSON.stringify(summary, null, 2));
  }
  if (failed > 0) {
    throw new Error('runAllTests failed: ' + JSON.stringify(results));
  }
  return summary;
}
