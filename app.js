'use strict';
// Elak halaman ini dibenamkan dalam laman lain (clickjacking).
if (window.top !== window.self) { document.documentElement.hidden = true; throw new Error('Paparan berbingkai tidak dibenarkan.'); }
const PAGES = ['utama','semakan','maklumbalas'];
function showPage(name) {
  PAGES.forEach(function(p) {
    document.getElementById('page' + p.charAt(0).toUpperCase() + p.slice(1)).classList.remove('active');
  });
  document.getElementById('page' + name.charAt(0).toUpperCase() + name.slice(1)).classList.add('active');

  const btns = document.querySelectorAll('.nav-bar .btn-nav');
  btns[0].classList.toggle('active', name === 'utama');
  btns[0].classList.toggle('btn-nav-outline', name !== 'utama');
  btns[1].classList.toggle('active', name === 'semakan');
  btns[1].classList.toggle('btn-nav-outline', name !== 'semakan' && name !== 'maklumbalas');
  btns[2].classList.toggle('active', name === 'maklumbalas');

  if (name === 'semakan') {
    document.getElementById('semakResult').innerHTML = '';
    document.getElementById('inputIC').value = '';
    document.getElementById('inputTel4').value = '';

  }

  if (name === 'utama') {
    // Scroll terus ke Senarai Produk (bukan ke paling atas) supaya
    // pengguna nampak senarai produk untuk teruskan tempahan.
    const target = document.querySelector('#pageUtama .karusel');
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      window.scrollTo(0, 0);
    }
  } else {
    window.scrollTo(0, 0);
  }
}

// ============================================================
// BORANG TEMPAHAN (menggantikan 6 Google Form)
// Semakan sebenar dibuat di server; semakan di sini untuk keselesaan sahaja.
// ============================================================
const GOOGLE_CLIENT_ID = '33569332646-7iheshen1n91soshvl4ctahe7h6jo2na.apps.googleusercontent.com';
const PRODUK = {
  'anak-ayam-kampung':    { nama: 'ANAK AYAM KAMPUNG', harga: 1.50, min: 50, unit: 'ekor', jenis: 'anak-ayam', latar: '#fff0b8', tepi: '#d9b13a' },
  'telur-ayam-kampung':   { nama: 'TELUR BERNAS AYAM KAMPUNG', harga: 0.50, min: 200, unit: 'biji', jenis: 'telur-ayam', latar: '#ffd9bf', tepi: '#cf8f62' },
  'anak-puyuh-pedaging':  { nama: 'ANAK PUYUH PEDAGING (IKTA)', harga: 1.00, min: 100, unit: 'ekor', jenis: 'anak-puyuh', latar: '#d9f0c9', tepi: '#87b56c' },
  'telur-puyuh-pedaging': { nama: 'TELUR BERNAS PUYUH PEDAGING (IKTA)', harga: 0.40, min: 1000, unit: 'biji', jenis: 'telur-puyuh', latar: '#d5ecfa', tepi: '#7fb1cd' },
  'anak-puyuh-penelur':   { nama: 'ANAK PUYUH PENELUR', harga: 0.40, min: 100, unit: 'ekor', jenis: 'anak-puyuh', latar: '#ffe3e0', tepi: '#d39a93' },
  'telur-puyuh-penelur':  { nama: 'TELUR BERNAS PUYUH PENELUR', harga: 0.30, min: 1000, unit: 'biji', jenis: 'telur-puyuh', latar: '#e6f3df', tepi: '#93b585' }
};
const $ = function(id) { return document.getElementById(id); };
const borang = $('borangDialog');
let pilihan = '', reqId = '', menghantar = false, giliran = 0;

