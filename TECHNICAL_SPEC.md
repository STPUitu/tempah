# 📐 Spesifikasi Teknikal & Struktur Data

Dokumen ini memperincikan logik fungsi pembinaan kod untuk rujukan penyelenggaraan sistem atau integrasi ejen pintar (AI/Claude).

---

## 🏗️ Seni Bina Sistem

```
stpuitu.github.io/tempah/   (GitHub Pages, PWA)
  index.html  - UI penuh: Senarai Produk, Semakan Status, Maklumbalas
  manifest.json - konfigurasi PWA (start_url: ./index.html)
  sw.js          - service worker (cache shell, navigasi network-first)
  icon-192.png / icon-512.png

script.google.com/.../exec  (Google Apps Script, API + redirect)
  Code.gs         - doPost(e), handleSemak_(params), semakTempahan_(ic, tel4),
                    resolveColIndex_(), formatTimestamp_(), debugHeaders()
  appsscript.json - manifest projek (timezone, webapp access)
```

`index.html` adalah **satu-satunya** sumber UI. Apps Script `/exec` **tidak lagi** menyajikan HTML penuh — ia hanya:
1. `POST /exec` → JSON API
2. Tanpa parameter → redirect ke GitHub Pages

### Konfigurasi (pemalar di atas `Code.gs`)

| Pemalar | Default | Fungsi |
| :--- | :---: | :--- |
| `CACHE_SECONDS` | `30` | Tempoh cache hasil semakan (saat). `0` = matikan cache. Naikkan untuk jimat kuota; kurangkan untuk status lebih real-time. |
| `AUTO_DETECT_COLS` | `false` | Auto-detect lajur Status/Slip ikut nama header. Kalau `false`, guna `statusCol`/`slipCol` tetap sahaja. |
| `IC_LENGTH` | `12` | Panjang IC sah (selepas buang aksara bukan nombor). |
| `MASK_PII` | `true` | Tapis separa emel/tel/alamat dalam respons API (lindungi PII daripada brute-force IC). `false` = papar penuh. |
| `PWA_URL` | `stpuitu.github.io/tempah/` | Sasaran redirect bila `/exec` dipanggil tanpa parameter. |

---

## 🔌 Komunikasi Frontend ↔ Backend

`cariTempahan()` menghantar `POST text/plain` ke `EXEC_URL` dengan badan JSON yang mengandungi `action: "semak"`, `ic` dan `tel4`. Apps Script menyemak panjang IC dan empat digit akhir telefon sebelum mencari rekod. API pulangkan JSON untuk hasil dan ralat. `ALLOW_LEGACY_GET` ialah pilihan sementara semasa rollout.

**Respons JSON — berjaya**:
```json
{
  "ok": true,
  "results": [
    {
      "timestamp": "24/04/2024 12:11",
      "email": "contoh@gmail.com",
      "nama": "NAMA PEMBELI",
      "tel": "0123456789",
      "alamat": "ALAMAT PENUH",
      "produk": "ANAK AYAM KAMPUNG",
      "kuantiti": 500,
      "nota": "AK004",
      "status": "Selesai",
      "slipUrl": "https://drive.google.com/file/d/.../view"
    }
  ]
}
```

**Respons JSON — ralat / IC tak sah** (IC bukan 12 digit, atau ralat pelayan):
```json
{ "ok": false, "error": "IC tidak sah", "results": [] }
```

> Frontend patut semak `data.ok` dahulu, dan hanya panggil `paparHasil(data.results)`
> bila `ok === true`. Bila `ok === false`, papar mesej ralat/tiada rekod.

---

## 📊 Konfigurasi `SPREADSHEETS` & Pemetaan Kolum

