/**
 * SISTEM TEMPAHAN PRODUK UNGGAS (S.T.P.U)
 * Copyright 2026 Institut Teknologi Unggas, JPV
 *
 * Seni bina semasa: API sahaja.
 *   - UI penuh dihoskan di GitHub Pages (stpuitu.github.io/tempah, index.html).
 *   - /exec di sini hanya melayani:
 *       1. POST action=semak dengan IC dan tel4 dalam badan permintaan.
 *       2. tanpa parameter          -> redirect ke GitHub Pages.
 *
 * Aliran data: Google Forms -> Google Sheets -> API ini -> PWA.
 */

// ============================================================
// KONFIGURASI
// ============================================================

// Cache hasil semakan (saat). Kurangkan/0 kalau nak status lebih real-time,
// naikkan kalau nak kurangkan bacaan spreadsheet (jimat kuota).
//   - 0        : matikan cache (setiap carian baca sheet)
//   - 30       : kompromi (default)
//   - 60-120   : jimat kuota, tapi perubahan status admin lambat nampak
const CACHE_SECONDS = 30;

// Auto-detect lajur Status/Slip ikut nama header dalam sheet.
// Kalau header dijumpai, ia mengatasi statusCol/slipCol di bawah (lebih tahan
// bila borang tambah lajur baru). Kalau tak jumpa, fallback ke nombor lajur tetap.
const AUTO_DETECT_COLS = false;

// Konfigurasi semua spreadsheet produk.
// statusCol/slipCol ialah nombor lajur 1-based (A=1, B=2, ...) - digunakan
// sebagai FALLBACK bila AUTO_DETECT_COLS gagal jumpa header padanan.
const SPREADSHEETS = [
  { id: "131xIA9dGUmNc6CrWN-4R7N6t4f-bZQ9jSwx0pdzjMHg", statusCol: 13, slipCol: 15 }, // TELUR_BERNAS_AK       -> Status=M(13), Slip URL=O(15)
  { id: "1kl6M-eDIJ7lHvX84sijOYdgJKbk4OLhW4Sk5eseLoz0", statusCol: 13, slipCol: 15 }, // ANAK_AYAM_AK          -> Status=M(13), Slip URL=O(15)
  { id: "1v6nnt-6wFp4ha_QfjORBQ5Gh6gOg0p0VxKc-FSbG5qI", statusCol: 12, slipCol: 14 }, // TELUR_PUYUH_PEDAGING  -> Status=L(12), Slip URL=N(14)
  { id: "1HbXJUqBOyu-dUixgaPNlFfZhPqLibq_AeVju2JfbYfU", statusCol: 12, slipCol: 14 }, // ANAK_PUYUH_PEDAGING   -> Status=L(12), Slip URL=N(14)
  { id: "1mmB7bVyPvAE4SPSoQp5EiSQUGxa9XgbMg63U90lexHA", statusCol: 12, slipCol: 14 }, // TELUR_PUYUH_PENELUR   -> Status=L(12), Slip URL=N(14)
  { id: "1eiHYWxtkdOrf9FU_vvutbESskAY9klFtWtKpsFYbM_s", statusCol: 12, slipCol: 15 }, // ANAK_PUYUH_PENELUR    -> Status=L(12), Slip URL=O(15)
];

// Indeks kolum input borang (0-based) - sama untuk semua 6 sheet.
const COL = {
  TIMESTAMP : 0,  // A
  EMAIL     : 1,  // B
  NAMA      : 2,  // C
  IC        : 3,  // D
  TEL       : 4,  // E
  ALAMAT    : 5,  // F
  PRODUK    : 6,  // G
  KUANTITI  : 7,  // H
  NOTA      : 8,  // I
};

// Panjang IC Malaysia (selepas buang aksara bukan nombor).
const IC_LENGTH = 12;

// Mask maklumat peribadi (PII) dalam respons API.
// Endpoint /exec bersifat awam - kalau true, emel/tel/alamat ditapis separa
// supaya orang tak boleh brute-force IC untuk kutip data mentah pelanggan.
// Pemilik tempahan masih boleh cam rekod sendiri (cth "ab****@gmail.com").
// Set false kalau nak papar butiran penuh kepada pembeli.
const MASK_PII = true;

