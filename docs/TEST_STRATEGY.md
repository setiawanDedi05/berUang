# berUang — Strategi pengujian berbasis risiko

**Status awal** — Rencana pengujian. Belum ada implementasi, eksekusi, hasil lulus, atau izin rilis. Gunakan [katalog kasus](TEST_CASES.md) saat mengerjakan satu [tugas BU](PLAN.md). Simpan hasil aktual di [tracker](PROGRESS.md#verifikasi-rilis).

## Urutan dan alasan prioritas

Dampak dinilai dari akibat terburuk yang masuk akal. Peluang adalah perkiraan kualitatif berdasarkan frekuensi alur dan banyaknya batas sistem yang terlibat, tanpa data insiden produksi. **P0** mencakup kegagalan yang dapat mengubah saldo secara keliru, merusak histori atau membuka data tanpa hak meskipun jarang. **P1** mencakup kegagalan fungsi utama, aksesibilitas, pemulihan dan kesiapan rilis lain. **P2** untuk kualitas yang dapat diukur tanpa mengubah kebenaran atau akses. Prioritas menentukan urutan uji. Kriteria wajib PRD tetap berlaku pada semua tingkat.

| Risiko | Dampak / peluang | Alasan dan bukti utama |
| --- | --- | --- |
| P0 · Saldo atau laporan salah | Kritis / tinggi | Satu posting menyentuh beberapa catatan. Cocokkan jurnal, entri reservasi dan hasil replay independen sampai per tanggal. |
| P0 · Duplikasi atau commit parsial | Kritis / tinggi | Pengguna bersama, retry dan sinyal putus dapat bertemu. Tahan lock, variasikan urutan, hilangkan respons dan periksa efek yang benar-benar tersimpan. |
| P0 · Akses lintas akun | Kritis / tinggi | Perubahan role, perangkat bersama, query langsung dan kanal turunan dapat mengabaikan filter layar. Bandingkan sesi berhak dan terlarang atas data yang sama. |
| P0 · Pendanaan satu sisi atau tujuan bocor | Kritis / sedang | Dua batas otorisasi terlibat dalam satu tindakan. Periksa kedua jurnal, izin consent dan proyeksi tiap pihak. |
| P0 · Histori berubah tanpa jejak | Kritis / sedang | Koreksi dapat mengubah beberapa penutupan. Bandingkan semua periode sebelum dan sesudah serta revisi yang ditautkan. |
| P0 · Draf menjadi transaksi atau data lama terbuka | Kritis / sedang | Status koneksi dan sesi dapat berubah di tengah pengiriman. Bedakan belum terkirim, hasil tak diketahui dan sudah commit. |
| P1 · Alur tidak tuntas atau sulit diakses | Besar / tinggi | Periksa form, OCR, pengingat, akses keyboard, pesan kesalahan, instalasi dan delivery pada perangkat sasaran. Naikkan ke P0 bila uang atau privasi terdampak. |
| P2 · Friksi dan waktu interaksi | Terbatas / sedang | Ukur waktu Catat dari form terbuka, rekam perangkat, koneksi, jumlah percobaan dan langkah yang memperlambat. Target PRD bukan SLA. |

## Pemilihan regresi

**Pemeriksaan awal untuk perubahan berisiko tinggi.** Dahulukan FIN-04 dan FIN-06 (split dan rollback), BUD-07 (saldo historis), FIN-09 (utang), ACL-01 dan ACL-06 (akses langsung dan event), WAL-03 (dua sisi), RACE-01 dan RACE-03 (persaingan dan retry), OFF-03 (ganti akun), DOC-01 dan DOC-05 (konfirmasi dan ekspor). Pilihan ini memberi sinyal awal untuk AC1–AC8. Lanjutkan dengan seluruh regresi terdampak di bawah. Prioritaskan bagian yang sudah bisa diuji dan laporkan ketergantungan yang tertahan.

Untuk [keputusan akses](DECISIONS.md#jejak-verifikasi), dahulukan ACL-10 (pratinjau), ACL-11 (alih owner) dan ACL-12 (hak per aksi). Uji dua urutan commit di RACE-08 dan alur pengguna di E2E-01. Bandingkan respons API, hak di database dan kontrol UI dengan sesi yang sama sebelum dan sesudah perubahan role. Catat hasil per RPC dan per aktor.

1. **Saat satu slice berubah**, ambil seluruh kasus yang menyebut ID BU itu di [katalog](TEST_CASES.md), termasuk kasus lintas fitur yang sudah dapat dijalankan. Sertakan jalur berhasil, gagal dan akses ditolak. Catat prasyarat yang belum tersedia. Rujuk [syarat selesai](PLAN.md#syarat-selesai-setiap-tugas) untuk lint, typecheck, build, review migrasi dan tes yang relevan.
2. **Sebelum menggabungkan perubahan bersama**, perluas menurut tabel berikut. Jalankan gabungan baris bila beberapa batas tersentuh. Setelah perbaikan, reproduksi kasus asal lalu uji varian berdekatan dan regresi terdampak. Jangan mengubah kegagalan menjadi lulus karena percobaan ulang kebetulan berhasil.
3. **Untuk kandidat MVP**, jalankan seluruh kasus yang berlaku pada revisi aplikasi, skema, policy dan konfigurasi yang sama. Sertakan bukti perangkat dan [release gates PRD](PRD.md#release-gates). Backup/restore tidak menjadi gate saat ini sesuai K10. Catat ulang validitas bukti jika revisi berubah.

| Perubahan | Perluas ke |
| --- | --- |
| Ledger, budget, versi, aturan waktu atau perhitungan laporan | Seluruh FIN dan BUD, konkurensi RACE, konservasi WAL, ekspor dan E2E finansial. Ulangi koreksi serta pembatalan untuk setiap jenis posting yang terdampak. |
| Auth, grant, RLS, view, RPC, storage, keanggotaan atau redaksi | Seluruh ACL dan WAL, revoke di RACE, pergantian akun OFF, OCR/ekspor DOC, kanal perangkat dan E2E privasi. Uji role asli melalui API. |
| Idempotensi, lock, retry, outbox atau jaringan | Seluruh RACE dan OFF, kegagalan atomik FIN/WAL, undangan, notifikasi dan pengiriman ulang setelah pemulihan. |
| Cache, PWA, shell, navigasi atau UI bersama | OFF, seluruh E2E, masking, instalasi dan aksesibilitas. Periksa pula query ulang dengan sesi baru. |
| Fitur lokal lain | Kasus BU terkait, kontrak data yang dipakai dan E2E yang melewati fitur. Bila perubahan menyentuh keuangan atau akses, tambahkan baris di atas. |

## Lapisan pengujian dan batas bukti

| Kode | Lingkungan dan bukti yang dikumpulkan |
| --- | --- |
| UNIT | Vitest untuk parsing IDR, pemetaan DTO, tanggal dan transisi draf. Testing Library untuk form, fokus, pesan, retry dan state. Gunakan hasil contoh tetap. Tes ini tidak membuktikan aturan server. |
| DB | PostgreSQL terisolasi dengan skema, grant, policy, constraint dan RPC kandidat. Periksa fakta dan proyeksi sebelum/sesudah, termasuk setelah rollback. Tempat tes yang direncanakan `supabase/tests`. |
| API | Supabase dengan sesi pengguna yang berbeda. Periksa status, kode, bentuk respons, daftar field, visibilitas per kanal dan efek persisten. Gunakan [kontrak API](SUPABASE_CONTRACTS.md#uji-kontrak). |
| CON | Dua koneksi independen ke database yang sama, identitas dan transaksi terpisah. Rekam urutan perolehan lock, hasil tiap sesi dan hasil pembacaan baru setelah keduanya selesai. |
| WEB | Playwright melalui build statis dan backend uji, konteks browser terpisah atau profil yang sengaja dipakai bergantian. Tempat tes yang direncanakan `tests/e2e`. Amati UI, request, hasil refetch dan cache. |
| DEV | Uji perangkat dan layanan uji nyata untuk kamera, instalasi, WebAuthn bila tersedia, push termasuk iOS Home Screen serta SMTP. Catat OS, browser, mode instalasi serta izin. Mock dan emulasi tidak membuktikan penerimaan pesan atau perilaku perangkat fisik. |

## Data dan pembanding

- Gunakan lingkungan uji terisolasi dan ID sintetis baru per kasus. **F** adalah workspace keluarga. **A** owner F, **B** dan **C** anggota aktif, **D** mantan anggota dengan sesi lama, **X** pengguna terautentikasi tanpa hubungan, **Ø** tanpa sesi. **PB** dan **PA** workspace pribadi milik B dan A. Hanya B boleh membaca PB. Siapkan penerima lain tanpa akses sumber untuk uji consent terbatas. Setiap perpindahan role harus eksplisit.
- Buat penanda sintetis berbeda pada catatan, merchant, kategori, struk dan audit PB. Gunakan pembacaan positif oleh B sebagai kontrol. Periksa **struktur, nilai, jumlah, status dan keberadaan event** pada kanal terlarang, termasuk perubahan agregat ketika hanya PB yang berubah. Tidak cukup mencari teks penanda saja.
- Angka di katalog adalah rupiah bulat, titik sebagai pemisah ribuan. Semua request uang memakai string kanonis. Nilai awal tiap kasus berdiri sendiri. Siapkan saldo awal melalui fakta seimbang, tanpa transaksi tak terkait. Untuk contoh dana bebas, jumlah kas eligible pada rumus B1 adalah input sintetis yang sudah ditentukan. Pemilihan jenis rekening eligible tetap mengikuti K02.
- Gunakan periode lokal berturutan Januari, Februari dan Maret 2026 dengan zona Asia/Jakarta kecuali kasus menyatakan lain. Tetapkan waktu server terkendali untuk batas undangan, hari terakhir bulan dan pergantian zona. Uji ulang rentang custom inklusif.
- Pisahkan identitas penyiap fixture dan pemeriksa fakta internal dari pengguna yang sedang diuji. Jalankan cek akses melalui peran setara klien dengan RLS aktif. Gunakan pembaca internal terisolasi hanya untuk membandingkan fakta setelah aksi. Jangan memakai hasil simulasi UI atau akses service role sebagai bukti RLS.

### Pemeriksaan wajib sesudah mutasi

| Aturan | Pembanding independen |
| --- | --- |
| [J1–J3](DATABASE.md#jurnal-dan-koreksi) | Periksa akun dan tanda sesuai jenis, jumlah sisi positif dan negatif, minimal dua entri dan total nol per header uang. Perubahan reservasi murni tidak menyentuh rekening. Hitung saldo per titik efektif dan batas kredit. Net worth menjumlahkan aset dan piutang dikurangi kewajiban masing-masing sekali. |
| [J4–J5](DATABASE.md#jurnal-dan-koreksi) | Bandingkan penjumlahan seluruh entri bertanda termasuk pembalik dengan replay versi bisnis aktif secara terpisah. Cocokkan saldo, split, akun, outstanding, histori aktor dan laporan. Jangan menggunakan proyeksi yang sedang diuji sebagai nilai harapan. |
| [B1–B5](DATABASE.md#budget-dan-periode) | Hitung kas eligible dikurangi saldo positif tiap envelope dan seluruh goal. Pisahkan jumlah defisit. Batasi dana tersedia minimal nol. Bandingkan hasil otomatis, saldo masuk dan revisi untuk setiap periode terdampak dengan aturan historis. |
| [F1–F4](DATABASE.md#pendanaan-privat) | Pending tidak mengubah uang. Saat posted, dua header lokal seimbang, satu pasangan, jumlah delta kas dan kliring antarsisi masing-masing nol. Tidak ada akses baru atau konsumsi. |
| [R1–R3](DATABASE.md#akses-dan-rls) | Uji setiap jalur terpublikasi dengan kontrol positif, aktor tanpa hak, ID asing dan ID tidak ada. Cocokkan allowlist sebelum agregasi, setelah pagination dan saat retry. |
| [T1–T2](DATABASE.md#transaksi-rpc-dan-konkurensi) | Bandingkan header, entri, split, reservasi, versi, pasangan, proyeksi, audit, key dan outbox. Penolakan atau rollback tidak meninggalkan efek perintah itu. Retry sah tidak menambah efek. Catatan percobaan keamanan terpisah dari audit sukses. |

### Protokol konkurensi dan gangguan

1. Mulai S1 dan S2 dari fixture yang sama. Gunakan key berbeda kecuali kasus retry. Tahan S1 setelah mendapat lock sasaran, mulai S2 dan pastikan S2 telah mencoba operasi sebelum melepas S1. Gunakan koordinasi eksplisit, bukan sekadar jeda waktu.
2. Uji S1 commit dahulu, tukar urutan untuk S2, lalu ulangi dengan pemegang lock pertama rollback. Baca hasil akhir dari sesi ketiga. Periksa hasil setara salah satu urutan serial yang sah. Bila pemegang lock rollback, operasi berikutnya memakai keadaan sebelum percobaan itu.
3. Pada jalur atomik, picu kegagalan terkontrol setelah penulisan awal, menjelang outbox dan saat validasi commit di lingkungan uji. Bandingkan dengan snapshot awal. Sesi lain tidak boleh membaca keadaan setengah jadi. Setelah rollback, key yang sama boleh dipakai untuk request identik.
4. Bedakan rollback yang terkonfirmasi dari respons hilang **sesudah** commit. Yang pertama boleh diulang seluruhnya dengan key sama. Yang kedua harus menemukan hasil awal setelah cek akses ulang. Periksa juga tidak ada notifikasi ganda. Untuk pengamatan event negatif, kirim event kontrol berhak pada kanal yang aktif dan tunggu pemrosesan antrean selesai.

## Jejak penerimaan

Pemetaan ke [PRD](PRD.md#acceptance-criteria) dan [tugas implementasi](PLAN.md#cakupan-acceptance-criteria). Contoh penulisan **FIN 04–06** berarti FIN-04 sampai FIN-06 di [katalog](TEST_CASES.md). Setiap AC memerlukan pembuktian di lapisan yang sesuai dan melalui alur pengguna.

| PRD | Hasil wajib | Kasus terkait | Gate |
| --- | --- | --- | --- |
| AC1 | Saldo aman saat posting bersamaan dan retry | [FIN 01–02, 06](TEST_CASES.md#fin-jurnal-dan-kewajiban) · [ACL 04](TEST_CASES.md#acl-rls-dan-otorisasi) · [WAL 04](TEST_CASES.md#wal-dompet-pribadi) · [RACE 01–10](TEST_CASES.md#race-konkurensi-dan-idempotensi) · [OFF 02](TEST_CASES.md#off-offline-dan-sesi) · [E2E 02](TEST_CASES.md#e2e-alur-pengguna-lengkap) | BU-36 |
| AC2 | Isolasi PB di seluruh kanal dan batas akses workspace | [ACL 01–12](TEST_CASES.md#acl-rls-dan-otorisasi) · [WAL 01–03, 05–07](TEST_CASES.md#wal-dompet-pribadi) · [RACE 04, 08](TEST_CASES.md#race-konkurensi-dan-idempotensi) · [OFF 03–05](TEST_CASES.md#off-offline-dan-sesi) · [DOC 03–05](TEST_CASES.md#doc-struk-dan-ekspor) · [E2E 01, 03, 07, 09](TEST_CASES.md#e2e-alur-pengguna-lengkap) | BU-37 |
| AC3 | Konservasi transfer pribadi 1.500.000 | [BUD 08](TEST_CASES.md#bud-budget-dan-periode) · [ACL 06](TEST_CASES.md#acl-rls-dan-otorisasi) · [WAL 01–07](TEST_CASES.md#wal-dompet-pribadi) · [RACE 03, 07](TEST_CASES.md#race-konkurensi-dan-idempotensi) · [DOC 04](TEST_CASES.md#doc-struk-dan-ekspor) · [E2E 03](TEST_CASES.md#e2e-alur-pengguna-lengkap) | BU-36 |
| AC4 | Pengeluaran 150.000, split dan rollback | [FIN 01–07, 13](TEST_CASES.md#fin-jurnal-dan-kewajiban) · [BUD 01–04](TEST_CASES.md#bud-budget-dan-periode) · [ACL 02–03](TEST_CASES.md#acl-rls-dan-otorisasi) · [RACE 02](TEST_CASES.md#race-konkurensi-dan-idempotensi) · [E2E 02, 10](TEST_CASES.md#e2e-alur-pengguna-lengkap) | BU-36 |
| AC5 | Rollover, backdate dan audit | [FIN 07–08, 12–13](TEST_CASES.md#fin-jurnal-dan-kewajiban) · [BUD 01–09](TEST_CASES.md#bud-budget-dan-periode) · [RACE 05–06](TEST_CASES.md#race-konkurensi-dan-idempotensi) · [OFF 05](TEST_CASES.md#off-offline-dan-sesi) · [E2E 04](TEST_CASES.md#e2e-alur-pengguna-lengkap) | BU-36 |
| AC6 | Pokok, kewajiban dan net worth | [FIN 09–13](TEST_CASES.md#fin-jurnal-dan-kewajiban) · [RACE 09](TEST_CASES.md#race-konkurensi-dan-idempotensi) · [E2E 05](TEST_CASES.md#e2e-alur-pengguna-lengkap) | BU-36 |
| AC7 | Draf offline dan pergantian akun | [ACL 08–09](TEST_CASES.md#acl-rls-dan-otorisasi) · [RACE 10](TEST_CASES.md#race-konkurensi-dan-idempotensi) · [OFF 01–06](TEST_CASES.md#off-offline-dan-sesi) · [E2E 01, 06–09](TEST_CASES.md#e2e-alur-pengguna-lengkap) | BU-37 |
| AC8 | Konfirmasi OCR dan scope ekspor | [FIN 03](TEST_CASES.md#fin-jurnal-dan-kewajiban) · [ACL 07](TEST_CASES.md#acl-rls-dan-otorisasi) · [WAL 05](TEST_CASES.md#wal-dompet-pribadi) · [DOC 01–06](TEST_CASES.md#doc-struk-dan-ekspor) · [E2E 03, 06, 08](TEST_CASES.md#e2e-alur-pengguna-lengkap) | BU-37 |

## Ketergantungan keputusan

Gunakan [daftar K02–K11](PLAN.md#keputusan-terbuka) bersama [batas operasi](SUPABASE_CONTRACTS.md#batas-keputusan). K10 membatalkan backup/restore dari scope. Kasus yang mempunyai prasyarat K tetap dapat menguji invariant yang sudah pasti. Untuk varian yang belum tersedia, pastikan aksi tidak diterbitkan atau ditolak tanpa efek dengan `UNSUPPORTED_OPERATION` pada RPC yang berlaku. Catat hasil negatif itu terpisah dari jalur positif yang masih tertahan.

- K02 menentukan rekening eligible. Contoh rumus dengan kas diketahui tidak membuktikan pemilihan rekening.
- K03–K08 memerlukan contoh nilai dan hasil yang disetujui untuk persentase, defisit bersaing, pengembalian pribadi, cicilan, pengakuan kredit serta refund. Jangan menebak cara pembagian, TTL pengajuan privat atau biaya. Ulangi varian lintas fitur setelah keputusan dicatat.
- K09 sudah diputuskan: uji kepemilikan endpoint, revoke, pergantian akun, rincian push anggota bersama, serta penolakan data private workspace. K10 dibatalkan. K11 tetap memerlukan bukti operasi serta aset. Uji session dan RLS yang independen tetap berjalan. Layanan berbayar dan deployment memerlukan persetujuan tersendiri.

## Pencatatan hasil dan keputusan rilis

Catat satu hasil per ID dan varian pada revisi yang diuji. Hubungkan ringkasannya ke [tracker BU](PROGRESS.md) tanpa mengubah status tugas hanya karena skenarionya telah ditulis.

| Kolom bukti | Isi |
| --- | --- |
| Identitas | ID kasus dan varian, BU, AC, prioritas, revisi aplikasi dan skema/policy, waktu serta lingkungan |
| Kondisi | Fixture sintetis, peran, versi, urutan sesi, perangkat, koneksi, gangguan dan keputusan K bila ada |
| Pembanding | Hasil harapan, hasil aktual per kanal, selisih saldo atau jumlah efek, status RPC dan temuan tanpa rahasia |
| Disposisi | Belum diuji, Lulus, Gagal atau Terhambat. Sertakan lokasi bukti tersanitasi, alasan, tindak lanjut dan hasil uji ulang bila ada |

- **BU-36** memerlukan pemeriksaan finansial AC1, AC3–AC6, termasuk konkurensi, rollback, replay dan pembandingan proyeksi. **BU-37** memerlukan AC2, AC7, AC8, pengujian lintas peran, aksesibilitas dan perangkat. Gunakan minimal dua akun berbeda serta anggota ketiga, owner dan akses dicabut.
- **BU-38** memerlukan bukti logo asli, ikon, SMTP, push scheduler dan kuota. **BU-39** meninjau bukti pada kandidat yang sama, termasuk build statis, lint, typecheck, unit, integrasi, SQL/RLS, E2E serta review migrasi.
- Tahan rilis jika ada AC atau gate wajib gagal, terhambat atau belum dibuktikan, temuan keamanan kritis terbuka, atau inkonsistensi ledger. Tindak lanjuti kegagalan P0 sebelum menyatakan alur aman. Catat dampak dan tindak lanjut temuan lain. Persentase lulus keseluruhan tidak menggantikan bukti per AC. Keputusan layak rilis tidak mengizinkan deployment.
