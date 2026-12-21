# Audit spesifikasi berUang

Tanggal: 19 Desember 2026. Audit dokumen saja; tidak mengubah implementasi atau menetapkan aturan finansial baru.

Scope: AGENTS.md, PRD.md, DESIGN.md, ARCHITECTURE.md, BRAND.md, PROMPTS.md. Referensi baris mengacu pada dokumen saat audit. Semua dokumen tersebut masih untracked pada working tree; `git diff` tidak menampilkan baseline pembanding. Temuan di bawah adalah kontradiksi atau kekurangan kontrak spesifikasi, bukan bukti bug implementasi. Tidak mengakses referensi logo eksternal, memvalidasi harga/kuota provider, atau mengaudit aset/kode/deployment.

Prioritas: **P1** harus diselesaikan sebelum slice terkait diimplementasikan atau dirilis; **P2** perlu ditutup sebelum acceptance/release terkait. Tidak ada pertanyaan yang menghalangi pencatatan audit ini. Keputusan produk yang diperlukan dicatat per temuan, bukan diasumsikan.

## Kontradiksi dan aturan kerja

### A01 — P2 — Instruksi penggunaan logo bertentangan

**Rujukan:** AGENTS.md:15; docs/PRD.md:39; docs/DESIGN.md:35; docs/BRAND.md:3–9.

BRAND menyebut draft geometri baru yang belum disetujui, tetapi langsung memerintahkan penggunaan aset tersebut. Tiga dokumen lain melarang penggantian/rekonstruksi dan mewajibkan wordmark sementara. Agen dapat memasang logo yang belum disetujui. Selaraskan BRAND dengan keputusan resmi; tandai draft sebagai tidak boleh digunakan sampai disetujui. Verifikasi referensi manifest/icon setelah keputusan aset, tanpa menganggap nama file membuktikan persetujuan.

### A02 — P2 — Aturan ketergantungan dan hierarki spesifikasi belum tegas

**Rujukan:** AGENTS.md:4,15; docs/ARCHITECTURE.md:2; docs/PRD.md:44; docs/PROMPTS.md:5,26.

Frasa “justification/approval” tidak menentukan apakah alasan saja cukup untuk dependensi baru. Arsitektur sudah memilih banyak library, sedangkan belum jelas apakah pemilihan itu mengizinkan pemasangannya. Selain logo, tidak ada aturan resolusi konflik atau daftar keputusan belum final; PRD berlabel FINAL masih memuat usulan/asumsi. Tetapkan prioritas dokumen, status keputusan dan batas otorisasi dependensi; layanan berbayar/deployment tetap mengikuti persetujuan eksplisit yang sudah diwajibkan.

## Invariants finansial

### A03 — P1 — Kontrak jurnal belum lengkap untuk membuktikan konservasi

**Rujukan:** docs/PRD.md:11–15,25–28; docs/ARCHITECTURE.md:5–6,9.

Ledger immutable dan pasangan jurnal transfer sudah diwajibkan, tetapi belum ada matriks posting per jenis transaksi, konvensi tanda, akun lawan atau persamaan konservasi yang mencakup opening, adjustment, refund, kredit, utang dan reversal. Model logis juga belum menjelaskan hubungan transaksi asal/pengganti dan dua sisi funding. Tanpa kontrak ini, saldo bisa konsisten lokal tetapi aset/kewajiban atau laporan salah. Dokumentasikan posting dan referensi pembalik yang dapat diaudit; uji konservasi transfer serta pembalikan tepat sekali, tanpa memaksakan semua transaksi bernilai jumlah nol hanya pada rekening kas.

### A04 — P1 — Dana tersedia belum terdefinisi saat defisit dan reservasi bertemu

**Rujukan:** docs/PRD.md:13,16; docs/ARCHITECTURE.md:6.

Rumus unallocated mengurangi reservasi envelope/tabungan, tetapi tidak menentukan apakah envelope negatif mengurangi total reservasi atau dicatat sebagai defisit terpisah. Belum jelas rekening mana yang eligible, bagaimana dana tabungan bisa dibelanjakan, dan apakah reservasi mengikat rekening tertentu. Overspend dapat tanpa sengaja menciptakan dana yang dapat dialokasikan ulang. Tetapkan persamaan kas, reservasi dan defisit serta transisi setelah spending, refund, penarikan tabungan dan funding. Uji kombinasi beberapa rekening/envelope, overspend dan tabungan; jangan hanya menguji satu saldo.

### A05 — P1 — Kredit/paylater berisiko dihitung dua kali dalam net worth dan expense

