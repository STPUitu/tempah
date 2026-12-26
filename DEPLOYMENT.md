# 🚀 Panduan Pemasangan dan Penyebaran (Deployment)

Dokumen ini menerangkan cara menyebarkan Sistem Tempahan Produk Unggas (S.T.P.U), yang terdiri daripada **dua bahagian**:

1. **PWA / Antara muka utama** — dihoskan di **GitHub Pages** (`stpuitu.github.io/tempah`), fail `index.html` + `manifest.json` + `sw.js` + ikon.
2. **API Backend** — dihoskan di **Google Apps Script** (`/exec`), fail `Code.gs` + `appsscript.json`. Menerima permintaan semakan POST dan menyediakan pautan ke GitHub Pages.

---

## 📋 Keperluan Asas

1. Akaun Google (untuk Apps Script & Google Sheets).
2. Akaun GitHub dengan repo + GitHub Pages diaktifkan.
3. **6 fail Google Sheets** yang dijana daripada Borang Google (Google Forms) bagi setiap produk.
4. (Pilihan) [Node.js](https://nodejs.org/) + [clasp](https://github.com/google/clasp) untuk sync `Code.gs` terus dari repo ke Apps Script tanpa copy-paste manual.

---

## 🅰️ Bahagian A — PWA (GitHub Pages)

### Langkah 1: Aktifkan GitHub Pages
1. Di repo GitHub, pergi ke **Settings → Pages**.
2. Pilih branch `main` dan folder root (`/`) sebagai sumber.
3. URL akan tersedia di `https://<username>.github.io/<repo>/`.

### Langkah 2: Pastikan fail-fail berikut wujud di root repo
- `index.html` — **mesti huruf kecil**, ini default document yang GitHub Pages perlukan untuk root URL.
- `manifest.json` — `start_url` mesti menunjuk ke `./index.html`.
- `sw.js` — service worker; `ASSETS_TO_CACHE` mesti senaraikan `./index.html` (bukan `Index.html`).
- `icon-192.png`, `icon-512.png` — ikon PWA.

> ⚠️ **Amaran case-sensitivity**: GitHub Pages memerlukan `index.html` (huruf kecil tepat) untuk root URL. Jangan rename ke `Index.html` — ini akan menyebabkan ralat 404 selepas cache dikosongkan.

### Langkah 3: Sahkan `EXEC_URL` dalam `index.html`
Dalam fungsi `cariTempahan()` di `index.html`, pastikan pemboleh ubah `EXEC_URL` menunjuk ke URL deployment Apps Script `/exec` yang betul (lihat Bahagian B).

### Langkah 4: PWA Install
Selepas dilawat melalui HTTPS, pelawat boleh "Add to Home Screen" / "Install" dari menu pelayar (Chrome, Edge, Safari) untuk memasang S.T.P.U sebagai aplikasi.

---

## 🅱️ Bahagian B — API Backend (Google Apps Script)

### Langkah 1: Sediakan Google Sheets & Dapatkan ID
1. Buka setiap fail Google Sheets bagi produk unggas anda.
2. Ambil **ID Spreadsheet** daripada URL pelayar anda.
   * *Contoh URL:* `https://docs.google.com/spreadsheets/d/131xIA9dGUmNc6CrWN-4R7N6t4f-bZQ9jSwx0pdzjMHg/edit`
   * *ID Fail:* `131xIA9dGUmNc6CrWN-4R7N6t4f-bZQ9jSwx0pdzjMHg`
3. Pastikan struktur susunan kolum standard (0-based index) dalam borang anda adalah seperti berikut:
   * Kolum A: Timestamp (`0`)
   * Kolum B: Email (`1`)
   * Kolum C: Nama (`2`)
   * Kolum D: IC (`3`)
   * Kolum E: Tel (`4`)
   * Kolum F: Alamat (`5`)
   * Kolum G: Produk (`6`)
   * Kolum H: Kuantiti (`7`)
   * Kolum I: Nota (`8`)
4. Kemas kini senarai `SPREADSHEETS` dalam `Code.gs` dengan ID sebenar serta `statusCol`/`slipCol` (nombor lajur 1-based, cth Kolum M = 13) bagi setiap produk.
   * ℹ️ Dengan `AUTO_DETECT_COLS = true` (default), lajur Status/Slip **dikesan automatik ikut nama header** ("STATUS TEMPAHAN" / "SLIP TEMPAHAN" / "MERGED DOC"); `statusCol`/`slipCol` bertindak sebagai fallback sahaja. Jalankan `debugHeaders()` dari editor untuk sahkan pemetaan.

### Pemalar konfigurasi dalam `Code.gs`

Di bahagian atas `Code.gs` ada beberapa pemalar yang boleh ditala:

| Pemalar | Default | Fungsi |
| :--- | :---: | :--- |
| `CACHE_SECONDS` | `30` | Tempoh cache hasil semakan (saat). `0` = matikan. Naikkan untuk jimat kuota; kurangkan untuk status lebih real-time. |
| `AUTO_DETECT_COLS` | `true` | Auto-detect lajur Status/Slip ikut header. `false` = guna `statusCol`/`slipCol` tetap. |
| `IC_LENGTH` | `12` | Panjang IC sah untuk validasi server-side. |
| `MASK_PII` | `true` | Tapis separa emel/tel/alamat dalam respons API (lindungi PII). `false` = papar penuh. |
| `PWA_URL` | `stpuitu.github.io/tempah/` | Sasaran redirect bila `/exec` dipanggil tanpa parameter. |

### Langkah 2: Cipta / Kemaskini Projek Google Apps Script

**Cara A — Manual (copy-paste):**
1. Layari [Google Apps Script Dashboard](https://script.google.com/).
2. Klik **New Project**, namakan `S.T.P.U Backend`.
3. Padam kod sedia ada dalam `Code.gs`, gantikan dengan kandungan `Code.gs` daripada repo ini.
4. Tambah fail `appsscript.json` (Project Settings → tunjukkan fail manifest) dengan kandungan dari repo ini.

**Cara B — Automatik dengan `clasp` (disyorkan):**
```bash
npm install -g @google/clasp
clasp login
# Dalam folder repo, .clasp.json sudah mengandungi scriptId projek
clasp push --force
```
`.claspignore` dikonfigurasi untuk hanya push `Code.gs` dan `appsscript.json` — fail PWA (`index.html`, `manifest.json`, `sw.js`, ikon) **tidak** dihantar ke Apps Script.

### Langkah 3: Lancarkan / Kemaskini Web App (Deployment)
1. Klik **Deploy → Manage deployments**.
2. Jika deployment sedia ada: klik ikon pensel (**Edit**) → **Version: New version** → **Deploy**. (URL `/exec` kekal sama.)
3. Jika deployment baru:
   * Klik **New deployment** → ikon *Gear* → **Web app**.
   * **Execute as**: `Me (emel-anda@gmail.com)`
   * **Who has access**: `Anyone`
   * Klik **Deploy**, kemudian **Authorize Access** mengikut arahan.
4. Salin **Web app URL** (`/exec`) dan kemas kini pemboleh ubah `EXEC_URL` dalam `index.html` (Bahagian A, Langkah 3) jika berbeza.

### Apa yang `/exec` lakukan sekarang
- `POST /exec` dengan JSON `action`, `ic`, `tel4` → return JSON `{ ok: true, results: [...] }` (dipanggil oleh `index.html` melalui `fetch()`).
- `/exec` (tanpa parameter) → redirect automatik ke `https://stpuitu.github.io/tempah/`.

---

## 🔄 Aliran Kerja Penyelenggaraan

Selepas setup awal, untuk membuat perubahan:

| Perubahan pada | Tindakan |
| :--- | :--- |
| `index.html`, `manifest.json`, `sw.js`, ikon (PWA) | `git push` — GitHub Pages auto-rebuild dalam 1-2 minit. |
| `Code.gs`, `appsscript.json` (API) | `git push` + `clasp push --force`, kemudian **Deploy → New version** di Apps Script Editor. |
| Kedua-dua | Lakukan kedua-duanya secara berasingan seperti di atas. |

> 💡 Service worker (`sw.js`) menggunakan `CACHE_NAME` semasa `stpu-cache-v15`. Jika membuat perubahan besar pada fail yang di-cache, naikkan versi `CACHE_NAME` supaya pengguna sedia ada menerima kemas kini.

---

## 🔍 Log Ralat & Diagnostik

* Buka **Apps Script** → menu **Executions** di bar sisi kiri untuk melihat log ralat `semakTempahan_` / `doPost`.
* Pastikan tiada format nombor IC yang lari (kod secara automatik membuang aksara sempang `-` semasa proses padanan).
* Pastikan akaun pelaksana aplikasi mempunyai hak akses "Editor" atau "Viewer" pada kesemua 6 fail spreadsheet produk.
* Jika `stpuitu.github.io/tempah` menunjukkan **404**: sahkan fail `index.html` (huruf kecil) wujud di root repo dan GitHub Pages telah selesai rebuild.
* Jika "Semak Status Tempahan" menunjukkan "Ralat semasa mencari": sahkan `EXEC_URL` dalam `index.html` betul dan deployment Apps Script telah di-**Deploy → New version** selepas sebarang perubahan `Code.gs`.
* Jika API sentiasa balas `{ ok: false, error: "IC tidak sah" }`: pastikan IC yang dihantar tepat **12 digit** selepas dibuang aksara bukan nombor. Ini berlaku *by design* — validasi server-side menolak IC kosong/separa.
* Jika lajur **Status** atau **Slip** kosong sedangkan sheet ada data: jalankan `debugHeaders()` dari editor untuk lihat header sebenar + indeks yang di-resolve. Jika header ambiguous (cth dua lajur mengandungi "STATUS"), set `AUTO_DETECT_COLS = false` dan bergantung pada `statusCol`/`slipCol` yang disahkan manual.
* Jika perubahan status admin lambat nampak di frontend: ini kesan `CACHE_SECONDS` (default 30 saat). Kurangkan nilai atau set `0` untuk real-time penuh.
* Jika emel/telefon/alamat nampak "bertopeng" (cth `012••••89`): ini *by design* — `MASK_PII = true`. Set `false` dalam `Code.gs` kalau nak papar butiran penuh kepada pembeli.
* Jika timeline status tak berubah selepas edit `index.html`: hard-refresh (Ctrl+Shift+R) untuk pintas cache service worker, atau naikkan `CACHE_NAME` dalam `sw.js`.
## Semakan selepas terbit frontend

1. Dalam tab tanpa sesi pendaftaran, klik **Buat Tempahan**. Pastikan popup berada di tengah dan Escape atau **Batal** menutupnya.
2. Buka **Semak Status Tempahan** dan cuba medan kosong. Pastikan popup validasi memulangkan fokus ke medan yang belum lengkap.
3. Guna input ujian untuk menyemak bahawa loader muncul semasa permintaan dan hilang apabila hasil dipaparkan. Aktifkan **Kurangkan Gerakan** untuk menyemak versi tanpa animasi.

## Peralihan endpoint semakan dan pendaftaran

Peralihan ini selesai pada 16 Disember 2026. Deployment GAS v35 menggunakan POST dan flag `ALLOW_LEGACY_GET` telah dibuang. Langkah di bawah menerangkan urutan peralihan.

1. Deploy GAS `tempah` versi baharu terlebih dahulu. Untuk elak gangguan semasa peralihan, tetapkan Script Property `ALLOW_LEGACY_GET=true` sementara.
2. Terbitkan frontend `tempah` dan sahkan semakan menggunakan POST dengan rekod ujian.
3. Buang `ALLOW_LEGACY_GET`. Sahkan pautan GET lama memberikan mesej untuk membuka semula halaman rasmi.
4. Terbitkan frontend `daftar` selepas `tempah` membaca penanda sesi baharu. Guna tab yang sama untuk aliran log masuk ke tempahan.

## Kemas kini borang tempahan (24 Disember 2026)

1. Tampal `Code.gs` ke projek **Tempahan Produk Unggas**, simpan, kemudian jalankan `sediaBorangSekali()`. Fungsi ini meminta kebenaran, mencipta folder slip terhad jika belum ada, dan menyemak lajur 6 sheet.
2. **Deploy → Manage deployments → Edit → New version**. Isi Description. URL `/exec` mesti kekal.
3. Terbitkan `tempah` dahulu, kemudian `daftar`.
4. Naikkan `CACHE_NAME` dalam `sw.js` dan `?v=` bagi `app.js` serta `tema.css` pada setiap perubahan besar.
5. Rollback API: pilih versi 37 dalam Manage deployments dan pulangkan `index.html` kepada commit `1a36abb`. Google Form lama perlu dibuka semula jika sudah ditutup.

## Sejarah deployment & rollback (Disember 2026)

| Versi GAS | Tarikh | Perubahan | PWA |
|---|---|---|---|
| v39 | 25 Dis | `tempahanSaya` | v16 |
| v40 | 26 Dis | tutup `semak` (carian IC) | v17 |
| v41 | 26 Dis | `tempahAdmin` (rekod admin + slip tanpa e-mel) | — |
| v42 | 26 Dis | `maklumbalas` + status borang dalam `tempahanSaya` | v18 |

**Rollback:** Deploy → Manage deployments → Edit → pilih versi sebelumnya (URL `/exec` kekal). Frontend: revert commit berkaitan dan naikkan `CACHE_NAME` dalam `sw.js`.

**Tukar kunci HMAC (jika disyaki bocor):** jana nilai rawak 64 aksara hex, kemas kini **serentak** `ADMIN_HMAC` (projek Tempahan Produk Unggas) dan `TEMPAHAN_HMAC` (projek ADMIN STPU ITU) dalam Project Settings → Script Properties. Tiada deploy semula diperlukan.

**Ujian selepas deploy (26 Dis 2026, PASS):** rekod admin → slip + e-mel; status Selesai → e-mel dengan peringatan maklum balas; Tempahan Saya → Beri Maklum Balas → baris dalam tab betul; hantaran kedua & tempahan orang lain ditolak. Data dummy dipadam dari hujung sheet selepas ujian.
