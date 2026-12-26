/**
 * SISTEM TEMPAHAN PRODUK UNGGAS (S.T.P.U)
 * Copyright 2026 Institut Teknologi Unggas, JPV
 *
 * Seni bina semasa: API sahaja.
 *   - UI penuh dihoskan di GitHub Pages (stpuitu.github.io/tempah, index.html).
 *   - /exec di sini hanya melayani:
 *       1. POST action=semak dengan IC dan tel4 dalam badan permintaan.
 *       2. POST action=profil / tempah dengan token ID Google (borang tempahan).
 *       3. tanpa parameter          -> teks pautan ke GitHub Pages.
 *
 * Aliran data: borang PWA -> API ini (semak akaun STPU) -> Google Sheets + slip PDF.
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
    return jsonOutput_({ ok: false, error: 'Sila buka semula halaman semakan STPU.', results: [] });
  }

  // Tiada HtmlService: elak fungsi server dipanggil orang luar.
  return ContentService.createTextOutput('Buka ' + PWA_URL + '').setMimeType(ContentService.MimeType.TEXT);
}

function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) || '';
    if (raw.length <= 6000) {
      const body = JSON.parse(raw);
      // Carian IC + telefon ditutup (Dis 2026). Semakan hanya melalui tempahanSaya (Google Sign-In).
      if (body && body.action === 'semak') return jsonOutput_({ ok: false, error: 'Carian IC telah ditutup. Sila log masuk Google di bahagian Tempahan Saya.', results: [] });
      if (body && body.action === 'profil') return jsonOutput_(handleProfil_(body));
      if (body && body.action === 'tempah') return jsonOutput_(handleTempah_(body));
      if (body && body.action === 'tempahanSaya') return jsonOutput_(handleTempahanSaya_(body));
      if (body && body.action === 'tempahAdmin') return jsonOutput_(handleTempahAdmin_(body));
      if (body && body.action === 'maklumbalas') return jsonOutput_(handleMaklumbalas_(body));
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

    const hasil = semakTempahan_(icRaw, tel4);
    // Jika ada sheet gagal dibaca, jangan biar pengguna sangka "tiada rekod".
    if (!hasil.lengkap && !hasil.results.length) {
      return jsonOutput_({ ok: false, error: 'Sebahagian rekod tidak dapat dibaca. Sila cuba sebentar lagi.', results: [] });
    }
    return jsonOutput_({ ok: true, lengkap: hasil.lengkap, results: hasil.results });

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
  if (tel4Bersih.length !== 4) return { lengkap: true, results: [] };

  // Guard: IC tak sah -> tak padan apa-apa (elak dump data).
  if (icBersih.length !== IC_LENGTH) return { lengkap: true, results: [] };

  // Cache: elak baca 6 sheet berulang untuk IC yang sama. Hanya bacaan lengkap disimpan.
  const cache = CacheService.getScriptCache();
  const cacheKey = 'lookup2_' + digestKey_(icBersih + ':' + tel4Bersih);
  if (CACHE_SECONDS > 0) {
    const cached = cache.get(cacheKey);
    if (cached) {
      try { return { lengkap: true, results: JSON.parse(cached) }; } catch (e) { /* cache rosak, teruskan baca */ }
    }
  }

  const results = [];
  let lengkap = true;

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
      // Teruskan sheet lain, tetapi tandakan hasil sebagai tidak lengkap.
      lengkap = false;
      Logger.log('Ralat spreadsheet ' + cfg.id + ': ' + err.toString());
    }
  });

  if (CACHE_SECONDS > 0 && lengkap) {
    try { cache.put(cacheKey, JSON.stringify(results), CACHE_SECONDS); } catch (e) { /* abaikan */ }
  }

  return { lengkap: lengkap, results: results };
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

const RATE_PER_IC_6J = 24; // maksimum semakan bagi satu IC dalam 6 jam

function rateTick_(cache, key, limit, tempoh) {
  const tetingkap = tempoh || RATE_WINDOW;
  const now = Date.now();
  let n = 0, t0 = now;
  const raw = cache.get(key);
  if (raw) {
    const p = raw.split('|');
    if (now - Number(p[1]) < tetingkap * 1000) { n = Number(p[0]) || 0; t0 = Number(p[1]); }
  }
  if (n >= limit) return false;
  const ttl = Math.max(1, Math.ceil(tetingkap - (now - t0) / 1000));
  cache.put(key, (n + 1) + '|' + t0, ttl);
  return true;
}

function digestKey_(value) {
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, value));
}