// URL PWA untuk redirect.
const PWA_URL = 'https://stpuitu.github.io/tempah/';

// ============================================================
// ENDPOINT
// ============================================================

function doGet(e) {
  const action = e && e.parameter && e.parameter.action;

  if (action === 'semak') {
    if (PropertiesService.getScriptProperties().getProperty('ALLOW_LEGACY_GET') === 'true') {
      return handleSemak_(e.parameter);
    }
    return jsonOutput_({ ok: false, error: 'Sila buka semula halaman semakan STPU.', results: [] });
  }

  // Tiada parameter -> redirect ke PWA.
  return HtmlService.createHtmlOutput(
      '<script>window.top.location.href="' + PWA_URL + '";</script>' +
      '<p>Mengalihkan ke <a href="' + PWA_URL + '">' + PWA_URL + '</a>...</p>'
  );
}

function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) || '';
    if (raw.length <= 512) {
      const body = JSON.parse(raw);
      if (body && body.action === 'semak') return handleSemak_(body);
    }
  } catch (err) {
    // Badan permintaan mesti mengandungi objek JSON yang sah.
  }
  return jsonOutput_({ ok: false, error: 'Permintaan tidak sah.', results: [] });
}

function handleSemak_(params) {
  try {
    const icRaw = (params.ic || '').toString().replace(/\D/g, '');

    // Validasi server-side: IC mesti tepat 12 digit.
    // Elak dump data bila ic kosong/separa (cth ?ic= akan padan baris IC kosong).
    if (icRaw.length !== IC_LENGTH) {
      return jsonOutput_({ ok: false, error: 'IC tidak sah', results: [] });
    }

    // Kunci kedua: 4 digit akhir no. telefon (mesti tepat 4 digit).
    const tel4 = (params.tel4 || '').toString().replace(/\D/g, '');
    if (tel4.length !== 4) {
      return jsonOutput_({ ok: false, error: 'Sila masukkan 4 digit akhir telefon', results: [] });
    }

    if (!bolehSemak_(icRaw)) {
      return jsonOutput_({ ok: false, error: 'Terlalu banyak cubaan. Cuba lagi sebentar.', results: [] });
    }

    const results = semakTempahan_(icRaw, tel4);
    return jsonOutput_({ ok: true, results: results });

  } catch (err) {
    Logger.log('handleSemak_ error: ' + err);
    return jsonOutput_({ ok: false, error: 'ralat pelayan', results: [] });
  }
}

function jsonOutput_(obj) {
  return ContentService
      .createTextOutput(JSON.stringify(obj))
      .setMimeType(ContentService.MimeType.JSON);
}

// ============================================================
// LOGIK CARIAN
// ============================================================

/**
 * Cari tempahan berdasarkan nombor IC (12 digit).
 * IC tidak dihantar balik ke frontend.
 */
