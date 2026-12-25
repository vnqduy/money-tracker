/**
 * Money Tracker — Google Apps Script Backend (v1.0)
 * -----------------------------------------------------------------------------
 * Serverless Google Sheet backend for the Money Tracker mobile PWA.
 * Zero external APIs, zero cost, protected by APP_PIN in Script Properties.
 *
 * Tabs managed by setupSheets():
 *   - Transactions
 *   - Accounts
 *   - Categories
 *   - Budgets
 *   - Templates
 *   - Settings
 *
 * Frontend sends POST with Content-Type: text/plain;charset=utf-8 to avoid CORS preflight.
 */

var SCHEMA = {
  Transactions: {
    pk: 'id',
    headers: [
      'id', 'date', 'time', 'type', 'amount_base', 'currency',
      'amount_orig', 'fx_rate_manual', 'account_id', 'to_account_id',
      'category_id', 'subcategory', 'note', 'updated_at', 'deleted'
    ],
    textCols: ['id', 'date', 'time', 'type', 'currency', 'account_id', 'to_account_id', 'category_id', 'subcategory', 'note', 'updated_at'],
    boolCols: ['deleted'],
    numCols: ['amount_base', 'amount_orig', 'fx_rate_manual']
  },
  Accounts: {
    pk: 'id',
    headers: [
      'id', 'group', 'name', 'initial_balance', 'currency',
      'sort_order', 'archived', 'updated_at'
    ],
    textCols: ['id', 'group', 'name', 'currency', 'updated_at'],
    boolCols: ['archived'],
    numCols: ['initial_balance', 'sort_order']
  },
  Categories: {
    pk: 'id',
    headers: [
      'id', 'type', 'name', 'subcategories_csv', 'color',
      'icon', 'sort_order', 'archived', 'updated_at'
    ],
    textCols: ['id', 'type', 'name', 'subcategories_csv', 'color', 'icon', 'updated_at'],
    boolCols: ['archived'],
    numCols: ['sort_order']
  },
  Budgets: {
    pk: 'id',
    headers: [
      'id', 'cycle_key', 'category_id', 'limit_amount', 'updated_at', 'deleted'
    ],
    textCols: ['id', 'cycle_key', 'category_id', 'updated_at'],
    boolCols: ['deleted'],
    numCols: ['limit_amount']
  },
  Templates: {
    pk: 'id',
    headers: [
      'id', 'title', 'type', 'amount_base', 'account_id', 'to_account_id',
      'category_id', 'subcategory', 'note', 'sort_order', 'updated_at', 'deleted'
    ],
    textCols: ['id', 'title', 'type', 'account_id', 'to_account_id', 'category_id', 'subcategory', 'note', 'updated_at'],
    boolCols: ['deleted'],
    numCols: ['amount_base', 'sort_order']
  },
  Settings: {
    pk: 'key',
    headers: ['key', 'value', 'updated_at'],
    textCols: ['key', 'value', 'updated_at'],
    boolCols: [],
    numCols: []
  }
};

var TABLE_NAMES = ['Transactions', 'Accounts', 'Categories', 'Budgets', 'Templates', 'Settings'];

/**
 * Healthcheck endpoint (never leaks financial data).
 */
function doGet() {
  return jsonResponse({
    ok: true,
    service: 'Money Tracker Backend v1.0',
    timezone: getAppTimezone()
  });
}

/**
 * Main JSON RPC endpoint.
 */
