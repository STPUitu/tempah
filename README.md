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
2. **Borang Pengesahan**: Menggunakan Google Forms untuk mengutip data tempahan bagi mengelakkan isu limpahan trafik langsung ke pangkalan data.
3. **Backend / API (`Code.gs`)**: Berjalan di atas **Google Apps Script** sebagai **API** sahaja. Endpoint `/exec?action=semak&ic=xxxxx` melakukan carian silang produk menggunakan No. Kad Pengenalan (IC) dan mengembalikan keputusan dalam format JSON. Melawat `/exec` tanpa parameter akan redirect terus ke `stpuitu.github.io/tempah`.
4. **Pangkalan Data (Google Sheets)**: Setiap produk mempunyai fail Google Sheets tersendiri untuk menyimpan maklumat pelanggan, status tempahan, dan pautan slip pesanan.

### Carta Aliran Ringkas

```
Pengguna
  |
  v
stpuitu.github.io/tempah (PWA, index.html)
  |  - Senarai Produk -> Google Forms (tempahan)
  |  - Semakan Status -> fetch() ke Apps Script API
  v
/exec?action=semak&ic=xxxxx&tel4=nnnn  (Code.gs, doGet)
  |
  v
Google Sheets (6 produk) -> JSON { ok, results: [...] }
```

---

## 📦 Komponen Fail

| Fail | Fungsi |
| :--- | :--- |
| `index.html` | Antara muka pengguna penuh (PWA) — Senarai Produk, Semakan Status (dengan timeline status visual), Maklumbalas. Dihoskan di GitHub Pages. |
| `manifest.json` | Konfigurasi PWA (nama, ikon, `start_url`, mod `standalone`) untuk "Add to Home Screen". |
| `sw.js` | Service worker — cache shell statik untuk akses pantas, network-first untuk panggilan API. |
| `icon-192.png`, `icon-512.png` | Ikon aplikasi S.T.P.U. |
| `Code.gs` | Backend Google Apps Script — konfigurasi ID Spreadsheet, `doGet`/`handleSemak_` (API + redirect, validasi IC, JSON error handling), carian `semakTempahan` (cache + auto-detect lajur), dan diagnostik `debugHeaders`. |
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

* **Validasi IC server-side** — permintaan `?action=semak` hanya diproses jika IC tepat 12 digit. IC kosong/separa ditolak (`{ ok: false, error: "IC tidak sah" }`), mengelakkan pendedahan data pelanggan secara tidak sengaja.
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

## 🔗 Isi Automatik Google Form (Dis 2026)
- Pengguna mendaftar / log masuk di https://stpuitu.github.io/daftar/ (Google Sign-In). Profil disimpan dalam `localStorage` kunci `stpu_profil` (origin sama).
- `urlIsiAuto()` dalam `index.html` menambah `usp=pp_url&entry.…` pada pautan 6 Google Form produk: nama `1876663007`, IC `1668365068`, alamat `2035230966`, telefon `2107631373` (Telur Ayam Kampung Bernas: `1375411851`).
- Jika ID medan borang berubah, kemas kini ID dalam `urlIsiAuto()`. Tiada profil → pengguna dihalakan ke halaman Daftar (pendaftaran wajib sebelum buka borang; had: gate di halaman sahaja, orang yang ada pautan Google Form terus masih boleh membukanya).
- **Semakan pendaftaran (Dis 2026):** trigger tiap jam `semakPendaftaran()` padan IC tempahan baharu dengan DB Daftar; yang tiada dicatat di tab `SEMAKAN_TAK_DAFTAR` (spreadsheet DB Daftar). Sheet respons tidak diubah. Larian pertama = garis dasar (tempahan lama tidak ditanda). Pasang sekali: `pasangSemakanSekali()`. Kod ini di editor (head) sahaja, deployment web app kekal v34.
- Had: Google Form tidak boleh disekat; kotak "Record e-mail" ialah tetapan borang dan tidak boleh diisi automatik.
- Cache service worker: `stpu-cache-v6`.

## 🛡️ Semakan Tempahan (Dis 2026)
- `?action=semak&ic=` kini dihadkan: 8 semakan setiap IC dan 300 semakan keseluruhan bagi tetingkap 10 minit (`RATE_PER_IC`, `RATE_GLOBAL`, `RATE_WINDOW` dalam `Code.gs`). Melebihi had → `ok:false` + mesej "Terlalu banyak cubaan".
- `MASK_PII=true` kini turut menutup nama (`AH•• BI•• AL••`) dan nota (10 aksara pertama), selain e-mel, telefon dan alamat. `slipUrl` dikekalkan kerana pembeli memerlukan pautan slip.
- **Kunci kedua semakan (Dis 2026, GAS v34):** `?action=semak` kini wajib `tel4` = 4 digit akhir no. telefon yang digunakan dalam borang tempahan. Tanpa `tel4` tepat 4 digit → `ok:false`; `tel4` salah → `ok:true, results:[]` (sama seperti tiada rekod, tidak mendedahkan IC wujud). Cache dikunci mengikut IC + tel4. Page mengisi IC dan tel4 secara automatik daripada profil Google yang disimpan (`stpu_profil`).
