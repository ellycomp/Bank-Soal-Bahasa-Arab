/**
 * Bank Soal Bahasa Arab — shared database API
 * Deploy as Web App: Execute as arsipadm.qudwah@gmail.com.
 * Access: Anyone. The API independently verifies the Google OAuth access token
 * and enforces the email allowlist below.
 */

const CONFIG = {
  SPREADSHEET_ID: '1pdN_FYltteC0IjQ7mvVXLiP-MI77QFXQY11J9mlPxcs',
  ADMIN_EMAIL: 'ellysumantri86@gmail.com',
  TEACHER_EMAILS: [
    'bundaumiqudwah@gmail.com',
    'yudistiraelisabakti@gmail.com',
    'umilailasari@gmail.com'
  ],
  APP_ORIGIN: 'https://ellycomp.github.io'
};

function doGet(e) {
  if (e && e.parameter && e.parameter.payload) return handleRequest_(e.parameter.payload);
  return HtmlService.createHtmlOutput('Bank Soal Bahasa Arab API aktif.');
}

function doPost(e) {
  var payloadText = e && e.parameter && e.parameter.payload;
  if (!payloadText) return reply_({ ok: false, error: 'Payload tidak ditemukan.' }, '');
  return handleRequest_(payloadText);
}

function handleRequest_(payloadText) {
  var requestId = '';
  try {
    var request = JSON.parse(payloadText);
    requestId = request.requestId || '';
    var identity = verifyGoogleToken_(request.accessToken);
    var role = getRole_(identity.email);
    if (!role) return reply_({ ok: false, error: 'Akun tidak terdaftar dalam Bank Soal Bahasa Arab.' }, requestId);

    var result;
    if (request.action === 'read') {
      result = readDatabase_();
    } else if (request.action === 'save') {
      result = saveDatabase_(request, identity, role);
    } else {
      throw new Error('Aksi API tidak dikenal.');
    }
    result.ok = true;
    result.identity = { email: identity.email, name: identity.name || identity.email, role: role };
    return reply_(result, requestId);
  } catch (err) {
    return reply_({ ok: false, error: err && err.message ? err.message : String(err) }, requestId);
  }
}