function simpanan(kunci, nilai) {
  try {
    if (nilai === undefined) return sessionStorage.getItem(kunci) || '';
    if (nilai) sessionStorage.setItem(kunci, nilai); else sessionStorage.removeItem(kunci);
  } catch (e) { /* storan disekat */ }
  return '';
}
function tokenMasihSah(t) {
  try {
    const p = JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return p.exp * 1000 > Date.now() + 60000;
  } catch (e) { return false; }
}
function emelToken(t) {
  try { return JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).email || 'Akaun ini'; } catch (e) { return 'Akaun ini'; }
}
function kelayakan() {
  const t = simpanan('stpu_gcred');
  if (t && tokenMasihSah(t)) return t;
  simpanan('stpu_gcred', '');
  return '';
}
function langkah(nama) {
  borang.querySelectorAll('[data-langkah]').forEach(function(el) { el.hidden = el.dataset.langkah !== nama; });
  $('borangTajuk').textContent = nama === 'siap' ? 'Tempahan Berjaya' : nama === 'daftar' ? 'Daftar STPU Dahulu' : 'Buat Tempahan';
  if (nama === 'login') paparGoogle();
  if (nama !== 'borang' && borang.open) $('borangTajuk').focus();
}
function tunggu(teks) { $('tungguTeks').textContent = teks; langkah('tunggu'); }
function ralatBorang(teks) { $('borangRalat').textContent = teks || ''; $('borangRalat').hidden = !teks; }

let gSedia = false;
function paparGoogle(kali) {
  if (!(window.google && google.accounts && google.accounts.id)) {
    if ((kali || 0) > 80) { $('gBtn').textContent = 'Google Sign-In tidak dapat dimuatkan. Muat semula halaman ini.'; return; }
    setTimeout(function() { paparGoogle((kali || 0) + 1); }, 100);
    return;
  }
  if (!gSedia) {
    google.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: function(res) { simpanan('stpu_gcred', res.credential); if (borang.open) semakAkaun(); } });
    gSedia = true;
  }
  $('gBtn').replaceChildren();
  google.accounts.id.renderButton($('gBtn'), { theme: 'outline', size: 'large', text: 'continue_with', locale: 'ms', width: 280 });
}

function panggilApi(badan, had) {
  const kawal = new AbortController();
  const masa = setTimeout(function() { kawal.abort(); }, had);
  return fetch(EXEC_URL, {
    method: 'POST', signal: kawal.signal,
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(badan)
  }).then(function(res) { return res.json(); }).finally(function() { clearTimeout(masa); });
}

function idBaharu() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = Array.from(crypto.getRandomValues(new Uint8Array(16)), function(x) { return x.toString(16).padStart(2, '0'); }).join('');
  return b.slice(0, 8) + '-' + b.slice(8, 12) + '-' + b.slice(12, 16) + '-' + b.slice(16, 20) + '-' + b.slice(20);
}

function bukaTempahan(kunci) {
  if (!Object.prototype.hasOwnProperty.call(PRODUK, kunci) || borang.open) return;
  const p = PRODUK[kunci];
  pilihan = kunci;
  reqId = idBaharu();
  simpanan('stpu_produk', kunci); // supaya kembali ke produk sama selepas mendaftar
  $('borangProduk').textContent = p.nama;
  $('borangObjek').innerHTML = lukisObjek(p.jenis);
  $('unitJumlah').textContent = p.unit;
  $('bantuJumlah').textContent = 'Minimum ' + p.min.toLocaleString('en-MY') + ' ' + p.unit;
  $('inJumlah').value = '';
  $('inJumlah').removeAttribute('aria-invalid');
  $('inAkuan').checked = false;
  $('anggaran').textContent = '';
  ralatBorang('');
  borang.showModal();
  if (kelayakan()) semakAkaun(); else langkah('login');
}

function semakAkaun() {
  const nombor = ++giliran;
  tunggu('Menyemak akaun STPU…');
  panggilApi({ action: 'profil', credential: kelayakan() }, 40000).then(function(r) {
    if (nombor !== giliran || !borang.open) return;
    if (r && r.ok) {
      $('pNama').textContent = r.profil.nama;
      $('pIC').textContent = r.profil.ic;
      $('pTel').textContent = r.profil.tel;
      $('pEmel').textContent = r.profil.email;
      $('pAlamat').textContent = r.profil.alamat;
      langkah('borang');
      $('inJumlah').focus();
      return;
    }
    if (r && r.kod === 'DAFTAR') { $('daftarEmel').textContent = emelToken(kelayakan()); langkah('daftar'); return; }
    if (r && r.kod === 'LOGIN') { simpanan('stpu_gcred', ''); langkah('login'); return; }
    gagalSemak((r && r.mesej) || 'Ralat sistem. Sila cuba lagi.');
  }).catch(function() { if (nombor === giliran && borang.open) gagalSemak('Talian terputus. Sila cuba lagi.'); });
}
function gagalSemak(mesej) {
  borang.close();
  $('lookupWarningTitle').textContent = 'Akaun Tidak Dapat Disemak';
  showLookupWarning('', mesej);
}