**Rujukan:** docs/PRD.md:12,15,19,28; docs/ARCHITECTURE.md:5–6.

PRD memasukkan rekening kredit dan kewajiban, tetapi tidak menentukan apakah saldo kredit negatif dan debt merepresentasikan kewajiban yang sama. Paylater mengakui kewajiban saat beli dan cash expense saat bayar; belum jelas laporan kategori/budget mengakui belanja kapan. Tetapkan representasi tunggal kewajiban serta pemisahan laporan kas, konsumsi, pokok dan biaya. Contoh acceptance harus mencakup pembelian kredit, pembayaran sebagian, pelunasan dan refund, dengan net worth serta expense yang tidak ganda.

### A06 — P1 — Utang/piutang dan refund belum memiliki aturan lifecycle lengkap

**Rujukan:** docs/PRD.md:14–15; docs/ARCHITECTURE.md:5,9.

Belum ditentukan pencatatan saldo utang awal versus pencairan baru, pemisahan pokok/biaya, kelebihan pembayaran, pembatalan pembayaran dan refund parsial/berulang. Refund belum wajib merujuk transaksi asal atau dibatasi nilai yang dapat dikembalikan, termasuk setelah periodenya tutup. Tetapkan keputusan tersebut dan dampaknya pada outstanding, kas, budget serta laporan; uji refund kumulatif, reversal pembayaran, dan saldo awal tanpa kas fiktif.

### A07 — P1 — Pendanaan privat belum memiliki state machine dan aturan consent

**Rujukan:** docs/PRD.md:8,25,44; docs/ARCHITECTURE.md:5–6,9,12; docs/DESIGN.md:18,32.

Ada RPC pengajuan dan acceptance, tetapi kapan dana didebit/dicadangkan belum ditetapkan. Tidak ada expiry, cancel/reject, perlakuan saldo habis saat acceptance, pencabutan anggota atau perubahan nominal setelah consent. UI “dana dialokasikan” juga dapat menyamakan pending dengan posted. Tentukan transisi dan kewenangan kedua pihak; consent mengikat nominal/sumber/tujuan tertentu. Uji accept/cancel/retry bersamaan dan pencabutan akses, dengan debit/kredit atomik hanya sesuai status final yang disepakati.

### A08 — P1 — Backdate, periode tutup dan reversal belum konsisten sebagai kontrak

**Rujukan:** docs/PRD.md:13–14,27,43; docs/ARCHITECTURE.md:6,9.

Periode dilarang overlap tetapi gap, batas tanggal inklusif/eksklusif, urutan transaksi pada tanggal sama, reopen dan posting ke periode tutup belum ditetapkan. Backdate/reversal dapat mengubah saldo historis, limit kredit, rollover dan rule otomatis; belum jelas apakah semuanya direplay atau dikoreksi dengan jurnal tambahan. Definisikan cutoff timezone dan hasil deterministik, termasuk perubahan periode/timezone. Uji batas bulan/tahun, gap, close versus posting bersamaan, serta pembatalan transaksi lama yang dananya sudah dipakai.

### A09 — P1 — Idempotency dan locking belum mencakup semua invariant bersama

**Rujukan:** docs/PRD.md:18,23; docs/ARCHITECTURE.md:6,9.

Unique key per workspace belum menjelaskan retry dengan payload berbeda, key antaranggota/operasi, penyimpanan hasil, atau replay setelah akses dicabut. Lock rekening/budget saja belum mencakup unallocated workspace, savings, debt, periode dan funding dua workspace. Dua alokasi pada budget berbeda dapat menghabiskan dana tersedia yang sama. Tetapkan scope/fingerprint key, recheck akses saat replay dan protokol lock untuk seluruh sumber daya bersama. Uji double allocation, debt overpayment, funding lintas workspace, close/backdate dan respons hilang setelah commit.

### A10 — P1 — Integer IDR belum dijaga di batas JavaScript dan perhitungan persentase

**Rujukan:** AGENTS.md:5; docs/PRD.md:11,13–14; docs/ARCHITECTURE.md:2,5–6,9.

PostgreSQL bigint melampaui integer aman JavaScript. Transport RPC/JSON, parsing form, agregasi/export, batas nominal dan overflow belum ditentukan. Rule persentase juga belum punya pembulatan, sisa rupiah, tie-break priority atau perlakuan refund/retry pemasukan. Tentukan representasi uang end-to-end dan aturan rounding deterministik; uji batas integer aman, split besar, nominal invalid dan alokasi pecahan tanpa uang tercipta/hilang.