function bolehSemak_(ic) {
  try {
    const cache = CacheService.getScriptCache();
    // Had setiap IC disemak dahulu supaya cubaan berulang pada satu IC tidak menghabiskan had keseluruhan.
    if (!rateTick_(cache, 'rl_ic_' + digestKey_(ic), RATE_PER_IC)) return false;
    if (!rateTick_(cache, 'rl_ic6_' + digestKey_(ic), RATE_PER_IC_6J, 21600)) return false;
    return rateTick_(cache, 'rl_all', RATE_GLOBAL);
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
  try { ulangSlipTertunggak_(); } catch (e) { Logger.log('Ulang slip gagal: ' + e); }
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

// ============================================================
// BORANG TEMPAHAN STPU (Dis 2026) — menggantikan 6 Google Form
//   - Hanya akaun Google yang sudah mendaftar STPU (profil lengkap) boleh menempah.
//   - Nama, IC, telefon dan alamat diambil daripada DB Daftar, bukan daripada pelayar.
//   - Slip PDF dan e-mel dijana di sini (menggantikan Autocrat).
// ============================================================
const GOOGLE_CLIENT_ID = '33569332646-7iheshen1n91soshvl4ctahe7h6jo2na.apps.googleusercontent.com';
const SLIP_TEMPLATE_ID = '16YwUCGU2f6I3zhl5RbVpoyDtzus5akSucZ4Gk1zc574'; // Google Slides
const SLIP_FOLDER_PROP = 'SLIP_FOLDER_ID'; // ID folder tertutup disimpan dalam Script Properties, bukan dalam repo awam
const SLIP_ADMIN       = ['burn.kajang@gmail.com', 'nuradibah@dvs.gov.my']; // admin STPU yang perlu membuka slip
const EMEL_PEJABAT     = 'tempahanitu@gmail.com';
const TELEGRAM_AYAM    = 'https://t.me/+SFVi6NMqtg4wNDU9';
const TELEGRAM_PUYUH   = 'https://t.me/+yJ7Kvr-s2dhlYmU9';

const KUANTITI_MAKS = 100000; // pagar keselamatan terhadap tersalah taip
const HAD_TEMPAH_6J = 10;     // tempahan bagi satu akaun dalam 6 jam
const HAD_PROFIL    = 40;     // semakan profil bagi satu akaun dalam 10 minit

const SLIP_TUNGGU = 'BORANG STPU: menunggu slip';
const SLIP_SIAP   = 'BORANG STPU: slip siap, e-mel dihantar';
const SLIP_EMEL   = 'BORANG STPU: slip siap, e-mel belum dihantar';
const SLIP_HENTI  = 'BORANG STPU: perlu tindakan admin';
const SLIP_TANPA_EMEL = 'BORANG STPU: slip siap, tiada e-mel pembeli (direkod admin)';
const MAKS_CUBAAN = 5;

// nama = nilai lajur "Tempahan saya" yang sama dengan Google Form lama.
const PRODUK = {
  'anak-puyuh-pedaging':  { id: '1HbXJUqBOyu-dUixgaPNlFfZhPqLibq_AeVju2JfbYfU', gid: 1049901411, nama: 'ANAK PUYUH PEDAGING (IKTA)',  min: 100,  unit: 'ekor', telegram: TELEGRAM_PUYUH },
  'telur-puyuh-pedaging': { id: '1v6nnt-6wFp4ha_QfjORBQ5Gh6gOg0p0VxKc-FSbG5qI', gid: 952460545,  nama: 'TELUR PUYUH PEDAGING BERNAS', min: 1000, unit: 'biji', telegram: TELEGRAM_PUYUH },
  'anak-puyuh-penelur':   { id: '1eiHYWxtkdOrf9FU_vvutbESskAY9klFtWtKpsFYbM_s', gid: 970969483,  nama: 'ANAK PUYUH PENELUR',          min: 100,  unit: 'ekor', telegram: TELEGRAM_PUYUH },
  'telur-puyuh-penelur':  { id: '1mmB7bVyPvAE4SPSoQp5EiSQUGxa9XgbMg63U90lexHA', gid: 1860060742, nama: 'TELUR PUYUH PENELUR BERNAS',  min: 1000, unit: 'biji', telegram: TELEGRAM_PUYUH },
  'anak-ayam-kampung':    { id: '1kl6M-eDIJ7lHvX84sijOYdgJKbk4OLhW4Sk5eseLoz0', gid: 906497168,  nama: 'ANAK AYAM KAMPUNG',           min: 50,   unit: 'ekor', telegram: TELEGRAM_AYAM },
  'telur-ayam-kampung':   { id: '131xIA9dGUmNc6CrWN-4R7N6t4f-bZQ9jSwx0pdzjMHg', gid: 182238238,  nama: 'TELUR AYAM KAMPUNG BERNAS',   min: 200,  unit: 'biji', telegram: TELEGRAM_AYAM, akuan: 'SAYA TIDAK BUAT SEBARANG BAYARAN BAGI TEMPAHAN INI' }
};

function gagal_(kod, mesej) { return { ok: false, kod: kod, mesej: mesej }; }

// Token ID disahkan oleh Google; aud, iss, exp dan e-mel disemak semula di sini.
function sahkanGoogle_(idToken) {
  if (typeof idToken !== 'string' || idToken.length > 4000 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(idToken)) return null;
  const res = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken), { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) return null;
  const p = JSON.parse(res.getContentText());
  if (p.aud !== GOOGLE_CLIENT_ID) return null;
  if (p.iss !== 'accounts.google.com' && p.iss !== 'https://accounts.google.com') return null;
  if (!(Number(p.exp) > Date.now() / 1000)) return null;
  if (String(p.email_verified) !== 'true') return null;
  const email = String(p.email || '').trim().toLowerCase();
  const sub = String(p.sub || '');
  if (!email || !sub) return null;
  return { email: email, sub: sub, emelGoogle: /@gmail\.com$/.test(email) || Boolean(p.hd) };
}

// Pulangkan profil lengkap, null jika belum daftar, atau ralat jika identiti bercanggah.
function cariPembeli_(user) {
  const rows = SpreadsheetApp.openById(DAFTAR_DB_ID).getSheets()[0].getDataRange().getValues();
  let jumpa = null;
  for (let i = 1; i < rows.length; i++) {
    const sub = String(rows[i][8] || '');
    const email = String(rows[i][3] || '').trim().toLowerCase();
    if (sub !== user.sub && email !== user.email) continue;
    if ((sub && sub !== user.sub) || (!sub && !user.emelGoogle) || jumpa) throw new Error('Konflik identiti akaun Google.');
    jumpa = rows[i];
  }
  if (!jumpa) return null;
  const ic = String(jumpa[2] || '').replace(/\D/g, '');
  const p = { nama: String(jumpa[1] || '').trim(), ic: ic, tel: String(jumpa[4] || '').trim(), alamat: String(jumpa[5] || '').trim(), email: user.email };
  return (p.nama && ic.length === IC_LENGTH && p.tel && p.alamat) ? p : null;
}

function handleProfil_(d) {
  try {
    const user = sahkanGoogle_(d.credential);
    if (!user) return gagal_('LOGIN', 'Sesi log masuk tamat. Sila log masuk semula.');
    if (!rateTick_(CacheService.getScriptCache(), 'rl_pf_' + digestKey_(user.sub), HAD_PROFIL)) return gagal_('HAD', 'Terlalu banyak cubaan. Cuba lagi sebentar.');
    const p = cariPembeli_(user);
    if (!p) return gagal_('DAFTAR', 'Akaun ini belum mendaftar STPU.');
    return { ok: true, profil: { nama: p.nama, ic: '••••••-••-' + p.ic.slice(-4), tel: p.tel, alamat: p.alamat, email: p.email } };
  } catch (err) {
    Logger.log('handleProfil_: ' + err);
    return gagal_('RALAT', 'Ralat sistem. Sila cuba lagi.');
  }
}

function handleTempah_(d) {
  try {
    const user = sahkanGoogle_(d.credential);
    if (!user) return gagal_('LOGIN', 'Sesi log masuk tamat. Sila log masuk semula.');
    if (typeof d.produk !== 'string' || !Object.prototype.hasOwnProperty.call(PRODUK, d.produk)) return gagal_('PRODUK', 'Produk tidak sah.');
    const produk = PRODUK[d.produk];
    const jumlah = typeof d.jumlah === 'number' ? d.jumlah : NaN;
    if (!Number.isInteger(jumlah) || jumlah < produk.min) return gagal_('JUMLAH', 'Tempahan minimum ialah ' + produk.min + ' ' + produk.unit + '.');
    if (jumlah > KUANTITI_MAKS) return gagal_('JUMLAH', 'Jumlah terlalu besar. Sila hubungi admin.');
    if (d.akuan !== true) return gagal_('AKUAN', 'Sila tandakan pengakuan tiada bayaran.');
    if (typeof d.reqId !== 'string' || !/^[a-f0-9-]{36}$/.test(d.reqId)) return gagal_('RALAT', 'Permintaan tidak sah.');

    const pembeli = cariPembeli_(user);
    if (!pembeli) return gagal_('DAFTAR', 'Akaun ini belum mendaftar STPU.');

    const rekod = simpanTempahan_(d, produk, jumlah, user, pembeli);
    if (!rekod.ok || rekod.ulang) return rekod;

    // Tempahan sudah selamat disimpan; kegagalan slip tidak membatalkannya.
    let emel = false;
    try { emel = siapkanSlip_(produk, rekod.baris); } catch (err) { Logger.log('Slip gagal: ' + err); }
    return { ok: true, noTempahan: rekod.noTempahan, produk: produk.nama, jumlah: jumlah, unit: produk.unit, telegram: produk.telegram, emel: emel };
  } catch (err) {
    Logger.log('handleTempah_: ' + err);
    return gagal_('RALAT', 'Ralat sistem. Sila cuba lagi.');
  }
}

// Teks dari pengguna sentiasa disimpan sebagai teks biasa, bukan formula.
function teks_(v) { return "'" + String(v == null ? '' : v).replace(/[\u0000-\u001f]+/g, ' ').trim(); }

function lajur_(headers) {
  const norm = headers.map(function(h) { return String(h || '').trim().toUpperCase(); });
  const cari = function(awalan) {
    const i = norm.findIndex(function(h) { return h.indexOf(awalan) === 0; });
    if (i < 0) throw new Error('Lajur tidak dijumpai: ' + awalan);
    return i + 1;
  };
  const l = {
    email: cari('EMAIL ADDRESS'), nama: cari('NAMA PEMBELI'), ic: cari('NO. KAD PENGENALAN'), tel: cari('NOMBOR TELEFON'),
    alamat: cari('ALAMAT PEMBELI'), produk: cari('TEMPAHAN SAYA'), jumlah: cari('JUMLAH TEMPAHAN'), no: cari('NO TEMPAHAN'),
    akuan: cari('SAYA MENGAKU'), status: cari('STATUS TEMPAHAN'), slipId: cari('MERGED DOC ID'), slipUrl: cari('MERGED DOC URL'),
    slipLink: cari('LINK TO MERGED DOC'), slipStatus: cari('DOCUMENT MERGE STATUS')
  };
  // A–H ditulis sekali gus, jadi susunannya mesti tepat. Lebih baik gagal daripada menulis di lajur salah.
  if ([l.email, l.nama, l.ic, l.tel, l.alamat, l.produk, l.jumlah].join() !== '2,3,4,5,6,7,8' || norm[0] !== 'TIMESTAMP') throw new Error('Susunan lajur sheet telah berubah.');
  return l;
}

function helaian_(produk) {
  const sheet = SpreadsheetApp.openById(produk.id).getSheets().filter(function(s) { return s.getSheetId() === produk.gid; })[0];
  if (!sheet) throw new Error('Tab tempahan tidak ditemui.');
  return sheet;
}

function simpanTempahan_(d, produk, jumlah, user, pembeli, opts) {
  opts = opts || {};
  const cache = CacheService.getScriptCache();
  const kunciReq = 'ord_' + digestKey_(user.sub + ':' + d.reqId);
  // IC dimasukkan supaya admin yang merekod dua pembeli berbeza (produk & jumlah sama) tidak tersalah dianggap klik berganda.
  const kunciSama = 'dup_' + digestKey_(user.sub + ':' + d.produk + ':' + jumlah + ':' + pembeli.ic);
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) return gagal_('SIBUK', 'Sistem sibuk. Sila cuba lagi sebentar.');
  try {
    // Klik dua kali atau cubaan semula selepas talian terputus memulangkan tempahan yang sama.
    const lama = cache.get(kunciReq) || cache.get(kunciSama);
    if (lama) { const r = JSON.parse(lama); r.ulang = true; return r; }
    if (!rateTick_(cache, 'rl_od_' + digestKey_(user.sub), opts.had || HAD_TEMPAH_6J, opts.tempoh || 21600)) return gagal_('HAD', 'Had tempahan dicapai. Cuba lagi kemudian atau hubungi admin.');

    const sheet = helaian_(produk);
    const data = sheet.getDataRange().getDisplayValues();
    const l = lajur_(data[0]);
    let akhir = data.length;
    while (akhir > 1 && data[akhir - 1].every(function(v) { return v === ''; })) akhir--;
    const baris = akhir + 1;
    if (baris > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), 1);

    const ic = pembeli.ic.slice(0, 6) + '-' + pembeli.ic.slice(6, 8) + '-' + pembeli.ic.slice(8);
    // Lajur NO TEMPAHAN ialah formula tatasusunan; jangan tulis di situ.
    sheet.getRange(baris, 1, 1, 8).setValues([[new Date(), pembeli.email ? teks_(pembeli.email) : '', teks_(pembeli.nama.toUpperCase()), teks_(ic), teks_(pembeli.tel), teks_(pembeli.alamat), produk.nama, jumlah]]);
    sheet.getRange(baris, 1).setNumberFormat('dd/MM/yyyy HH:mm:ss');
    sheet.getRange(baris, l.akuan).setValue(produk.akuan || 'Ya');
    sheet.getRange(baris, l.status).setValue('Baru');
    sheet.getRange(baris, l.slipStatus).setValue(SLIP_TUNGGU);
    if (opts.nota) {
      const iNota = data[0].map(function(h) { return String(h || '').trim().toUpperCase(); }).indexOf('NOTA ADMIN');
      if (iNota >= 0) sheet.getRange(baris, iNota + 1).setValue(teks_(String(opts.nota).slice(0, 500)));
    }
    SpreadsheetApp.flush();

    const noTempahan = String(sheet.getRange(baris, l.no).getDisplayValue() || '');
    const hasil = { ok: true, baris: baris, noTempahan: noTempahan, produk: produk.nama, jumlah: jumlah, unit: produk.unit, telegram: produk.telegram };
    const awam = JSON.stringify({ ok: true, noTempahan: noTempahan, produk: produk.nama, jumlah: jumlah, unit: produk.unit, telegram: produk.telegram });
    cache.put(kunciReq, awam, 21600);
    cache.put(kunciSama, awam, 120);
    return hasil;
  } finally {
    lock.releaseLock();
  }
}

