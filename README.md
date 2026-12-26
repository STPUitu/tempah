# 🐣 Sistem Tempahan Produk Unggas (S.T.P.U)

![Tahun](https://img.shields.io/badge/Tahun-2026-green)
![Platform](https://img.shields.io/badge/Platform-PWA%20%2B%20Google%20Apps%20Script-blue)
![Agensi](https://img.shields.io/badge/Agensi-ITU%20%7C%20JPV-orange)

Sistem Tempahan Produk Unggas (S.T.P.U) ialah aplikasi web ringkas, responsif, dan **boleh dipasang sebagai aplikasi (PWA)** yang dibangunkan untuk **Institut Teknologi Unggas (ITU), Jabatan Perkhidmatan Veterinar (JPV)**. Sistem ini berfungsi sebagai hab sehenti bagi pelanggan untuk membuat tempahan produk unggas (puyuh dan ayam kampung) serta menyemak status tempahan mereka secara telus.

🔗 **Akses sistem:** [stpuitu.github.io/tempah](https://stpuitu.github.io/tempah/)

---

## 🗺️ Aliran Data & Seni Bina Sistem

Sistem ini dibina berasaskan ekosistem Google tanpa memerlukan pelayan (serverless) luaran, dengan **GitHub Pages** sebagai hos antara muka utama:

1. **Frontend / PWA (`index.html`)**: Antara muka pengguna (*Single Page Application*) menggunakan HTML5, CSS3 (Plus Jakarta Sans, Font Awesome), dan JavaScript. Dihoskan di **GitHub Pages** (`stpuitu.github.io/tempah`) dan boleh dipasang ke skrin utama telefon ("Add to Home Screen") melalui `manifest.json` dan `sw.js` (service worker).
2. **Borang Tempahan STPU**: Borang sendiri dalam `index.html` dan `app.js` (24 Dis 2026). Hanya akaun Google yang mendaftar STPU boleh menempah. Enam Google Form lama ditutup pada 24 Dis 2026.
3. **Backend / API (`Code.gs`)**: Berjalan di atas **Google Apps Script** sebagai **API** sahaja. Endpoint `/exec` menerima POST JSON sebagai `text/plain` untuk carian silang produk menggunakan IC dan empat digit akhir telefon dan mengembalikan keputusan dalam format JSON. Melawat `/exec` tanpa parameter akan redirect terus ke `stpuitu.github.io/tempah`.
4. **Pangkalan Data (Google Sheets)**: Setiap produk mempunyai fail Google Sheets tersendiri untuk menyimpan maklumat pelanggan, status tempahan, dan pautan slip pesanan.

### Carta Aliran Ringkas

```
Pengguna
  |
  v
stpuitu.github.io/tempah (PWA, index.html)
  |  - Karusel Produk -> borang STPU -> POST action=tempah (token ID Google)
  |  - Semakan Status -> fetch() ke Apps Script API
  v
POST /exec  (Code.gs, doPost; JSON: action, ic, tel4)
  |
  v
Google Sheets (6 produk) -> JSON { ok, results: [...] }
```

---

## 📦 Komponen Fail

| Fail | Fungsi |
| :--- | :--- |
| `index.html` | Antara muka pengguna penuh (PWA) — Senarai Produk, Semakan Status (dengan timeline status visual), Maklumbalas. Dihoskan di GitHub Pages. |
| `app.js`, `tema.css` | Logik halaman (karusel, borang, semakan) dan tema 3D. Skrip sebaris dihalang oleh CSP. |
| `manifest.json` | Konfigurasi PWA (nama, ikon, `start_url`, mod `standalone`) untuk "Add to Home Screen". |
| `sw.js` | Service worker — cache shell statik, navigasi network-first dan akses shell ketika luar talian. |
| `icon-192.png`, `icon-512.png` | Ikon aplikasi S.T.P.U. |
| `Code.gs` | Backend Google Apps Script — konfigurasi ID Spreadsheet, `doPost`/`handleSemak_` (API + redirect, validasi IC, JSON error handling), carian `semakTempahan_` (cache + auto-detect lajur), dan diagnostik `debugHeaders`. |
| `appsscript.json` | Manifest projek Apps Script (timezone, akses web app). |
| `.clasp.json` / `.claspignore` | Konfigurasi [clasp](https://github.com/google/clasp) untuk sync `Code.gs` & `appsscript.json` terus ke Apps Script Editor. |

---

## 📋 Senarai Produk & Padanan Data

Sistem ini memantau **6 produk utama** yang diuruskan melalui pautan Google Sheets berbeza:

| Bil | Produk Unggas | Kategori | Had Minimum | Kolum Status | Kolum Slip |
| :--- | :--- | :--- | :--- | :---: | :---: |
| 1 | Telur Bernas Ayam Kampung | Ayam Kampung | 200 biji | M (13) | O (15) |
| 2 | Anak Ayam Kampung | Ayam Kampung | 50 ekor | M (13) | O (15) |
| 3 | Telur Bernas Puyuh Pedaging (IKTA) | Puyuh · Pedaging | 1,000 biji | L (12) | N (14) |
| 4 | Anak Puyuh Pedaging (IKTA) | Puyuh · Pedaging | 100 ekor | L (12) | N (14) |
| 5 | Telur Bernas Puyuh Penelur | Puyuh · Penelur | 1,000 biji | L (12) | N (14) |
| 6 | Anak Puyuh Penelur | Puyuh · Penelur | 100 ekor | L (12) | O (15) |

> Nota: nombor lajur (M, L, O, N) merujuk lajur sebenar pada setiap helaian Google Sheets, dan boleh berbeza antara produk kerana struktur borang yang sedikit berbeza. Sejak versi terkini, lajur Status/Slip **dikesan automatik ikut nama header** (`AUTO_DETECT_COLS`), dengan nombor lajur di atas sebagai fallback. Lihat [`TECHNICAL_SPEC.md`](./TECHNICAL_SPEC.md) untuk pemetaan penuh.

---

## 🛡️ Ciri Kestabilan & Keselamatan API

Endpoint `/exec` bersifat awam, jadi beberapa lapisan perlindungan dibina ke dalam `Code.gs`:

* **Validasi IC server-side** — permintaan dengan `action: semak` hanya diproses jika IC tepat 12 digit. IC kosong/separa ditolak (`{ ok: false, error: "IC tidak sah" }`), mengelakkan pendedahan data pelanggan secara tidak sengaja.
* **Respons JSON konsisten** — semua ralat dibalut dan dipulangkan sebagai JSON (`{ ok: false, ... }`), jadi frontend tidak pernah menerima halaman ralat HTML yang memecahkan `res.json()`.
* **Cache ringkas** — hasil semakan di-cache (`CACHE_SECONDS`, default 30 saat) untuk kurangkan bacaan berulang ke 6 spreadsheet dan jimat kuota.
* **Auto-detect lajur** — lajur Status/Slip dikesan ikut header (`AUTO_DETECT_COLS`), supaya penambahan lajur pada borang tidak memecahkan pemetaan secara senyap.
* **Format tarikh selamat** — satu baris timestamp rosak tidak lagi membuang keseluruhan hasil sheet tersebut.
* **Mask data peribadi (PII)** — bila `MASK_PII = true`, emel/telefon/alamat ditapis separa dalam respons API (cth `ah••••@gmail.com`, `012••••89`) supaya IC tidak boleh di-brute-force untuk kutip data mentah pelanggan. Pemilik tempahan masih boleh cam rekod sendiri.

> 🔧 Jalankan fungsi `debugHeaders()` dari editor Apps Script untuk mengesahkan pemetaan lajur setiap sheet apabila borang berubah.

---

## 🛠️ Langkah Pemasangan & Pembangunan

Sila rujuk fail [**`DEPLOYMENT.md`**](./DEPLOYMENT.md) untuk panduan lengkap langkah demi langkah cara memasang dan menyebarkan sistem ini (GitHub Pages + Google Apps Script).

## 👥 Hak Cipta & Penafian
* **Hak Cipta © 2026 Institut Teknologi Unggas, JPV.**
* Sistem ini menegaskan polisi tanpa ejen/orang tengah. Segala urus niaga dan bayaran hanya dilakukan secara bersemuka semasa pengambilan produk di lokasi Masjid Tanah, Melaka.

- Pengguna mendaftar / log masuk di https://stpuitu.github.io/daftar/ (Google Sign-In). Token ID Google (sah 1 jam) disimpan dalam `sessionStorage` pada tab yang sama dan disahkan semula oleh server.
- Nama, IC, telefon dan alamat diambil daripada DB Daftar di server. Pengguna hanya mengisi jumlah dan menandakan pengakuan tiada bayaran.
- **Semakan pendaftaran (Dis 2026):** trigger `semakPendaftaran()` membandingkan tempahan baharu dengan DB Daftar dan merekodkan padanan yang tiada dalam tab `SEMAKAN_TAK_DAFTAR`. Larian pertama menetapkan garis dasar.
- Apps Script web app menggunakan v38 (rollback: v37). Semakan menggunakan POST dan flag peralihan `ALLOW_LEGACY_GET` telah dibuang.
- Cache service worker: `stpu-cache-v15`.

## Popup 3D dan loading (16 Disember 2026)

- **Buat Tempahan** membuka popup **Daftar atau Log Masuk** jika sesi belum lengkap, atau popup **Pengesahan Produk** jika penanda pendaftaran tersedia.
- Semakan status menggunakan popup validasi untuk IC atau empat digit akhir telefon yang belum lengkap. Apabila popup ditutup, fokus kembali ke medan yang perlu diisi. Butang **Butiran** membuka popup rekod tempahan.
- Semasa semakan berlangsung, loader tiga blok Clay muncul sehingga hasil atau mesej ralat tersedia. Popup boleh ditutup dengan butang batal atau tutup, Escape, atau klik di luar kad. Tetapan **Kurangkan Gerakan** menghentikan animasi popup dan blok loader.

## 🛡️ Semakan Tempahan (Dis 2026)
- Permintaan semakan dihadkan: 8 semakan setiap IC dan 300 semakan keseluruhan bagi tetingkap 10 minit (`RATE_PER_IC`, `RATE_GLOBAL`, `RATE_WINDOW` dalam `Code.gs`). Melebihi had → `ok:false` + mesej "Terlalu banyak cubaan".
- `MASK_PII=true` kini turut menutup nama (`AH•• BI•• AL••`) dan nota (10 aksara pertama), selain e-mel, telefon dan alamat. `slipUrl` dikekalkan kerana pembeli memerlukan pautan slip.
- **Kunci kedua semakan (Dis 2026, GAS v35):** Semakan tempahan memerlukan `tel4` = 4 digit akhir no. telefon yang digunakan dalam borang tempahan. Tanpa `tel4` tepat 4 digit → `ok:false`; `tel4` salah → `ok:true, results:[]` (sama seperti tiada rekod, tidak mendedahkan IC wujud). Cache dikunci mengikut IC + tel4.

## 📝 Borang tempahan dan slip (24 Disember 2026)

**Aliran:** pilih kad produk → log masuk Google → `action=profil` menyemak pendaftaran STPU → isi jumlah → `action=tempah` → baris baharu dalam sheet produk → slip PDF → e-mel.

- **Data:** lajur A–H, pengakuan dan status `Baru` ditulis ke tab respons yang sama seperti dahulu. `NO TEMPAHAN` kekal formula; jangan tulis di lajur itu dan **jangan padam baris**, kerana nombor tempahan mengikut nombor baris.
- **Slip:** GAS menyalin templat Google Slides, menghasilkan PDF, mengisi empat lajur `Merged Doc`, dan menghantar e-mel. Autocrat hanya berjalan untuk Google Form, jadi ia tidak terlibat dalam borang ini.
- **Folder slip:** `SLIP TEMPAHAN STPU (TERHAD)`, peribadi. ID disimpan dalam Script Property `SLIP_FOLDER_ID`. Hanya pembeli dan admin diberi akses.
- **Slip tertangguh:** `semakPendaftaran()` (setiap jam) mencuba semula sehingga 5 kali, kemudian menandakan `perlu tindakan admin`.

### Kawalan keselamatan

- Token Google disahkan di server: `aud`, `iss`, `exp` dan `email_verified`.
- Identiti pembeli tidak pernah diterima daripada pelayar. Kuantiti minimum dan produk disemak di server.
- Had: 10 tempahan bagi satu akaun dalam 6 jam, 40 semakan profil dalam 10 minit, 24 semakan status bagi satu IC dalam 6 jam.
- Klik dua kali atau cubaan semula menggunakan `reqId` yang sama dan tidak menghasilkan tempahan kedua. Tempahan serupa daripada akaun sama dalam 2 minit juga dianggap sama.
- Teks pengguna disimpan sebagai teks biasa, bukan formula. Jika susunan lajur sheet berubah, tempahan ditolak dan tidak ditulis di lajur salah.
- CSP tanpa skrip sebaris; halaman tidak boleh dibenamkan dalam laman lain.

## Animasi telur (24 Disember 2026)

`telur.js` dan `telur.css` memaparkan telur di tengah skrin semasa menyimpan: ia bergoyang sehingga server menjawab, kemudian menetas. Fail yang sama digunakan oleh `tempah`, `daftar` dan `admin`; ubah ketiga-tiganya bersama. Tetapan **Kurangkan Gerakan** dihormati.

**Pautan terus ke produk:** `/tempah/#anak-ayam-kampung` (atau kunci lain dalam `PRODUK`) membuka borang produk itu. Digunakan oleh kad produk di halaman utama.

**Akses slip:** `kongsiSlip_` memberi akses kepada pembeli melalui Advanced Service **Drive v3** tanpa e-mel "Item shared with you". Service ini mesti kekal dalam senarai Services projek GAS (rujuk `appsscript.json`).

---

## 🆕 Kemas kini 25–26 Disember 2026 (ringkasan)

| Perkara | Status | Versi |
|---|---|---|
| **Tempahan Saya** — selepas log masuk Google, pembeli nampak semua tempahan sendiri (6 produk) | Live | GAS v39, PWA v16 |
| **Carian IC + 4 digit telefon** | **Ditutup** (26 Dis) — semakan hanya melalui Tempahan Saya | GAS v40, PWA v17 |
| **Rekod tempahan oleh admin** (walk-in / WhatsApp / telefon) — action `tempahAdmin`, dipanggil oleh GAS Admin sahaja (HMAC) | Live | GAS v41 |
| **Maklum balas dalam Tempahan Saya** — borang dibuka bagi tempahan **Selesai**, sekali bagi setiap no. tempahan | Live | GAS v42, PWA v18 |
| 3 Google Form maklum balas (Telur Bernas, Puyuh, Ayam Kampung) | **Ditutup** (26 Dis), mesej tunjuk ke Tempahan Saya | — |

> Bahagian "Semakan Tempahan (Dis 2026)" di atas (IC + tel4) kini **sejarah sahaja**. Server membalas `semak` dengan mesej "Carian IC telah ditutup".

### Tempahan Saya + Maklum balas

- Server mengesahkan token Google (`aud`, `iss`, `exp`, `email_verified`) dan memadankan **e-mel token sahaja**. E-mel/IC daripada pelayar diabaikan.
- Setiap tempahan membawa `mb`: `buka` (Selesai, belum diisi) · `dihantar` · `tutup` (belum Selesai) · `tiada` (Dibatalkan / Tidak Ambil).
- Borang: 5 soalan skala 1–5 (sama seperti Google Form asal), **Maklumbalas** dan **Cadangan** (wajib, maks 1,000 aksara).
- Jawapan ditulis ke tab sedia ada dalam spreadsheet *BORANG MAKLUMBALAS PRESTASI TELUR BERNAS (Responses)*; lajur dicari **ikut tajuk** (susunan tidak diubah). Lajur **`NO TEMPAHAN`** ditambah di hujung tab pada hantaran pertama dan digunakan untuk menghalang hantaran kedua.
- Tempahan baru (produk sama, tarikh lain) mendapat borang baru sendiri.
- Halaman ⭐ Maklum Balas kini menunjukkan pembeli ke Tempahan Saya.

### Keselamatan (keadaan semasa)

- Tiada pangkalan data SQL — "SQL injection" tidak berkaitan. Teks pengguna disimpan sebagai teks biasa (`'` di hadapan) supaya formula (`= + - @`) tidak dijalankan.
- Had cubaan: Tempahan Saya 20/10 minit/akaun (600 keseluruhan), maklum balas 10/10 minit/akaun, tempahan 10/6 jam/akaun, rekod admin 30/10 minit/admin.
- `tempahAdmin` hanya menerima permintaan bertandatangan **HMAC-SHA256** (tempoh sah 2 minit) daripada GAS Admin. Kunci dalam Script Properties `ADMIN_HMAC` (tidak disimpan dalam repo).
- Ujian serangan live 26 Dis 2026: token palsu, tandatangan palsu, rentetan SQL, badan > 6,000 aksara, bukan JSON, action tidak wujud — **semua ditolak tanpa data**.
- ⚠️ **Jangan padam baris di tengah sheet tempahan** — `NO TEMPAHAN` ialah formula ikut nombor baris. Hanya baris di **hujung** selamat dipadam.