function jumlahDiisi() { return Number($('inJumlah').value.replace(/\D/g, '')); }
$('inJumlah').addEventListener('input', function() {
  const p = PRODUK[pilihan];
  this.value = this.value.replace(/\D/g, '');
  this.removeAttribute('aria-invalid');
  ralatBorang('');
  const n = jumlahDiisi();
  $('anggaran').textContent = n ? 'Anggaran RM' + (n * p.harga).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '';
});

$('borangTempahan').addEventListener('submit', function(event) {
  event.preventDefault();
  if (menghantar) return;
  const p = PRODUK[pilihan], n = jumlahDiisi();
  if (!n || n < p.min) {
    $('inJumlah').setAttribute('aria-invalid', 'true');
    ralatBorang('Tempahan minimum ialah ' + p.min.toLocaleString('en-MY') + ' ' + p.unit + '.');
    $('inJumlah').focus();
    return;
  }
  if (!$('inAkuan').checked) { ralatBorang('Sila tandakan pengakuan tiada bayaran.'); $('inAkuan').focus(); return; }
  const t = kelayakan();
  if (!t) { langkah('login'); return; }
  menghantar = true;
  tunggu('Menyimpan tempahan dan menyediakan slip. Jangan tutup halaman ini…');
  panggilApi({ action: 'tempah', credential: t, produk: pilihan, jumlah: n, akuan: true, reqId: reqId }, 120000).then(function(r) {
    if (r && r.ok) {
      simpanan('stpu_produk', '');
      $('siapNo').textContent = 'ITU/' + r.noTempahan;
      $('siapJumlah').textContent = r.produk + ' · ' + Number(r.jumlah).toLocaleString('en-MY') + ' ' + r.unit;
      $('siapEmel').textContent = r.emel ? 'Slip tempahan telah dihantar ke e-mel anda.' : 'Slip tempahan akan dihantar ke e-mel anda sebentar lagi.';
      $('siapTelegram').href = safeUrl(r.telegram);
      langkah('siap');
      return;
    }
    if (r && r.kod === 'LOGIN') { simpanan('stpu_gcred', ''); langkah('login'); return; }
    if (r && r.kod === 'DAFTAR') { $('daftarEmel').textContent = emelToken(t); langkah('daftar'); return; }
    langkah('borang');
    ralatBorang((r && r.mesej) || 'Ralat sistem. Sila cuba lagi.');
  }).catch(function() {
    langkah('borang');
    // reqId kekal sama, jadi cubaan semula tidak menghasilkan tempahan kedua.
    ralatBorang('Talian terputus. Tekan Hantar Tempahan sekali lagi; tempahan anda tidak akan direkod dua kali.');
  }).finally(function() { menghantar = false; });
});

function tukarAkaun() {
  simpanan('stpu_gcred', '');
  if (window.google && google.accounts && google.accounts.id) google.accounts.id.disableAutoSelect();
  langkah('login');
}
$('btnTukarAkaun').addEventListener('click', tukarAkaun);
$('btnAkaunLain').addEventListener('click', tukarAkaun);
borang.querySelectorAll('[data-tutup]').forEach(function(b) { b.addEventListener('click', function() { if (menghantar) return; simpanan('stpu_produk', ''); borang.close(); }); });
borang.addEventListener('cancel', function(event) { if (menghantar) event.preventDefault(); });
borang.addEventListener('close', function() { giliran++; });
function ubahJumlah(arah) {
  const p = PRODUK[pilihan], n = jumlahDiisi();
  $('inJumlah').value = String(Math.min(100000, Math.max(p.min, n ? n + arah * p.min : p.min)));
  $('inJumlah').dispatchEvent(new Event('input'));
}
$('btnKurang').addEventListener('click', function() { ubahJumlah(-1); });
$('btnTambah').addEventListener('click', function() { ubahJumlah(1); });