function folderSlip_() {
  const id = PropertiesService.getScriptProperties().getProperty(SLIP_FOLDER_PROP);
  if (!id) throw new Error('Folder slip belum disediakan. Jalankan sediaBorangSekali().');
  return DriveApp.getFolderById(id);
}

// Beri akses slip tanpa e-mel "Item shared with you"; pembeli sudah menerima e-mel slip STPU.
// Perlukan Advanced Service "Drive" (v3). Jika gagal, guna cara biasa supaya pembeli tetap boleh membuka slip.
function kongsiSlip_(pdf, emel) {
  try {
    Drive.Permissions.create({ type: 'user', role: 'reader', emailAddress: emel }, pdf.getId(), { sendNotificationEmail: false });
  } catch (err) {
    Logger.log('Kongsi senyap gagal, guna addViewer: ' + err);
    try { pdf.addViewer(emel); } catch (err2) { Logger.log('Kongsi slip gagal: ' + err2); }
  }
}

// Jana slip PDF daripada templat, tulis pautan ke sheet, kemudian hantar e-mel. Pulangkan true jika e-mel dihantar.
function siapkanSlip_(produk, baris) {
  const sheet = helaian_(produk);
  const lebar = sheet.getLastColumn();
  const l = lajur_(sheet.getRange(1, 1, 1, lebar).getDisplayValues()[0]);
  const r = sheet.getRange(baris, 1, 1, lebar).getDisplayValues()[0];
  const nilai = function(k) { return String(r[l[k] - 1] || '').trim(); };
  const nama = nilai('nama'), tempahan = nilai('produk'), jumlah = nilai('jumlah'), no = nilai('no'), emel = nilai('email');
  if (!nama || !no) throw new Error('Baris tempahan tidak lengkap.');

  let pdf;
  if (nilai('slipId')) {
    pdf = DriveApp.getFileById(nilai('slipId'));
  } else {
    const folder = folderSlip_();
    const tajuk = 'SLIP TEMPAH ' + tempahan + ' ' + nama + ' ' + no;
    const salinan = DriveApp.getFileById(SLIP_TEMPLATE_ID).makeCopy(tajuk, folder);
    try {
      const slaid = SlidesApp.openById(salinan.getId());
      slaid.replaceAllText('<<NAMA>>', nama, true);
      slaid.replaceAllText('<<TEMPAHAN>>', tempahan, true);
      slaid.replaceAllText('<<JUMLAH TEMPAHAN>>', jumlah, true);
      slaid.replaceAllText('<<no tempahan>>', no, true);
      slaid.saveAndClose();
      pdf = folder.createFile(salinan.getAs(MimeType.PDF).setName(tajuk + '.pdf'));
    } finally {
      salinan.setTrashed(true);
    }
    sheet.getRange(baris, l.slipId).setValue(pdf.getId());
    sheet.getRange(baris, l.slipUrl).setValue(pdf.getUrl());
    sheet.getRange(baris, l.slipLink).setFormula('=HYPERLINK("' + pdf.getUrl() + '","SLIP ' + no.replace(/"/g, '') + '")');
    sheet.getRange(baris, l.slipStatus).setValue(SLIP_EMEL);
    SpreadsheetApp.flush();
  }

  // Tempahan direkod admin tanpa e-mel pembeli: slip disimpan dalam folder tertutup untuk admin sahaja.
  if (!emel) {
    sheet.getRange(baris, l.slipStatus).setValue(SLIP_TANPA_EMEL);
    return false;
  }

  // Hanya pembeli diberi akses; pautan slip tidak dibuka kepada umum.
  kongsiSlip_(pdf, emel);

  const cc = produk.telegram === TELEGRAM_PUYUH && emel.toLowerCase() !== EMEL_PEJABAT ? EMEL_PEJABAT : '';
  if (MailApp.getRemainingDailyQuota() < (cc ? 2 : 1)) return false;
  const surat = {
    to: emel,
    name: 'Tempahan Produk Unggas ITU',
    subject: 'MAKLUMAT TEMPAHAN ' + nama + ' (' + no + ')',
    body: 'SALAM SEJAHTERA ' + nama + '\n\nTEMPAHAN ANDA ' + tempahan + ' SEBANYAK ' + jumlah + ' ' + produk.unit.toUpperCase() + ' TELAH KAMI TERIMA DAN AKAN DIPROSES.\n' +
      'NO. TEMPAHAN: ITU/' + no + '\n\nSILA MASUK DAN BERKUMPUL DI DALAM GROUP TELEGRAM TEMPAHAN\n' + produk.telegram + '\n\n' +
      'SEMAK STATUS TEMPAHAN DI ' + PWA_URL + '\n\nTIADA BAYARAN DIPERLUKAN SEKARANG. BAYARAN DIBUAT SEMASA MENGAMBIL TEMPAHAN DI ITU.\n\nTERIMA KASIH',
    attachments: [pdf.getBlob()]
  };
  if (cc) surat.cc = cc;
  MailApp.sendEmail(surat);
  sheet.getRange(baris, l.slipStatus).setValue(SLIP_SIAP + ' ' + Utilities.formatDate(new Date(), 'Asia/Kuala_Lumpur', 'dd/MM/yyyy HH:mm'));
  return true;
}

// Dipanggil setiap jam oleh semakPendaftaran(): siapkan slip atau e-mel yang tertangguh.
function ulangSlipTertunggak_() {
  const props = PropertiesService.getScriptProperties();
  Object.keys(PRODUK).forEach(function(kunci) {
    const produk = PRODUK[kunci];
    try {
      const sheet = helaian_(produk);
      const data = sheet.getDataRange().getValues();
      const l = lajur_(data[0]);
      for (let i = 1; i < data.length; i++) {
        const st = String(data[i][l.slipStatus - 1] || '');
        if (st !== SLIP_TUNGGU && st !== SLIP_EMEL) continue;
        const masa = data[i][0] instanceof Date ? data[i][0].getTime() : 0;
        if (Date.now() - masa < 10 * 60 * 1000) continue; // mungkin masih diproses
        const key = 'slip_' + produk.gid + '_' + (i + 1) + '_' + masa;
        const kali = Number(props.getProperty(key) || 0) + 1;
        if (kali > MAKS_CUBAAN) {
          sheet.getRange(i + 1, l.slipStatus).setValue(SLIP_HENTI);
          props.deleteProperty(key);
          continue;
        }
        props.setProperty(key, String(kali));
        try { if (siapkanSlip_(produk, i + 1)) props.deleteProperty(key); } catch (e) { Logger.log('Slip ' + key + ': ' + e); }
      }
    } catch (e) { Logger.log('Ulang slip ' + kunci + ': ' + e); }
  });
}

// Jalankan SEKALI dari editor: minta kebenaran, cipta folder slip tertutup dan sahkan susunan lajur.
// Selamat dijalankan semula. Tidak menulis ke sheet tempahan.
function sediaBorangSekali() {
  UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=x', { muteHttpExceptions: true });
  SlidesApp.openById(SLIP_TEMPLATE_ID).getSlides();
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty(SLIP_FOLDER_PROP)) {
    const folder = DriveApp.createFolder('SLIP TEMPAHAN STPU (TERHAD)');
    folder.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
    folder.addViewers(SLIP_ADMIN);
    props.setProperty(SLIP_FOLDER_PROP, folder.getId());
  }
  Logger.log('Folder slip: ' + folderSlip_().getName() + ' / ' + folderSlip_().getSharingAccess());
  Object.keys(PRODUK).forEach(function(k) {
    const sheet = helaian_(PRODUK[k]);
    Logger.log(k + ': ' + JSON.stringify(lajur_(sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0])));
  });
  Logger.log('SEDIA. Baki e-mel hari ini: ' + MailApp.getRemainingDailyQuota());
}