function doPost(e) {
  try {
    var rawBody = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    var req = JSON.parse(rawBody);
    var props = PropertiesService.getScriptProperties();
    var expectedPin = String(props.getProperty('APP_PIN') || '').trim();

    if (!expectedPin) {
      return jsonResponse({
        ok: false,
        error: 'SERVER_PIN_NOT_CONFIGURED',
        message: 'APP_PIN is not configured in Apps Script Properties.'
      });
    }

    if (String(req.pin || '').trim() !== expectedPin) {
      return jsonResponse({
        ok: false,
        error: 'INVALID_PIN',
        message: 'Invalid PIN.'
      });
    }

    var action = String(req.action || 'ping').trim();

    if (action === 'ping') {
      ensureAllSheetsExist(getSpreadsheet());
      return jsonResponse({
        ok: true,
        service: 'Money Tracker Backend v1.0',
        timezone: getAppTimezone(),
        server_time: new Date().toISOString()
      });
    }

    if (action === 'setup') {
      setupSheets();
      return jsonResponse(buildPullAllPayload(getSpreadsheet()));
    }

    if (action === 'pullAll') {
      var ssPull = getSpreadsheet();
      ensureAllSheetsExist(ssPull);
      return jsonResponse(buildPullAllPayload(ssPull));
    }

    if (action === 'pushOps') {
      return jsonResponse(handlePushOps(req.ops || []));
    }

    return jsonResponse({
      ok: false,
      error: 'UNKNOWN_ACTION',
      message: 'Unsupported action: ' + action
    });
  } catch (err) {
    return jsonResponse({
      ok: false,
      error: 'SERVER_ERROR',
      message: err && err.message ? err.message : String(err)
    });
  }
}

/**
 * Run once from the Apps Script editor to create tabs and seed fresh starter defaults.
 * Safe to re-run: never overwrites existing rows.
 */