// ============================================================
// KARUSEL 3D: leret, butang, kekunci anak panah atau tekan kad tepi
// ============================================================
let bilObjek = 0;
// Lukisan SVG tetap; tiada data pengguna dimasukkan ke sini.
function lukisObjek(jenis) {
  const id = 'o' + (++bilObjek), puyuh = jenis.endsWith('puyuh'), anak = jenis.startsWith('anak');
  const kulit = puyuh ? ['#fff8e6', '#e9dcb8', '#a28f62'] : ['#ffe9d2', '#e8b184', '#a9683c'];
  const bulu = puyuh ? ['#e8b67c', '#b97c42', '#75451f'] : ['#fff3a6', '#ffd02e', '#e39a0a'];
  const warna = function(n, w) { return '<radialGradient id="' + id + n + '" cx="36%" cy="26%" r="82%"><stop offset="0" stop-color="' + w[0] + '"/><stop offset=".52" stop-color="' + w[1] + '"/><stop offset="1" stop-color="' + w[2] + '"/></radialGradient>'; };
  const bintik = function(senarai) { return !puyuh ? '' : '<g fill="#4a3320" opacity=".82">' + senarai.map(function(b) { return '<ellipse cx="' + b[0] + '" cy="' + b[1] + '" rx="' + b[2] + '" ry="' + b[3] + '"/>'; }).join('') + '</g>'; };
  let isi;
  if (anak) {
    isi = '<path d="M54 16C48 4 60 0 60 12C64 0 74 6 66 17Z" fill="' + bulu[2] + '"/>' +
      '<ellipse cx="17" cy="84" rx="12" ry="20" fill="' + bulu[2] + '" transform="rotate(24 17 84)"/><ellipse cx="103" cy="84" rx="12" ry="20" fill="' + bulu[2] + '" transform="rotate(-24 103 84)"/>' +
      '<circle cx="60" cy="62" r="48" fill="url(#' + id + 'b)"/>' +
      (puyuh ? '<g fill="none" stroke="#4a2c14" stroke-width="7" stroke-linecap="round" opacity=".8"><path d="M60 17V36M41 21C36 28 34 34 33 41M79 21C84 28 86 34 87 41"/></g>' : '') +
      '<g fill="#20160c"><circle cx="42" cy="58" r="6.5"/><circle cx="78" cy="58" r="6.5"/></g><g fill="#fff"><circle cx="44" cy="55.500" r="2.300"/><circle cx="80" cy="55.500" r="2.300"/></g>' +
      '<path d="M49 69L60 62L71 69L60 80Z" fill="#f0781e"/><path d="M49 69L71 69L60 80Z" fill="#c9560c"/>' +
      '<path d="M9 88L25 102L42 87L60 104L78 87L95 102L111 88C115 122 90 146 60 146C30 146 5 122 9 88Z" fill="url(#' + id + 'k)"/>' +
      bintik([[30, 116, 7, 5], [60, 122, 8, 6], [90, 114, 6, 7], [46, 134, 3, 3], [76, 134, 3, 3]]);
  } else {
    isi = '<path d="M60 6C88 6 110 56 110 92C110 125 88 145 60 145C32 145 10 125 10 92C10 56 32 6 60 6Z" fill="url(#' + id + 'k)"/>' +
      bintik([[58, 24, 6, 4], [72, 38, 5, 7], [86, 66, 8, 6], [56, 74, 9, 6], [28, 82, 6, 8], [92, 98, 6, 8], [68, 108, 10, 7], [38, 116, 8, 6], [58, 54, 2.5, 2.5], [76, 86, 3, 3], [46, 96, 3, 3], [56, 130, 3, 3], [84, 122, 3, 3]]) +
      '<ellipse cx="40" cy="42" rx="10" ry="17" fill="#fff" opacity=".5" transform="rotate(24 40 42)"/>';
  }
  return '<svg viewBox="0 0 120 150" aria-hidden="true"><defs>' + warna('k', kulit) + warna('b', bulu) + '</defs>' + isi + '</svg>';
}