function reply_(value, requestId) {
  var envelope = { requestId: requestId || '', result: value };
  var safe = JSON.stringify(envelope).replace(/</g, '\\u003c');
  // Kirim balasan ke origin halaman pemanggil. Website memakai GitHub Pages,
  // sedangkan APK Capacitor Android berjalan pada origin https://localhost.
  // Mengunci balasan ke APP_ORIGIN saja membuat APK terus menunggu sampai timeout.
  var html = '<!doctype html><html><body><script>' +
    'var origin = "' + CONFIG.APP_ORIGIN + '";' +
    'try { if (document.referrer) origin = new URL(document.referrer).origin; } catch (e) {}' +
    'window.top.postMessage(' + safe + ', origin);' +
    '</script>Bank Soal API</body></html>';
  return HtmlService.createHtmlOutput(html).setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function verifyGoogleToken_(accessToken) {
  if (!accessToken) throw new Error('Token Google tidak tersedia. Silakan login kembali.');
  var response = UrlFetchApp.fetch(
    'https://oauth2.googleapis.com/tokeninfo?access_token=' + encodeURIComponent(accessToken),
    { muteHttpExceptions: true }
  );
  if (response.getResponseCode() !== 200) throw new Error('Sesi Google tidak valid atau kedaluwarsa. Login kembali.');
  var info = JSON.parse(response.getContentText());
  if (!info.email || info.email_verified !== 'true') throw new Error('Email Google tidak dapat diverifikasi.');
  return { email: String(info.email).toLowerCase(), name: info.name || '' };
}

function getRole_(email) {
  email = String(email || '').toLowerCase();
  if (email === CONFIG.ADMIN_EMAIL.toLowerCase()) return 'admin';
  return CONFIG.TEACHER_EMAILS.map(function(x) { return x.toLowerCase(); }).indexOf(email) >= 0
    ? 'teacher' : '';
}

function ensureSheets_() {
  var ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  var db = ss.getSheetByName('Database');
  if (!db) {
    db = ss.insertSheet('Database');
    db.getRange('A1:B1').setValues([['Revision', 'ExamData_JSON']]);
    db.getRange('A2:B2').setValues([[0, '']]);
  }
  var audit = ss.getSheetByName('Audit_Log');
  if (!audit) {
    audit = ss.insertSheet('Audit_Log');
    audit.appendRow(['Waktu', 'Email', 'Nama', 'Peran', 'Aksi', 'Revision', 'Ringkasan']);
  }
  return { ss: ss, db: db, audit: audit };
}

function readDatabase_() {
  var sheets = ensureSheets_();
  var revision = Number(sheets.db.getRange('A2').getValue()) || 0;
  var lastRow = Math.max(sheets.db.getLastRow(), 2);
  var chunks = sheets.db.getRange(2, 2, lastRow - 1, 1).getDisplayValues()
    .map(function(row) { return String(row[0] || ''); }).filter(function(value) { return value.length > 0; });
  var json = chunks.join('');
  if (!json) {
    return {
      revision: revision,
      data: null,
      needsMigration: true,
      message: 'Database baru. Data lama perlu dimigrasikan satu kali oleh administrator.'
    };
  }
  return { revision: revision, data: JSON.parse(json), needsMigration: false };
}

function saveDatabase_(request, identity, role) {
  if (!request.data || typeof request.data !== 'object') throw new Error('Data soal tidak valid.');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sheets = ensureSheets_();
    var currentRevision = Number(sheets.db.getRange('A2').getValue()) || 0;
    var lastRow = Math.max(sheets.db.getLastRow(), 2);
    var oldChunks = sheets.db.getRange(2, 2, lastRow - 1, 1).getDisplayValues()
      .map(function(row) { return String(row[0] || ''); }).filter(function(value) { return value.length > 0; });
    var oldJson = oldChunks.join('');
    var baseRevision = Number(request.baseRevision);
    if (baseRevision !== currentRevision) {
      return {
        conflict: true,
        revision: currentRevision,
        data: oldJson ? JSON.parse(oldJson) : null,
        message: 'Data berubah di perangkat lain. Muat data terbaru sebelum menyimpan.'
      };
    }

    var oldData = oldJson ? JSON.parse(oldJson) : null;
    var newData = request.data;
    if (!oldData && role !== 'admin') {
      throw new Error('Hanya administrator yang dapat melakukan inisialisasi database.');
    }
    if (role !== 'admin' && oldData) {
      var newIdSet = {};
      (newData.questions || []).forEach(function(q) { newIdSet[String(q.id)] = true; });
      var deletedIds = (oldData.questions || []).filter(function(q) { return !newIdSet[String(q.id)]; });
      if (deletedIds.length) {
        throw new Error('Guru tidak memiliki izin menghapus soal.');
      }
    }

    var nextRevision = currentRevision + 1;
    var newJson = JSON.stringify(newData);
    var chunkSize = 40000; // Di bawah batas 50.000 karakter per sel Google Sheets.
    var newChunks = [];
    for (var offset = 0; offset < newJson.length; offset += chunkSize) {
      newChunks.push([newJson.slice(offset, offset + chunkSize)]);
    }
    sheets.db.getRange('A2').setValue(nextRevision);
    var rowsToClear = Math.max(sheets.db.getLastRow() - 1, newChunks.length, 1);
    sheets.db.getRange(2, 2, rowsToClear, 1).clearContent();
    if (newChunks.length) sheets.db.getRange(2, 2, newChunks.length, 1).setValues(newChunks);
    var action = oldData ? 'UPDATE_DATABASE' : 'INITIALIZE_DATABASE';
    sheets.audit.appendRow([
      new Date(), identity.email, identity.name || '', role, action, nextRevision,
      'Jumlah soal: ' + ((newData.questions || []).length)
    ]);
    SpreadsheetApp.flush();
    return { revision: nextRevision, data: newData, conflict: false };
  } finally {
    lock.releaseLock();
  }
}