// ============================================================
// TEMPAHAN SAYA (Dis 2026): senarai tempahan bagi akaun Google yang log masuk.
//   - E-mel diambil daripada token ID yang disahkan di server SAHAJA.
//     E-mel atau IC yang dihantar oleh pelayar diabaikan sepenuhnya.
//   - Tidak dipadankan melalui IC profil (IC ditaip sendiri, tidak disahkan).
//   - Hanya medan ringkas dipulangkan: no. tempahan, tarikh, produk, jumlah, status, slip.
//   - Jika mana-mana sheet gagal dibaca, lengkap=false supaya UI tidak papar "tiada tempahan".
// ============================================================
const HAD_SAYA_AKAUN = 20;   // permintaan bagi satu akaun Google dalam 10 minit
const HAD_SAYA_SEMUA = 600;  // permintaan keseluruhan dalam 10 minit

function handleTempahanSaya_(d) {
  try {
    const user = sahkanGoogle_(d.credential);
    if (!user) return gagal_('LOGIN', 'Sesi log masuk tamat. Sila log masuk semula.');
    const cache = CacheService.getScriptCache();
    if (!rateTick_(cache, 'rl_ts_' + digestKey_(user.sub), HAD_SAYA_AKAUN)) return gagal_('HAD', 'Terlalu banyak cubaan. Cuba lagi sebentar.');
    if (!rateTick_(cache, 'rl_ts_all', HAD_SAYA_SEMUA)) return gagal_('HAD', 'Sistem sibuk. Cuba lagi sebentar.');
    if (!emelBolehDipercayai_(user)) return gagal_('DAFTAR', 'Sila daftar STPU dengan akaun ini dahulu.');
    const hasil = tempahanIkutEmel_(user.email);
    return { ok: true, lengkap: hasil.lengkap, tempahan: hasil.tempahan };
  } catch (err) {
    Logger.log('handleTempahanSaya_: ' + (err && err.message)); // tiada e-mel/IC dalam log
    return gagal_('RALAT', 'Ralat sistem. Sila cuba lagi.');
  }
}