### `COL` — Lajur input borang (0-based, sama untuk semua 6 sheet)
```javascript
const COL = {
  TIMESTAMP : 0,  // Lajur A
  EMAIL     : 1,  // Lajur B
  NAMA      : 2,  // Lajur C
  IC        : 3,  // Lajur D
  TEL       : 4,  // Lajur E
  ALAMAT    : 5,  // Lajur F
  PRODUK    : 6,  // Lajur G
  KUANTITI  : 7,  // Lajur H
  NOTA      : 8,  // Lajur I
};
```

### `SPREADSHEETS` — `statusCol` / `slipCol` (1-based, berbeza per sheet)

`statusCol` dan `slipCol` merujuk lajur "STATUS TEMPAHAN" dan "Merged Doc URL - SLIP TEMPAHAN ..." pada setiap helaian — **nombor lajur sebenar (1-based: A=1, B=2, ...)**, ditukar ke 0-based (`-1`) di dalam `semakTempahan_()`.

> ℹ️ **Sejak penambahbaikan kestabilan:** bila `AUTO_DETECT_COLS = true`, indeks lajur
> Status/Slip ditentukan secara automatik ikut **nama header** (`resolveColIndex_`) —
> `statusCol`/`slipCol` di bawah kini bertindak sebagai **fallback** sahaja bila header
> padanan tak dijumpai. Ini melindungi sistem bila borang tambah lajur baru (offset
> berubah tanpa perlu edit kod). Jalankan `debugHeaders()` untuk sahkan padanan.

```javascript
const SPREADSHEETS = [
  { id: "131xIA9dGUmNc6CrWN-4R7N6t4f-bZQ9jSwx0pdzjMHg", statusCol: 13, slipCol: 15 }, // TELUR_BERNAS_AK       -> Status=M(13), Slip URL=O(15)
  { id: "1kl6M-eDIJ7lHvX84sijOYdgJKbk4OLhW4Sk5eseLoz0", statusCol: 13, slipCol: 15 }, // ANAK_AYAM_AK          -> Status=M(13), Slip URL=O(15)
  { id: "1v6nnt-6wFp4ha_QfjORBQ5Gh6gOg0p0VxKc-FSbG5qI", statusCol: 12, slipCol: 14 }, // TELUR_PUYUH_PEDAGING  -> Status=L(12), Slip URL=N(14)
  { id: "1HbXJUqBOyu-dUixgaPNlFfZhPqLibq_AeVju2JfbYfU", statusCol: 12, slipCol: 14 }, // ANAK_PUYUH_PEDAGING   -> Status=L(12), Slip URL=N(14)
  { id: "1mmB7bVyPvAE4SPSoQp5EiSQUGxa9XgbMg63U90lexHA", statusCol: 12, slipCol: 14 }, // TELUR_PUYUH_PENELUR   -> Status=L(12), Slip URL=N(14)
  { id: "1eiHYWxtkdOrf9FU_vvutbESskAY9klFtWtKpsFYbM_s", statusCol: 12, slipCol: 15 }, // ANAK_PUYUH_PENELUR    -> Status=L(12), Slip URL=O(15)
];
```

> ⚠️ Setiap sheet boleh mempunyai lajur tambahan (cth lajur "SERTAKAN BUKTI PEMBAYARAN" atau "STATUS" berasingan) yang menyebabkan offset berbeza antara produk — **jangan andaikan semua sheet ada struktur sama**. Sahkan header sebenar sebelum mengubah `statusCol`/`slipCol`.

---

## 🔍 `semakTempahan_(ic, tel4)` — Logik Carian

1. Buang aksara bukan nombor dari IC (`ic.replace(/\D/g, '')`).
2. **Guard IC:** jika bukan tepat `IC_LENGTH` (12) digit, terus pulangkan `[]` —
   elak IC kosong/separa padan baris IC kosong (lapisan pertahanan kedua selepas
   validasi di `handleSemak_`).
3. **Cache:** jika `CACHE_SECONDS > 0`, semak `CacheService` (kunci `ic_<12digit>`).
   Kalau ada, pulangkan terus tanpa baca sheet.
