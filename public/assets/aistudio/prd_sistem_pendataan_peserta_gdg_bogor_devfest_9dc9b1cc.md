# Product Requirements Document (PRD)
## Sistem Pendataan & Check-In Peserta DevFest GDG Bogor
**Spesifikasi Kebutuhan Produk untuk Operasional Registrasi Acara Komunitas Google Developer Group Bogor**

| Informasi Dokumen | Keterangan |
| :--- | :--- |
| **Nama Proyek** | GDG Bogor DevFest Check-In System |
| **Inisiator / Lokasi** | Google Lounge — GDG Bogor |
| **Status Dokumen** | Draft Awal (Inisiasi Praktik) |
| **Target Pengguna** | Panitia Registrasi, Organizer GDG, Peserta |
| **Versi Dokumen** | `[v1.0]` |
| **Tanggal Penyusunan** | `[Tanggal / Bulan / Tahun]` |

---

## 1. Latar Belakang & Tujuan Produk
DevFest merupakan konferensi teknologi tahunan berskala besar yang diselenggarakan oleh komunitas Google Developer Group (GDG) Bogor. Tingginya antusiasme peserta sering kali menimbulkan antrean panjang di meja registrasi apabila proses verifikasi tiket dan pencatatan kehadiran masih dilakukan secara manual menggunakan lembar cetak atau pencarian *spreadsheet* secara konvensional.

Proyek ini bertujuan membangun sistem aplikasi pendataan peserta berbasis digital yang cepat, akurat, dan mudah dioperasikan oleh panitia di meja registrasi maupun pintu masuk ruangan sesi. Melalui sistem ini, panitia dapat memvalidasi status pendaftaran peserta dalam hitungan detik, mencatat waktu kedatangan secara otomatis, serta memantau statistik kehadiran secara langsung.

> **Sasaran Utama Keberhasilan:** Memangkas waktu rata-rata proses *check-in* per peserta menjadi di bawah 10 detik, menghilangkan duplikasi pencatatan kehadiran, serta menyediakan rekapitulasi data kehadiran yang siap diekspor untuk keperluan pelaporan pasca-acara dan distribusi sertifikat.

---

## 2. Ruang Lingkup (Scope)

### Dalam Ruang Lingkup (In-Scope)
* **Impor Data Peserta:** Kemampuan mengunggah daftar peserta terdaftar dari platform tiket eksternal (format CSV/Excel) ke dalam basis data sistem sebelum hari pelaksanaan.
* **Pemindaian QR Code & Pencarian Manual:** Fitur verifikasi kehadiran melalui pemindaian kode QR tiket peserta menggunakan kamera perangkat serta fitur pencarian cepat berdasarkan nama, alamat email, atau ID registrasi.
* **Registrasi On-The-Spot (Walk-In):** Formulir pendaftaran singkat bagi peserta tamu, pembicara, atau pengunjung langsung yang belum tercantum pada daftar awal.
* **Dasbor Pemantauan Langsung:** Ringkasan jumlah total peserta terdaftar, jumlah peserta yang sudah hadir (*checked-in*), persentase kehadiran, dan distribusi kategori peserta (umum, mahasiswa, profesional, pembicara).
* **Ekspor Laporan Kehadiran:** Fitur pengunduhan log kehadiran lengkap beserta stempel waktu (*timestamp*) ke format CSV/XLSX.

### Di Luar Ruang Lingkup (Out-of-Scope)
* Pemrosesan pembayaran tiket berbayar atau integrasi gerbang pembayaran (*payment gateway*).
* Manajemen penjadwalan sesi pembicara (*rundown*) dan sistem pemungutan suara tanya-jawab (*Q&A*) di dalam ruangan sesi.

---

## 3. Persona & Hak Akses Pengguna

| Peran Pengguna | Deskripsi Tugas di Lapangan | Hak Akses Sistem |
| :--- | :--- | :--- |
| **Lead Organizer / Admin** | Mengelola persiapan data sebelum acara, memantau metrik keseluruhan acara, dan menarik laporan akhir untuk komunitas GDG Bogor. | Akses penuh: unggah/hapus master data peserta, kelola akun panitia, ubah status kehadiran, lihat dasbor penuh, dan ekspor data. |
| **Panitia Meja Registrasi (Check-In Staff)** | Bertugas di meja penyambutan untuk memindai tiket peserta, menyerahkan ID card/merchandise, dan mencatat peserta *walk-in*. | Akses operasional: pindai QR code, cari data peserta, tandai status hadir (*check-in*), dan tambah peserta *walk-in*. |
| **Peserta DevFest** | Menunjukkan kode QR tiket atau menyebutkan nama/email pendaftaran saat tiba di lokasi acara. | Tidak memerlukan login aplikasi; berinteraksi melalui tiket digital yang dikirimkan ke email masing-masing. |

---

## 4. Alur Pengguna (User Flow) Utama

1. **Persiapan Pra-Acara:** Admin mengunduh daftar peserta terkonfirmasi dari platform pendaftaran resmi, lalu mengunggah berkas CSV ke dalam sistem dan menghasilkan kode QR unik untuk setiap peserta.
2. **Kedatangan Peserta di Lokasi:** Peserta tiba di meja registrasi DevFest dan menunjukkan tiket digital berisi kode QR pada layar ponsel.
3. **Proses Pemindaian & Validasi:** Panitia mengarahkan pemindai pada aplikasi ke kode QR peserta. Sistem memeriksa kecocokan ID pada basis data:
   * *Valid & Belum Hadir:* Sistem menampilkan profil peserta (nama, institusi, ukuran kaus/paket *merchandise* jika ada) dan mengubah status menjadi **Hadir** beserta stempel waktu.
   * *Sudah Pernah Check-In:* Sistem menampilkan peringatan bahwa tiket tersebut telah digunakan sebelumnya beserta jam kedatangan pertama untuk mencegah penyalahgunaan.
   * *Tidak Ditemukan:* Panitia beralih ke pencarian manual menggunakan nama/email, atau mengarahkan ke formulir **Registrasi Walk-In** jika mendapat persetujuan koordinator.