function semakTempahan_(ic, tel4) {
  const icBersih = String(ic || '').replace(/\D/g, '');
  const tel4Bersih = String(tel4 || '').replace(/\D/g, '');

  // Guard: wajib 4 digit akhir telefon (kunci kedua).
  if (tel4Bersih.length !== 4) return [];

  // Guard: IC tak sah -> tak padan apa-apa (elak dump data).
  if (icBersih.length !== IC_LENGTH) return [];

  // Cache: elak baca 6 sheet berulang untuk IC yang sama.
  const cache = CacheService.getScriptCache();
  const cacheKey = 'lookup_' + digestKey_(icBersih + ':' + tel4Bersih);
  if (CACHE_SECONDS > 0) {
    const cached = cache.get(cacheKey);
    if (cached) {
      try { return JSON.parse(cached); } catch (e) { /* cache rosak, teruskan baca */ }
    }
  }

  const results = [];

  SPREADSHEETS.forEach(function(cfg) {
    try {
      const ss    = SpreadsheetApp.openById(cfg.id);
      const sheet = ss.getSheets()[0]; // andaian: sheet pertama = respons borang
      const data  = sheet.getDataRange().getValues();
      if (data.length < 2) return; // header sahaja / kosong

      const headers = data[0];

      // Tentukan lajur Status/Slip: auto-detect ikut header, fallback ke config.
      const statusIdx = resolveColIndex_(headers, ['STATUS TEMPAHAN'], cfg.statusCol);
      const slipIdx   = resolveColIndex_(headers, ['SLIP TEMPAHAN', 'MERGED DOC'], cfg.slipCol);

      for (var i = 1; i < data.length; i++) { // skip header row
        const row   = data[i];
        const icRow = String(row[COL.IC] || '').replace(/\D/g, '');
        if (icRow !== icBersih) continue;
        // Kunci kedua: 4 digit akhir telefon mesti sama (tak padan = sama seperti tiada rekod).
        if (String(row[COL.TEL] || '').replace(/\D/g, '').slice(-4) !== tel4Bersih) continue;

        results.push({
          timestamp : formatTimestamp_(row[COL.TIMESTAMP]),
          email     : MASK_PII ? maskEmail_(row[COL.EMAIL]) : (row[COL.EMAIL] || ''),
          nama      : MASK_PII ? maskNama_(row[COL.NAMA]) : (row[COL.NAMA] || ''),
          tel       : MASK_PII ? maskTel_(row[COL.TEL])     : (row[COL.TEL]   || ''),
          alamat    : MASK_PII ? maskAlamat_(row[COL.ALAMAT]) : (row[COL.ALAMAT] || ''),
          produk    : row[COL.PRODUK]   || '',
          kuantiti  : row[COL.KUANTITI] || '',
          nota      : MASK_PII ? maskAlamat_(row[COL.NOTA]) : (row[COL.NOTA] || ''),
          status    : normaliseStatus_(statusIdx >= 0 ? row[statusIdx] : ''),
          slipUrl   : (slipIdx   >= 0 ? row[slipIdx]   : '') || '',
        });
      }
    } catch (err) {
      // Skip spreadsheet yang tak boleh diakses - jangan gagalkan carian penuh.
      Logger.log('Ralat spreadsheet ' + cfg.id + ': ' + err.toString());
    }
  });

  if (CACHE_SECONDS > 0) {
    try { cache.put(cacheKey, JSON.stringify(results), CACHE_SECONDS); } catch (e) { /* abaikan */ }
  }

  return results;
}

// ============================================================
// HELPER
// ============================================================

/**
 * Cari indeks lajur (0-based) ikut nama header.
 * @param headers    Array baris header.
 * @param candidates Senarai substring header untuk dipadan (ikut keutamaan).
 * @param fallbackCol Nombor lajur 1-based untuk digunakan kalau tak jumpa.
 * @return indeks 0-based, atau -1 kalau langsung tiada.
 */
function resolveColIndex_(headers, candidates, fallbackCol) {
  if (AUTO_DETECT_COLS && headers && headers.length) {
    const norm = headers.map(function(h) { return String(h || '').trim().toUpperCase(); });
    for (var c = 0; c < candidates.length; c++) {
      const needle = candidates[c].toUpperCase();
      for (var j = 0; j < norm.length; j++) {
        if (norm[j].indexOf(needle) !== -1) return j; // jumpa
      }
    }
  }
  // Fallback: nombor lajur tetap (1-based -> 0-based).
  return (fallbackCol && fallbackCol > 0) ? fallbackCol - 1 : -1;
}

/**
 * Format timestamp dengan selamat - satu baris rosak tak patut buang
 * keseluruhan hasil sheet.
 */
function normaliseStatus_(value) {
  const label = String(value || '').trim();
  if (/^siap\s*kutip$/i.test(label)) return 'Sedang Diproses';
  return /^tak\s*ambil$/i.test(label) ? 'Tidak Ambil' : label;
}