## Privasi dan keamanan

### A11 — P1 — Matriks akses dan lifecycle owner belum cukup eksplisit

**Rujukan:** docs/PRD.md:8,24,47; docs/ARCHITECTURE.md:5,9,12; docs/DESIGN.md:13–14.

“Active membership on every tenant table” tidak membedakan hak per aksi, workspace pribadi yang dapat/tidak dapat diundang, atau akses non-tenant seperti profiles dan push_subscriptions. Model memiliki owner_id sekaligus role tanpa invariant sinkronisasi. Transfer ownership/leave/archive tidak tercantum dalam RPC, dan revoke dapat bersaing dengan write/ownership transfer. Tentukan matriks baca/tulis/admin, invariant owner aktif dan operasi lifecycle; uji anggota biasa mengubah role, invite ke workspace pribadi, owner terakhir keluar dan revoke bersamaan dengan mutation.

### A12 — P1 — Riwayat funding dapat membocorkan identitas/relasi privat

**Rujukan:** docs/PRD.md:8,24; docs/ARCHITECTURE.md:5–6,12; docs/DESIGN.md:18.

private_funding menyimpan destination_workspace_id sedangkan sumber hanya berhak summary tersanitasi. Belum ada whitelist field summary, aturan penyembunyian FK/ID/error, ataupun scope actor/profile pada audit dan laporan. RLS tingkat baris saja tidak menyembunyikan kolom pada baris yang boleh dibaca. Definisikan read model/view/RPC terbatas dan redaksi error/event; uji query langsung, join, export, audit, realtime dan notifikasi agar sumber hanya memperoleh informasi transfer yang diizinkan.

### A13 — P1 — Cache, signed URL dan app lock belum punya threat model operasional

**Rujukan:** docs/PRD.md:18,20,29; docs/ARCHITECTURE.md:2,12; docs/DESIGN.md:5,32.

Pembersihan saat revocation detection mengakui keterbatasan offline, tetapi TTL, pemisahan cache per user/workspace, pengecualian service worker, draft/receipt blob dan perilaku perangkat bersama belum ditentukan. Signed URL yang sudah terbit juga dapat tetap berlaku setelah logout/revoke. Hide nominal bukan proteksi cache. Tentukan data persisten minimum, batas umur URL/cache, perilaku lock/background dan logout akun berganti; uji akses offline dengan sesi lama, histori browser, worker cache dan URL sebelum/sesudah pencabutan. Jangan menjanjikan revocation offline seketika.

### A14 — P1 — Retensi dan penghapusan belum dapat diuji; backup/restore di luar scope

**Rujukan:** docs/PRD.md:8,44,48; docs/ARCHITECTURE.md:12,15,28; docs/DESIGN.md:13,29.

K10 kini membatalkan backup/restore dari scope karena aplikasi belum memiliki mekanisme backup. Retensi dan lifecycle penghapusan akun, struk/OCR, audit, draf, push subscription serta export masih belum diputuskan. Hubungan arsip dengan immutable ledger atau transfer lintas workspace juga masih perlu aturan. Jangan jadikan backup/restore sebagai release gate; evaluasi ulang hanya jika scope dibuka lagi.

### A15 — P2 — Batas input struk dan keluaran export belum diamankan dalam kontrak

**Rujukan:** docs/PRD.md:17,19,30; docs/ARCHITECTURE.md:2,5,12; docs/DESIGN.md:22,27.

Belum ada batas ukuran/resolusi/tipe upload, penghapusan EXIF, cleanup foto yatim, masa simpan OCR, atau larangan isi struk masuk telemetry/log. CSV juga belum memiliki kebijakan formula injection untuk merchant/catatan/kategori dari pengguna. Tentukan validasi file dan lifecycle objek, redaksi diagnostik serta encoding export aman; uji berkas invalid/besar, upload gagal, foto dihapus dan teks formula pada CSV.

### A16 — P1 — Jalur session dan notifikasi belum mencakup revocation end-to-end

**Rujukan:** docs/PRD.md:20,24; docs/ARCHITECTURE.md:5,9,12,15; docs/DESIGN.md:10,28–29.

Auth Google/email belum menjelaskan callback/recovery pada static export, masa sesi, pembatasan percobaan dan recovery PIN. Outbox belum menjelaskan recheck akses saat dispatch, dedup retry, kepemilikan endpoint push saat akun berganti atau isi sensitif pada lock screen. Generic by default belum menjamin antrean lama aman setelah revoke. Tetapkan session/recovery flow dan otorisasi ulang pengiriman; uji event antre sebelum revoke, endpoint dipakai akun lain, retry reminder dan tautan auth invalid.

