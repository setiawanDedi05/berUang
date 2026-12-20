# berUang — Progres implementasi MVP

**Checkpoint BU-11 · 20 Desember 2026**

[BU-01](PLAN.md#bu-01-masuk-pulihkan-sesi-dan-keluar), [BU-02](PLAN.md#bu-02-siapkan-ruang-keuangan-otomatis), [BU-03](PLAN.md#bu-03-undang-dan-gabungkan-anggota), [BU-04](PLAN.md#bu-04-alihkan-kepemilikan-dan-cabut-akses), [BU-05](PLAN.md#bu-05-buka-rekening-dengan-saldo-awal), [BU-06](PLAN.md#bu-06-catat-pemasukan-dan-belanja-tanpa-budget), [BU-07](PLAN.md#bu-07-transfer-antar-rekening) dan [BU-09](PLAN.md#bu-09-rekonsiliasi-rekening) selesai pada workspace kerja saat ini (belum ada commit rilis atau persetujuan deployment). **8 dari 39 tugas selesai**. Stress test menyeluruh ditunda ke tahap verifikasi overall.

[R01, R02, K01 dan K02 disetujui](DECISIONS.md). BU-03 dan BU-04 mengikuti aturan undangan dan alih kepemilikan. BU-05, BU-06, BU-10 dan BU-11 sudah memiliki implementasi aktif; BU-12 dan seterusnya menunggu pendahulu. Pengujian akses direncanakan di [ACL-10 hingga ACL-12](TEST_CASES.md#acl-rls-dan-otorisasi).

**Aktif** — Implementasi [Beranda periode aktif](DESIGN.md#beranda-periode-aktif) dan histori berfilter sudah dibuat dalam BU-11. `npm run ci`, test database, RLS, dan E2E lulus. HOME-01 hingga HOME-06 belum diuji manual menyeluruh. Lihat hasil rinci di bawah.

## Cara memperbarui

- **Siap** berarti semua pendahulu selesai dan keputusan terkait tercatat. **Menunggu** berarti masih ada pendahulu yang belum selesai. **Keputusan** didahulukan bila tugas juga memerlukan [keputusan atau bukti K](PLAN.md#keputusan-terbuka).
- Tandai satu tugas **Aktif**. Pakai **Terhambat** bila menemui kendala saat bekerja. Isi kendala spesifik, pemilik tindak lanjut jika diketahui dan langkah berikut. Jangan mencatat data finansial, token atau kredensial.
- Tandai **Selesai** sesudah [syarat selesai](PLAN.md#syarat-selesai-setiap-tugas) dan kriteria tugas lulus. Cantumkan revisi, hasil tes dan tautan bukti yang aman. Catat pengujian yang belum dijalankan. Perbarui status penerus, jumlah, checkpoint serta tugas berikutnya.
- Status tugas hanya dicatat di sini. Tanda **—** berarti belum ada bukti atau tidak ada keputusan khusus pada kolom tersebut. Gunakan [format checkpoint](PROMPTS.md#checkpoint) saat melanjutkan sesi.

## 1. Masuk dan berbagi workspace

| ID | Tugas | Status | Keputusan | Bukti atau kendala |
| --- | --- | --- | --- | --- |
| [BU-01](PLAN.md#bu-01-masuk-pulihkan-sesi-dan-keluar) | Masuk, pulihkan sesi dan keluar | Selesai | — | Workspace kerja (`next.config.ts`, `src/features/auth`, `supabase/migrations/202612190001_profiles_and_v_my_profile.sql`, `.github/workflows/ci.yml`). Lulus: `npm run lint`, `npm run typecheck`, `npm test` (4 berkas, 17 tes termasuk batas impor Clean Architecture), `npm run build` (static export 11 rute), `supabase/tests/run_rls_tests.sh` (PostgreSQL 15 lokal untuk `profiles` & `v_my_profile`), dan `npm run test:e2e` (8/8 desktop & mobile Chromium lewat harness HTTP Auth/REST pada `out/`). Belum dijalankan: Google OAuth & SMTP nyata (`BU-38`/`K11`), service worker/instalasi perangkat (`BU-32`/`BU-33`). |
| [BU-02](PLAN.md#bu-02-siapkan-ruang-keuangan-otomatis) | Siapkan ruang keuangan otomatis | Selesai | — | QA sebelumnya mencakup pembuatan manual dan pemilihan ruang. Alur baru `ensure_primary_workspace` perlu verifikasi terpisah saat menguji Beranda. |
| [BU-03](PLAN.md#bu-03-undang-dan-gabungkan-anggota) | Undang dan gabungkan anggota | Selesai | R01 | Implementasi create/preview/accept/revoke/replace invite dan UI join. Verifikasi manual remote link invite, preview nama, join, revoke dan replace berhasil. Automated test expired/concurrency/batas percobaan belum dibuat. |
| [BU-04](PLAN.md#bu-04-alihkan-kepemilikan-dan-cabut-akses) | Alihkan kepemilikan dan cabut akses | Selesai | R02 | Implementasi RPC/UI transfer ownership, revoke, leave dan archive. Verifikasi manual remote: retry aman, akses setelah revoke tertutup, owner terakhir dilindungi, histori tetap ada. Automated test concurrency/RLS belum dibuat. |

## 2. Rekening dan jurnal harian

| ID | Tugas | Status | Keputusan | Bukti atau kendala |
| --- | --- | --- | --- | --- |
| [BU-05](PLAN.md#bu-05-buka-rekening-dengan-saldo-awal) | Buka rekening dengan saldo awal | Selesai | — | Implementasi rekening, saldo awal, label pemilik, format IDR, periode bulanan pertama, penghapusan via arsip dan batas akses owner. Verifikasi manual UI berhasil; stress test retry/overflow/concurrency/ACL ditunda ke pengujian overall. |
| [BU-06](PLAN.md#bu-06-catat-pemasukan-dan-belanja-tanpa-budget) | Catat pemasukan dan belanja tanpa budget | Selesai | — | Basic posting, kategori, split tanpa budget, catatan, detail transaksi, lock saldo, overflow guard, error humanis dan RPC histori sudah diimplementasikan. Lulus lokal: `npm run lint`, `npm run typecheck`, `npm test` (8 berkas, 25 tes), `npm run build`. Stress test retry timeout, concurrency, overflow, ACL/non-owner dan verifikasi migration remote ditunda ke pengujian overall. |
| [BU-07](PLAN.md#bu-07-transfer-antar-rekening) | Transfer antar rekening | Selesai | — | Form transfer sumber/tujuan, RPC atomik `transfer_accounts`, validasi rekening aktif/satu workspace, saldo dan retry idempotensi, tampilan transfer di histori/detail, serta smoke test SQL untuk saldo dua sisi, retry, invalid account, insufficient funds, dan ACL sudah diimplementasikan. Verifikasi manual remote oleh pengguna lulus. Automated stress test concurrency/ACL tetap ditunda ke pengujian overall. |
| [BU-08](PLAN.md#bu-08-koreksi-dan-telusuri-transaksi) | Koreksi dan telusuri transaksi | Aktif | — | Fondasi version chain (`root_id`, `version`, `status`), audit trail, RPC `reverse_transaction`/`revise_transaction`, histori versi aktif dan aksi pembatalan dari detail sudah diimplementasikan. Migration remote dan uji manual koreksi/reversal masih pending. |
| [BU-09](PLAN.md#bu-09-rekonsiliasi-rekening) | Rekonsiliasi rekening | Selesai | — | RPC `reconcile_account`, adjustment atomik, validasi expected version, audit event, aksi UI detail rekening, signed amount, warna nominal, dan refetch setelah sukses sudah diimplementasikan. QA manual skenario selisih naik/turun, saldo sama, validasi alasan, retry, versi usang, akses, dan workspace archived telah dilakukan. Stress test concurrency ditunda ke pengujian overall. |

## 3. Budget dan pergantian periode

| ID | Tugas | Status | Keputusan | Bukti atau kendala |
| --- | --- | --- | --- | --- |
| [BU-10](PLAN.md#bu-10-atur-periode-bersama) | Atur periode bersama | Siap QA | — | Workspace dapat memiliki banyak periode berurutan; periode baru baru bisa dibuat setelah `end_date` periode aktif terlewati. `v_periods`, RPC `define_period`, exclusion constraint overlap, `period_id` transaksi, validasi tanggal posting, UI kalender/date range, dan test overlap/boundary/ACL sudah tersedia. QA concurrency dan timezone boundary tetap perlu dijalankan di environment target. |
| [BU-11](PLAN.md#bu-11-alokasikan-dana-ke-envelope) | Alokasi budget dan Beranda periode aktif | Aktif (Beranda) | K02 disetujui: dana tersedia memakai rekening aktif `cash`, `bank`, dan `e_wallet`; kredit, arsip, piutang dan akun lawan dikecualikan | Implementasi Beranda, pintasan, penyamaran nominal, detail, histori berfilter periode/budget dan pagination stabil sampai ID transaksi. Migrasi `202612200019_home_budget_and_history.sql` mencatat spend per split dan reversal secara atomik serta mengubah RPC dashboard/histori. Lulus lokal: `npm run ci` (lint, typecheck, 27 tes Vitest, build), `npm run test:bu06` (migrasi lokal + tes BU-06/07/09/10/11), `npm run test:rls`, `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e` (8/8 desktop/mobile) dan `git diff --check`. HOME-01–06 belum lulus manual.

### Beranda · kesiapan QA

| Skenario | Implementasi | Hasil validasi saat ini |
| --- | --- | --- |
| HOME-01 — provisioning workspace dan landing | Provider menunggu sesi Auth sebelum `ensure_primary_workspace`; login biasa menuju `/`. | E2E auth/isolation desktop-mobile lulus 8/8. Race provisioning dua tab, undangan dan Auth real belum diuji ulang. |
| HOME-02 — periode dan hak owner/anggota | Hanya periode aktif ditampilkan di Beranda; histori lama tersedia di Laporan. | CI lulus. Boundary tanggal, zona berbeda, owner/anggota dan periode terjadwal belum diuji manual. |
| HOME-03 — ringkasan saldo dan arus | Dashboard memakai `get_dashboard`/`get_budget_overview`; rekening eligible disaring server. | Migrasi dan perhitungan dasar lulus tes PostgreSQL lokal BU-11. Skenario angka kas/transfer/rekonsiliasi terintegrasi penuh belum diuji manual. |
| HOME-04 — split, retry dan pembatalan | Trigger split menambah spend budget; reversal menulis pemulihan budget di transaksi pembatalan. | Tes PostgreSQL membuktikan spend dan reversal budget, retry alokasi, serta limit alokasi. Belum ada QA manual lewat UI. |
| HOME-05 — pintasan, detail, histori dan filter | Empat pintasan, maksimal 4 budget/3 rekening/5 transaksi; histori filter diterapkan sebelum limit dan memakai cursor tanggal/waktu/ID. | Tes unit cursor dan build lulus; uji >50 transaksi serta navigasi/detail live belum dijalankan E2E/manual. |
| HOME-06 — pergantian ruang, error, tampilan dan akses | Hasil request dashboard lama diabaikan saat ruang berganti; retry, penyamaran nominal, dan larangan aksi tulis pada ruang arsip disediakan. | E2E auth/isolation lulus. RLS BU-01 lulus; cabut akses/arsip, keyboard, 320 px dan tema gelap untuk Beranda belum diuji manual. |
| [BU-12](PLAN.md#bu-12-belanjakan-split-dengan-dan-tanpa-envelope) | Belanjakan split dengan dan tanpa envelope | Menunggu | — | — |
| [BU-13](PLAN.md#bu-13-alokasikan-pemasukan-otomatis) | Alokasikan pemasukan otomatis | Menunggu | — | — |
| [BU-14](PLAN.md#bu-14-alokasikan-persentase-pemasukan) | Alokasikan persentase pemasukan | Keputusan | K03 | — |
| [BU-15](PLAN.md#bu-15-tutup-periode-dan-hitung-ulang-histori) | Tutup periode dan hitung ulang histori | Menunggu | — | — |
| [BU-16](PLAN.md#bu-16-tutup-beberapa-defisit-yang-bersaing) | Tutup beberapa defisit yang bersaing | Keputusan | K04 | — |

## 4. Pendanaan privat dan sinkronisasi

| ID | Tugas | Status | Keputusan | Bukti atau kendala |
| --- | --- | --- | --- | --- |
| [BU-17](PLAN.md#bu-17-sinkronkan-aktivitas-dua-anggota) | Sinkronkan aktivitas dua anggota | Menunggu | — | — |
| [BU-18](PLAN.md#bu-18-ajukan-pendanaan-pribadi) | Ajukan pendanaan pribadi | Menunggu | — | — |
| [BU-19](PLAN.md#bu-19-setujui-dan-terima-pendanaan-pribadi) | Setujui dan terima pendanaan pribadi | Menunggu | — | — |
| [BU-20](PLAN.md#bu-20-kembalikan-pendanaan-dari-sisi-pribadi) | Kembalikan pendanaan dari sisi pribadi | Keputusan | K05 | — |

## 5. Utang, tabungan dan tagihan

| ID | Tugas | Status | Keputusan | Bukti atau kendala |
| --- | --- | --- | --- | --- |
| [BU-21](PLAN.md#bu-21-catat-dan-lunasi-utang-atau-piutang) | Catat dan lunasi utang atau piutang | Menunggu | — | — |
| [BU-22](PLAN.md#bu-22-bayar-cicilan-terjadwal) | Bayar cicilan terjadwal | Keputusan | K06 | — |
| [BU-23](PLAN.md#bu-23-belanja-kredit-dan-lunasi-paylater) | Belanja kredit dan lunasi paylater | Keputusan | K07 | — |
| [BU-24](PLAN.md#bu-24-kembalikan-belanja-melalui-refund) | Kembalikan belanja melalui refund | Keputusan | K08 | — |
| [BU-25](PLAN.md#bu-25-setor-dan-tarik-tabungan) | Setor dan tarik tabungan | Menunggu | — | — |
| [BU-26](PLAN.md#bu-26-buka-catat-dari-tagihan-bulanan) | Buka Catat dari tagihan bulanan | Menunggu | — | — |
| [BU-27](PLAN.md#bu-27-kelola-inbox-dan-preferensi-sendiri) | Kelola inbox dan preferensi sendiri | Menunggu | — | — |

## 6. Struk, laporan dan PWA

| ID | Tugas | Status | Keputusan | Bukti atau kendala |
| --- | --- | --- | --- | --- |
| [BU-28](PLAN.md#bu-28-tinjau-hasil-ocr-sebelum-mencatat) | Scan struk, tinjau item dan alokasikan ke budget | Menunggu · MVP lanjutan | — | OCR membaca item, kuantitas, harga dan total; pengguna mengoreksi lalu memilih budget tiap item sebelum menyimpan satu transaksi pengeluaran. Belum diimplementasikan. |
| [BU-29](PLAN.md#bu-29-simpan-atau-hapus-foto-struk-privat) | Simpan atau hapus foto struk privat | Menunggu | — | — |
| [BU-30](PLAN.md#bu-30-baca-laporan-satu-atau-beberapa-workspace) | Baca laporan satu atau beberapa workspace | Menunggu | — | — |
| [BU-31](PLAN.md#bu-31-ekspor-laporan-terotorisasi) | Ekspor laporan terotorisasi | Menunggu | — | — |
| [BU-32](PLAN.md#bu-32-lanjutkan-draf-tanpa-koneksi) | Lanjutkan draf tanpa koneksi | Menunggu | — | — |
| [BU-33](PLAN.md#bu-33-pasang-pwa-dan-kunci-layar) | Pasang PWA dan kunci layar | Menunggu | — | — |
| [BU-34](PLAN.md#bu-34-terima-push-tanpa-bocor-data) | Terima push tanpa bocor data | Keputusan | K09 | — |
| [BU-35](PLAN.md#bu-35-cadangkan-dan-pulihkan-data) | Cadangkan dan pulihkan data | Keputusan | K10 | — |

## 7. Verifikasi dan kesiapan rilis

| ID | Tugas | Status | Keputusan | Bukti atau kendala |
| --- | --- | --- | --- | --- |
| [BU-36](PLAN.md#bu-36-buktikan-konsistensi-ledger-dan-laporan) | Buktikan konsistensi ledger dan laporan | Menunggu | — | — |
| [BU-37](PLAN.md#bu-37-buktikan-privasi-dan-aksesibilitas-lintas-perangkat) | Buktikan privasi dan aksesibilitas lintas perangkat | Menunggu | — | — |
| [BU-38](PLAN.md#bu-38-verifikasi-kesiapan-operasi-dan-identitas) | Verifikasi kesiapan operasi dan identitas | Keputusan | K11 | — |
| [BU-39](PLAN.md#bu-39-putuskan-kesiapan-rilis-mvp) | Putuskan kesiapan rilis MVP | Menunggu | — | — |

## Verifikasi rilis

Gunakan [pemetaan AC ke kasus](TEST_STRATEGY.md#jejak-penerimaan), [katalog kasus uji](TEST_CASES.md) dan [format bukti](TEST_STRATEGY.md#pencatatan-hasil-dan-keputusan-rilis) saat mencatat hasil aktual.

| Gate | Cakupan | Hasil awal | Bukti |
| --- | --- | --- | --- |
| BU-36 | AC1, AC3, AC4, AC5, AC6 | Belum diuji | — |
| BU-37 | AC2, AC7, AC8, perangkat, privasi dan aksesibilitas | Belum diuji | — |
| BU-38 | Aset asli, SMTP, push, kuota dan restore | Belum diverifikasi | — |
| BU-39 | [Seluruh gate PRD](PRD.md#release-gates) dan CI kandidat rilis | Belum dinilai | — |

Pemetaan [AC ke tugas](PLAN.md#cakupan-acceptance-criteria) menjadi acuan pengumpulan bukti. Status siap rilis tidak memberikan izin deployment.
