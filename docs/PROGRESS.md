# berUang — Progres implementasi MVP

**Checkpoint scope MVP · 23 Desember 2026**

[BU-01](PLAN.md#bu-01-masuk-pulihkan-sesi-dan-keluar), [BU-02](PLAN.md#bu-02-siapkan-ruang-keuangan-otomatis), [BU-04](PLAN.md#bu-04-alihkan-kepemilikan-dan-cabut-akses) selesai pada workspace kerja saat ini (belum ada commit rilis atau persetujuan deployment). **21 tugas selesai, 10 tugas dikeluarkan dari scope, 1 tugas dibatalkan, dan 7 tugas masih berada dalam scope**. Penyelesaian BU-03, BU-05–11, BU-13–16 serta BU-32–33 dikonfirmasi pengguna. BU-25–27 lulus tes slice lokal. BU-34 dinyatakan selesai oleh pemilik produk.

[R01, R02, K01 dan K02 disetujui](DECISIONS.md). BU-03 dan BU-05–16 yang ditandai selesai telah dikonfirmasi pengguna. BU-25–27 lulus tes lokal; BU-28–31 dan BU-37–39 masih perlu implementasi atau verifikasi sesuai status tabel. Pengujian akses direncanakan di [ACL-10 hingga ACL-12](TEST_CASES.md#acl-rls-dan-otorisasi).

**Berikutnya — BU-28 Struk.** BU-25–27 sudah diimplementasikan. Tes database lokal mencakup tabungan, reminder jatuh tempo dan inbox privat. Lint, typecheck, build dan uji unit dijalankan untuk perubahan ini. Tiga migrasi belum diterapkan ke Supabase remote; uji live/perangkat belum dilakukan.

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
| [BU-03](PLAN.md#bu-03-undang-dan-gabungkan-anggota) | Undang dan gabungkan anggota | Selesai (dikonfirmasi pengguna) | R01 | Pengguna menyatakan undangan anggota sudah diuji dan selesai. |
| [BU-04](PLAN.md#bu-04-alihkan-kepemilikan-dan-cabut-akses) | Alihkan kepemilikan dan cabut akses | Selesai | R02 | Implementasi RPC/UI transfer ownership, revoke, leave dan archive. Verifikasi manual remote: retry aman, akses setelah revoke tertutup, owner terakhir dilindungi, histori tetap ada. Automated test concurrency/RLS belum dibuat. |

## 2. Rekening dan jurnal harian

| ID | Tugas | Status | Keputusan | Bukti atau kendala |
| --- | --- | --- | --- | --- |
| [BU-05](PLAN.md#bu-05-buka-rekening-dengan-saldo-awal) | Buka rekening dengan saldo awal | Selesai (dikonfirmasi pengguna) | — | Pengguna menyatakan Rekening dan transaksi (BU-05–10) sudah diuji dan selesai. |
| [BU-06](PLAN.md#bu-06-catat-pemasukan-dan-belanja-tanpa-budget) | Catat pemasukan dan belanja tanpa budget | Selesai (dikonfirmasi pengguna) | — | Pengguna menyatakan Rekening dan transaksi (BU-05–10) sudah diuji dan selesai. |
| [BU-07](PLAN.md#bu-07-transfer-antar-rekening) | Transfer antar rekening | Selesai (dikonfirmasi pengguna) | — | Pengguna menyatakan Rekening dan transaksi (BU-05–10) sudah diuji dan selesai. |
| [BU-08](PLAN.md#bu-08-koreksi-dan-telusuri-transaksi) | Koreksi dan telusuri transaksi | Selesai (dikonfirmasi pengguna) | — | Pengguna menyatakan Rekening dan transaksi (BU-05–10) sudah diuji dan selesai. |
| [BU-09](PLAN.md#bu-09-rekonsiliasi-rekening) | Rekonsiliasi rekening | Selesai (dikonfirmasi pengguna) | — | Pengguna menyatakan Rekening dan transaksi (BU-05–10) sudah diuji dan selesai. |

## 3. Budget dan pergantian periode

| ID | Tugas | Status | Keputusan | Bukti atau kendala |
| --- | --- | --- | --- | --- |
| [BU-10](PLAN.md#bu-10-atur-periode-bersama) | Atur periode bersama | Selesai (dikonfirmasi pengguna) | — | Pengguna menyatakan Rekening dan transaksi (BU-05–10) sudah diuji dan selesai. |
| [BU-11](PLAN.md#bu-11-alokasikan-dana-ke-envelope) | Alokasi budget dan Beranda periode aktif | Selesai (dikonfirmasi pengguna) | K02 disetujui: dana tersedia memakai rekening aktif `cash`, `bank`, dan `e_wallet`; rekening arsip dan akun lawan dikecualikan | Pengguna menyatakan Budget dan penutupan periode (BU-11, BU-13–16) sudah diuji dan selesai. |

### Beranda · kesiapan QA

| Skenario | Implementasi | Hasil validasi saat ini |
| --- | --- | --- |
| HOME-01 — provisioning workspace dan landing | Provider menunggu sesi Auth sebelum `ensure_primary_workspace`; login biasa menuju `/`. | E2E auth/isolation desktop-mobile lulus 8/8. Race provisioning dua tab, undangan dan Auth real belum diuji ulang. |
| HOME-02 — periode dan hak owner/anggota | Hanya periode aktif ditampilkan di Beranda; histori lama tersedia di Laporan. | CI lulus. Boundary tanggal, zona berbeda, owner/anggota dan periode terjadwal belum diuji manual. |
| HOME-03 — ringkasan saldo dan arus | Dashboard memakai `get_dashboard`/`get_budget_overview`; rekening eligible disaring server. | Migrasi dan perhitungan dasar lulus tes PostgreSQL lokal BU-11. Skenario angka kas/transfer/rekonsiliasi terintegrasi penuh belum diuji manual. |
| HOME-04 — alokasi budget, retry dan pembatalan | Posting budget dan reversal memperbarui saldo secara atomik. | Tes PostgreSQL membuktikan reversal budget, retry alokasi, serta limit alokasi. Belum ada QA manual lewat UI. |
| HOME-05 — pintasan, detail, histori dan filter | Empat pintasan, maksimal 4 budget/3 rekening/5 transaksi; histori filter diterapkan sebelum limit dan memakai cursor tanggal/waktu/ID. | Tes unit cursor dan build lulus; uji >50 transaksi serta navigasi/detail live belum dijalankan E2E/manual. |
| HOME-06 — pergantian ruang, error, tampilan dan akses | Hasil request dashboard lama diabaikan saat ruang berganti; retry, penyamaran nominal, dan larangan aksi tulis pada ruang arsip disediakan. | E2E auth/isolation lulus. RLS BU-01 lulus; cabut akses/arsip, keyboard, 320 px dan tema gelap untuk Beranda belum diuji manual. |
| BU-12 | Belanja split dengan dan tanpa envelope | Dikeluarkan dari scope | K13 | Tidak termasuk MVP. |
| [BU-13](PLAN.md#bu-13-alokasikan-pemasukan-otomatis) | Alokasikan pemasukan otomatis | Selesai (dikonfirmasi pengguna) | — | Pengguna menyatakan Budget dan penutupan periode (BU-11, BU-13–16) sudah diuji dan selesai. |
| [BU-14](PLAN.md#bu-14-alokasikan-persentase-pemasukan) | Alokasikan persentase pemasukan | Selesai (dikonfirmasi pengguna) | K03 | Pengguna menyatakan Budget dan penutupan periode (BU-11, BU-13–16) sudah diuji dan selesai. |
| [BU-15](PLAN.md#bu-15-tutup-periode-dan-hitung-ulang-histori) | Tutup periode dan hitung ulang histori | Selesai (dikonfirmasi pengguna) | — | Pengguna menyatakan Budget dan penutupan periode (BU-11, BU-13–16) sudah diuji dan selesai. |
| [BU-16](PLAN.md#bu-16-tutup-beberapa-defisit-yang-bersaing) | Tutup beberapa defisit yang bersaing | Selesai (dikonfirmasi pengguna) | K04 | Pengguna menyatakan Budget dan penutupan periode (BU-11, BU-13–16) sudah diuji dan selesai. |

## 4. Fitur di luar scope

| ID | Tugas | Status | Keputusan | Bukti atau kendala |
| --- | --- | --- | --- | --- |
| BU-17 | Sinkronkan aktivitas dua anggota | Dikeluarkan dari scope | K13 | Tidak termasuk MVP. |
| BU-18 | Ajukan pendanaan pribadi | Dikeluarkan dari scope | K13 | Tidak termasuk MVP. |
| BU-19 | Setujui dan terima pendanaan pribadi | Dikeluarkan dari scope | K13 | Tidak termasuk MVP. |
| BU-20 | Kembalikan pendanaan pribadi | Dikeluarkan dari scope | K13 | Tidak termasuk MVP. |

## 5. Tabungan dan tagihan

| ID | Tugas | Status | Keputusan | Bukti atau kendala |
| --- | --- | --- | --- | --- |
| BU-21 | Utang/piutang | Dikeluarkan dari scope | K13 | Tidak termasuk MVP. |
| BU-22 | Cicilan | Dikeluarkan dari scope | K13 | Tidak termasuk MVP. |
| BU-23 | Kredit/paylater | Dikeluarkan dari scope | K13 | Tidak termasuk MVP. |
| BU-24 | Refund | Dikeluarkan dari scope | K13 | Tidak termasuk MVP. |
| [BU-25](PLAN.md#bu-25-setor-dan-tarik-tabungan) | Setor dan tarik tabungan | Selesai | — | Migrasi `202612230001_bu25_savings_goals.sql`; halaman `/savings`, goal, target, setoran, penarikan dan riwayat. Lulus: lint terarah, `npm run typecheck`, `npx vitest run src/features/savings/savings-service.test.ts` (2/2), `npm run build`, `npm run test:bu06` (termasuk BU-25: retry, saldo tersedia, penarikan berlebih, reversal, privasi anggota), dan `git diff --check`. Migrasi belum diterapkan ke remote; uji perangkat/live belum dilakukan. |
| [BU-26](PLAN.md#bu-26-buka-catat-dari-tagihan-bulanan) | Buka Catat dari tagihan bulanan | Selesai | — | Migrasi `202612230002_bu26_monthly_reminders.sql`; halaman `/reminders`; nama, nominal opsional, tanggal jatuh tempo lokal dan tombol Buka Catat yang hanya mengisi form. Tes PostgreSQL BU-26 mencakup hari 31 di Februari biasa/kabisat dan April, template, edit dan penolakan nonmember. Migrasi belum diterapkan ke remote. |
| [BU-27](PLAN.md#bu-27-kelola-inbox-dan-preferensi-sendiri) | Kelola inbox dan preferensi sendiri | Selesai | — | Migrasi `202612230003_bu27_inbox_notifications.sql`; halaman `/inbox`, notifikasi partner/budget/tagihan, status baca idempoten dan preferensi privat. Tes PostgreSQL BU-27 mencakup fanout, threshold, deduplikasi reminder dan ACL. Isi nominal tidak disalin ke inbox. Migrasi belum diterapkan ke remote. |

## 6. Struk, laporan dan PWA

| ID | Tugas | Status | Keputusan | Bukti atau kendala |
| --- | --- | --- | --- | --- |
| [BU-28](PLAN.md#bu-28-tinjau-hasil-ocr-sebelum-mencatat) | Input item suara atau scan struk, tinjau dan alokasikan ke budget | Implementasi lokal | K13 | Chat suara lokal mengisi beberapa item dari satu ucapan; budget item boleh kosong saat nama budget tidak dikenal, disertai pemberitahuan. Semua item dijurnal dalam satu transaksi atomik. Jalur OCR tetap tersedia. Migration tambahan lokal diuji; penerapan remote belum dikonfirmasi. |
| [BU-29](PLAN.md#bu-29-simpan-atau-hapus-foto-struk-privat) | Simpan atau hapus foto struk privat | Menunggu | — | — |
| [BU-30](PLAN.md#bu-30-baca-laporan-satu-atau-beberapa-workspace) | Baca laporan satu atau beberapa workspace | Menunggu | — | — |
| [BU-31](PLAN.md#bu-31-ekspor-laporan-terotorisasi) | Ekspor laporan terotorisasi | Menunggu | — | — |
| [BU-32](PLAN.md#bu-32-lanjutkan-draf-tanpa-koneksi) | Lanjutkan draf tanpa koneksi | Selesai (dikonfirmasi pengguna) | K12 | Pengguna menyatakan Offline dan PWA (BU-32–33) sudah diuji dan selesai. |
| [BU-33](PLAN.md#bu-33-pasang-pwa-dan-kunci-layar) | Pasang PWA dan kunci layar | Selesai (dikonfirmasi pengguna) | K12 | Pengguna menyatakan Offline dan PWA (BU-32–33) sudah diuji dan selesai. |
| [BU-34](PLAN.md#bu-34-terima-push-tanpa-bocor-data) | Terima push tanpa bocor data | Selesai (dinyatakan pengguna) | K09 | Dinyatakan selesai oleh pengguna; bukti perangkat/provider tidak dicatat di tracker ini. |
| [BU-35](PLAN.md#bu-35-cadangkan-dan-pulihkan-data-dibatalkan) | Cadangkan dan pulihkan data | Dibatalkan | K10 | Pemilik produk membatalkan scope melalui K10. Aplikasi belum menyediakan mekanisme backup; bukan release gate. |

## 7. Verifikasi dan kesiapan rilis

| ID | Tugas | Status | Keputusan | Bukti atau kendala |
| --- | --- | --- | --- | --- |
| BU-36 | Pembuktian konsistensi ledger/laporan | Dikeluarkan dari scope | K13 | Tidak termasuk MVP. |
| [BU-37](PLAN.md#bu-37-buktikan-privasi-dan-aksesibilitas-lintas-perangkat) | Buktikan privasi dan aksesibilitas lintas perangkat | Menunggu | — | — |
| [BU-38](PLAN.md#bu-38-verifikasi-kesiapan-operasi-dan-identitas) | Verifikasi kesiapan operasi dan identitas | Keputusan | K11 | — |
| [BU-39](PLAN.md#bu-39-putuskan-kesiapan-rilis-mvp) | Putuskan kesiapan rilis MVP | Menunggu | — | — |

## Verifikasi rilis

Gunakan [pemetaan AC ke kasus](TEST_STRATEGY.md#jejak-penerimaan), [katalog kasus uji](TEST_CASES.md) dan [format bukti](TEST_STRATEGY.md#pencatatan-hasil-dan-keputusan-rilis) saat mencatat hasil aktual.

| Gate | Cakupan | Hasil awal | Bukti |
| --- | --- | --- | --- |
| BU-36 | Dikeluarkan dari scope melalui K13 | Tidak berlaku | — |
| BU-37 | AC2, AC7, AC8, perangkat, privasi dan aksesibilitas | Belum diuji | — |
| BU-38 | Aset asli, SMTP, push dan kuota | Belum diverifikasi | — |
| BU-39 | [Seluruh gate PRD](PRD.md#release-gates) dan CI kandidat rilis | Belum dinilai | — |

Pemetaan [AC ke tugas](PLAN.md#cakupan-acceptance-criteria) menjadi acuan pengumpulan bukti. Status siap rilis tidak memberikan izin deployment.