## Arsitektur, cakupan dan release

### A17 — P2 — Batas backend authoritative dan dependency fitur belum dapat ditegakkan

**Rujukan:** AGENTS.md:11–13; docs/ARCHITECTURE.md:21–25.

Pure domain rules untuk preview diperbolehkan, sementara AGENTS melarang duplikasi authoritative rules. Ini dapat selaras jika preview tidak pernah menentukan posting, tetapi belum ada aturan kesetaraan/penanganan preview stale. Penempatan use case lintas fitur, RPC/migration ownership dan dependensi src/core belum dijelaskan; public API saja tidak mencegah siklus orkestrasi. Dokumentasikan arah dependensi dan pemilik finance RPC, termasuk batas preview; verifikasi import restrictions serta tes integrasi backend sebagai sumber kebenaran. Hindari membuat layer kosong demi struktur.

### A18 — P2 — Inventaris layar melampaui model/API tanpa kontrak yang cukup

**Rujukan:** docs/PRD.md:13,20,33,42; docs/DESIGN.md:16,26,28–29; docs/ARCHITECTURE.md:5,9,15.

Notifikasi read/unread, bills, pengaturan rule otomatis dan ownership transfer belum dipetakan lengkap ke model/use case/API. Restore kini di luar scope lewat K10. Kontrak API logis boleh belum detail, tetapi seluruh fitur discovery masuk MVP tanpa traceability acceptance per slice. Buat pemetaan fitur → screen → operasi → invariant → acceptance dan tandai yang belum diputuskan. Pisahkan gate internal per tahap dari gate MVP lengkap agar fase awal tidak dianggap memenuhi seluruh scope.

### A19 — P2 — Klaim biaya dan kesiapan operasi belum disertai bukti yang dapat direproduksi

**Rujukan:** docs/PRD.md:5,48–50; docs/ARCHITECTURE.md:2,15,27–28.

Kuota diberi label terverifikasi tetapi hanya URL umum, tanpa catatan snapshot/metode atau kalkulasi kapasitas. SMTP, scheduler dan pause free tier diakui berisiko tetapi belum punya fallback, batas penggunaan atau perilaku saat kuota habis. Backup/restore dibatalkan dari scope melalui K10. Audit ini tidak mengonfirmasi angka provider. Sebelum deployment, catat verifikasi aktual dan anggaran kapasitas data sintetis serta degradasi OCR/push/storage tanpa kehilangan transaksi; tetap minta persetujuan untuk deployment/biaya.

### A20 — P2 — Gate verifikasi belum memiliki oracle dan cakupan minimum terukur

**Rujukan:** AGENTS.md:5,7; docs/PRD.md:22–30,46–50; docs/ARCHITECTURE.md:15,25; docs/DESIGN.md:2,32; docs/PROMPTS.md:23.

Daftar pengujian sudah kuat, tetapi belum ada dataset/oracle untuk setiap invariant, jadwal matriks role/concurrency, serta kriteria lulus aksesibilitas dan browser. Acceptance “saldo konsisten/net worth benar” belum cukup menentukan hasil yang benar pada kasus ambigu di atas. Turunkan tiap keputusan menjadi expected journal/balance/report dan skenario SQL/RLS plus E2E yang relevan; cakup keyboard/focus, screen reader, kontras, keypad custom dan PWA perangkat nyata. Hasil yang belum dijalankan harus tetap berlabel belum diverifikasi.

## Checkpoint dan tindak lanjut

Audit selesai; hanya docs/AUDIT.md ditambahkan. Tidak ada keputusan produk atau implementasi yang diubah. Urutan penutupan yang disarankan: A03–A10 untuk kontrak finance, A11–A14/A16 untuk akses dan lifecycle data, kemudian traceability dan release gates. A01 dapat diselaraskan sebagai koreksi dokumentasi terpisah. Setiap perubahan keputusan perlu memperbarui dokumen sumber dan acceptance terkait; audit ini tidak memberi persetujuan deployment.

Verifikasi aktual: membaca keenam dokumen dengan nomor baris, memeriksa status/diff Git dan meninjau referensi temuan. Tes aplikasi, lint/typecheck, SQL/RLS, browser/device dan pengecekan provider tidak dijalankan karena scope hanya audit dokumen. Restore tidak diuji karena kini dibatalkan dari scope melalui K10. Risiko yang belum diverifikasi tetap berupa risiko spesifikasi, bukan kerentanan implementasi yang terbukti.
