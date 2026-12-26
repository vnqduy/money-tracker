/**
 * Money Tracker — Google Apps Script Backend (v2.1 JPY-Only)
 * -----------------------------------------------------------------------------
 * Lean, single-currency (JPY) serverless backend backed by Google Sheets.
 * Zero external APIs, zero cost, protected by APP_PIN in Script Properties.
 *
 * Key features:
 *   - Row-level incremental upsert/append in handlePushOps (no full-tab wipe).
 *   - Auto header alignment when upgrading from v1.0 / v2.0.
 *   - Single JPY integer `amount` column (no currency/FX clutter).
 *   - 4 transaction types: expense, income, transfer, reconcile (signed delta,
 *     excluded from Income/Expense/Stats/Budgets).
 *   - `Recurring` tab for 1-tap monthly fixed bills/stipend.
 *   - Lightweight brute-force PIN lockout using CacheService.
 *
 * Frontend sends POST with Content-Type: text/plain;charset=utf-8 to avoid CORS preflight.
 */

var SCHEMA = {
  Transactions: {
    pk: 'id',
    headers: [
      'id', 'date', 'time', 'type', 'amount', 'account_id', 'to_account_id',
      'category_id', 'subcategory', 'bucket', 'tags', 'note', 'updated_at', 'deleted'
    ],
    textCols: [
      'id', 'date', 'time', 'type', 'account_id', 'to_account_id',
      'category_id', 'subcategory', 'bucket', 'tags', 'note', 'updated_at'
    ],
    boolCols: ['deleted'],
    numCols: ['amount']
  },
  Accounts: {
    pk: 'id',
    headers: ['id', 'group', 'name', 'initial_balance', 'sort_order', 'archived', 'updated_at'],
    textCols: ['id', 'group', 'name', 'updated_at'],
    boolCols: ['archived'],
    numCols: ['initial_balance', 'sort_order']
  },
  Categories: {
    pk: 'id',
    headers: ['id', 'type', 'name', 'subcategories_csv', 'color', 'icon', 'sort_order', 'archived', 'updated_at'],
    textCols: ['id', 'type', 'name', 'subcategories_csv', 'color', 'icon', 'updated_at'],
    boolCols: ['archived'],
    numCols: ['sort_order']
  },
  Budgets: {
    pk: 'id',
    headers: ['id', 'cycle_key', 'category_id', 'limit_amount', 'updated_at', 'deleted'],
    textCols: ['id', 'cycle_key', 'category_id', 'updated_at'],
    boolCols: ['deleted'],
    numCols: ['limit_amount']
  },
  Templates: {
    pk: 'id',
    headers: [
      'id', 'title', 'type', 'amount', 'account_id', 'to_account_id',
      'category_id', 'subcategory', 'bucket', 'tags', 'note',
      'sort_order', 'updated_at', 'deleted'
    ],
    textCols: [
      'id', 'title', 'type', 'account_id', 'to_account_id',
      'category_id', 'subcategory', 'bucket', 'tags', 'note', 'updated_at'
    ],
    boolCols: ['deleted'],
    numCols: ['amount', 'sort_order']
  },
  Recurring: {
    pk: 'id',
    headers: [
      'id', 'title', 'type', 'amount', 'account_id', 'to_account_id',
      'category_id', 'subcategory', 'bucket', 'tags', 'day_of_month',
      'note', 'active', 'last_logged_cycle', 'updated_at', 'deleted'
    ],
    textCols: [
      'id', 'title', 'type', 'account_id', 'to_account_id', 'category_id',
      'subcategory', 'bucket', 'tags', 'note', 'last_logged_cycle', 'updated_at'
    ],
    boolCols: ['active', 'deleted'],
    numCols: ['amount', 'day_of_month']
  },
  Settings: {
    pk: 'key',
    headers: ['key', 'value', 'updated_at'],
    textCols: ['key', 'value', 'updated_at'],
    boolCols: [],
    numCols: []
  }
};

var TABLE_NAMES = [
  'Transactions', 'Accounts', 'Categories', 'Budgets', 'Templates', 'Recurring', 'Settings'
];

var MAX_PIN_ATTEMPTS = 12;
var PIN_LOCK_SECONDS = 300;

