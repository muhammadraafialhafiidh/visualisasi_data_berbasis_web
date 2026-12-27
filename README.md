# Dashboard Emisi CO₂ & Gas Rumah Kaca Global (1960–2025)

Dashboard visualisasi data interaktif berbasis web menggunakan **HTML, CSS, JavaScript, dan Chart.js** untuk menganalisis emisi karbon dioksida (CO₂) serta gas rumah kaca global periode **1960–2025**. Dashboard ini menggabungkan data tabular **Our World in Data (OWID)** dengan peta poligon batas negara **Natural Earth 1:110m**.

## Identitas Mahasiswa

- **Nama:** Muhammad Raafi Al Hafiidh
- **NIM:** 2311102070
- **Mata Kuliah:** Visualisasi Data

## Link Deployment & Repository

> **Catatan:** Lengkapi tautan di bawah ini setelah source code diunggah ke GitHub dan di-deploy ke Vercel.

- **Repository GitHub:** <https://github.com/muhammadraafialhafiidh/visualisasi_data_berbasis_web>
- **Deployment Vercel:** <https://visualisasidataberbasisweb.vercel.app/>

---

## Tujuan Dashboard

1. Menyajikan ringkasan indikator emisi CO₂ global dan per negara secara cepat (total emisi, pertumbuhan YoY, emisi per kapita, emisi kumulatif, serta total gas rumah kaca).
2. Memudahkan perbandingan emisi antar negara terbesar, kawasan ASEAN, benua/kawasan, dan kelompok pendapatan.
3. Menampilkan evolusi historis emisi CO₂ (1960–2025) dan perubahan bauran sumber energi dari waktu ke waktu.
4. Menyediakan eksplorasi spasial interaktif (klik negara pada peta untuk memfilter seluruh grafik secara serentak).

---

## Sumber & Deskripsi Dataset

Proyek ini menggunakan dua sumber data terbuka resmi yang diproses menjadi berkas JSON ringkas melalui skrip [`scripts/build_data.py`](scripts/build_data.py):

1. **Our World in Data (OWID) — CO₂ and Greenhouse Gas Emissions**
   - Tautan CSV langsung: <https://owid-public.owid.io/data/co2/owid-co2-data.csv>
   - Dokumentasi codebook: <https://github.com/owid/co2-data>
   - Cakupan yang digunakan: **233 entitas** (221 negara/wilayah + agregat Dunia, 6 benua, Uni Eropa 27, dan 4 kelompok pendapatan), rentang **1960–2025**.
   - Atribut utama: `co2`, `co2_per_capita`, `cumulative_co2`, `share_global_co2`, `co2_growth_prct`, `coal_co2`, `oil_co2`, `gas_co2`, `cement_co2`, `flaring_co2`, `other_industry_co2`, `population`, `total_ghg` (rilis terbaru **2024**), dan `gdp` (rilis terbaru **2022**).

2. **Natural Earth Data — 1:110m Admin 0 – Countries**
   - Tautan shapefile ZIP: <https://naciscdn.org/naturalearth/110m/cultural/ne_110m_admin_0_countries.zip>
   - Halaman resmi: <https://www.naturalearthdata.com/downloads/110m-cultural-vectors/>
   - Cakupan hasil konversi: **176 poligon negara** (Antarktika dikecualikan agar peta tematik fokus pada wilayah berpenduduk), **170 di antaranya** terhubung langsung ke kode ISO-3 OWID (termasuk penyesuaian `ISO_A3_EH` untuk Prancis & Norwegia serta pemetaan `KOS` untuk Kosovo).

---

## Penjelasan Setiap Visualisasi

1. **Kartu Ringkasan KPI (4 Indikator)**
   Menampilkan *Total Emisi CO₂* (Mt CO₂ + perubahan YoY), *Emisi per Kapita* (t/orang + perbandingan terhadap rata-rata global), *Emisi Kumulatif* (Gt CO₂ + peringkat/pangsa dunia), dan *Total Gas Rumah Kaca* (Mt CO₂e dengan label tahun rilis aktual).

2. **Peta Kloroplet Global (Bonus Spasial — Equal Earth SVG)**
   Menggunakan poligon **Natural Earth 1:110m** dalam proyeksi **Equal Earth** (Šavrič et al., 2018) tanpa dependensi eksternal. Mendukung perpindahan metrik *Total CO₂*, *Per Kapita*, *Kumulatif*, dan *Pertumbuhan YoY*, dilengkapi legenda skala warna, tooltip interaktif (desktop), dan klik negara untuk memfilter seluruh dashboard.

3. **Bar Chart — Perbandingan Antar Kategori (Chart.js `bar`)**
   Grafik batang horizontal untuk membandingkan kategori *Top 10 Negara*, *ASEAN*, *Kawasan/Benua*, atau *Kelompok Pendapatan* dengan pilihan metrik *Total*, *Per Kapita*, dan *Kumulatif*. Negara yang sedang dipilih disorot secara visual (dan otomatis ditambahkan di bawah Top 10 jika berada di luar 10 besar).