const pentas = $('pentas'), gelang = $('gelang'), KUNCI = Object.keys(PRODUK);
let putaran = 0; // bilangan langkah 60 darjah; boleh negatif supaya pusingan sentiasa ikut arah leretan
function depan() { return ((Math.round(putaran) % 6) + 6) % 6; }
function letakGelang(p) { gelang.style.setProperty('--sudut', (-60 * p) + 'deg'); }
function pusingKe(p) {
  putaran = Math.round(p);
  letakGelang(putaran);
  const d = depan();
  gelang.querySelectorAll('.kad').forEach(function(kad, i) { kad.tabIndex = i === d ? 0 : -1; kad.setAttribute('aria-hidden', i === d ? 'false' : 'true'); });
  $('karuselInfo').textContent = PRODUK[KUNCI[d]].nama;
}
KUNCI.forEach(function(kunci, i) {
  const p = PRODUK[kunci], kad = document.createElement('button');
  kad.type = 'button'; kad.className = 'kad'; kad.dataset.produk = kunci;
  kad.style.setProperty('--i', i); kad.style.setProperty('--latar', p.latar); kad.style.setProperty('--tepi', p.tepi);
  kad.innerHTML = '<span class="objek">' + lukisObjek(p.jenis) + '</span><span class="bayang"></span><strong></strong><span class="min"></span><span class="harga"></span>';
  kad.querySelector('strong').textContent = p.nama;
  kad.querySelector('.min').textContent = 'Minimum ' + p.min.toLocaleString('en-MY') + ' ' + p.unit;
  kad.querySelector('.harga').textContent = 'RM' + p.harga.toFixed(2) + ' / ' + p.unit;
  gelang.appendChild(kad);
});
pusingKe(Math.max(0, KUNCI.indexOf(simpanan('stpu_produk'))));

let sentuh = null, baruLeret = 0;
pentas.addEventListener('pointerdown', function(e) {
  if (!e.isPrimary || e.button > 0) return;
  sentuh = { id: e.pointerId, x: e.clientX, masa: e.timeStamp, beza: 0 };
});
window.addEventListener('pointermove', function(e) {
  if (!sentuh || e.pointerId !== sentuh.id) return;
  sentuh.beza = e.clientX - sentuh.x;
  if (!pentas.classList.contains('seret')) {
    if (Math.abs(sentuh.beza) < 8) return;
    pentas.classList.add('seret');
  }
  letakGelang(putaran - sentuh.beza / 230);
});
function lepas(e) {
  if (!sentuh || e.pointerId !== sentuh.id) return;
  const s = sentuh; sentuh = null;
  if (!pentas.classList.contains('seret')) return;
  pentas.classList.remove('seret');
  baruLeret = Date.now();
  const laju = s.beza / Math.max(1, e.timeStamp - s.masa);
  let langkahKad = Math.round(-s.beza / 230);
  // Leretan pendek tetapi pantas tetap memusing satu kad.
  if (!langkahKad && e.type === 'pointerup' && (Math.abs(laju) > 0.3 || Math.abs(s.beza) > 50)) langkahKad = s.beza < 0 ? 1 : -1;
  pusingKe(putaran + langkahKad);
}
window.addEventListener('pointerup', lepas);
window.addEventListener('pointercancel', lepas);
gelang.addEventListener('click', function(e) {
  const kad = e.target.closest('.kad');
  if (!kad || Date.now() - baruLeret < 350) return; // klik selepas leretan bukan pilihan
  let beza = (KUNCI.indexOf(kad.dataset.produk) - depan() + 6) % 6;
  if (beza > 3) beza -= 6;
  if (beza) pusingKe(putaran + beza); else bukaTempahan(kad.dataset.produk);
});
$('btnKiri').addEventListener('click', function() { pusingKe(putaran - 1); });
$('btnKanan').addEventListener('click', function() { pusingKe(putaran + 1); });
$('btnTempah').addEventListener('click', function() { bukaTempahan(KUNCI[depan()]); });
document.querySelector('.karusel').addEventListener('keydown', function(e) {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  e.preventDefault();
  pusingKe(putaran + (e.key === 'ArrowRight' ? 1 : -1));
  if (document.activeElement.classList.contains('kad')) gelang.children[depan()].focus({ preventScroll: true });
});

document.querySelectorAll('[data-page]').forEach(function(b) { b.addEventListener('click', function() { showPage(b.dataset.page); }); });

document.querySelectorAll('.clay-dialog').forEach(function(dialog) {
  dialog.addEventListener('click', function(event) {
    if (event.target === dialog && !menghantar && dialog !== borang) dialog.close();
  });
});
const lookupWarning = document.getElementById('lookupWarning');
lookupWarning.addEventListener('close', function() {
  const medan = document.getElementById(lookupWarning.dataset.field);
  if (medan) medan.focus();
  $('lookupWarningTitle').textContent = 'Maklumat Belum Lengkap';
});
function showLookupWarning(field, message) {
  lookupWarning.dataset.field = field;
  document.getElementById('lookupWarningText').textContent = message;
  lookupWarning.showModal();
}

