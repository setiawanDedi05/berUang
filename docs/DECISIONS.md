# berUang — Keputusan produk dan akses

**R01, R02, K01 dan K02 disetujui pemilik produk pada 19 Desember 2026.** R01 diperbarui untuk undangan berbasis email pada 22 Desember 2026. K09 kini diputuskan; K10 dan K13 memperjelas scope push, backup dan fitur MVP. Lihat [K02](#k02) untuk cakupan kas BU-11 serta [K03–K04 dan K11](PLAN.md#keputusan-terbuka) untuk keputusan terbuka.

## R01

**1C · Undangan terikat email.** Owner memasukkan email penerima. Undangan berlaku 24 jam dan dapat dicabut. Sesi dengan email terverifikasi yang sama hanya melihat nama workspace dan masa berlaku; metadata anggota serta data keuangan tetap tertutup. Penerima mengonfirmasi setelah login; server memeriksa kembali email, undangan dan workspace di bawah lock sebelum mengaktifkan membership dan memakai undangan secara atomik. Setelah login, undangan tertunda tetap ditemukan tanpa token atau konteks URL. Email dapat disiapkan melalui aplikasi email perangkat; penerimaan tidak bergantung pada tautan.

## R02

**2A · Alih kepemilikan.** Dalam satu transaksi di workspace bersama, penerima yang merupakan anggota aktif setempat menjadi owner utama. Owner utama sebelumnya tetap aktif sebagai anggota biasa, kehilangan hak admin dan tetap dapat mengelola transaksi bersama. Role owner lain tetap. Keluar memerlukan tindakan terpisah. Dengan demikian, pengalihan tidak memutus akses transaksi atau meninggalkan hak admin pada owner lama.

## K01

**3C · Hak tulis per aksi.** Owner aktif mengendalikan konfigurasi rekening, kalender dan otomatisasi. Anggota tetap dapat mengatur kebutuhan harian bersama. Di workspace pribadi hanya pemilik aktif yang berhak. Setiap baris mengikuti [validasi dan versi RPC](SUPABASE_CONTRACTS.md#operasi-pendukung).

| Aksi | RPC | Hak di workspace bersama | Tugas |
| --- | --- | --- | --- |
| Buat atau edit rekening, termasuk label | `save_account` | Owner aktif | BU-05 |
| Arsip rekening | `archive_account` | Owner aktif | BU-05 |
| Tentukan periode | `define_period` | Owner aktif | BU-10 |
| Atur alokasi otomatis | `set_allocation_rules` | Owner aktif | BU-13, BU-14 |
| Buat atau edit kategori | `save_category` | Semua anggota aktif, termasuk owner | BU-06 |
| Buat atau edit envelope | `save_budget` | Semua anggota aktif, termasuk owner | BU-11 |
| Buat atau edit tujuan tabungan | `save_savings_goal` | Semua anggota aktif, termasuk owner | BU-25 |
| Buat atau edit pengingat | `save_reminder` | Semua anggota aktif, termasuk owner | BU-26 |
| Tandai notifikasi dibaca | `mark_notification_read` | Anggota aktif untuk inbox sendiri | BU-27 |
| Ubah preferensi notifikasi | `set_notification_preference` | Anggota aktif untuk preferensi sendiri | BU-27 |

Hak transaksi bersama, alokasi manual, transfer budget, setor dan tarik tabungan serta penutupan periode tetap berlaku bagi anggota aktif sesuai syarat tiap operasi. Pemasukan anggota tetap menjalankan aturan otomatis yang berlaku. Label rekening tidak memberi hak akses. Pengelolaan anggota dan undangan tetap khusus owner.

## K02

Sesuai [catatan BU-11](PROGRESS.md#3-budget-dan-pergantian-periode), kas untuk alokasi dan Total saldo di Beranda mencakup rekening aktif `cash`, `bank` dan `e_wallet`. Kecualikan rekening arsip dan akun lawan. Untuk menghitung dana bebas dan defisit, ikuti [B1–B2](DATABASE.md#budget-dan-periode). Verifikasi dengan [HOME-03](TEST_CASES.md#home-beranda).

## K09

**Kepemilikan endpoint dan isi push** — Satu endpoint browser/perangkat hanya boleh terikat ke satu pengguna pada satu waktu; satu pengguna boleh punya beberapa perangkat. Registrasi dan pencabutan wajib memakai sesi Auth aktif. Endpoint yang sudah terikat ke pengguna lain ditolak dan tidak boleh dipindahkan oleh registrasi akun baru. Pengguna hanya dapat membaca ID langganannya sendiri; endpoint dan kunci perangkat tidak pernah dikembalikan lewat query. Saat logout atau ganti akun, cabut langganan di server sebelum akun berganti; bila endpoint aktif dan perangkat offline, tahan pergantian akun sampai pencabutan terkonfirmasi. Worker memeriksa ulang status endpoint, preferensi dan membership sebelum mengirim. Push aktivitas anggota pada workspace bersama boleh memuat jenis, nominal, tanggal, rincian kategori/item, nama rekening dan catatan transaksi, termasuk di layar terkunci; push tidak memuat data private workspace. Endpoint yang dinyatakan kedaluwarsa oleh layanan push dinonaktifkan.

## K10

**Dibatalkan pemilik produk** — Backup dan restore tidak termasuk scope saat ini karena aplikasi belum menyediakan mekanisme backup. Jangan jadikan backup/restore sebagai acceptance atau release gate. Jika fitur ini dibuka lagi, tetapkan keputusan baru untuk retensi, pemulihan hak, kunci dan validasi data sebelum implementasi.

## K12

**App lock dan draf offline** — Gunakan PIN lokal enam angka. Kunci aplikasi ketika dokumen masuk background. PIN membuka kunci AES-GCM untuk cache rekening/budget dan antrean draf di IndexedDB; material kunci hanya berada di memori saat terbuka. PIN tidak menggantikan autentikasi atau RLS. Draf offline mewajibkan PIN. Reset PIN melalui logout yang juga menghapus data lokal. Push mengikuti K09; backup/restore dibatalkan oleh K10.

## Jejak verifikasi

| Keputusan | [Tugas](PLAN.md) | [Kasus P0](TEST_CASES.md#acl-rls-dan-otorisasi) untuk AC2 dan BU-37 |
| --- | --- | --- |
| R01 | BU-03 | ACL-04, ACL-10, RACE-08, E2E-01 |
| R02 | BU-04 | ACL-05, ACL-11, RACE-08, E2E-01 |
| K01 | Per aksi pada tabel di atas dan kontrol penutupan periode di BU-15 | ACL-12, termasuk pengujian ulang saat varian BU-14 tersedia |
| K09 | BU-34 | ACL-08, E2E-07, E2E-09 |

Rujukan teknis meliputi [interaksi](DESIGN.md#interaksi-utama), [RLS](DATABASE.md#akses-dan-rls), [RPC baca](SUPABASE_CONTRACTS.md#rpc-baca-dan-halaman) dan [mutasi keanggotaan](SUPABASE_CONTRACTS.md#workspace-dan-undangan). Status implementasi dan bukti uji dicatat di [tracker](PROGRESS.md).

## K13

**Revisi scope MVP, 23 Desember 2026** — Push notification (BU-34) dinyatakan selesai oleh pemilik produk. Keluarkan belanja split (BU-12), sinkronisasi aktivitas dua anggota (BU-17), pendanaan privat (BU-18–20), utang/piutang termasuk cicilan, kredit/paylater dan refund (BU-21–24), serta tugas khusus pembuktian konsistensi ledger/laporan (BU-36) dari scope MVP. Pertahankan ID tugas sebagai catatan dibatalkan agar tautan dan histori dokumen tetap stabil. Acceptance dan verifikasi umum yang masih relevan tetap berlaku pada fitur tersisa.

**Klarifikasi BU-28, 23 Desember 2026** — Pengecualian split hanya berlaku untuk produk yang terbaca dari struk: setiap item produk wajib memiliki tepat satu budget, sehingga satu transaksi struk dapat mengalokasikan beberapa budget melalui baris jurnal. Transaksi manual tetap memakai satu budget atau tanpa budget. Semua item dan total harus ditinjau pengguna sebelum satu transaksi pengeluaran disimpan; OCR tidak boleh posting otomatis.

**Perluasan BU-28, 23 Desember 2026** — Pencatatan suara mengikuti aturan item yang sama: satu ucapan boleh berisi beberapa item dengan pola “nama barang, nominal, dari budget nama budget”. Setiap item mendapat satu budget; hasil ucapan dijumlahkan menjadi satu transaksi pengeluaran dan wajib ditinjau serta dikonfirmasi. Audio dan teks ucapan tidak disimpan. Transaksi manual tetap satu budget atau tanpa budget.

**Klarifikasi BU-28, 23 Desember 2026** — Jika nama budget dalam pesan suara tidak ditemukan, pertahankan produk dan nominal, biarkan budget kosong, dan beri tahu pengguna. Item tanpa budget tersebut tetap dapat disimpan dalam transaksi; split tanpa kategori maupun budget hanya diizinkan lewat RPC suara terkonfirmasi. Transaksi manual tetap mengikuti aturan semula.

**Klarifikasi BU-28, 23 Desember 2026** — Jika nominal satu produk tidak terdengar, tampilkan Rp0 dengan peringatan dan pertahankan produk lain yang berhasil dibaca. Nominal Rp0 harus dikoreksi sebelum posting karena nominal nol tidak membentuk baris jurnal yang valid.

**Klarifikasi BU-28, 24 Desember 2026** — Selain voice note, composer chat menerima teks dengan format “nama barang - nominal - nama budget”. Teks dan suara memakai pemetaan item, peringatan, review dan konfirmasi transaksi yang sama; mikrofon tetap tersedia di kanan composer.

**Klarifikasi BU-28, 24 Desember 2026** — Pengenalan lokal diprioritaskan. Jika tidak tersedia, browser boleh memakai layanan speech recognition standar; beri tahu pengguna bahwa audio dapat diproses online. berUang tidak menyimpan audio maupun transkrip.