4. Untuk setiap entri dalam `SPREADSHEETS`:
   - Buka spreadsheet (`SpreadsheetApp.openById`), ambil sheet pertama (`getSheets()[0]`).
   - Baca semua data (`getDataRange().getValues()`); langkau jika hanya ada header/kosong.
   - Tentukan `statusIdx`/`slipIdx` guna `resolveColIndex_(headers, ...)` — auto-detect
     ikut header, fallback ke `statusCol`/`slipCol`.
   - Padankan lajur IC (`COL.IC`) dengan IC input.
   - Jika padan, push objek hasil ke `results`. `timestamp` diformat melalui
     `formatTimestamp_()` yang dibalut `try/catch` — satu tarikh rosak **tidak lagi**
     membuang keseluruhan hasil sheet (sebelum ni `catch` per-sheet buang semua).
   - Ralat akses sheet (cth permission) di-`catch` dan log — sheet dilangkau, tidak
     menggagalkan carian penuh.
5. Simpan `results` ke cache (jika diaktifkan), kemudian pulangkan (array, boleh kosong).

### Helper berkaitan

- **`resolveColIndex_(headers, candidates, fallbackCol)`** — cari indeks lajur (0-based)
  ikut senarai substring header (contoh `['STATUS TEMPAHAN']`, `['SLIP TEMPAHAN', 'MERGED DOC']`)
  mengikut keutamaan. Padanan case-insensitive. Kembali `fallbackCol - 1` jika tak jumpa
  (atau `AUTO_DETECT_COLS = false`), atau `-1` jika langsung tiada.
- **`formatTimestamp_(val)`** — format tarikh `dd/MM/yyyy HH:mm` ikut zon skrip; kalau
  nilai tak boleh di-parse, pulangkan nilai mentah sebagai string (tak throw).
- **`maskEmail_(val)`** — tunjuk 2 aksara pertama + domain penuh (`ah••••@gmail.com`).
- **`maskTel_(val)`** — tunjuk 3 digit pertama + 2 digit akhir (`012••••89`).
- **`maskAlamat_(val)`** — tunjuk ~10 aksara pertama sahaja (`No 12, Jal…`).

Dengan `MASK_PII = true`, respons menutup nama, e-mel, telefon, alamat dan nota. Jenis produk dan pautan slip dikekalkan untuk paparan tempahan.

---

## 📱 PWA — `manifest.json` & `sw.js`

### `index.html` — Timeline Status (frontend)
Fungsi `statusTimeline(status)` di dalam `index.html` membina stepper visual pada
setiap kad hasil semakan: **Diterima → Diproses → Siap → Selesai**. Peringkat yang
telah lepas bertanda ✓ (hijau), peringkat semasa ditonjolkan. Status mengandungi
"batal" → papar notis "Tempahan Dibatalkan" (bukan stepper); status tak dikenali →
timeline tidak dipapar. Padanan peringkat ikut teks status (`baru`/`proses`/`dalam`/
`siap`/`selesai`) — sepadan dengan `statusClass()` sedia ada. Ini **frontend sahaja**;
tiada perubahan backend diperlukan.

### `manifest.json`
- `start_url: "./index.html"` — **wajib huruf kecil**, padan dengan fail root GitHub Pages.
- `display: "standalone"` — buka tanpa UI pelayar bila dipasang.
- `icons` — `icon-192.png` (192×192) dan `icon-512.png` (512×512), `purpose: "any maskable"`.

### Popup dan keadaan loading

- `index.html` menggunakan elemen `dialog` untuk pengesahan produk, arahan log masuk, validasi semakan dan butiran tempahan. `showModal()` mengekalkan fokus dalam dialog dan menyokong Escape. Dialog validasi memulangkan fokus ke medan yang berkaitan.
- `cariTempahan()` menolak klik berulang ketika permintaan masih berjalan, memaparkan loader tiga blok Clay, dan menggantikannya dengan hasil atau mesej ralat. Permintaan tamat masa selepas 30 saat.
- CSS mengawal animasi masuk dan loader. `prefers-reduced-motion: reduce` menyahaktifkan kedua-dua animasi.