function doGet() {
  return jsonResponse({
    ok: true,
    service: 'Money Tracker Backend v2.1 (JPY)',
    timezone: getAppTimezone()
  });
}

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

    var cache = CacheService.getScriptCache();
    var failCount = Number(cache.get('pin_fails') || 0);
    if (failCount >= MAX_PIN_ATTEMPTS) {
      return jsonResponse({
        ok: false,
        error: 'TOO_MANY_ATTEMPTS',
        message: 'Too many invalid PIN attempts. Please wait 5 minutes.'
      });
    }

    if (String(req.pin || '').trim() !== expectedPin) {
      cache.put('pin_fails', String(failCount + 1), PIN_LOCK_SECONDS);
      return jsonResponse({
        ok: false,
        error: 'INVALID_PIN',
        message: 'Invalid PIN.'
      });
    }
    if (failCount > 0) cache.remove('pin_fails');

    var action = String(req.action || 'ping').trim();

    if (action === 'ping') {
      ensureAllSheetsExist(getSpreadsheet());
      return jsonResponse({
        ok: true,
        service: 'Money Tracker Backend v2.1 (JPY)',
        version: '2.1',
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

    if (action === 'replaceAll') {
      return jsonResponse(handleReplaceAll(req.data || {}));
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
 * Run once from Apps Script editor to initialize tabs/headers and seed JPY-only defaults.
 * Safe to re-run: never overwrites existing rows.
 */
function setupSheets() {
  var ss = getSpreadsheet();
  ensureAllSheetsExist(ss);
  var now = new Date().toISOString();

  if (isTableEmpty(ss.getSheetByName('Accounts'))) {
    appendRecords(ss.getSheetByName('Accounts'), SCHEMA.Accounts, [
      { id: 'acc_cash', group: 'cash', name: 'Cash', initial_balance: 0, sort_order: 1, archived: false, updated_at: now },
      { id: 'acc_yucho_chk', group: 'bank', name: 'Yucho Checking', initial_balance: 0, sort_order: 2, archived: false, updated_at: now },
      { id: 'acc_yucho_sav', group: 'bank', name: 'Yucho Savings', initial_balance: 0, sort_order: 3, archived: false, updated_at: now },
      { id: 'acc_yucho_pay', group: 'bank', name: 'Yucho Payment', initial_balance: 0, sort_order: 4, archived: false, updated_at: now },
      { id: 'acc_paypay_cc', group: 'card', name: 'PayPay Credit', initial_balance: 0, sort_order: 5, archived: false, updated_at: now },
      { id: 'acc_suica', group: 'prepaid', name: 'Suica', initial_balance: 0, sort_order: 6, archived: false, updated_at: now },
      { id: 'acc_myple', group: 'prepaid', name: 'Myple', initial_balance: 0, sort_order: 7, archived: false, updated_at: now },
      { id: 'acc_paypay', group: 'prepaid', name: 'PayPay', initial_balance: 0, sort_order: 8, archived: false, updated_at: now },
      { id: 'acc_loan', group: 'loan', name: 'Loan / Receivable', initial_balance: 0, sort_order: 9, archived: false, updated_at: now }
    ]);
  }

  if (isTableEmpty(ss.getSheetByName('Categories'))) {
    appendRecords(ss.getSheetByName('Categories'), SCHEMA.Categories, [
      { id: 'cat_food', type: 'expense', name: 'Food', subcategories_csv: 'Groceries,Eating out,Cafe,Drinks', color: '#FF9F43', icon: 'utensils', sort_order: 1, archived: false, updated_at: now },
      { id: 'cat_household', type: 'expense', name: 'Household', subcategories_csv: 'Rent,Electricity,Gas,Water,Internet & Data,Supplies,Appliances', color: '#EF5A52', icon: 'home', sort_order: 2, archived: false, updated_at: now },
      { id: 'cat_transport', type: 'expense', name: 'Transport', subcategories_csv: 'Public Transport,Bus,Train,Taxi,Flight', color: '#FACC15', icon: 'train', sort_order: 3, archived: false, updated_at: now },
      { id: 'cat_education', type: 'expense', name: 'Study & AI Tools', subcategories_csv: 'AI Subs,Software,Books,Research,Tuition', color: '#84CC16', icon: 'book', sort_order: 4, archived: false, updated_at: now },
      { id: 'cat_personal', type: 'expense', name: 'Personal & Health', subcategories_csv: 'Health Insurance,Clinic,Pharmacy,Gym,Clothing,Haircut,Laundry', color: '#2DD4BF', icon: 'heart', sort_order: 5, archived: false, updated_at: now },
      { id: 'cat_hobbies', type: 'expense', name: 'Hobbies & Travel', subcategories_csv: 'Travel,Entertainment,Games', color: '#A78BFA', icon: 'sparkles', sort_order: 6, archived: false, updated_at: now },
      { id: 'cat_social', type: 'expense', name: 'Social & Gift', subcategories_csv: 'Gift,Meals with friends,Events', color: '#F472B6', icon: 'gift', sort_order: 7, archived: false, updated_at: now },
      { id: 'cat_fees', type: 'expense', name: 'Bank & Admin Fees', subcategories_csv: 'ATM Fee,Transfer Fee,Paperwork', color: '#64748B', icon: 'receipt', sort_order: 8, archived: false, updated_at: now },
      { id: 'cat_other_exp', type: 'expense', name: 'Other', subcategories_csv: 'Misc,Needs Review', color: '#94A3B8', icon: 'tag', sort_order: 9, archived: false, updated_at: now },
      { id: 'cat_salary', type: 'income', name: 'Scholarship / Salary', subcategories_csv: 'MEXT Stipend,RA,Part-time,Bonus', color: '#2F80ED', icon: 'wallet', sort_order: 1, archived: false, updated_at: now },
      { id: 'cat_refund', type: 'income', name: 'Refund / Cashback', subcategories_csv: 'Reimbursement,Points,Tax Refund', color: '#10B981', icon: 'refresh', sort_order: 2, archived: false, updated_at: now },
      { id: 'cat_other_inc', type: 'income', name: 'Other Income', subcategories_csv: 'Gift,Misc', color: '#64748B', icon: 'plus', sort_order: 3, archived: false, updated_at: now }
    ]);
  }

  if (isTableEmpty(ss.getSheetByName('Templates'))) {
    appendRecords(ss.getSheetByName('Templates'), SCHEMA.Templates, [
      { id: 'tpl_uni_dorm', title: 'Uni → Dorm', type: 'expense', amount: 310, account_id: 'acc_suica', to_account_id: '', category_id: 'cat_transport', subcategory: 'Public Transport', bucket: 'routine', tags: '', note: 'Uni - Dorm', sort_order: 1, updated_at: now, deleted: false },
      { id: 'tpl_dorm_uni', title: 'Dorm → Uni', type: 'expense', amount: 310, account_id: 'acc_suica', to_account_id: '', category_id: 'cat_transport', subcategory: 'Public Transport', bucket: 'routine', tags: '', note: 'Dorm - Uni', sort_order: 2, updated_at: now, deleted: false },
      { id: 'tpl_topup_suica', title: 'Top-up Suica', type: 'transfer', amount: 1000, account_id: 'acc_cash', to_account_id: 'acc_suica', category_id: '', subcategory: '', bucket: '', tags: '', note: 'Cash → Suica', sort_order: 3, updated_at: now, deleted: false },
      { id: 'tpl_canteen', title: 'Canteen', type: 'expense', amount: 480, account_id: 'acc_myple', to_account_id: '', category_id: 'cat_food', subcategory: 'Eating out', bucket: 'routine', tags: '', note: 'Canteen', sort_order: 4, updated_at: now, deleted: false },
      { id: 'tpl_atm_fee', title: 'ATM Fee', type: 'expense', amount: 220, account_id: 'acc_yucho_chk', to_account_id: '', category_id: 'cat_fees', subcategory: 'ATM Fee', bucket: 'routine', tags: '', note: 'ATM Fee', sort_order: 5, updated_at: now, deleted: false }
    ]);
  }

  if (isTableEmpty(ss.getSheetByName('Recurring'))) {
    appendRecords(ss.getSheetByName('Recurring'), SCHEMA.Recurring, [
      { id: 'rec_mext', title: 'MEXT Stipend', type: 'income', amount: 144000, account_id: 'acc_yucho_chk', to_account_id: '', category_id: 'cat_salary', subcategory: 'MEXT Stipend', bucket: 'fixed', tags: 'mext', day_of_month: 25, note: 'MEXT', active: true, last_logged_cycle: '', updated_at: now, deleted: false },
      { id: 'rec_save', title: 'Monthly Savings', type: 'transfer', amount: 50000, account_id: 'acc_yucho_chk', to_account_id: 'acc_yucho_sav', category_id: '', subcategory: '', bucket: '', tags: 'savings', day_of_month: 25, note: 'Auto save target', active: true, last_logged_cycle: '', updated_at: now, deleted: false },
      { id: 'rec_rent', title: 'Rent', type: 'expense', amount: 29500, account_id: 'acc_yucho_pay', to_account_id: '', category_id: 'cat_household', subcategory: 'Rent', bucket: 'fixed', tags: '', day_of_month: 5, note: 'Rent', active: true, last_logged_cycle: '', updated_at: now, deleted: false },
      { id: 'rec_health', title: 'Health Insurance', type: 'expense', amount: 2800, account_id: 'acc_yucho_pay', to_account_id: '', category_id: 'cat_personal', subcategory: 'Health Insurance', bucket: 'fixed', tags: '', day_of_month: 24, note: 'Health insurance', active: true, last_logged_cycle: '', updated_at: now, deleted: false },
      { id: 'rec_data', title: 'Mobile Data', type: 'expense', amount: 3545, account_id: 'acc_yucho_pay', to_account_id: '', category_id: 'cat_household', subcategory: 'Internet & Data', bucket: 'fixed', tags: '', day_of_month: 27, note: 'Data', active: true, last_logged_cycle: '', updated_at: now, deleted: false },
      { id: 'rec_chatgpt', title: 'ChatGPT Plus', type: 'expense', amount: 2860, account_id: 'acc_paypay_cc', to_account_id: '', category_id: 'cat_education', subcategory: 'AI Subs', bucket: 'fixed', tags: 'ai', day_of_month: 3, note: 'ChatGPT', active: true, last_logged_cycle: '', updated_at: now, deleted: false },
      { id: 'rec_gemini', title: 'Gemini', type: 'expense', amount: 1280, account_id: 'acc_paypay_cc', to_account_id: '', category_id: 'cat_education', subcategory: 'AI Subs', bucket: 'fixed', tags: 'ai', day_of_month: 23, note: 'Gemini', active: true, last_logged_cycle: '', updated_at: now, deleted: false }
    ]);
  }

  if (isTableEmpty(ss.getSheetByName('Settings'))) {
    appendRecords(ss.getSheetByName('Settings'), SCHEMA.Settings, [
      { key: 'cycle_start_day', value: '25', updated_at: now },
      { key: 'theme', value: 'light', updated_at: now },
      { key: 'lang', value: 'vi', updated_at: now },
      { key: 'savings_goal_monthly', value: '50000', updated_at: now },
      { key: 'savings_account_id', value: 'acc_yucho_sav', updated_at: now },
      { key: 'phd_fund_base', value: '135000', updated_at: now },
      { key: 'phd_fund_ceiling', value: '264500', updated_at: now },
      { key: 'phd_fund_combined', value: '304500', updated_at: now }
    ]);
  }
}

function handlePushOps(ops) {
  if (!Array.isArray(ops)) throw new Error('ops must be an array');

  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    var ss = getSpreadsheet();
    ensureAllSheetsExist(ss);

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

      var colMap = ensureHeaderAlignment(sheet, spec);
      var lastRow = sheet.getLastRow();
      var pkCol = colMap[spec.pk];
      var tsCol = colMap['updated_at'];

      var rowByPk = {};
      if (lastRow > 1) {
        var existingVals = sheet.getRange(2, 1, lastRow - 1, spec.headers.length).getValues();
        for (var r = 0; r < existingVals.length; r++) {
          var existingPk = String(existingVals[r][pkCol] || '').trim();
          if (existingPk) {
            var rawTs = tsCol >= 0 ? existingVals[r][tsCol] : '';
            var existingTs = rawTs instanceof Date ? rawTs.toISOString() : String(rawTs || '');
            rowByPk[existingPk] = { rowNum: r + 2, ts: existingTs };
          }
        }
      }

      var toAppend = [];

      for (var j = 0; j < tableOps.length; j++) {
        var item = tableOps[j];
        var rec = normalizeRecord(item.record, spec);
        var pk = String(rec[spec.pk] || '').trim();
        if (!pk) { skipped++; continue; }

        if (item.action === 'delete' && spec.boolCols.indexOf('deleted') !== -1) {
          rec.deleted = true;
        }

        var incomingTs = String(rec.updated_at || new Date().toISOString());
        rec.updated_at = incomingTs;
        var rowArr = spec.headers.map(function(h) { return rec[h]; });

        if (Object.prototype.hasOwnProperty.call(rowByPk, pk)) {
          var info = rowByPk[pk];
          if (!info.ts || incomingTs >= info.ts) {
            if (info.rowNum > 0) {
              sheet.getRange(info.rowNum, 1, 1, spec.headers.length).setValues([rowArr]);
              info.ts = incomingTs;
            } else {
              toAppend[-info.rowNum - 1] = rowArr;
              info.ts = incomingTs;
            }
            applied++;
          } else {
            skipped++;
          }
        } else {
          toAppend.push(rowArr);
          rowByPk[pk] = { rowNum: -toAppend.length, ts: incomingTs };
          applied++;
        }
      }

      if (toAppend.length > 0) {
        var startRow = Math.max(2, sheet.getLastRow() + 1);
        applyTextFormats(sheet, spec, startRow, toAppend.length);
        sheet.getRange(startRow, 1, toAppend.length, spec.headers.length).setValues(toAppend);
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

function handleReplaceAll(incomingData) {
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    var ss = getSpreadsheet();
    ensureAllSheetsExist(ss);
    for (var i = 0; i < TABLE_NAMES.length; i++) {
      var name = TABLE_NAMES[i];
      if (!Object.prototype.hasOwnProperty.call(incomingData, name)) continue;
      if (!Array.isArray(incomingData[name])) continue;
      writeWholeTable(ss.getSheetByName(name), SCHEMA[name], incomingData[name]);
    }
    var payload = buildPullAllPayload(ss);
    payload.replaced = true;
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
  // Backwards-compat alias so any cached v1.0 frontend also reads `amount_base` instead of 0
  if (data.Transactions) {
    for (var j = 0; j < data.Transactions.length; j++) {
      data.Transactions[j].amount_base = data.Transactions[j].amount;
    }
  }
  return {
    ok: true,
    version: '2.1',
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
    } else {
      ensureHeaderAlignment(sheet, spec);
    }
  }
}

function ensureHeaderAlignment(sheet, spec) {
  var lastCol = Math.max(1, sheet.getLastColumn());
  var curHeaders = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function(h) {
    return String(h || '').trim();
  });
  var exactMatch = curHeaders.length === spec.headers.length && spec.headers.every(function(h, i) {
    return curHeaders[i] === h;
  });
  if (!exactMatch) {
    var existing = readRawTable(sheet, spec);
    writeWholeTable(sheet, spec, existing);
  }
  var map = {};
  for (var i = 0; i < spec.headers.length; i++) map[spec.headers[i]] = i;
  return map;
}

function applyTextFormats(sheet, spec, startRow, numRows) {
  if (numRows <= 0) return;
  for (var c = 0; c < spec.headers.length; c++) {
    if (spec.textCols.indexOf(spec.headers[c]) !== -1) {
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
  var lastCol = Math.max(1, sheet.getLastColumn());
  var headerRow = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var colIndex = {};
  for (var c = 0; c < headerRow.length; c++) {
    var h = String(headerRow[c] || '').trim();
    if (h) colIndex[h] = c;
  }

  var values = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
  var tz = getAppTimezone();
  var out = [];

  for (var r = 0; r < values.length; r++) {
    var rowVals = values[r];
    var obj = {};
    var hasPk = false;
    for (var i = 0; i < spec.headers.length; i++) {
      var key = spec.headers[i];
      var idx = Object.prototype.hasOwnProperty.call(colIndex, key) ? colIndex[key] : -1;
      // Compatibility fallback if upgrading from v1/v2 `amount_base`
      if (idx < 0 && key === 'amount' && Object.prototype.hasOwnProperty.call(colIndex, 'amount_base')) {
        idx = colIndex['amount_base'];
      }
      var raw = idx >= 0 ? rowVals[idx] : '';
      obj[key] = coerceCellValue(raw, key, spec, tz);
      if (key === spec.pk && String(obj[key] || '').trim() !== '') hasPk = true;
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
    return isNaN(n) ? 0 : Math.round(n);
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
    if (val === undefined && key === 'amount' && rec.amount_base !== undefined) val = rec.amount_base;
    if (spec.boolCols.indexOf(key) !== -1) {
      out[key] = val === true || String(val).toLowerCase() === 'true' || val === 1;
    } else if (spec.numCols.indexOf(key) !== -1) {
      var n = Number(val);
      out[key] = isNaN(n) ? 0 : Math.round(n);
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
  var maxCol = Math.max(sheet.getLastColumn(), spec.headers.length);
  if (lastRow > 1) {
    sheet.getRange(2, 1, lastRow - 1, maxCol).clearContent();
  }
  sheet.getRange(1, 1, 1, spec.headers.length).setValues([spec.headers]);
  sheet.getRange(1, 1, 1, spec.headers.length).setFontWeight('bold').setBackground('#F1F5F9');
  sheet.setFrozenRows(1);
  if (!records || records.length === 0) return;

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
  if (id) return SpreadsheetApp.openById(id);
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