function setupSheets() {
  var ss = getSpreadsheet();
  ensureAllSheetsExist(ss);

  var now = new Date().toISOString();

  // Seed Accounts only if empty
  if (isTableEmpty(ss.getSheetByName('Accounts'))) {
    appendRecords(ss.getSheetByName('Accounts'), SCHEMA.Accounts, [
      { id: 'acc_cash', group: 'cash', name: 'Cash', initial_balance: 0, currency: 'JPY', sort_order: 1, archived: false, updated_at: now },
      { id: 'acc_yucho_chk', group: 'bank', name: 'Yucho Checking', initial_balance: 0, currency: 'JPY', sort_order: 2, archived: false, updated_at: now },
      { id: 'acc_yucho_sav', group: 'bank', name: 'Yucho Savings', initial_balance: 0, currency: 'JPY', sort_order: 3, archived: false, updated_at: now },
      { id: 'acc_yucho_pay', group: 'bank', name: 'Yucho Payment', initial_balance: 0, currency: 'JPY', sort_order: 4, archived: false, updated_at: now },
      { id: 'acc_paypay_cc', group: 'card', name: 'PayPay Credit', initial_balance: 0, currency: 'JPY', sort_order: 5, archived: false, updated_at: now },
      { id: 'acc_suica', group: 'prepaid', name: 'Suica', initial_balance: 0, currency: 'JPY', sort_order: 6, archived: false, updated_at: now },
      { id: 'acc_myple', group: 'prepaid', name: 'Myple', initial_balance: 0, currency: 'JPY', sort_order: 7, archived: false, updated_at: now },
      { id: 'acc_paypay', group: 'prepaid', name: 'PayPay', initial_balance: 0, currency: 'JPY', sort_order: 8, archived: false, updated_at: now },
      { id: 'acc_loan', group: 'loan', name: 'Loan', initial_balance: 0, currency: 'JPY', sort_order: 9, archived: false, updated_at: now }
    ]);
  }

  // Seed Categories only if empty
  if (isTableEmpty(ss.getSheetByName('Categories'))) {
    appendRecords(ss.getSheetByName('Categories'), SCHEMA.Categories, [
      { id: 'cat_food', type: 'expense', name: 'Food', subcategories_csv: 'Groceries,Eating out,Cafe,Drinks', color: '#FF9F43', icon: 'utensils', sort_order: 1, archived: false, updated_at: now },
      { id: 'cat_household', type: 'expense', name: 'Household', subcategories_csv: 'Rent,Utilities,Supplies,Internet', color: '#EF5A52', icon: 'home', sort_order: 2, archived: false, updated_at: now },
      { id: 'cat_transport', type: 'expense', name: 'Transport', subcategories_csv: 'Public Transport,IC Card,Taxi', color: '#FACC15', icon: 'train', sort_order: 3, archived: false, updated_at: now },
      { id: 'cat_hobbies', type: 'expense', name: 'Hobbies', subcategories_csv: 'Games,Entertainment,Travel', color: '#A78BFA', icon: 'sparkles', sort_order: 4, archived: false, updated_at: now },
      { id: 'cat_education', type: 'expense', name: 'Education', subcategories_csv: 'Books,Software,Courses,Tuition', color: '#84CC16', icon: 'book', sort_order: 5, archived: false, updated_at: now },
      { id: 'cat_apparel', type: 'expense', name: 'Apparel', subcategories_csv: 'Clothing,Shoes,Personal Care', color: '#2DD4BF', icon: 'bag', sort_order: 6, archived: false, updated_at: now },
      { id: 'cat_health', type: 'expense', name: 'Health', subcategories_csv: 'Clinic,Pharmacy,Insurance', color: '#38BDF8', icon: 'heart', sort_order: 7, archived: false, updated_at: now },
      { id: 'cat_other_exp', type: 'expense', name: 'Other', subcategories_csv: 'Modified Bal.,Fees,Misc', color: '#94A3B8', icon: 'tag', sort_order: 8, archived: false, updated_at: now },
      { id: 'cat_salary', type: 'income', name: 'Scholarship / Salary', subcategories_csv: 'Stipend,Part-time,Bonus', color: '#2F80ED', icon: 'wallet', sort_order: 1, archived: false, updated_at: now },
      { id: 'cat_refund', type: 'income', name: 'Refund / Cashback', subcategories_csv: 'Reimbursement,Points', color: '#10B981', icon: 'refresh', sort_order: 2, archived: false, updated_at: now },
      { id: 'cat_other_inc', type: 'income', name: 'Other Income', subcategories_csv: 'Gift,Misc', color: '#64748B', icon: 'plus', sort_order: 3, archived: false, updated_at: now }
    ]);
  }

  // Seed starter Quick Templates only if empty
  if (isTableEmpty(ss.getSheetByName('Templates'))) {
    appendRecords(ss.getSheetByName('Templates'), SCHEMA.Templates, [
      { id: 'tpl_uni_dorm', title: 'Uni → Dorm', type: 'expense', amount_base: 310, account_id: 'acc_suica', to_account_id: '', category_id: 'cat_transport', subcategory: 'Public Transport', note: 'Uni - Dorm', sort_order: 1, updated_at: now, deleted: false },
      { id: 'tpl_dorm_uni', title: 'Dorm → Uni', type: 'expense', amount_base: 310, account_id: 'acc_suica', to_account_id: '', category_id: 'cat_transport', subcategory: 'Public Transport', note: 'Dorm - Uni', sort_order: 2, updated_at: now, deleted: false },
      { id: 'tpl_topup_suica', title: 'Top-up Suica', type: 'transfer', amount_base: 1000, account_id: 'acc_cash', to_account_id: 'acc_suica', category_id: '', subcategory: '', note: 'Cash → Suica', sort_order: 3, updated_at: now, deleted: false }
    ]);
  }

  // Seed default Settings only if empty
  if (isTableEmpty(ss.getSheetByName('Settings'))) {
    appendRecords(ss.getSheetByName('Settings'), SCHEMA.Settings, [
      { key: 'cycle_start_day', value: '25', updated_at: now },
      { key: 'base_currency', value: 'JPY', updated_at: now },
      { key: 'fx_vnd', value: '0.0061', updated_at: now },
      { key: 'fx_usd', value: '155', updated_at: now },
      { key: 'theme', value: 'light', updated_at: now },
      { key: 'lang', value: 'vi', updated_at: now }
    ]);
  }
}

/**
 * Push a batch of local-first mutations using last-write-wins by updated_at.
 */