### `sw.js` — Strategi Cache

- `stpu-cache-v15` menyimpan shell statik dalam skop `/tempah/`. Semua fail shell mencuba rangkaian dahulu supaya `index.html` dan `app.js` sentiasa sepadan; cache digunakan ketika luar talian sahaja.
- Permintaan POST semakan ke Apps Script melalui rangkaian. Semasa aktivasi, worker membersihkan versi cache lama berawalan `stpu-cache-`.
- Naikkan versi `CACHE_NAME` apabila shell yang dicache berubah.

---

## 🔧 `clasp` — Sync Repo ↔ Apps Script

| Fail | Konfigurasi |
| :--- | :--- |
| `.clasp.json` | `scriptId` projek Apps Script S.T.P.U, `rootDir: "."` |
| `.claspignore` | `**/**` (ignore semua) kecuali `!Code.gs` dan `!appsscript.json` |

```bash
clasp push --force   # hantar Code.gs + appsscript.json ke Apps Script Editor
```
Selepas `clasp push`, kod di Apps Script Editor terkini — tetapi **deployment `/exec` tidak auto-update**. Perlu **Deploy → Manage deployments → Edit → New version → Deploy** secara manual untuk kod baru berkuat kuasa di `/exec`.

---

## 🩺 Diagnostik — `debugHeaders()`

Fungsi bantuan untuk penyelenggaraan. Jalankan **manual** dari editor Apps Script
(pilih `debugHeaders` → **Run** → lihat **Executions / Logs**). Ia log:

- Nama setiap spreadsheet + senarai header (dengan indeks 0-based).
- `statusIdx` / `slipIdx` yang di-*resolve* (auto-detect atau fallback).

Guna ini untuk **sahkan pemetaan lajur** setiap kali borang berubah, atau bila
memutuskan sama ada nak kekalkan `AUTO_DETECT_COLS = true`. Jika mana-mana sheet
ada header ambiguous (cth dua lajur mengandungi "STATUS"), semak output — jika
auto-detect tersalah pilih, set `AUTO_DETECT_COLS = false` dan bergantung pada
`statusCol`/`slipCol` yang disahkan manual.

---

## ⚠️ Isu Diketahui

- Sesetengah rekod tempahan lama (sebelum sistem "diproperkan") mempunyai ralat trigger emel `Invalid email: <<Email Address>>` pada skrip merge-dokumen berasingan (bukan sebahagian repo ini). Slip PDF tetap berjaya dijana (`slipUrl` terisi); hanya notifikasi emel automatik yang gagal untuk rekod tersebut. Tempahan baru (selepas sistem terkini) tidak terjejas.
---

## 📝 API borang tempahan (`doPost`)

| Tindakan | Input | Respons berjaya |
| :--- | :--- | :--- |
| `profil` | `credential` | `{ ok, profil: { nama, ic (ditutup), tel, alamat, email } }` |
| `tempah` | `credential`, `produk`, `jumlah` (nombor), `akuan: true`, `reqId` (UUID) | `{ ok, noTempahan, produk, jumlah, unit, telegram, emel }` |

Kegagalan memulangkan `{ ok: false, kod, mesej }`. Kod: `LOGIN`, `DAFTAR`, `PRODUK`, `JUMLAH`, `AKUAN`, `HAD`, `SIBUK`, `RALAT`.

`PRODUK` dalam `Code.gs` menyimpan ID sheet, `gid`, nama produk, minimum dan kumpulan Telegram. Harga rujukan dan minimum untuk paparan berada dalam `PRODUK` di `app.js`. Kemas kini kedua-duanya jika minimum berubah.