// E-mel Gmail/Workspace kekal milik akaun itu. E-mel lain (akaun Google berdaftar dengan
// e-mel luar) hanya diterima jika akaun yang sama (sub) sudah mendaftar STPU dengan e-mel itu.
function emelBolehDipercayai_(user) {
  if (user.emelGoogle) return true;
  const rows = SpreadsheetApp.openById(DAFTAR_DB_ID).getSheets()[0].getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][8] || '') === user.sub && String(rows[i][3] || '').trim().toLowerCase() === user.email) return true;
  }
  return false;
}

// Pautan slip: hanya pautan Google Drive/Docs https. Akses sebenar tetap dikawal oleh Drive.
function slipUrlSah_(v) {
  const s = String(v || '').trim();
  return /^https:\/\/(drive|docs)\.google\.com\//.test(s) ? s : '';
}

function tempahanIkutEmel_(email) {
  const cache = CacheService.getScriptCache();
  const kunci = 'saya_' + digestKey_(email);
  if (CACHE_SECONDS > 0) {
    const c = cache.get(kunci);
    if (c) { try { return JSON.parse(c); } catch (e) { /* teruskan baca */ } }
  }

  const tempahan = [];
  let lengkap = true;
  SPREADSHEETS.forEach(function(cfg) {
    try {
      const data = SpreadsheetApp.openById(cfg.id).getSheets()[0].getDataRange().getValues();
      if (!data.length) throw new Error('Sheet kosong');
      const headers = data[0].map(function(h) { return String(h || '').trim().toUpperCase(); });
      const iNo = headers.findIndex(function(h) { return h.indexOf('NO TEMPAHAN') === 0; });
      const iStatus = resolveColIndex_(data[0], ['STATUS TEMPAHAN'], cfg.statusCol);
      const iSlip = resolveColIndex_(data[0], ['SLIP TEMPAHAN', 'MERGED DOC'], cfg.slipCol);
      for (let i = 1; i < data.length; i++) {
        const r = data[i];
        if (String(r[COL.EMAIL] || '').trim().toLowerCase() !== email) continue;
        const t = r[COL.TIMESTAMP] instanceof Date ? r[COL.TIMESTAMP].getTime() : 0;
        tempahan.push({
          noTempahan: iNo >= 0 ? String(r[iNo] == null ? '' : r[iNo]) : '',
          tarikh: formatTimestamp_(r[COL.TIMESTAMP]),
          produk: String(r[COL.PRODUK] || ''),
          jumlah: String(r[COL.KUANTITI] == null ? '' : r[COL.KUANTITI]),
          status: normaliseStatus_(iStatus >= 0 ? r[iStatus] : '') || 'Baru',
          slipUrl: slipUrlSah_(iSlip >= 0 ? r[iSlip] : ''),
          _t: t,
          _ss: cfg.id
        });
      }
    } catch (err) {
      lengkap = false;
      Logger.log('tempahanSaya: gagal baca ' + cfg.id + ': ' + (err && err.message));
    }
  });

  tempahan.sort(function(a, b) { return b._t - a._t; });
  // Status borang maklum balas bagi setiap tempahan (dibuka selepas Selesai, sekali sahaja).
  let dihantar = {};
  try { dihantar = mbDihantar_(); } catch (err) { Logger.log('tempahanSaya: gagal baca maklum balas: ' + (err && err.message)); }
  tempahan.forEach(function(x) {
    const peta = MB_PETA[x._ss];
    const no = String(x.noTempahan || '').trim().toUpperCase();
    x.mbJenis = peta ? peta.jenis : '';
    x.mb = (!no || !peta) ? 'tiada' : dihantar[no] ? 'dihantar' : /^selesai$/i.test(x.status) ? 'buka' : /^(dibatalkan|tidak ambil)$/i.test(x.status) ? 'tiada' : 'tutup';
    delete x._t; delete x._ss;
  });
  const hasil = { lengkap: lengkap, tempahan: tempahan };
  if (CACHE_SECONDS > 0 && lengkap) {
    try { cache.put(kunci, JSON.stringify(hasil), CACHE_SECONDS); } catch (e) { /* abaikan */ }
  }
  return hasil;
}