function handlePushOps(ops) {
  if (!Array.isArray(ops)) {
    throw new Error('ops must be an array');
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    var ss = getSpreadsheet();
    ensureAllSheetsExist(ss);

    // Group ops by table for minimal sheet I/O
    var grouped = {};
    for (var i = 0; i < ops.length; i++) {
      var op = ops[i];
      if (!op || !SCHEMA[op.table] || !op.record) continue;
      if (!grouped[op.table]) grouped[op.table] = [];
      grouped[op.table].push(op);
    }

    var applied = 0;
    var skipped = 0;

    var tables = Object.keys(grouped);
    for (var t = 0; t < tables.length; t++) {
      var tableName = tables[t];
      var tableOps = grouped[tableName];
      var spec = SCHEMA[tableName];
      var sheet = ss.getSheetByName(tableName);
      var rows = readRawTable(sheet, spec);
      var indexByPk = {};
      for (var r = 0; r < rows.length; r++) {
        var pkVal = String(rows[r][spec.pk] || '').trim();
        if (pkVal) indexByPk[pkVal] = r;
      }

      var dirty = false;
      var newRows = [];

      for (var j = 0; j < tableOps.length; j++) {
        var item = tableOps[j];
        var rec = normalizeRecord(item.record, spec);
        var pk = String(rec[spec.pk] || '').trim();
        if (!pk) {
          skipped++;
          continue;
        }

        if (item.action === 'delete' && spec.boolCols.indexOf('deleted') !== -1) {
          rec.deleted = true;
        }

        var incomingTs = String(rec.updated_at || new Date().toISOString());
        rec.updated_at = incomingTs;

        if (Object.prototype.hasOwnProperty.call(indexByPk, pk)) {
          var existingIdx = indexByPk[pk];
          var existingTs = String(rows[existingIdx].updated_at || '');
          if (!existingTs || incomingTs >= existingTs) {
            rows[existingIdx] = rec;
            dirty = true;
            applied++;
          } else {
            skipped++;
          }
        } else {
          rows.push(rec);
          indexByPk[pk] = rows.length - 1;
          dirty = true;
          applied++;
        }
      }

      if (dirty) {
        writeWholeTable(sheet, spec, rows);
      }
    }

    var payload = buildPullAllPayload(ss);
    payload.applied = applied;
    payload.skipped = skipped;
    return payload;
  } finally {
    lock.releaseLock();
  }
}

function buildPullAllPayload(ss) {
  var data = {};
  for (var i = 0; i < TABLE_NAMES.length; i++) {
    var name = TABLE_NAMES[i];
    data[name] = readRawTable(ss.getSheetByName(name), SCHEMA[name]);
  }
  return {
    ok: true,
    timezone: getAppTimezone(),
    server_time: new Date().toISOString(),
    data: data
  };
}

function ensureAllSheetsExist(ss) {
  for (var i = 0; i < TABLE_NAMES.length; i++) {
    var name = TABLE_NAMES[i];
    var spec = SCHEMA[name];
    var sheet = ss.getSheetByName(name);
    if (!sheet) {
      sheet = ss.insertSheet(name);
      sheet.getRange(1, 1, 1, spec.headers.length).setValues([spec.headers]);
      sheet.getRange(1, 1, 1, spec.headers.length).setFontWeight('bold').setBackground('#F1F5F9');
      sheet.setFrozenRows(1);
      applyTextFormats(sheet, spec, 2, 500);
    } else if (sheet.getLastRow() === 0) {
      sheet.getRange(1, 1, 1, spec.headers.length).setValues([spec.headers]);
      sheet.getRange(1, 1, 1, spec.headers.length).setFontWeight('bold').setBackground('#F1F5F9');
      sheet.setFrozenRows(1);
    }
  }
}

function applyTextFormats(sheet, spec, startRow, numRows) {
  if (numRows <= 0) return;
  for (var c = 0; c < spec.headers.length; c++) {
    var h = spec.headers[c];
    if (spec.textCols.indexOf(h) !== -1) {
      sheet.getRange(startRow, c + 1, numRows, 1).setNumberFormat('@');
    }
  }
}

function isTableEmpty(sheet) {
  return !sheet || sheet.getLastRow() <= 1;
}