function formatIC(input) {
  let val = input.value.replace(/\D/g, '');
  if (val.length > 6) val = val.slice(0,6) + '-' + val.slice(6);
  if (val.length > 9) val = val.slice(0,9) + '-' + val.slice(9);
  if (val.length > 14) val = val.slice(0,14);
  input.value = val;
}

// URL deployment Apps Script (Web App /exec) - digunakan sebagai API
// bila page ini dilayan dari luar Apps Script (cth GitHub Pages PWA),
// sebab 'google.script.run' hanya wujud bila dilayan terus oleh doGet().
const EXEC_URL = 'https://script.google.com/macros/s/AKfycbwM6Pt7SJR-_Y_m5vJtgZ_kgqoke5lCh5T4oByrE1lm8fR97pwH4EuRYoejEANd4VNF3g/exec';

function cariTempahan() {
  const ic = document.getElementById('inputIC').value.replace(/\D/g, '');
  const tel4 = document.getElementById('inputTel4').value.replace(/\D/g, '');
  const btn = document.getElementById('btnCari');
  if (btn.disabled) return;
  if (ic.length !== 12) { showLookupWarning('inputIC', 'Sila masukkan nombor IC yang lengkap.'); return; }
  if (tel4.length !== 4) { showLookupWarning('inputTel4', 'Sila masukkan 4 digit akhir no. telefon.'); return; }
  btn.disabled = true;
  btn.textContent = 'Mencari…';
  document.getElementById('semakResult').innerHTML =
    '<div class="loading-spinner" role="status"><span class="clay-loader" aria-hidden="true"><span></span><span></span><span></span></span><span>Sedang menyemak rekod tempahan…</span></div>';

  function onError(msg) {
    var teks = (typeof msg === 'string' && msg.indexOf('Terlalu banyak') === 0) ? msg : 'Ralat semasa mencari. Sila cuba lagi.';
    document.getElementById('semakResult').innerHTML =
      '<div class="result-empty" role="status"><div class="big">⚠️</div>' + esc(teks) + '</div>';
    btn.disabled = false;
    btn.innerHTML = '<i class="fas fa-search"></i> Cari';
  }

  const controller = new AbortController();
  const timeout = setTimeout(function() { controller.abort(); }, 30000);
  fetch(EXEC_URL, {
    signal: controller.signal,
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action: 'semak', ic: ic, tel4: tel4 })
  })
    .then(function(res) { return res.json(); })
    .then(function(data) {
      if (data && data.ok) paparHasil(data.results);
      else onError(data && data.error);
    })
    .catch(onError)
    .finally(function() { clearTimeout(timeout); });
}