4. **Penyerahan Perlengkapan & Penutupan:** Setelah status terverifikasi hijau, panitia menyerahkan *badge* peserta dan acara selesai dicatat.

---

## 5. Spesifikasi Kebutuhan Fungsional

| ID Fitur | Nama Fitur | Deskripsi Fungsional | Prioritas |
| :--- | :--- | :--- | :--- |
| **FR-01** | Otentikasi Panitia | Panitia masuk ke sistem menggunakan akun email terdaftar atau PIN sesi acara agar setiap aktivitas pencatatan memiliki jejak audit petugas. | Tinggi (P0) |
| **FR-02** | Impor Master Data CSV | Sistem menyediakan templat CSV standar dan mampu memvalidasi kolom wajib (ID Tiket, Nama Lengkap, Email, Kategori) saat proses unggah. | Tinggi (P0) |
| **FR-03** | Pemindai QR Berbasis Web/Mobile | Mengakses kamera perangkat secara langsung untuk membaca kode QR dengan respons visual dan suara notifikasi yang jelas (sukses/gagal/duplikat). | Tinggi (P0) |
| **FR-04** | Pencarian Instan (Real-Time Search) | Kotak pencarian yang menyaring daftar peserta secara langsung saat panitia mengetik minimal 3 karakter nama atau alamat email. | Tinggi (P0) |
| **FR-05** | Pencatatan Peserta Walk-In | Formulir ringkas untuk menambahkan data peserta baru di tempat dengan label otomatis sebagai kategori `"On-Site / Walk-In"`. | Sedang (P1) |
| **FR-06** | Status Pengambilan Swag / Kit | Kotak centang terpisah di profil peserta untuk menandai apakah peserta sudah mengambil *merchandise*/konsumsi agar tidak terjadi pengambilan ganda. | Sedang (P1) |
| **FR-07** | Dasbor Analitik & Ekspor Data | Menampilkan grafik/angka ringkasan kehadiran per jam serta tombol unduh laporan lengkap berformat `.csv` atau `.xlsx`. | Tinggi (P0) |

---

## 6. Struktur Data Peserta

Setiap entitas peserta yang disimpan di dalam basis data sistem harus mencakup atribut inti berikut:

| Nama Field | Tipe Data | Wajib | Keterangan |
| :--- | :--- | :--- | :--- |
| `participant_id` | String (UUID) | Ya | Pengenal unik sistem yang juga dikodekan ke dalam QR Code tiket. |
| `full_name` | String | Ya | Nama lengkap peserta sesuai pendaftaran (digunakan juga untuk sertifikat). |
| `email` | String | Ya | Alamat surel unik peserta sebagai kunci pencocokan sekunder. |
| `role_category` | Enum | Ya | Kategori peserta: `Attendee`, `Speaker`, `Organizer`, `Volunteer`, atau `Walk-In`. |
| `institution` | String | Tidak | Asal universitas, sekolah, komunitas, atau perusahaan tempat bekerja. |
| `checkin_status` | Boolean | Ya | Status kehadiran (`false` secara bawaan, berubah menjadi `true` saat dipindai). |
| `checkin_timestamp` | DateTime | Kondisional | Waktu presisi (ISO 8601) saat status kehadiran diubah menjadi hadir. |
| `swag_claimed` | Boolean | Ya | Penanda status pengambilan *starter kit* atau *merchandise* acara. |

---

## 7. Kebutuhan Non-Fungsional

* **Performa & Kecepatan:** Waktu pemrosesan pemindaian QR hingga muncul kartu konfirmasi di layar tidak boleh melebihi 1,5 detik pada koneksi seluler standar.
* **Ketahanan Koneksi (Offline-Resilient):** Mengingat padatnya trafik jaringan di lokasi acara, aplikasi harus menyimpan salinan data lokal sementara (*local cache/IndexedDB*) sehingga proses *check-in* tetap berjalan saat koneksi internet terputus sesaat dan otomatis tersinkronisasi ketika jaringan pulih.
* **Kompatibilitas Perangkat:** Antarmuka bersifat responsif (*mobile-first*) sehingga dapat langsung dijalankan melalui peramban ponsel pintar (Android/iOS) maupun laptop panitia tanpa perlu instalasi aplikasi rumit.
* **Keamanan & Privasi Data:** Akses menuju basis data peserta dilindungi otentikasi berbasis peran. Data pribadi peserta (email dan nomor kontak) hanya digunakan untuk operasional internal GDG Bogor sesuai ketentuan perlindungan data pribadi.

---

## 8. Metrik Keberhasilan (KPI)

| Indikator Kinerja | Cara Pengukuran | Target Pencapaian |
| :--- | :--- | :--- |
| **Kecepatan Layanan Check-In** | Selisih waktu rata-rata antar pemindaian peserta pada jam sibuk pembukaan registrasi. | `< 10 detik` per peserta |
| **Akurasi Data Kehadiran** | Perbandingan jumlah catatan kehadiran di sistem dengan jumlah fisik kit/badge yang terdistribusi. | `>= 99%` akurat |
| **Ketersediaan Sistem (Uptime)** | Persentase waktu sistem dapat beroperasi normal sepanjang jam operasional acara DevFest. | `100%` selama jam acara |