function formatTimestamp_(val) {
  if (!val) return '';
  try {
    return Utilities.formatDate(new Date(val), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm');
  } catch (e) {
    return String(val); // fallback: papar nilai mentah
  }
}

/**
 * Mask emel: tunjuk 2 aksara pertama + domain penuh.
 * cth "ahmadzaki@gmail.com" -> "ah••••@gmail.com"
 */
function maskEmail_(val) {
  const s = String(val || '').trim();
  const at = s.indexOf('@');
  if (at < 1) return s ? '••••' : '';
  const local  = s.slice(0, at);
  const domain = s.slice(at); // termasuk '@'
  const shown  = local.slice(0, Math.min(2, local.length));
  return shown + '••••' + domain;
}

/**
 * Mask nombor telefon: tunjuk 3 digit pertama + 2 digit akhir.
 * cth "0123456789" -> "012••••89"
 */
function maskTel_(val) {
  const d = String(val || '').replace(/\D/g, '');
  if (!d) return '';
  if (d.length <= 5) return d.charAt(0) + '••••';
  return d.slice(0, 3) + '••••' + d.slice(-2);
}

/**
 * Mask nama: tunjuk 2 aksara pertama setiap perkataan.
 * cth "AHMAD BIN ALI" -> "AH•• BI•• AL••"
 */
function maskNama_(val) {
  const s = String(val || '').trim();
  if (!s) return '';
  return s.split(/\s+/).map(function(w) { return w.slice(0, 2) + '••'; }).join(' ');
}

// Had kadar semakan (CacheService; tidak atomik tetapi memadai) untuk halang
// brute-force IC. Tetingkap tetap 10 minit dari permintaan pertama.
const RATE_PER_IC  = 8;    // maksimum semakan bagi satu IC dalam satu tetingkap
const RATE_GLOBAL  = 300;  // maksimum semakan keseluruhan dalam satu tetingkap
const RATE_WINDOW  = 600;  // saat

function rateTick_(cache, key, limit) {
  const now = Date.now();
  let n = 0, t0 = now;
  const raw = cache.get(key);
  if (raw) {
    const p = raw.split('|');
    if (now - Number(p[1]) < RATE_WINDOW * 1000) { n = Number(p[0]) || 0; t0 = Number(p[1]); }
  }
  if (n >= limit) return false;
  const ttl = Math.max(1, Math.ceil(RATE_WINDOW - (now - t0) / 1000));
  cache.put(key, (n + 1) + '|' + t0, ttl);
  return true;
}

function digestKey_(value) {
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, value));
}

function bolehSemak_(ic) {
  try {
    const cache = CacheService.getScriptCache();
    if (!rateTick_(cache, 'rl_all', RATE_GLOBAL)) return false;
    return rateTick_(cache, 'rl_ic_' + digestKey_(ic), RATE_PER_IC);
  } catch (e) { return false; }
}

/**
 * Mask alamat: tunjuk ~10 aksara pertama sahaja.
 * cth "No 12, Jalan Mawar 3, Taman Indah" -> "No 12, Jal…"
 */
function maskAlamat_(val) {
  const s = String(val || '').trim();
  if (!s) return '';
  if (s.length <= 10) return s.charAt(0) + '…';
  return s.slice(0, 10) + '…';
}

// ============================================================
// DIAGNOSTIK (jalankan manual dari editor bila perlu)
// ============================================================

/**
 * Log header setiap sheet + indeks lajur Status/Slip yang di-resolve.
 * Guna untuk sahkan pemetaan lajur bila borang berubah.
 * Jalankan dari editor: pilih 'debugHeaders' -> Run -> lihat Executions/Logs.
 */
function debugHeaders() {
  SPREADSHEETS.forEach(function(cfg) {
    try {
      const ss = SpreadsheetApp.openById(cfg.id);
      const sheet = ss.getSheets()[0];
      const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
      const statusIdx = resolveColIndex_(headers, ['STATUS TEMPAHAN'], cfg.statusCol);
      const slipIdx   = resolveColIndex_(headers, ['SLIP TEMPAHAN', 'MERGED DOC'], cfg.slipCol);
      Logger.log('=== ' + ss.getName() + ' (' + cfg.id + ') ===');
      headers.forEach(function(h, idx) {
        Logger.log('  [' + idx + '] ' + h);
      });
      Logger.log('  -> statusIdx=' + statusIdx + ' (lajur ' + (statusIdx + 1) + '), ' +
                 'slipIdx=' + slipIdx + ' (lajur ' + (slipIdx + 1) + ')');
    } catch (err) {
      Logger.log('Ralat baca ' + cfg.id + ': ' + err);
    }
  });
}

