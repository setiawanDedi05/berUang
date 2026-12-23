# berUang — Rencana implementasi MVP

Buka [tracker](PROGRESS.md) untuk memilih tugas. Urutan mengikuti [tujuh tahap delivery](ARCHITECTURE.md#delivery). Setiap tugas memiliki hasil yang dapat diperagakan. Tugas tahap 7 memverifikasi hasil lintas fitur. Semua pengujian di sini masih berupa rencana.

**Cara membaca.** Mulai dari ID terkecil yang siap. Prasyarat adalah dependensi langsung, seluruh pendahulunya harus selesai. Nomor tahap menunjukkan urutan yang disarankan. Tugas independen dapat dilanjutkan bila jalur lain tertahan. Kode K pada prasyarat menunjuk [keputusan terbuka](#keputusan-terbuka). Tahan hanya bagian yang bergantung padanya. Rilis internal bertahap tetap harus menjaga saldo dan privasi. Cakupan MVP mengikuti [PRD v1.4](PRD.md#keputusan-produk-v14) dan revisi K13, tanpa integrasi bank atau approval transaksi umum.

## Syarat selesai setiap tugas

Gunakan [strategi berbasis risiko](TEST_STRATEGY.md#pemilihan-regresi) untuk menentukan cakupan regresi. Cari ID tugas di [katalog kasus uji](TEST_CASES.md) dan periksa [pemetaan AC](TEST_STRATEGY.md#jejak-penerimaan) saat verifikasi lintas fitur.

- Kerjakan satu alur dari [layar dan state](DESIGN.md#screen-inventory-dan-layout) melalui use case dan adapter hingga query, RPC, RLS dan penyimpanan yang dibutuhkan. Ikuti [batas fitur](ARCHITECTURE.md#feature-based-clean-architecture). Tambahkan hanya lapisan yang terpakai. Jangan menerbitkan operasi setengah jadi.
- Terapkan [aturan UI](DESIGN.md#tokens), [layout](DESIGN.md#layout-responsif) dan [state](DESIGN.md#states) yang relevan. Uji loading, kosong, error, offline, akses ditolak dan sukses. Jaga fokus, keyboard, pembaca layar, light/dark, penyamaran nominal dan target sentuh minimal 44 px.
- Untuk data tenant, uji panggilan langsung dengan identitas berbeda, ID asing dan hak dicabut sesuai [R1–R3](DATABASE.md#akses-dan-rls). Semua mutasi mengikuti [kontrak retry](SUPABASE_CONTRACTS.md#idempotensi-dan-konkurensi) dan [error](SUPABASE_CONTRACTS.md#error). Uji key sama, payload berbeda, respons hilang, versi usang dan rollback termasuk audit serta outbox.
- Untuk finansial, gunakan rupiah bulat, ledger sebagai sumber saldo dan satu RPC atomik per aksi. Cocokkan proyeksi dengan replay. Uji dua koneksi, kedua urutan commit dan rollback pertama sesuai [skenario database](DATABASE.md#skenario-verifikasi). Saat fitur baru menambah efek posting, ulangi uji koreksi, backdate, rollover dan laporan terkait.
- Gunakan data sintetis. Jalankan lint, typecheck, unit dan integrasi yang relevan, SQL/RLS di `supabase/tests`, E2E di `tests/e2e` serta build bila terdampak. Perluas regresi untuk perubahan bersama, finansial dan keamanan. Tinjau migrasi saat implementasi. Catat bukti dan batas verifikasi di tracker. Mock UI saja tidak membuktikan otorisasi atau atomicity.

[Keputusan akses yang disetujui](DECISIONS.md) berlaku pada BU-03 (R01), BU-04 (R02) dan setiap [operasi pendukung](SUPABASE_CONTRACTS.md#operasi-pendukung) sesuai K01. Uji tiap aksi dengan role yang berhak dan yang ditolak sesuai [ACL-10 hingga ACL-12](TEST_CASES.md#acl-rls-dan-otorisasi).

## Keputusan terbuka

Sumber utama adalah [keputusan database](DATABASE.md#keputusan-yang-masih-terbuka) dan [batas kontrak](SUPABASE_CONTRACTS.md#batas-keputusan). [Audit](AUDIT.md) memberi konteks risiko. Catat keputusan di spesifikasi pemiliknya saat disetujui.

| ID | Keputusan atau bukti yang diperlukan |
| --- | --- |
| K02 | [Cakupan kas](DECISIONS.md#k02) sudah tercatat di BU-11. Verifikasi pemilihan rekening terhadap ledger. |
| K03 | Tentukan basis dan pembulatan persentase serta perlakuan prioritas yang sama. |
| K04 | Tentukan urutan penutupan beberapa defisit ketika dana tidak cukup untuk semuanya. |
| K09 | **Diputuskan** — [kepemilikan endpoint dan isi push](DECISIONS.md#k09): satu endpoint satu pengguna, registrasi akun lain ditolak sampai revoke terkonfirmasi, worker cek ulang hak, detail transaksi bersama boleh tampil di notifikasi termasuk layar terkunci. |
| K10 | **Dibatalkan pemilik produk** — backup/restore di luar scope karena belum ada mekanisme backup. Lihat [K10](DECISIONS.md#k10). |
| K11 | Dapatkan aset logo asli dan bukti kesiapan layanan sebelum rilis. Gunakan wordmark sementara. Layanan berbayar dan deployment memerlukan persetujuan tersendiri. |

Untuk varian yang belum diputuskan, uji penolakan tanpa efek. Jangan menganggap usulan biaya, penghapusan permanen atau perubahan kalender lama sebagai syarat membuat transaksi biasa.

## Cakupan acceptance criteria

Nomor mengikuti [kriteria PRD](PRD.md#acceptance-criteria). Tautan terakhir pada tiap baris adalah verifikasi lintas fitur.

| AC | Hasil yang dibuktikan | Tugas |
| --- | --- | --- |
| AC1 | Posting bersamaan dan retry | [BU-06](#bu-06-catat-pemasukan-dan-belanja-tanpa-budget), [BU-07](#bu-07-transfer-antar-rekening), [BU-08](#bu-08-koreksi-dan-telusuri-transaksi), [BU-11](#bu-11-alokasikan-dana-ke-envelope) |
| AC2 | Privasi lintas workspace dan kanal | [BU-02](#bu-02-siapkan-ruang-keuangan-otomatis), [BU-03](#bu-03-undang-dan-gabungkan-anggota), [BU-04](#bu-04-alihkan-kepemilikan-dan-cabut-akses), [BU-29](#bu-29-simpan-atau-hapus-foto-struk-privat), [BU-31](#bu-31-ekspor-laporan-terotorisasi), [BU-34](#bu-34-terima-push-tanpa-bocor-data), [tugas K01 per aksi](DECISIONS.md#k01), [BU-37](#bu-37-buktikan-privasi-dan-aksesibilitas-lintas-perangkat) |
| AC3 | Transfer rekening dan saldo tanpa hitung ganda | [BU-07](#bu-07-transfer-antar-rekening), [BU-30](#bu-30-baca-laporan-satu-atau-beberapa-workspace) |
| AC4 | Budget dan rollback transaksi | [BU-06](#bu-06-catat-pemasukan-dan-belanja-tanpa-budget), [BU-11](#bu-11-alokasikan-dana-ke-envelope) |
| AC5 | Rollover, backdate dan audit | [BU-08](#bu-08-koreksi-dan-telusuri-transaksi), [BU-09](#bu-09-rekonsiliasi-rekening), [BU-15](#bu-15-tutup-periode-dan-hitung-ulang-histori), [BU-16](#bu-16-tutup-beberapa-defisit-yang-bersaing) |
| AC6 | Tabungan dan budget tidak dihitung ganda | [BU-25](#bu-25-setor-dan-tarik-tabungan), [BU-30](#bu-30-baca-laporan-satu-atau-beberapa-workspace) |
| AC7 | Draf offline dan isolasi cache | [BU-01](#bu-01-masuk-pulihkan-sesi-dan-keluar), [BU-32](#bu-32-lanjutkan-draf-tanpa-koneksi), [BU-33](#bu-33-pasang-pwa-dan-kunci-layar), [BU-37](#bu-37-buktikan-privasi-dan-aksesibilitas-lintas-perangkat) |
| AC8 | Konfirmasi OCR dan ekspor terbatas | [BU-28](#bu-28-tinjau-hasil-ocr-sebelum-mencatat), [BU-29](#bu-29-simpan-atau-hapus-foto-struk-privat), [BU-31](#bu-31-ekspor-laporan-terotorisasi), [BU-37](#bu-37-buktikan-privasi-dan-aksesibilitas-lintas-perangkat) |

## Tahap 1 — Masuk dan berbagi workspace

### BU-01 Masuk, pulihkan sesi dan keluar

Prasyarat awal proyek · [Arsitektur akses](ARCHITECTURE.md#security) · [Clean Architecture](ARCHITECTURE.md#feature-based-clean-architecture) · [States](DESIGN.md#states)

- **Lingkup** — Siapkan proyek Next.js TypeScript dengan static export, navigasi dasar, wordmark dan CI melalui alur daftar, verifikasi email, login email/Google, reset, profil `v_my_profile` dan logout.
- **Kriteria** — Sesi valid membuka Beranda, kecuali ada tujuan khusus yang sah seperti konfirmasi undangan. Tautan gagal tidak membuka data. Logout menutup konten dan membersihkan cache pengguna.
- **Uji** — Build statis dan rute callback langsung. E2E sesi kedaluwarsa, reset tidak valid dan masuk bergantian A lalu B. Periksa batas impor fitur.

### BU-02 Siapkan ruang keuangan otomatis

Prasyarat [BU-01](#bu-01-masuk-pulihkan-sesi-dan-keluar) · [Workspace](PRD.md#workspace-dan-privasi) · [Keanggotaan](DATABASE.md#identitas-dan-workspace) · [RPC akses](SUPABASE_CONTRACTS.md#workspace-dan-undangan)

- **Lingkup** — Saat login pertama tanpa workspace atau undangan tertunda, pengguna dapat membuat workspace dengan nama pilihannya atau memilih bergabung saja. Pilihan bergabung tidak membuat workspace; undangan tertunda tetap bisa diterima. Pembuatan workspace utama dan membership owner tetap atomik.
- **Kriteria** — Nama workspace yang sudah divalidasi disimpan bersama workspace dan membership owner aktif dalam satu commit. Pilihan bergabung saja bertahan pada perangkat dan menampilkan cara memeriksa undangan serta beralih membuat workspace. Permintaan bersamaan untuk akun yang sama tetap menghasilkan satu workspace. Ganti ruang di Akun dan kosongkan konten lama sebelum memuat yang baru.
- **Uji** — Buka dua sesi akun yang sama secara bersamaan dan pastikan hanya ada satu ruang utama. Uji gagal saat membuat owner, enumerasi workspace B oleh A dan navigasi seluler/desktop.

### BU-03 Undang dan gabungkan anggota

Prasyarat [BU-02](#bu-02-siapkan-ruang-keuangan-otomatis) · [Workspace](PRD.md#workspace-dan-privasi) · [RPC akses](SUPABASE_CONTRACTS.md#workspace-dan-undangan) · [Keanggotaan](DATABASE.md#identitas-dan-workspace)

- **Lingkup** — Owner membuat undangan untuk email, melihat `v_members`, mencabut undangan lewat `revoke_invite`; setelah login, penerima melihat undangan cocok lewat `list_pending_invites` lalu mengonfirmasi `accept_invite`.
- **Kriteria** — Hanya workspace bersama menerima undangan. Email akun terverifikasi harus cocok, undangan berlaku 24 jam dan hanya dapat dipakai sekali. Pengguna tetap menemukan undangan setelah login walau tidak ada konteks URL. Anggota ketiga bisa bergabung. Data sebelum konfirmasi terbatas pada nama workspace dan masa berlaku.
- **Uji** — Dua pemakai serentak, token dicabut atau kedaluwarsa, batas percobaan, retry pembuatan tanpa token dan join ulang oleh pemakai sah. ACL-10 memeriksa respons persis dan pencabutan setelah pratinjau.

### BU-04 Alihkan kepemilikan dan cabut akses

Prasyarat [BU-03](#bu-03-undang-dan-gabungkan-anggota) · [RPC akses](SUPABASE_CONTRACTS.md#workspace-dan-undangan) · [R1–R3](DATABASE.md#akses-dan-rls) · [T1–T2](DATABASE.md#transaksi-rpc-dan-konkurensi)

- **Lingkup** — Kelola anggota melalui `transfer_ownership`, `leave_workspace`, `revoke_member` dan konfirmasi `archive_workspace`.
- **Kriteria** — Owner utama harus dialihkan sebelum keluar. Histori bertahan, akses anggota keluar berhenti, arsip menghentikan undangan dan posting. Sesuai [R02](DECISIONS.md#r02), penerima aktif lokal menjadi owner utama dalam satu commit. Owner utama lama tetap aktif sebagai anggota biasa sampai keluar terpisah. Owner lain tetap.
- **Uji** — SQL dua owner keluar serentak, role palsu, percobaan anggota mengarsipkan, revoke melawan mutasi dan retry setelah kehilangan akses. ACL-11 menguji rollback, hak transaksi dan hilangnya hak admin pada sesi lama.

## Tahap 2 — Rekening dan jurnal harian

### BU-05 Buka rekening dengan saldo awal

Prasyarat [BU-02](#bu-02-siapkan-ruang-keuangan-otomatis) · [J1–J5](DATABASE.md#jurnal-dan-koreksi) · [RPC jurnal](SUPABASE_CONTRACTS.md#jurnal-dan-koreksi) · [Operasi pendukung](SUPABASE_CONTRACTS.md#operasi-pendukung)

- **Lingkup** — Onboarding rekening kas, bank atau e-wallet melalui `save_account`, `list_accounts` dan opening `post_transaction`. Sediakan periode bulanan pertama dan pilihan lewati budget. Kelola label pemilik dan `archive_account`.
- **Kriteria** — Rekening dan saldo ledger terikat ke satu periode. Menyalin setup rekening ke periode baru membuat instance baru dengan saldo nol; transaksi dan transfer tidak dapat memakai rekening dari periode lain. Saldo nol tidak membuat jurnal nol. Opening positif memberi jurnal seimbang dan masuk awal terpisah dari income. Retry opening tidak menggandakan saldo. Label tidak memberi hak. Arsip memblokir posting baru dan menjaga histori. Hanya owner aktif yang boleh membuat, mengedit atau mengarsipkan rekening, termasuk mengubah label.
- **Uji** — Alur rekening baru sampai detail, gagal posting lalu coba lagi tanpa rekening duplikat, IDR 9.007.199.254.740.993, overflow dan akun lawan tersembunyi. Uji posting melawan arsip. ACL-12 mencakup perubahan label oleh anggota biasa.

### BU-06 Catat pemasukan dan belanja tanpa budget

Prasyarat [BU-03](#bu-03-undang-dan-gabungkan-anggota), [BU-05](#bu-05-buka-rekening-dengan-saldo-awal) · [J1–J5](DATABASE.md#jurnal-dan-koreksi) · [RPC jurnal](SUPABASE_CONTRACTS.md#jurnal-dan-koreksi) · [Target](PRD.md#keberhasilan) · [Operasi pendukung](SUPABASE_CONTRACTS.md#operasi-pendukung)

- **Lingkup** — Kelola kategori `save_category` dan `v_categories`. Gunakan `post_transaction` dari Quick add dengan keypad, tanggal, satu budget opsional, catatan dan riwayat `list_transactions` serta `get_transaction`.
- **Kriteria** — Semua anggota aktif bisa mencatat serta membuat dan mengedit kategori. Tanpa budget mengirim `budget_id` null. Saldo berasal dari server. Ukur waktu catat sejak form terbuka. Target kurang dari lima detik untuk transaksi umum, tanpa menjadikannya SLA.
- **Uji** — Dua anggota mengeluarkan 80 dari saldo 100. Satu sukses, sisa 20. Uji total meleset satu rupiah, saldo historis, retry setelah timeout, tempel nominal dan pembacaan langsung dari tenant lain. ACL-12 mencakup edit kategori oleh anggota biasa.

### BU-07 Transfer antar rekening

Prasyarat [BU-05](#bu-05-buka-rekening-dengan-saldo-awal) · [J1–J5](DATABASE.md#jurnal-dan-koreksi) · [RPC jurnal](SUPABASE_CONTRACTS.md#jurnal-dan-koreksi) · [T1–T2](DATABASE.md#transaksi-rpc-dan-konkurensi)

- **Lingkup** — Pilih sumber, tujuan dan nominal pada `transfer_accounts`. Lihat kedua sisi lewat detail dan riwayat.
- **Kriteria** — Rekening aktif berbeda dalam satu periode. Transfer tidak menambah konsumsi atau income. Saldo dua rekening pada periode tersebut gabungannya tidak berubah.
- **Uji** — Dua sisi seimbang, rekening sama atau asing, gagal sesudah debit, transfer bersamaan dari sumber yang sama dan retry.

### BU-08 Koreksi dan telusuri transaksi

Prasyarat [BU-06](#bu-06-catat-pemasukan-dan-belanja-tanpa-budget), [BU-07](#bu-07-transfer-antar-rekening) · [J1–J5](DATABASE.md#jurnal-dan-koreksi) · [RPC jurnal](SUPABASE_CONTRACTS.md#jurnal-dan-koreksi) · [T1–T2](DATABASE.md#transaksi-rpc-dan-konkurensi)

- **Lingkup** — Filter dan detail histori, `revise_transaction`, `reverse_transaction`, `list_audit_events` dan replay tanggal lampau untuk transaksi biasa dan transfer.
- **Kriteria** — Satu rantai aktif per root, reversal tepat sekali, aktor dan waktu dapat ditelusuri. Konflik menampilkan versi baru sambil menjaga draf. Saldo negatif di tengah histori membatalkan koreksi.
- **Uji** — Dua edit satu versi, hapus dua kali dan batalkan pemasukan yang sudah dipakai. Saldo 100, belanja 80 lalu masuk 100. Sisipan keluar 30 sebelum 80 ditolak walau akhir 90.

### BU-09 Rekonsiliasi rekening

Prasyarat [BU-08](#bu-08-koreksi-dan-telusuri-transaksi) · [J1–J5](DATABASE.md#jurnal-dan-koreksi) · [RPC jurnal](SUPABASE_CONTRACTS.md#jurnal-dan-koreksi) · [Error](SUPABASE_CONTRACTS.md#error)

- **Lingkup** — Tampilkan selisih di detail rekening dan kirim `reconcile_account` dengan saldo observasi, versi dan alasan.
- **Kriteria** — Server menghitung adjustment dari posisi terkunci. Tidak ada jurnal untuk selisih nol. Koreksi terlacak dan tidak menjadi pendapatan reguler.
- **Uji** — Selisih naik dan turun, alasan kosong, transaksi masuk sesudah observasi, versi usang dan pembalikan adjustment.

## Tahap 3 — Budget dan pergantian periode

### BU-10 Atur periode bersama

Prasyarat [BU-05](#bu-05-buka-rekening-dengan-saldo-awal) · [B1–B5](DATABASE.md#budget-dan-periode) · [RPC budget dan utang](SUPABASE_CONTRACTS.md#budget-periode-tabungan-dan-utang) · [Operasi pendukung](SUPABASE_CONTRACTS.md#operasi-pendukung)

- **Lingkup** — Daftar `v_periods`, kalender bulanan dan rentang custom inklusif melalui `define_period`.
- **Kriteria** — Anggota melihat rentang yang sama. Owner aktif boleh menyiapkan periode berikutnya sebelum periode aktif berakhir; setup rekening periode sebelumnya disalin menjadi instance baru bersaldo nol. Setiap tanggal posting masuk tepat satu periode dan semua akun posting berasal dari periode itu. Tolak overlap dan tanggal tanpa periode. Jangan geser histori. Hak anggota untuk menutup periode tetap berlaku.
- **Uji** — Buat periode berikutnya ketika periode aktif belum selesai; irisan satu hari, dua pembuatan bersamaan, batas tahun, Februari kabisat, pergantian tanggal lokal sebelum UTC dan celah kalender. ACL-12 membedakan hak membuat periode dan menutupnya saat BU-15 tersedia.

### BU-11 Alokasikan dana ke envelope

Prasyarat [BU-06](#bu-06-catat-pemasukan-dan-belanja-tanpa-budget), [BU-10](#bu-10-atur-periode-bersama), [K02](#keputusan-terbuka) · [B1–B5](DATABASE.md#budget-dan-periode) · [RPC budget dan utang](SUPABASE_CONTRACTS.md#budget-periode-tabungan-dan-utang) · [Operasi pendukung](SUPABASE_CONTRACTS.md#operasi-pendukung)

- **Lingkup** — Buat dan edit `save_budget`, tampilkan `get_budget_overview` dan `get_dashboard`, alokasikan dengan `allocate_budget` dan pindahkan lewat `transfer_budget`.
- **Kriteria** — Envelope tidak wajib terikat kategori; kategori tetap menjadi klasifikasi pemasukan, sedangkan pengeluaran memilih envelope budget. Kas tetap. Alokasi tidak melebihi dana tersedia dan transfer tidak melebihi sumber. Beranda memisahkan dana bebas dari defisit. Semua anggota aktif boleh membuat dan mengedit envelope, mengalokasikan dan memindahkan budget.
- **Uji** — Dua alokasi manual 80 pada envelope berbeda dari dana bebas 100 menyisakan 20. Uji lintas periode, saldo sumber 30 dipindah 40 dan perubahan aturan tanpa mengubah histori. ACL-12 mencakup edit envelope dan alokasi oleh anggota biasa.

#### Beranda periode aktif

Bagian BU-11 yang menghubungkan [ruang otomatis](#bu-02-siapkan-ruang-keuangan-otomatis), periode BU-10, transaksi dan budget. Ikuti [spesifikasi layar](DESIGN.md#beranda-periode-aktif) dan [prompt implementasi](PROMPTS.md#implementasi-beranda).

1. Verifikasi proyeksi kas, arus periode dan budget. Pastikan satu transaksi memakai paling banyak satu budget dan pembatalan memperbarui budget secara atomik.
2. Ganti daftar di Beranda dengan dashboard dan sediakan pemilihan ruang tambahan di Akun. Sambungkan pintasan, detail dan histori berfilter. Cakupan Laporan di sini hanya histori periode aktif dan lampau. Grafik, analitik lanjutan serta ekspor mengikuti BU-30 dan BU-31.
3. Implementasi Beranda dan histori sudah tersedia. Buktikan [HOME-01 hingga HOME-06](TEST_CASES.md#home-beranda) melalui DB/RLS, E2E dan QA manual sesuai hasil di [tracker](PROGRESS.md#beranda--kesiapan-qa). Penyelesaian Beranda tidak otomatis menyelesaikan seluruh BU-30.

### BU-12 Belanja split dengan dan tanpa envelope (dikeluarkan dari scope)

Dikeluarkan dari MVP melalui [K13](DECISIONS.md#k13). ID dipertahankan untuk menjaga tautan historis.

### BU-13 Alokasikan pemasukan otomatis

Prasyarat [BU-11](#bu-11-alokasikan-dana-ke-envelope) · [B1–B5](DATABASE.md#budget-dan-periode) · [RPC budget dan utang](SUPABASE_CONTRACTS.md#budget-periode-tabungan-dan-utang) · [Operasi pendukung](SUPABASE_CONTRACTS.md#operasi-pendukung)

- **Lingkup** — Tampilkan `get_allocation_rules`, simpan versi `set_allocation_rules` untuk nominal berurutan dan tampilkan kekurangan saat income diposting.
- **Kriteria** — Proses aturan dengan prioritas tidak ambigu. Batasi tiap langkah pada sisa tersedia. Satu kejadian per kekurangan, tanpa alokasi dari opening atau transfer. Hanya owner aktif boleh mengubah aturan. Pemasukan anggota biasa tetap menjalankan aturan aktif.
- **Uji** — Dana 100 untuk aturan 80 lalu 50 menghasilkan 80 dan 20 dengan kekurangan 30. Uji retry, perubahan versi dan replay pemasukan lama. ACL-12 menguji anggota yang mencatat pemasukan lalu mencoba mengubah aturan.

### BU-14 Alokasikan persentase pemasukan

Prasyarat [BU-13](#bu-13-alokasikan-pemasukan-otomatis), [K03](#keputusan-terbuka) · [B1–B5](DATABASE.md#budget-dan-periode) · [Keputusan](SUPABASE_CONTRACTS.md#batas-keputusan) · [Uji API](SUPABASE_CONTRACTS.md#uji-kontrak) · [Hak K01](DECISIONS.md#k01)

- **Lingkup** — Perluas editor dan hasil alokasi untuk persentase, pecahan rupiah serta benturan prioritas sesuai keputusan K03.
- **Kriteria** — Nilai rupiah deterministik, total tidak melampaui tersedia. Riwayat menggunakan versi dan pembulatan yang berlaku saat posting. Editor aturan persentase mengikuti hak owner aktif seperti BU-13.
- **Uji** — Turunkan contoh eksak dari K03. Uji hasil pecahan, prioritas sama, campuran nominal dan persen, IDR besar, kekurangan dan pembatalan pemasukan. Ulangi ACL-12 untuk aturan persentase.

### BU-15 Tutup periode dan hitung ulang histori

Prasyarat [BU-13](#bu-13-alokasikan-pemasukan-otomatis) · [B1–B5](DATABASE.md#budget-dan-periode) · [RPC budget dan utang](SUPABASE_CONTRACTS.md#budget-periode-tabungan-dan-utang) · [Uji DB](DATABASE.md#skenario-verifikasi)

- **Lingkup** — Pratinjau `preview_close_period`, konfirmasi `close_period`, carry, reset, defisit yang penyelesaiannya tidak ambigu dan revisi penutupan akibat koreksi.
- **Kriteria** — Anggota aktif dapat menutup periode walau hanya owner yang boleh menentukan rentangnya. Tidak ada debit kas kedua. Saldo masuk dibawa sekali. Backdate menghitung ulang semua periode berikut beserta audit dalam satu commit. Tolak kasus alokasi defisit yang belum diputuskan.
- **Uji** — Kas 200, carry 70, reset 50, defisit 30, reservasi tabungan 20 dari fixture sintetis. Cek carry 70, reset 0, defisit tertutup. Ulangi dengan kas 90, defisit terbawa 30. Uji close melawan posting dan retry. Uji juga hak anggota biasa sesuai ACL-12.

### BU-16 Tutup beberapa defisit yang bersaing

Prasyarat [BU-15](#bu-15-tutup-periode-dan-hitung-ulang-histori), [K04](#keputusan-terbuka) · [B1–B5](DATABASE.md#budget-dan-periode) · [Keputusan](SUPABASE_CONTRACTS.md#batas-keputusan) · [Uji DB](DATABASE.md#skenario-verifikasi)

- **Lingkup** — Perluas pratinjau dan penutupan ketika dana tidak cukup menutup beberapa envelope negatif.
- **Kriteria** — Urutan sesuai K04. Total penutupan tidak melebihi kapasitas. Sisa tiap defisit terbawa dan pratinjau cocok dengan commit jika data tetap.
- **Uji** — Dua defisit, kapasitas nol dan parsial, perubahan saldo setelah preview, ulang close dan replay histori.

## Tahap 4 — Fitur dikeluarkan dari scope

### BU-17 Sinkronkan aktivitas dua anggota (dikeluarkan dari scope)

Dikeluarkan dari MVP melalui [K13](DECISIONS.md#k13). ID dipertahankan untuk menjaga tautan historis.

### BU-18 Ajukan pendanaan pribadi (dikeluarkan dari scope)

Dikeluarkan dari MVP melalui [K13](DECISIONS.md#k13). ID dipertahankan untuk menjaga tautan historis.

### BU-19 Setujui dan terima pendanaan pribadi (dikeluarkan dari scope)

Dikeluarkan dari MVP melalui [K13](DECISIONS.md#k13). ID dipertahankan untuk menjaga tautan historis.

### BU-20 Kembalikan pendanaan pribadi (dikeluarkan dari scope)

Dikeluarkan dari MVP melalui [K13](DECISIONS.md#k13). ID dipertahankan untuk menjaga tautan historis.

## Tahap 5 — Tabungan dan tagihan

### BU-21 Utang/piutang (dikeluarkan dari scope)

Dikeluarkan dari MVP melalui [K13](DECISIONS.md#k13). ID dipertahankan untuk menjaga tautan historis.

### BU-22 Cicilan terjadwal (dikeluarkan dari scope)

Dikeluarkan dari MVP melalui [K13](DECISIONS.md#k13). ID dipertahankan untuk menjaga tautan historis.

### BU-23 Kredit/paylater (dikeluarkan dari scope)

Dikeluarkan dari MVP melalui [K13](DECISIONS.md#k13). ID dipertahankan untuk menjaga tautan historis.

### BU-24 Refund belanja (dikeluarkan dari scope)

Dikeluarkan dari MVP melalui [K13](DECISIONS.md#k13). ID dipertahankan untuk menjaga tautan historis.

### BU-25 Setor dan tarik tabungan

Prasyarat [BU-11](#bu-11-alokasikan-dana-ke-envelope) · [B1–B5](DATABASE.md#budget-dan-periode) · [RPC budget dan utang](SUPABASE_CONTRACTS.md#budget-periode-tabungan-dan-utang) · [Operasi pendukung](SUPABASE_CONTRACTS.md#operasi-pendukung)

- **Lingkup** — Kelola `save_savings_goal`, lihat `list_savings_goals` dan `list_savings_entries`, jalankan `allocate_savings` serta `withdraw_savings`.
- **Kriteria** — Target positif, tanggal opsional. Setor mengurangi dana bebas, tarik melepaskannya. Kas tidak berubah. Saldo goal tidak negatif. Semua anggota aktif boleh membuat dan mengedit tujuan tabungan, menyetor dan menarik dana.
- **Uji** — Setor melawan alokasi envelope, tarik 40 dari 30, target tercapai, reversal dan pergantian periode tanpa menyalin saldo goal setelah BU-15 tersedia. ACL-12 mencakup edit tujuan tabungan oleh anggota biasa.

### BU-26 Buka Catat dari tagihan bulanan

Prasyarat [BU-06](#bu-06-catat-pemasukan-dan-belanja-tanpa-budget) · [Layanan](DATABASE.md#layanan-pendukung) · [Operasi pendukung](SUPABASE_CONTRACTS.md#operasi-pendukung) · [Interaksi](DESIGN.md#interaksi-utama)

- **Lingkup** — Kelola `save_reminder`, daftar `list_reminders`, tampilkan jatuh tempo dan buka Catat yang sudah terisi.
- **Kriteria** — Hari 29–31 bergeser ke akhir bulan pendek. Satu kejadian per bulan lokal. Hanya konfirmasi pengguna yang memposting transaksi. Semua anggota aktif boleh membuat dan mengedit pengingat bersama.
- **Uji** — Februari biasa dan kabisat, tanggal 31 di April, pemrosesan ulang, batal form dan simpan sekali. ACL-12 mencakup edit pengingat bersama oleh anggota biasa.

### BU-27 Kelola inbox dan preferensi sendiri

Prasyarat [BU-13](#bu-13-alokasikan-pemasukan-otomatis), [BU-26](#bu-26-buka-catat-dari-tagihan-bulanan) · [Layanan](DATABASE.md#layanan-pendukung) · [R1–R3](DATABASE.md#akses-dan-rls) · [Operasi pendukung](SUPABASE_CONTRACTS.md#operasi-pendukung)

- **Lingkup** — Tampilkan `list_notifications`, `mark_notification_read`, `get_notification_preferences` dan `set_notification_preference` untuk budget, transaksi pasangan serta tagihan.
- **Kriteria** — Preferensi jenis dan nominal hanya milik sesi. Satu notifikasi per kejadian dan penerima. Membaca ulang menjaga waktu baca pertama. Anggota aktif, termasuk owner, hanya boleh menandai notifikasi dan mengubah preferensi sendiri.
- **Uji** — Threshold, retry outbox, inbox pengguna lain, nominal tersamar, event keluarga tanpa data pribadi dan revoke sebelum refetch. ACL-12 menguji upaya owner mengubah preferensi anggota lain.

## Tahap 6 — Struk, laporan dan PWA

### BU-28 Tinjau hasil OCR sebelum mencatat

Prasyarat [BU-06](#bu-06-catat-pemasukan-dan-belanja-tanpa-budget) · [RPC jurnal](SUPABASE_CONTRACTS.md#jurnal-dan-koreksi) · [Model jurnal](DATABASE.md#jurnal-kewajiban-dan-struk) · [Interaksi](DESIGN.md#interaksi-utama)

- **Lingkup** — Chat bergaya voice note dan teks. Voice note menerima satu atau beberapa pola “nama barang, nominal, dari nama budget” per pesan; kata “budget” sebelum nama boleh disebut atau dihilangkan. Chat teks menerima pola “nama barang - nominal - nama budget”, satu item per baris. Tampilkan hasil sebagai pesan percakapan; isi nama, nominal dan budget per item, lalu jumlahkan dalam satu transaksi. Budget yang tidak dikenal dibiarkan kosong dengan pemberitahuan, dan item tetap dapat disimpan tanpa alokasi budget. Nominal yang tidak terdengar diisi Rp0 dengan pemberitahuan; pengguna harus memperbaikinya sebelum simpan. Kesalahan satu item tidak membuang item lain yang terbaca. Pengguna memilih rekening dan tanggal, dapat mengoreksi data, lalu mengonfirmasi satu kali. Utamakan pengenalan lokal; bila tidak tersedia, gunakan speech recognition browser dan beri tahu bahwa audio dapat diproses online. BerUang tidak menyimpan audio/transkrip. Jika periode belum siap, pertahankan pesan di percakapan sampai dapat dipetakan. OCR foto struk masih tersedia sebagai jalur alternatif melalui review yang sama.
- **Kriteria** — Semua item punya nama dan nominal rupiah bulat positif saat diposting; budget boleh kosong bila nama yang diucapkan tidak cocok dengan budget yang tersedia. Nominal yang hilang tampil Rp0 dan blokir simpan sampai dikoreksi, tanpa menghapus item lain. Jumlah item harus sama dengan total yang dijurnal. Nama budget yang tidak cocok diberi tahu dan item tidak dibuang. Tolak data yang invalid. Batal, ucapan gagal atau OCR gagal tidak menulis transaksi. Review dan konfirmasi eksplisit wajib. Transaksi manual tetap satu budget atau tanpa budget.
- **Uji** — Satu ucapan berisi beberapa item, beberapa baris chat format tanda hubung, angka Indonesia seperti “sepuluh ribu”, budget multi-kata, budget tidak ditemukan, nominal hilang, koreksi manual, transkripsi browser saat mode lokal tidak tersedia, satu voice transaction multi-budget, mismatch total, `confirmed=false` OCR, transaksi manual multi-budget ditolak, dan retry idempoten.

### BU-29 Simpan atau hapus foto struk privat

Prasyarat [BU-28](#bu-28-tinjau-hasil-ocr-sebelum-mencatat), [BU-04](#bu-04-alihkan-kepemilikan-dan-cabut-akses) · [R1–R3](DATABASE.md#akses-dan-rls) · [Model jurnal](DATABASE.md#jurnal-kewajiban-dan-struk) · [Operasi pendukung](SUPABASE_CONTRACTS.md#operasi-pendukung)

- **Lingkup** — Pilihan foto setelah review, upload privat, pratinjau melalui URL terbatas, hapus foto dan bersihkan objek yatim.
- **Kriteria** — Periksa membership dan relasi struk setiap penerbitan URL. Kegagalan upload atau penghapusan foto tidak menggandakan atau menghapus jurnal.
- **Uji** — Akses path langsung, ID campuran, file tidak sah, upload gagal dan revoke. Pastikan URL baru ditolak dan ukur masa berlaku URL lama.

### BU-30 Baca laporan satu atau beberapa workspace

Prasyarat [BU-07](#bu-07-transfer-antar-rekening), [BU-25](#bu-25-setor-dan-tarik-tabungan) · [Laporan](SUPABASE_CONTRACTS.md#laporan-dan-akses-privat) · [J1–J5](DATABASE.md#jurnal-dan-koreksi)

- **Lingkup** — `get_report` untuk cash flow, budget, kategori, rekening dan anggota. Filter waktu harian hingga tahunan dan custom, grafik dan daftar aksesibel.
- **Kriteria** — Agregat dihitung sesudah otorisasi. Jangan jumlahkan saldo akhir antarperiode.
- **Uji** — Filter scope, cursor berubah, tabungan dan periode dengan zona berbeda.

### BU-31 Ekspor laporan terotorisasi

Prasyarat [BU-30](#bu-30-baca-laporan-satu-atau-beberapa-workspace) · [Laporan](SUPABASE_CONTRACTS.md#laporan-dan-akses-privat) · [States](DESIGN.md#states) · [R1–R3](DATABASE.md#akses-dan-rls)

- **Lingkup** — Pratinjau scope dan konfirmasi ekspor CSV/PDF dari laporan. Nyatakan file berisi nominal meski layar disamarkan.
- **Kriteria** — Seluruh halaman memakai snapshot konsisten. Hentikan hasil parsial saat hak berubah. Total dan presisi sama dengan laporan yang boleh dibaca.
- **Uji** — Revoke antarhalaman, perubahan data, formula pada teks CSV, IDR besar, PDF multipage, batal dan satu sisi transfer privat.

### BU-32 Lanjutkan draf tanpa koneksi

Prasyarat [BU-06](#bu-06-catat-pemasukan-dan-belanja-tanpa-budget) · [States](DESIGN.md#states) · [Arsitektur akses](ARCHITECTURE.md#security) · [Error](SUPABASE_CONTRACTS.md#error)

- **Lingkup** — Cache baca dan draf per user serta workspace, pisahkan status offline, tinjau ulang saat tersambung dan tangani hasil kirim yang belum pasti.
- **Kriteria** — Tidak ada perubahan saldo selama offline atau posting otomatis. Pengiriman yang belum pasti memakai key sama. Bersihkan data saat logout, akses dicabut terdeteksi atau ganti pengguna.
- **Uji** — E2E offline sebelum kirim, putus sesudah commit, reload, login A lalu B, cache worker, draf lama dan reconnect setelah revoke. Catat batas pencabutan ketika offline.

### BU-33 Pasang PWA dan kunci layar

Prasyarat [BU-32](#bu-32-lanjutkan-draf-tanpa-koneksi) · [Arsitektur akses](ARCHITECTURE.md#security) · [Interaksi](DESIGN.md#interaksi-utama) · [Brand](DESIGN.md#brand-identity)

- **Lingkup** — Instalasi shell statis, pembaruan worker, tema, sembunyikan nominal, PIN lokal dan WebAuthn bila tersedia. Gunakan wordmark sementara.
- **Kriteria** — Konten dilindungi saat terkunci. Kunci lokal tidak menggantikan Auth atau RLS. Masking menutup angka di grafik, label aksesibel, struk dan notifikasi.
- **Uji** — Instalasi dan buka ulang pada mobile, desktop dan iOS Home Screen, background, PIN gagal, perangkat tanpa WebAuthn, pembaruan cache dan keyboard. Ulangi masking di layar struk dan notifikasi saat tersedia.

### BU-34 Terima push tanpa bocor data

Prasyarat [BU-27](#bu-27-kelola-inbox-dan-preferensi-sendiri), [BU-33](#bu-33-pasang-pwa-dan-kunci-layar) · [K09](DECISIONS.md#k09) · [Layanan](DATABASE.md#layanan-pendukung) · [R1–R3](DATABASE.md#akses-dan-rls) · [Operasi pendukung](SUPABASE_CONTRACTS.md#operasi-pendukung)

- **Lingkup** — Kelola perangkat sesi melalui `v_my_push_subscriptions` dan [kontrak K09](DECISIONS.md#k09). Worker memeriksa ulang izin ketika mengirim kejadian outbox.
- **Kriteria** — Detail transaksi baru workspace bersama dapat tampil di layar terkunci hanya untuk anggota aktif dengan preferensi aktif. Endpoint aktif terikat satu pengguna. Buka pesan memicu autentikasi dan refetch lokal.
- **Uji** — Izin ditolak, endpoint berpindah akun, retry worker, perubahan preferensi dan revoke setelah antre. Verifikasi penerimaan nyata termasuk iOS terpasang.
- **Status** — Dinyatakan selesai oleh pengguna pada 23 Desember 2026; implementasi dan provider tidak diverifikasi ulang pada checkpoint ini.

### BU-35 Cadangkan dan pulihkan data (dibatalkan)

Scope dibatalkan oleh pemilik produk melalui [K10](DECISIONS.md#k10). Aplikasi belum memiliki mekanisme backup; BU-35 tidak dikerjakan dan bukan release gate.

## Tahap 7 — Verifikasi dan kesiapan rilis

### BU-36 Pembuktian konsistensi ledger/laporan (dikeluarkan dari scope)

Dikeluarkan dari MVP melalui [K13](DECISIONS.md#k13). ID dipertahankan untuk menjaga tautan historis.

### BU-37 Buktikan privasi dan aksesibilitas lintas perangkat

Prasyarat [BU-31](#bu-31-ekspor-laporan-terotorisasi), [BU-34](#bu-34-terima-push-tanpa-bocor-data) · [Rilis](PRD.md#release-gates) · [Uji API](SUPABASE_CONTRACTS.md#uji-kontrak) · [Aksesibilitas](DESIGN.md#tokens) · [States](DESIGN.md#states)

- **Lingkup** — Uji AC2, AC7 dan AC8 lintas sesi, jalur langsung API/Storage, cache, push, OCR, laporan serta ekspor. Tinjau semua layar dan state.
- **Kriteria** — Tidak ada data lintas akun. Pengguna dapat menyelesaikan alur dengan keyboard dan pembaca layar, light/dark, mobile dan desktop. Ada bukti perangkat untuk PWA dan push.
- **Uji** — Gunakan owner, penerima, anggota ketiga serta anggota dicabut. Uji ID asing dan join, cursor, URL lama, revoke saat ekspor, pergantian akun offline, nominal tersamar dan reduced motion. Sertakan ACL-10 hingga ACL-12, RACE-08 dan E2E-01 untuk keputusan akses.

### BU-38 Verifikasi kesiapan operasi dan identitas

Prasyarat [K11](#keputusan-terbuka) · [Rilis](PRD.md#release-gates) · [Delivery](ARCHITECTURE.md#delivery) · [Brand](DESIGN.md#brand-identity)

- **Lingkup** — Setelah aset asli tersedia, siapkan dan periksa aset resmi terang/gelap, ikon 192/512 dan maskable, SMTP, jadwal push dan kuota gratis.
- **Kriteria** — Logo asli dan izin penggunaan aset terkonfirmasi. Ada bukti pengiriman email, scheduler dan kuota. Catat biaya potensial tanpa mengaktifkan billing.
- **Uji** — Instalasi dengan ikon akhir, tautan pemulihan akun, reminder bulanan dan kegagalan terjadwal. Rekam lingkungan dan waktu verifikasi.

### BU-39 Putuskan kesiapan rilis MVP

Prasyarat [BU-37](#bu-37-buktikan-privasi-dan-aksesibilitas-lintas-perangkat), [BU-38](#bu-38-verifikasi-kesiapan-operasi-dan-identitas) · [Rilis](PRD.md#release-gates) · [AC1–AC8](PRD.md#acceptance-criteria) · [Delivery](ARCHITECTURE.md#delivery)

- **Lingkup** — Satukan bukti seluruh tugas dan keputusan, review migrasi dan laporan CI untuk kandidat yang sama. Catat hasil layak atau tertahan beserta alasan.
- **Kriteria** — Lulus hanya bila AC1–AC8, seluruh gate PRD dan verifikasi operasi terpenuhi. Tidak ada temuan kritis keamanan terbuka. Tidak melakukan deployment.
- **Uji** — Jalankan build statis, lint, typecheck, unit, SQL/RLS, integrasi dan E2E. Cocokkan bukti per AC, perangkat dan revisi. Bukti hilang atau gagal menahan rilis.