// Jalankan manual dari editor. Log BILANGAN sahaja (tiada e-mel/IC) untuk menilai
// bila carian IC + 4 digit telefon boleh dibuang.
function kiraTanpaPadananEmel() {
  const daftar = {};
  SpreadsheetApp.openById(DAFTAR_DB_ID).getSheets()[0].getDataRange().getValues().slice(1).forEach(function(r) {
    const e = String(r[3] || '').trim().toLowerCase();
    if (e) daftar[e] = true;
  });
  const AKHIR = ['Selesai', 'Dibatalkan', 'Tidak Ambil'];
  let jumlah = 0, kosong = 0, belumDaftar = 0, aktifBelumDaftar = 0;
  SPREADSHEETS.forEach(function(cfg) {
    const data = SpreadsheetApp.openById(cfg.id).getSheets()[0].getDataRange().getValues();
    const iStatus = resolveColIndex_(data[0], ['STATUS TEMPAHAN'], cfg.statusCol);
    for (let i = 1; i < data.length; i++) {
      const r = data[i];
      if (!r[COL.TIMESTAMP] && !r[COL.NAMA]) continue;
      jumlah++;
      const e = String(r[COL.EMAIL] || '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) { kosong++; continue; }
      if (!daftar[e]) {
        belumDaftar++;
        if (AKHIR.indexOf(normaliseStatus_(iStatus >= 0 ? r[iStatus] : '')) < 0) aktifBelumDaftar++;
      }
    }
  });
  Logger.log('Jumlah tempahan: ' + jumlah + ' | e-mel kosong/tidak sah: ' + kosong +
             ' | e-mel belum daftar STPU: ' + belumDaftar + ' | antaranya masih aktif: ' + aktifBelumDaftar);
}


// ============================================================
// TEMPAHAN DIREKOD ADMIN (bagi pihak pembeli yang tidak biasa guna sistem)
// Dipanggil oleh GAS Admin sahaja (pelayan ke pelayan), ditandatangani HMAC-SHA256.
// Kunci rahsia: Script Properties ADMIN_HMAC di sini, TEMPAHAN_HMAC di GAS Admin (nilai sama).
// ============================================================
const ADMIN_HMAC_PROP = 'ADMIN_HMAC';
const ADMIN_STPU = ['tempahanitu@gmail.com', 'burn.kajang@gmail.com', 'nuradibah@dvs.gov.my'];
const SUMBER_ADMIN = ['Walk-in', 'WhatsApp', 'Telefon'];
const HAD_REKOD_ADMIN = 30; // rekod bagi satu admin dalam 10 minit

function samaMasa_(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  let beza = 0;
  for (let i = 0; i < a.length; i++) beza |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return beza === 0;
}

function handleTempahAdmin_(d) {
  try {
    const kunci = PropertiesService.getScriptProperties().getProperty(ADMIN_HMAC_PROP);
    if (!kunci || kunci.length < 32 || typeof d.sig !== 'string' || typeof d.ts !== 'number' || typeof d.data !== 'string' || d.data.length > 3000) return gagal_('AUTH', 'Tidak dibenarkan.');
    if (Math.abs(Date.now() - d.ts) > 120000) return gagal_('AUTH', 'Permintaan tamat tempoh. Cuba lagi.');
    const sig = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(d.ts + '.' + d.data, kunci));
    if (!samaMasa_(sig, d.sig)) return gagal_('AUTH', 'Tidak dibenarkan.');

    const x = JSON.parse(d.data);
    const admin = String(x.admin || '').toLowerCase();
    if (ADMIN_STPU.indexOf(admin) < 0) return gagal_('AUTH', 'Tidak dibenarkan.');
    if (typeof x.produk !== 'string' || !Object.prototype.hasOwnProperty.call(PRODUK, x.produk)) return gagal_('PRODUK', 'Produk tidak sah.');
    const produk = PRODUK[x.produk];
    const jumlah = typeof x.jumlah === 'number' ? x.jumlah : NaN;
    if (!Number.isInteger(jumlah) || jumlah < produk.min) return gagal_('JUMLAH', 'Tempahan minimum ialah ' + produk.min + ' ' + produk.unit + '.');
    if (jumlah > KUANTITI_MAKS) return gagal_('JUMLAH', 'Jumlah terlalu besar.');
    if (typeof x.reqId !== 'string' || !/^[a-f0-9-]{36}$/.test(x.reqId)) return gagal_('RALAT', 'Permintaan tidak sah.');
    if (SUMBER_ADMIN.indexOf(x.sumber) < 0) return gagal_('SUMBER', 'Sila pilih sumber tempahan.');

    const nama = String(x.nama || '').replace(/\s+/g, ' ').trim();
    const ic = String(x.ic || '').replace(/\D/g, '');
    const tel = String(x.tel || '').replace(/\D/g, '');
    const alamat = String(x.alamat || '').replace(/\s+/g, ' ').trim();
    const emel = String(x.emel || '').trim().toLowerCase();
    if (nama.length < 3 || nama.length > 100) return gagal_('NAMA', 'Sila isi nama penuh pembeli.');
    if (ic.length !== IC_LENGTH) return gagal_('IC', 'No. IC mesti 12 digit.');
    if (!/^(60|0)1\d{7,9}$/.test(tel) && !/^(60|0)[3-9]\d{7,8}$/.test(tel)) return gagal_('TEL', 'No. telefon tidak sah.');
    if (alamat.length < 5 || alamat.length > 300) return gagal_('ALAMAT', 'Sila isi alamat pembeli.');
    if (emel && (emel.length > 100 || !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(emel))) return gagal_('EMEL', 'Format e-mel pembeli tidak sah.');

    const user = { sub: 'admin:' + admin, email: admin };
    const pembeli = { email: emel, nama: nama, ic: ic, tel: tel, alamat: alamat };
    const nota = 'Direkod oleh admin ' + admin + ' · Sumber: ' + x.sumber + (emel ? '' : ' · Tiada e-mel pembeli');
    const rekod = simpanTempahan_({ reqId: x.reqId, produk: x.produk }, produk, jumlah, user, pembeli, { had: HAD_REKOD_ADMIN, tempoh: 600, nota: nota });
    if (!rekod.ok || rekod.ulang) return rekod;

    let emelDihantar = false, slipUrl = '';
    try {
      emelDihantar = siapkanSlip_(produk, rekod.baris);
      const sheet = helaian_(produk);
      const l = lajur_(sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0]);
      slipUrl = slipUrlSah_(sheet.getRange(rekod.baris, l.slipUrl).getDisplayValue());
    } catch (err) { Logger.log('Slip admin gagal: ' + err); }
    return { ok: true, noTempahan: rekod.noTempahan, produk: produk.nama, jumlah: jumlah, unit: produk.unit, telegram: produk.telegram, emel: emelDihantar, slipUrl: slipUrl };
  } catch (err) {
    Logger.log('handleTempahAdmin_: ' + err);
    return gagal_('RALAT', 'Ralat sistem. Sila cuba lagi.');
  }
}