// Escape data dari server sebelum masuk innerHTML (elak XSS).
function esc(v) {
  return String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
// Benarkan pautan https:// sahaja (elak javascript: dan sebagainya).
function safeUrl(u) {
  const t = String(u || '').trim();
  return /^https:\/\//i.test(t) ? t : '';
}

function statusClass(s) {
  if (!s) return 'status-lain';
  s = s.toLowerCase();
  if (s.includes('baru'))    return 'status-baru';
  if (s.includes('proses') || s.includes('dalam')) return 'status-proses';
  if (s.includes('siap'))    return 'status-siap';
  if (s.includes('selesai')) return 'status-selesai';
  if (s.includes('batal') || s.includes('ambil')) return 'status-batal';
  return 'status-lain';
}

// Bina timeline visual (stepper) ikut status.
// Peringkat: Diterima -> Diproses -> Siap -> Selesai.
// Batal -> papar notis; status tak dikenali -> tak papar timeline.
function statusTimeline(status) {
  const s = (status || '').toLowerCase();

  if (s.includes('batal')) {
    return '<div class="status-cancelled"><i class="fas fa-times-circle"></i> Tempahan Dibatalkan</div>';
  }

  if (s.includes('tidak ambil') || s.includes('tak ambil')) {
    return '<div class="status-cancelled"><i class="fas fa-times-circle"></i> Tempahan Tidak Diambil</div>';
  }

  const steps = ['Diterima', 'Diproses', 'Siap', 'Selesai'];
  let current = -1;
  if (s.includes('selesai'))                            current = 3;
  else if (s.includes('siap'))                          current = 2;
  else if (s.includes('proses') || s.includes('dalam')) current = 1;
  else if (s.includes('baru'))                          current = 0;

  if (current === -1) return ''; // status tak dikenali - jangan papar

  let html = '<div class="status-timeline">';
  steps.forEach(function(label, i) {
    let cls = '', inner;
    if (i < current) { cls = 'done'; inner = '<i class="fas fa-check"></i>'; }
    else if (i === current) { cls = 'current'; inner = '<i class="fas fa-circle" style="font-size:7px;"></i>'; }
    else { inner = (i + 1); }
    html += '<div class="st-step ' + cls + '"><div class="st-dot">' + inner + '</div><div class="st-label">' + label + '</div></div>';
  });
  html += '</div>';
  return html;
}

function paparHasil(results) {
  const btn = document.getElementById('btnCari');
  btn.disabled = false;
  btn.innerHTML = '<i class="fas fa-search"></i> Cari';
  const container = document.getElementById('semakResult');

  if (!results || results.length === 0) {
    container.innerHTML =
      '<div class="result-empty" role="status"><div class="big">📭</div><strong>Tiada rekod ditemui.</strong><br>Sila pastikan nombor IC dan 4 digit akhir telefon (seperti dalam borang tempahan) betul, atau hubungi Admin.</div>';
    return;
  }

  window.__stpuResults = results;
  let html = `<div style="font-size:12.5px;font-weight:600;color:var(--text-muted);margin-bottom:12px;"><span class="odo" data-odo="${results.length}"></span> rekod tempahan ditemui</div>`;

  results.forEach(function(r, idx) {
    const slipHref = safeUrl(r.slipUrl);
    const slipHtml = slipHref
      ? `<a class="btn-slip" href="${esc(slipHref)}" target="_blank" rel="noopener noreferrer"><i class="fas fa-file-alt"></i> Lihat Slip Tempahan</a>`
      : `<span class="btn-slip-na"><i class="fas fa-clock"></i> Slip belum tersedia</span>`;

    html += `
      <div class="result-card" data-idx="${idx}" style="--i:${idx}" tabindex="0" role="button" aria-label="Lihat butiran tempahan">
        <div class="result-card-header">
          <div>
            <div class="result-produk">${esc(r.produk) || '—'}</div>
            <div class="result-timestamp">${esc(r.timestamp)}</div>
          </div>
          <span class="status-badge ${statusClass(r.status)}">${esc(r.status) || 'Tiada Status'}</span>
          <button type="button" class="btn-detail"><i class="fas fa-expand"></i> Butiran</button>
        </div>
        ${statusTimeline(r.status)}
        <div class="result-body">
          <div class="result-field"><div class="rf-label">Nama</div><div class="rf-value">${esc(r.nama) || '—'}</div></div>
          <div class="result-field"><div class="rf-label">No. Telefon</div><div class="rf-value">${esc(r.tel) || '—'}</div></div>
          <div class="result-field"><div class="rf-label">Email</div><div class="rf-value">${esc(r.email) || '—'}</div></div>
          <div class="result-field"><div class="rf-label">Kuantiti</div><div class="rf-value">${esc(r.kuantiti) || '—'}</div></div>
          <div class="result-field full"><div class="rf-label">Alamat</div><div class="rf-value">${esc(r.alamat) || '—'}</div></div>
          ${r.nota ? `<div class="result-field full"><div class="rf-label">Nota</div><div class="rf-value">${esc(r.nota)}</div></div>` : ''}
        </div>
        <div class="result-footer">${slipHtml}</div>
      </div>`;
  });
  container.innerHTML = html;
  container.querySelectorAll('[data-odo]').forEach(function(el) { odometer(el, el.getAttribute('data-odo')); });
  container.querySelectorAll('.result-card').forEach(function(card) {
    const open = function(e) {
      if (e.target.closest('a')) return; // pautan slip kekal berfungsi
      bukaPopup(parseInt(card.getAttribute('data-idx'), 10));
    };
    card.addEventListener('click', open);
    card.addEventListener('keydown', function(e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(e); } });
  });
}