// ------------------------------------------------------------------
// SEMAKAN PENDAFTARAN (Dis 2026): tanda tempahan yang IC-nya tiada dalam DB Daftar
// - Tidak mengubah sheet respons borang. Hasil dicatat di tab SEMAKAN_TAK_DAFTAR
//   dalam spreadsheet DB Daftar untuk semakan admin.
// - Jalan automatik tiap jam (trigger). Pasang sekali: jalankan pasangSemakanSekali() dari editor.
// ------------------------------------------------------------------
const DAFTAR_DB_ID = '13OryN24gAaB7_SR6UZmkXv6Kfqnsdsio2Zs-Ge3fzHs';
const TAB_TAK_DAFTAR = 'SEMAKAN_TAK_DAFTAR';

function literalCell_(value) {
  const text = String(value || '');
  return /^=/.test(text) ? "'" + text : text;
}

function semakPendaftaran() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return;
  try {
    var db = SpreadsheetApp.openById(DAFTAR_DB_ID);
    var reg = {};
    db.getSheets()[0].getDataRange().getValues().slice(1).forEach(function(r) {
      var ic = String(r[2] || '').replace(/\D/g, '');
      if (ic) reg[ic] = true;
    });
    var log = db.getSheetByName(TAB_TAK_DAFTAR);
    if (!log) {
      log = db.insertSheet(TAB_TAK_DAFTAR);
      log.getRange(1, 1, 1, 7).setValues([['MASA SEMAK', 'SPREADSHEET', 'BARIS', 'TIMESTAMP', 'NAMA', 'IC', 'TEL']]).setFontWeight('bold');
    }
    var props = PropertiesService.getScriptProperties();
    var baru = [];
    var checkpoints = {};
    SPREADSHEETS.forEach(function(cfg) {
      try {
        var ss = SpreadsheetApp.openById(cfg.id);
        var data = ss.getSheets()[0].getDataRange().getValues();
        var key = 'semak_' + cfg.id;
        var simpan = props.getProperty(key);
        if (simpan === null) { checkpoints[key] = String(data.length); return; } // larian pertama: tetapkan garis dasar, tempahan lama tidak ditanda
        var dari = parseInt(simpan, 10); // baris terakhir diproses
        for (var i = dari; i < data.length; i++) {
          var r = data[i];
          var ic = String(r[COL.IC] || '').replace(/\D/g, '');
          if (!ic && !r[COL.NAMA]) continue;
          if (!reg[ic]) baru.push([new Date(), ss.getName(), i + 1, formatTimestamp_(r[COL.TIMESTAMP]), literalCell_(r[COL.NAMA]), "'" + ic, "'" + String(r[COL.TEL] || '')]);
        }
        checkpoints[key] = String(data.length);
      } catch (e) { Logger.log('Semak ralat ' + cfg.id + ': ' + e); }
    });
    if (baru.length) {
      log.getRange(log.getLastRow() + 1, 1, baru.length, 7).setValues(baru);
      SpreadsheetApp.flush();
    }
    if (Object.keys(checkpoints).length) props.setProperties(checkpoints);
    Logger.log('Tak daftar baharu: ' + baru.length);
  } finally { try { lock.releaseLock(); } catch (e) {} }
}

// Jalankan SEKALI dari editor: pasang trigger tiap jam (tidak duplikat)
function pasangSemakanSekali() {
  ScriptApp.getProjectTriggers().forEach(function(t) { if (t.getHandlerFunction() === 'semakPendaftaran') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('semakPendaftaran').timeBased().everyHours(1).create();
  semakPendaftaran();
}