// ============================================================
// MAKLUM BALAS PEMBELI (dalam Tempahan Saya)
// Borang dibuka bagi setiap tempahan berstatus Selesai, sekali sahaja bagi setiap no. tempahan.
// Jawapan ditulis ke tab sedia ada (dahulu Google Form) dalam spreadsheet maklum balas.
// Lajur dicari ikut tajuk; susunan lajur tidak diubah. Lajur "NO TEMPAHAN" ditambah di hujung jika tiada.
// ============================================================
const MB_SS_ID = '1lmgqxrP1XpaUe5vSqxlf-nQ9JwtMXOnuXmJh2HQ2NPY';
const MB_TAB = { telur: 1367062394, puyuh: 901732472, ayam: 374231095 };
// Sheet tempahan -> tab maklum balas + jawapan "Maklumat Tempahan" (ikut pilihan Google Form asal)
const MB_PETA = {
  '131xIA9dGUmNc6CrWN-4R7N6t4f-bZQ9jSwx0pdzjMHg': { jenis: 'telur', label: 'TELUR BERNAS AYAM KAMPUNG' },
  '1kl6M-eDIJ7lHvX84sijOYdgJKbk4OLhW4Sk5eseLoz0': { jenis: 'ayam',  label: 'D.O.C Ayam Kampung' },
  '1v6nnt-6wFp4ha_QfjORBQ5Gh6gOg0p0VxKc-FSbG5qI': { jenis: 'telur', label: 'TELUR BERNAS PUYUH PEDAGING IKTA' },
  '1HbXJUqBOyu-dUixgaPNlFfZhPqLibq_AeVju2JfbYfU': { jenis: 'puyuh', label: 'D.O.Q Puyuh Pedaging (IKTA)' },
  '1mmB7bVyPvAE4SPSoQp5EiSQUGxa9XgbMg63U90lexHA': { jenis: 'telur', label: 'TELUR BERNAS PUYUH PENELUR' },
  '1eiHYWxtkdOrf9FU_vvutbESskAY9klFtWtKpsFYbM_s': { jenis: 'puyuh', label: 'D.O.Q Puyuh Penelur' }
};
const MB_LAJUR = [['masa', 'TIMESTAMP'], ['emel', 'EMAIL'], ['nama', 'NAMA PENUH'], ['produk', 'MAKLUMAT TEMPAHAN'],
  ['s1', 'SISTEM TEMPAHAN'], ['s2', 'SISTEM SEMAKAN'], ['s3', 'SAYA BERPUAS HATI'], ['s4', 'SAYA AKAN TERUS'], ['s5', 'SAYA AKAN MENGESYORKAN'],
  ['maklumbalas', 'MAKLUMBALAS'], ['cadangan', 'CADANGAN']];
const HAD_MB = 10; // cubaan hantar bagi satu akaun dalam 10 minit

function mbTab_(ss, jenis) {
  const sh = ss.getSheets().filter(function(x) { return x.getSheetId() === MB_TAB[jenis]; })[0];
  if (!sh) throw new Error('Tab maklum balas tidak ditemui: ' + jenis);
  return sh;
}