function readRawTable(sheet, spec) {
  if (!sheet || sheet.getLastRow() <= 1) return [];
  var lastRow = sheet.getLastRow();
  var headerRow = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var colIndex = {};
  for (var c = 0; c < headerRow.length; c++) {
    var h = String(headerRow[c] || '').trim();
    if (h) colIndex[h] = c;
  }

  var values = sheet.getRange(2, 1, lastRow - 1, sheet.getLastColumn()).getValues();
  var tz = getAppTimezone();
  var out = [];

  for (var r = 0; r < values.length; r++) {
    var rowVals = values[r];
    var obj = {};
    var hasPk = false;
    for (var i = 0; i < spec.headers.length; i++) {
      var key = spec.headers[i];
      var idx = Object.prototype.hasOwnProperty.call(colIndex, key) ? colIndex[key] : -1;
      var raw = idx >= 0 ? rowVals[idx] : '';
      obj[key] = coerceCellValue(raw, key, spec, tz);
      if (key === spec.pk && String(obj[key] || '').trim() !== '') {
        hasPk = true;
      }
    }
    if (hasPk) out.push(obj);
  }
  return out;
}

function coerceCellValue(raw, key, spec, tz) {
  if (spec.boolCols.indexOf(key) !== -1) {
    if (raw === true) return true;
    var s = String(raw || '').trim().toLowerCase();
    return s === 'true' || s === '1' || s === 'yes';
  }
  if (spec.numCols.indexOf(key) !== -1) {
    if (raw === '' || raw === null || raw === undefined) return 0;
    var n = Number(raw);
    return isNaN(n) ? 0 : n;
  }
  if (raw instanceof Date) {
    if (key === 'date') return Utilities.formatDate(raw, tz, 'yyyy-MM-dd');
    if (key === 'time') return Utilities.formatDate(raw, tz, 'HH:mm');
    return raw.toISOString();
  }
  return raw === null || raw === undefined ? '' : String(raw);
}

function normalizeRecord(rec, spec) {
  var out = {};
  for (var i = 0; i < spec.headers.length; i++) {
    var key = spec.headers[i];
    var val = rec[key];
    if (spec.boolCols.indexOf(key) !== -1) {
      out[key] = val === true || String(val).toLowerCase() === 'true' || val === 1;
    } else if (spec.numCols.indexOf(key) !== -1) {
      var n = Number(val);
      out[key] = isNaN(n) ? 0 : n;
    } else {
      out[key] = val === null || val === undefined ? '' : String(val);
    }
  }
  return out;
}

function appendRecords(sheet, spec, records) {
  if (!records || records.length === 0) return;
  var matrix = records.map(function(rec) {
    var norm = normalizeRecord(rec, spec);
    return spec.headers.map(function(h) { return norm[h]; });
  });
  var startRow = Math.max(2, sheet.getLastRow() + 1);
  applyTextFormats(sheet, spec, startRow, matrix.length);
  sheet.getRange(startRow, 1, matrix.length, spec.headers.length).setValues(matrix);
}

function writeWholeTable(sheet, spec, records) {
  var lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    sheet.getRange(2, 1, lastRow - 1, Math.max(sheet.getLastColumn(), spec.headers.length)).clearContent();
  }
  // Ensure header matches schema cleanly
  sheet.getRange(1, 1, 1, spec.headers.length).setValues([spec.headers]);
  if (records.length === 0) return;

  var matrix = records.map(function(rec) {
    var norm = normalizeRecord(rec, spec);
    return spec.headers.map(function(h) { return norm[h]; });
  });
  applyTextFormats(sheet, spec, 2, matrix.length);
  sheet.getRange(2, 1, matrix.length, spec.headers.length).setValues(matrix);
}

function getSpreadsheet() {
  var props = PropertiesService.getScriptProperties();
  var id = String(props.getProperty('SPREADSHEET_ID') || '').trim();
  if (id) {
    return SpreadsheetApp.openById(id);
  }
  var active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) return active;
  throw new Error('Spreadsheet not found. Bind script to a Google Sheet or set SPREADSHEET_ID.');
}

function getAppTimezone() {
  var props = PropertiesService.getScriptProperties();
  return String(props.getProperty('TIMEZONE') || 'Asia/Tokyo').trim() || 'Asia/Tokyo';
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