---

## 📝 API (keadaan 26 Disember 2026, GAS v42)

Semua permintaan: `POST` ke `/exec`, badan JSON sebagai `text/plain`, maksimum 6,000 aksara.

| `action` | Pengesahan | Respons berjaya | Kod ralat utama |
|---|---|---|---|
| `tempahanSaya` | token Google (`credential`) | `{ ok, lengkap, tempahan:[{ noTempahan, tarikh, produk, jumlah, status, slipUrl, mb, mbJenis }] }` | `LOGIN`, `HAD`, `DAFTAR`, `RALAT` |
| `maklumbalas` | token Google | `{ ok:true }` | `LOGIN`, `HAD`, `DAFTAR`, `SKOR`, `MAKLUMBALAS`, `CADANGAN`, `TIADA`, `BELUM`, `DIHANTAR`, `SIBUK`, `RALAT` |
| `profil`, `tempah` | token Google | (tidak berubah) | — |
| `tempahAdmin` | HMAC `sig` atas `ts + '.' + data` (kunci `ADMIN_HMAC`), `ts` ±2 minit, e-mel admin dalam `ADMIN_STPU` | `{ ok, noTempahan, produk, jumlah, unit, telegram, emel, slipUrl }` | `AUTH`, `PRODUK`, `JUMLAH`, `SUMBER`, `NAMA`, `IC`, `TEL`, `ALAMAT`, `EMEL`, `HAD` |
| `semak` | — | **Ditutup** — `{ ok:false, error:"Carian IC telah ditutup…" }` | — |

**`maklumbalas` — badan:** `{ credential, noTempahan, skor:[5 nombor 1–5], maklumbalas, cadangan }`. Server mencari tempahan itu dalam 6 sheet (mesti milik e-mel token dan berstatus `Selesai`), kemudian menulis di bawah kunci skrip (`LockService`).

**Pemetaan maklum balas (`MB_PETA`):**

| Sheet tempahan | Tab maklum balas (gid) | "Maklumat Tempahan" |
|---|---|---|
| Anak Ayam Kampung | D.O.C Ayam Kampung (374231095) | `D.O.C Ayam Kampung` |
| Anak Puyuh Pedaging / Penelur | D.O.Q Puyuh (901732472) | `D.O.Q Puyuh Pedaging (IKTA)` / `D.O.Q Puyuh Penelur` |
| Telur Bernas Ayam Kampung / Puyuh Pedaging / Puyuh Penelur | Telur Bernas (1367062394) | `TELUR BERNAS AYAM KAMPUNG` / `… PUYUH PEDAGING IKTA` / `… PUYUH PENELUR` |

Lajur dicari ikut awalan tajuk: `TIMESTAMP`, `EMAIL`, `NAMA PENUH`, `MAKLUMAT TEMPAHAN`, `SISTEM TEMPAHAN`, `SISTEM SEMAKAN`, `SAYA BERPUAS HATI`, `SAYA AKAN TERUS`, `SAYA AKAN MENGESYORKAN`, `MAKLUMBALAS`, `CADANGAN`, `NO TEMPAHAN`. Jika tajuk tidak dijumpai, hantaran ditolak (`RALAT`) dan tiada data ditulis.

**Rekod admin (`tempahAdmin`):** menggunakan `simpanTempahan_` dan `siapkanSlip_` yang sama dengan tempahan online. `opts.nota` ditulis ke lajur `NOTA ADMIN`. Jika tiada e-mel pembeli, slip tetap dijana dan status slip menjadi `BORANG STPU: slip siap, tiada e-mel pembeli (direkod admin)` (tidak dicuba semula).

**Script Properties:** `SLIP_FOLDER_ID`, `ADMIN_HMAC` (64 aksara hex, sama nilai dengan `TEMPAHAN_HMAC` di GAS Admin), `semak_*` (checkpoint lama).