4. **Pie Chart — Komposisi Emisi CO₂ (Chart.js `pie`)**
   Grafik lingkaran untuk menunjukkan proporsi emisi CO₂ berdasarkan *Sumber Energi* (Batubara, Minyak Bumi, Gas Alam, Semen, Flaring Gas, Industri Lain) untuk Dunia atau negara yang dipilih, serta mode *Kontribusi Kawasan* terhadap total dunia (termasuk *Bunker Int'l / Lainnya* agar total mencapai 100%).

5. **Line Chart — Tren Historis Emisi CO₂ (Chart.js `line`)**
   Grafik garis multi-seri yang menampilkan perubahan tahunan pada rentang *1960–2025*, *1990–2025*, atau *2000–2025*. Tersedia tiga mode: *Total CO₂*, *Per Kapita*, dan *Bauran Sumber* (stacked area). Garis putus-putus vertikal menandai posisi tahun pengamatan aktif.

6. **Temuan Utama & Tabel Eksplorasi Data**
   Tiga kartu ringkasan otomatis yang dihitung langsung dari data aktif, diikuti tabel data negara yang dapat dicari, difilter per kawasan, diurutkan per kolom, dan diklik untuk berpindah fokus negara.

### Fitur Interaktif Tambahan
- **Slider Tahun + Animasi Kronologis (Putar/Jeda)** dari 1960 hingga 2025.
- **Tombol Fokus Cepat `Indonesia`** dan **Reset Filter**.
- **Deep-link URL** (contoh: `?country=IDN&bar=asean&line=fuel_stack&year=2025`).
- **Tampilan Responsif** untuk desktop, tablet, dan smartphone.

---

## Tangkapan Layar

| Tampilan Desktop (Penuh) | Fokus Negara Indonesia (Cross-Filter) |
| --- | --- |
| ![Desktop Full](screenshots/desktop-full.png) | ![Desktop Indonesia](screenshots/desktop-indonesia.png) |

| Tampilan Smartphone (Penuh) | Preview Frame 390px |
| --- | --- |
| ![Mobile Full](screenshots/mobile-full.png) | ![Mobile 390px](screenshots/verify-390-iframe.png) |

---

## Struktur Proyek

```text
.
├── index.html                   # Struktur halaman utama dashboard
├── styles.css                   # Desain visual responsif & tipografi
├── app.js                       # Logika filter, peta Equal Earth, & Chart.js
├── vercel.json                  # Konfigurasi header cache & keamanan Vercel
├── vendor/
│   └── chart.umd.min.js         # Chart.js v4.4.7 lokal (tanpa risiko gagal CDN)
├── data/
│   ├── co2-data.json            # Subset data OWID terverifikasi (1960–2025)
│   └── world-countries.geojson  # Poligon Natural Earth 1:110m (176 fitur)
├── scripts/
│   └── build_data.py            # Skrip Python pengolah CSV & shapefile
├── screenshots/                 # Screenshot hasil pengujian desktop & mobile
└── README.md
```

---

## Cara Menjalankan Secara Lokal

> Jangan membuka `index.html` langsung lewat `file://` karena browser memblokir `fetch()` untuk file JSON lokal. Jalankan melalui HTTP server lokal:

```bash
python -m http.server 8765
```

Lalu buka browser di <http://127.0.0.1:8765/>.

Untuk membangun ulang file di `data/` dari dataset mentah resmi (opsional):

```bash
# Pastikan raw_data/owid-co2-data.csv dan raw_data/ne_110m/ tersedia
python scripts/build_data.py
```

---

## Langkah Deployment ke GitHub & Vercel

1. **Upload ke GitHub**
   ```bash
   git init
   git add .
   git commit -m "Initial commit: Dashboard Emisi CO2 & GRK Global"
   git branch -M main
   git remote add origin https://github.com/USERNAME/NAMA-REPO.git
   git push -u origin main
   ```
2. **Deploy ke Vercel**
   - Masuk ke <https://vercel.com>, klik **Add New Project**, lalu impor repository GitHub Anda.
   - Framework Preset: **Other** (situs statis — tidak memerlukan build command maupun output directory khusus).
   - Klik **Deploy** dan pastikan URL publik (`*.vercel.app`) dapat diakses dari browser desktop maupun smartphone.
   - Perbarui tautan GitHub & Vercel pada bagian atas `README.md`.

---

## Catatan Metodologi

- Data **CO₂** mencakup emisi bahan bakar fosil dan proses industri (berbasis Global Carbon Project), belum termasuk *Land-Use Change* (LULUCF).
- Data **Total GRK** (`total_ghg`) mencakup CO₂, CH₄, N₂O, dan LULUCF dalam satuan Mt CO₂e; rilis terbaru pada dataset ini adalah tahun **2024**.
- Seluruh angka ditampilkan menggunakan format lokal Indonesia (`id-ID`: titik sebagai pemisah ribuan, koma sebagai pemisah desimal).