// Odometer: nombor berguling digit demi digit
function odometer(el, value) {
  const txt = String(value);
  el.textContent = '';
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const strips = [];
  txt.split('').forEach(function(ch) {
    if (!/\d/.test(ch)) { const sep = document.createElement('span'); sep.className = 'odo-sep'; sep.textContent = ch; el.appendChild(sep); return; }
    const col = document.createElement('span'); col.className = 'odo-col';
    const strip = document.createElement('span'); strip.className = 'odo-strip';
    for (let d = 0; d <= 9; d++) { const n = document.createElement('span'); n.textContent = d; strip.appendChild(n); }
    col.appendChild(strip); el.appendChild(col);
    strips.push({ strip: strip, digit: parseInt(ch, 10) });
  });
  el.setAttribute('aria-label', txt);
  const go = function() { strips.forEach(function(o, i) {
    o.strip.style.transitionDelay = (i * 120) + 'ms';
    o.strip.style.transform = 'translateY(' + (-o.digit * 1.15) + 'em)';
  }); };
  if (reduce) { strips.forEach(function(o) { o.strip.style.transition = 'none'; }); go(); }
  else { requestAnimationFrame(function() { requestAnimationFrame(go); }); }
}

// Popup 3D butiran tempahan
function bukaPopup(idx) {
  const r = (window.__stpuResults || [])[idx]; if (!r) return;
  const ov = document.getElementById('pop3d');
  const slipHref = safeUrl(r.slipUrl);
  const slip = slipHref
    ? '<a class="btn-slip" href="' + esc(slipHref) + '" target="_blank" rel="noopener noreferrer"><i class="fas fa-file-alt"></i> Lihat Slip Tempahan</a>'
    : '<span class="btn-slip-na"><i class="fas fa-clock"></i> Slip belum tersedia</span>';
  ov.innerHTML =
    '<div class="pop3d-card clay-panel">' +
      '<button type="button" class="pop3d-close" aria-label="Tutup" data-tutup-popup>✕</button>' +
      '<div class="pop3d-head"><div class="pt">' + (esc(r.produk) || '—') + '</div><div class="ps">' + esc(r.timestamp) + '</div></div>' +
      '<div class="pop3d-qty"><span class="big"><span class="odo" id="popOdo"></span></span><span class="lbl">Kuantiti</span></div>' +
      '<div style="padding:10px 22px 0;"><span class="status-badge ' + statusClass(r.status) + '">' + (esc(r.status) || 'Tiada Status') + '</span></div>' +
      statusTimeline(r.status) +
      '<div class="result-body">' +
        '<div class="result-field"><div class="rf-label">Nama</div><div class="rf-value">' + (esc(r.nama) || '—') + '</div></div>' +
        '<div class="result-field"><div class="rf-label">No. Telefon</div><div class="rf-value">' + (esc(r.tel) || '—') + '</div></div>' +
        '<div class="result-field full"><div class="rf-label">Email</div><div class="rf-value">' + (esc(r.email) || '—') + '</div></div>' +
        '<div class="result-field full"><div class="rf-label">Alamat</div><div class="rf-value">' + (esc(r.alamat) || '—') + '</div></div>' +
        (r.nota ? '<div class="result-field full"><div class="rf-label">Nota</div><div class="rf-value">' + esc(r.nota) + '</div></div>' : '') +
      '</div>' +
      '<div class="result-footer">' + slip + '</div>' +
    '</div>';
  ov.querySelector('[data-tutup-popup]').addEventListener('click', tutupPopup);
  ov.showModal();
  const qty = String(r.kuantiti == null ? '' : r.kuantiti).trim();
  const odoEl = document.getElementById('popOdo');
  if (/^\d+$/.test(qty)) odometer(odoEl, qty); else odoEl.textContent = qty || '—';
}
function tutupPopup() {
  document.getElementById('pop3d').close();
}
document.getElementById('pop3d').addEventListener('close', function(event) {
  event.currentTarget.replaceChildren();
});

$('inputIC').addEventListener('input', function() { formatIC(this); });
$('inputTel4').addEventListener('input', function() { this.value = this.value.replace(/\D/g, ''); });
[$('inputIC'), $('inputTel4')].forEach(function(el) { el.addEventListener('keydown', function(e) { if (e.key === 'Enter') cariTempahan(); }); });
$('btnCari').addEventListener('click', cariTempahan);

// Kembali dari halaman Daftar: buka semula borang produk yang dipilih.
if (kelayakan() && simpanan('stpu_produk')) bukaTempahan(simpanan('stpu_produk'));

// Daftar service worker untuk keupayaan PWA (install ke skrin utama, akses offline shell).
// Hanya jalan bila dilayan dari GitHub Pages (HTTPS) - di Apps Script (/exec)
// sw.js tidak wujud dalam sandbox HtmlService, jadi kita 'catch' senyap.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', function() {
    navigator.serviceWorker.register('sw.js').catch(function() {});
  });
}