function mbLajur_(headers) {
  const norm = headers.map(function(h) { return String(h || '').trim().toUpperCase(); });
  const l = {};
  MB_LAJUR.forEach(function(p) {
    const i = norm.findIndex(function(h) { return h.indexOf(p[1]) === 0; });
    if (i < 0) throw new Error('Lajur maklum balas tidak dijumpai: ' + p[1]);
    l[p[0]] = i;
  });
  l.no = norm.indexOf('NO TEMPAHAN');
  return l;
}

// Set no. tempahan yang sudah ada maklum balas (semua 3 tab).
function mbDihantar_(ss) {
  ss = ss || SpreadsheetApp.openById(MB_SS_ID);
  const set = {};
  Object.keys(MB_TAB).forEach(function(j) {
    const sh = mbTab_(ss, j);
    const lastRow = sh.getLastRow(), lastCol = sh.getLastColumn();
    if (lastRow < 2 || lastCol < 1) return;
    const hdr = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(function(h) { return String(h || '').trim().toUpperCase(); });
    const i = hdr.indexOf('NO TEMPAHAN');
    if (i < 0) return;
    sh.getRange(2, i + 1, lastRow - 1, 1).getValues().forEach(function(r) {
      const v = String(r[0] || '').trim().toUpperCase();
      if (v) set[v] = true;
    });
  });
  return set;
}

// Cari tempahan milik e-mel ini mengikut no. tempahan (baca terus, tanpa cache).
function cariTempahanSendiri_(email, no) {
  for (let k = 0; k < SPREADSHEETS.length; k++) {
    const cfg = SPREADSHEETS[k];
    const data = SpreadsheetApp.openById(cfg.id).getSheets()[0].getDataRange().getValues();
    if (!data.length) continue;
    const headers = data[0].map(function(h) { return String(h || '').trim().toUpperCase(); });
    const iNo = headers.findIndex(function(h) { return h.indexOf('NO TEMPAHAN') === 0; });
    const iStatus = resolveColIndex_(data[0], ['STATUS TEMPAHAN'], cfg.statusCol);
    if (iNo < 0) continue;
    for (let i = 1; i < data.length; i++) {
      const r = data[i];
      if (String(r[iNo] || '').trim().toUpperCase() !== no) continue;
      if (String(r[COL.EMAIL] || '').trim().toLowerCase() !== email) return null;
      return { ss: cfg.id, status: normaliseStatus_(iStatus >= 0 ? r[iStatus] : '') || 'Baru', nama: String(r[COL.NAMA] || '').trim() };
    }
  }
  return null;
}

function handleMaklumbalas_(d) {
  try {
    const user = sahkanGoogle_(d.credential);
    if (!user) return gagal_('LOGIN', 'Sesi log masuk tamat. Sila log masuk semula.');
    const cache = CacheService.getScriptCache();
    if (!rateTick_(cache, 'rl_mb_' + digestKey_(user.sub), HAD_MB)) return gagal_('HAD', 'Terlalu banyak cubaan. Cuba lagi sebentar.');
    if (!emelBolehDipercayai_(user)) return gagal_('DAFTAR', 'Sila daftar STPU dengan akaun ini dahulu.');

    const no = String(d.noTempahan || '').trim().toUpperCase();
    if (!/^[A-Z]{2,6}\d{3,6}$/.test(no)) return gagal_('RALAT', 'Tempahan tidak sah.');
    const skor = Array.isArray(d.skor) ? d.skor : [];
    if (skor.length !== 5 || !skor.every(function(n) { return Number.isInteger(n) && n >= 1 && n <= 5; })) return gagal_('SKOR', 'Sila jawab semua soalan bintang (1 hingga 5).');
    const ulasan = String(d.maklumbalas || '').replace(/\s+/g, ' ').trim();
    const cadangan = String(d.cadangan || '').replace(/\s+/g, ' ').trim();
    if (ulasan.length < 3 || ulasan.length > 1000) return gagal_('MAKLUMBALAS', 'Sila tulis maklum balas anda (3 hingga 1,000 aksara).');
    if (cadangan.length < 1 || cadangan.length > 1000) return gagal_('CADANGAN', 'Sila tulis cadangan anda, atau tulis "Tiada".');

    const t = cariTempahanSendiri_(user.email, no);
    if (!t) return gagal_('TIADA', 'Tempahan tidak dijumpai untuk akaun ini.');
    if (!/^selesai$/i.test(t.status)) return gagal_('BELUM', 'Borang maklum balas dibuka selepas tempahan selesai diambil.');
    const peta = MB_PETA[t.ss];
    if (!peta) return gagal_('RALAT', 'Produk tidak disokong.');

    const lock = LockService.getScriptLock();
    if (!lock.tryLock(20000)) return gagal_('SIBUK', 'Sistem sibuk. Sila cuba lagi sebentar.');
    try {
      const ss = SpreadsheetApp.openById(MB_SS_ID);
      if (mbDihantar_(ss)[no]) return gagal_('DIHANTAR', 'Maklum balas untuk tempahan ini telah dihantar. Terima kasih!');
      const sh = mbTab_(ss, peta.jenis);
      let lebar = sh.getLastColumn();
      const l = mbLajur_(sh.getRange(1, 1, 1, lebar).getValues()[0]);
      if (l.no < 0) { sh.getRange(1, lebar + 1).setValue('NO TEMPAHAN'); l.no = lebar; lebar++; }
      const baris = new Array(lebar).fill('');
      baris[l.masa] = new Date();
      baris[l.emel] = user.email;
      baris[l.nama] = teks_(t.nama.toUpperCase());
      baris[l.produk] = peta.label;
      [l.s1, l.s2, l.s3, l.s4, l.s5].forEach(function(c, i) { baris[c] = skor[i]; });
      baris[l.maklumbalas] = teks_(ulasan);
      baris[l.cadangan] = teks_(cadangan);
      baris[l.no] = no;
      const r = sh.getLastRow() + 1;
      sh.getRange(r, 1, 1, lebar).setValues([baris]);
      sh.getRange(r, l.masa + 1).setNumberFormat('dd/MM/yyyy HH:mm:ss');
      SpreadsheetApp.flush();
    } finally {
      lock.releaseLock();
    }
    cache.remove('saya_' + digestKey_(user.email));
    return { ok: true };
  } catch (err) {
    Logger.log('handleMaklumbalas_: ' + (err && err.message));
    return gagal_('RALAT', 'Ralat sistem. Sila cuba lagi.');
  }
}
