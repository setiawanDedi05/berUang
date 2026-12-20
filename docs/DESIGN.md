# berUang — UI/UX specification

[Buka galeri MVP](mockups/index.html) · [Ponsel](mockups/previews/mobile.png) · [Desktop](mockups/previews/desktop.png) · [Catat](mockups/previews/quick.png) · [Budget gelap](mockups/previews/budget-dark.png) · [Laporan gelap](mockups/previews/reports-dark.png) · [Persetujuan privat](mockups/previews/consent.png) · [Struk](mockups/previews/receipt.png) · [Onboarding](mockups/previews/onboarding-dark.png)

Buka `docs/mockups/index.html` langsung di browser dari checkout lokal. Pilih layar menurut kelompok, ukuran, kondisi, tema, dan penyamaran nominal. Tombol ⛶ menyembunyikan kontrol galeri, Esc mengembalikannya. Tautan dengan fragmen seperti `#split` membuka contoh tertentu. Gunakan pemilih layar untuk melihat peran berbeda atau kasus khusus.

Galeri berisi mockup statis yang saling terhubung dengan data sintetis. Isian, tombol transaksi, kode undangan, kamera, ekspor, penyimpanan dan izin perangkat hanya ilustrasi. Setiap layar berdiri sendiri. Navigasi contoh tidak meneruskan pilihan atau nilai ke layar berikutnya. Edit komposisi dan teks di [screens.js](mockups/screens.js), token dan layout di [design.css](mockups/design.css), serta kontrol pratinjau di [gallery.js](mockups/gallery.js). Pertahankan jalur relatif ke `public/`.

## Tokens

Mobile-first Flat 2.0, monokrom, aksen merah/hijau hanya status; light/dark. Tidak ada glow/gradient. Font system atau Inter; skala 12/14/16/20/24/32; angka tabular; spacing 4/8/12/16/24/32; radius 8/12/16; target sentuh >=44px. Light bg #FAFAFA surface #FFFFFF text #171717 muted #666666 border #E5E5E5; dark bg #121212 surface #1C1C1C text #F5F5F5 muted #B5B5B5 border #333333. Status harus punya label/icon selain warna. WCAG AA, focus visible, keyboard navigation, reduced motion. Lucide konsisten.

## Navigation
Gunakan tab bawah di ponsel dan sidebar tetap di desktop. Lebar konten utama maksimum 1200 px. Beranda merangkum periode aktif, Budget mengelola alokasi dan histori budget, Catat membuka form transaksi, Laporan menyediakan histori transaksi, dan Akun memuat profil serta preferensi. Halaman Rekening khusus untuk melihat, menambah, mengubah, mengarsipkan dan merekonsiliasi rekening. Pengaturan workspace mengelola periode, anggota dan undangan; anggota biasa dapat keluar dari workspace. Akses Rekening dari kartu Beranda; akses pengaturan workspace dari Akun.

## Beranda periode aktif

Ikuti [aturan produk](PRD.md#beranda-periode-aktif). Setelah sesi dan ruang siap, langsung tampilkan Beranda tanpa daftar, pemilih atau tombol buat workspace. Gunakan ruang terakhir yang masih diizinkan, dengan ruang utama sebagai pilihan awal. Saat menerima undangan, hormati ruang yang baru dipilih. Ilustrasi lama tentang pembuatan dan pemilihan workspace di galeri tidak berlaku untuk alur ini.

### Urutan konten

| Bagian | Isi dan interaksi |
| --- | --- |
| Header | Sapaan, nama ruang aktif, rentang tanggal lokal, tombol Tampilkan/Sembunyikan nominal dan avatar menuju Akun. Saat disamarkan, sembunyikan semua nominal di Beranda termasuk teks aksesibel. |
| Ringkasan keuangan | Tonjolkan **Total saldo** dengan keterangan saldo kas saat ini. Tampilkan Pemasukan (+ hijau), Pengeluaran (− merah) untuk periode aktif dan Belum dialokasikan. Pertahankan tanda bila dana bebas negatif. Tampilkan Defisit budget secara terpisah jika ada. |
| Aksi cepat | Pemasukan membuka halaman dan form pemasukan tersendiri. Pengeluaran membuka halaman dan form pengeluaran tersendiri. Transfer membuka modal antar-rekening. Alokasi budget membuka alur alokasi di Budget. Pakai validasi dan layanan transaksi yang sudah ada, pertahankan ruang dan periode. |
| Budget | Maksimal 4. Dahulukan budget defisit, lalu urutkan berdasarkan persentase pemakaian tertinggi. Tampilkan nama, nominal terpakai, dana budget, progres dan sisa atau teks “Defisit” beserta nominal. Gunakan saldo masuk dan alokasi bersih dari backend sebagai dasar progres. Jika dasar nol, tampilkan “Belum dialokasikan” atau defisit tanpa pembagian dengan nol. Klik baris membuka histori budget itu pada periode aktif. “Lihat semua” menuju Budget. |
| Rekening | Maksimal 3 rekening aktif dengan ikon jenis, nama dan saldo saat ini. Klik baris membuka detail. “Lihat semua” membuka daftar rekening di ruang yang sama. |
| Transaksi terbaru | Maksimal 5 transaksi periode aktif. Urutkan tanggal efektif lalu waktu pencatatan menurun, dengan ID sebagai pemecah seri. Tampilkan jenis, tanggal, budget atau sumber pemasukan, pencatat di ruang bersama dan nominal bertanda sesuai dampaknya. Transfer antar-rekening tetap netral. Satu belanja split tampil sekali dengan totalnya. Klik membuka modal detail berisi seluruh pembagian. “Lihat semua” membuka histori di Laporan dengan periode aktif terpilih dan filter budget yang bisa dikosongkan. |

### Kondisi dan akses

| Kondisi | Respons |
| --- | --- |
| Sesi atau ruang belum siap | Tunggu sesi valid sebelum menyiapkan ruang. Tampilkan skeleton. Jika gagal, tampilkan toast yang mudah dipahami dan “Coba lagi”. Jangan tampilkan form buat workspace. |
| Belum ada periode atau periode telah berakhir | Utamakan satu petunjuk. Owner melihat “Atur periode” atau “Buat periode baru”. Anggota diminta menghubungi owner. Jika periode berikut sudah terjadwal, tampilkan tanggal mulainya. Jangan tampilkan data lama sebagai periode aktif. Pertahankan akses ke histori. |
| Belum ada rekening aktif | Owner melihat “Tambah rekening”. Anggota diminta menghubungi owner. Aksi yang membutuhkan rekening menjelaskan prasyaratnya. Transfer memerlukan dua rekening aktif. |
| Belum ada budget atau transaksi | Tampilkan “Buat budget” atau “Catat transaksi” di bagian yang kosong jika prasyaratnya terpenuhi. Hindari ajakan ganda ketika penyiapan periode atau rekening masih diperlukan. |
| Ruang diarsipkan atau akses dicabut | Arsip hanya dapat dibaca sesuai hak. Sembunyikan aksi tulis. Saat akses dicabut, segera kosongkan data ruang tersebut dan periksa ulang hak akses. |
| Memuat ulang atau gagal sebagian | Gunakan skeleton sesuai bentuk bagian. Pertahankan bagian lain yang berhasil dimuat dalam konteks yang sama. Sediakan “Coba lagi” dan toast kesalahan tanpa rincian teknis. Jangan tampilkan nol sebagai pengganti kegagalan. |

Setelah mutasi berhasil, ambil ulang data terkait tanpa memuat ulang halaman. Saat berganti pengguna, ruang atau periode, kosongkan data lama dan abaikan respons yang terlambat. Gunakan komponen shadcn/ui bersama, ikon Lucide, format IDR dan [aturan aksesibilitas](#tokens). Letakkan grafik terperinci di Laporan.

## Layout responsif

Lebar diukur dari area layar desain, tanpa toolbar galeri. Breakpoint berikut merupakan usulan desain MVP.

| Lebar | Navigasi dan konten | Form dan detail |
|---|---|---|
| 320–759 px | Header 64 px, margin 16 px, satu kolom, navigasi bawah dengan safe area. Ikuti [urutan konten Beranda](#urutan-konten). | Sheet dari bawah dengan pegangan dan tombol tutup. Konten panjang bergulir. Simpan pada Catat tetap terjangkau. Tumpuk isian bila label atau nilai terpotong. |
| 760–959 px | Navigasi bawah tetap tersedia. Ringkasan dan rincian berdampingan bila muat, jarak 16 px. | Dialog di tengah hingga 520 px. Layar struk membandingkan foto dan koreksi berdampingan. |
| 960–1120 px | Sidebar 200 px, margin 24 px. Dua kolom dengan rasio 1,15 banding 1. | Form tunggal dan daftar sempit rata tengah. Rincian transaksi menempatkan audit di kanan. |
| ≥1121 px | Sidebar tetap 232 px, header 76 px, margin 40 px. Konten maksimum 1200 px, kolom 1,4 banding 1 dengan jarak 24 px. | Daftar tunggal maksimum 800 px, dialog 520 px, panel masuk 416 px. |

Saat zoom atau teks membesar, dahulukan nama dan nominal lengkap. Pindahkan nilai ke baris berikutnya sebelum memotong angka. Sidebar dan halaman boleh bergulir terpisah. Pertahankan ruang untuk keyboard, tombol utama dan indikator fokus.

## Komponen yang dipakai ulang

| Komponen | Tampilan dan perilaku yang dituju |
|---|---|
| Shell, header, navigasi | Nama workspace, gembok untuk pribadi, tombol mata dengan nama aksi, lonceng dan avatar. Tandai tujuan aktif dengan teks tebal dan ikon. Aksi Catat tersedia dari navigasi utama. |
| Kartu, judul, baris | Permukaan datar, border 1 px, radius 16 px, padding 16 atau 24 px. Judul 16–20 px, isi 14–16 px, keterangan 12 px. Ikon Lucide 18–22 px. Seluruh baris interaktif menjadi satu target. |
| Saldo dan progres | Nominal 24–32 px, angka tabular rata kanan di daftar. Sertakan tanda dan jenis transaksi. Bar 8 px selalu disertai angka. Tampilkan sisa atau defisit secara tekstual walau bar sudah penuh. |
| Grafik | Garis untuk tren saldo, pasangan batang untuk pemasukan dan pengeluaran. Berikan label periode, ringkasan teks, nilai tiap titik melalui fokus atau ketuk dan alternatif daftar. Jangan membedakan seri dengan warna saja. |
| Isian, pemilih, keypad | Label permanen, nilai contoh terpisah dari label, tinggi minimum 44 px. Rupiah bulat dengan pemisah ribuan. Keypad 3 kolom mendukung angka, 000 dan hapus. Sediakan input keyboard, tempel dan koreksi. Pesan validasi terkait langsung dengan isian. |
| Tombol, tab, sakelar | Aksi utama solid, alternatif berbingkai, destruktif menyebut akibat. Tinggi tombol 48 px, target minimum 44 px. Tab dapat turun baris. Sakelar mengumumkan status. Saat mengirim, kunci aksi ganda dan pertahankan label. |
| Sheet, dialog, pesan | Judul jelas, fokus awal pada judul atau isian pertama, Tab tetap di dalam modal. Esc atau Tutup mengembalikan fokus ke pemicu. Konfirmasi bila draf akan hilang. Umumkan hasil tanpa membacakan nominal tersamar. |

Warna tambahan pada [token CSS](mockups/design.css) memakai pasangan terang/gelap. Permukaan sekunder `#F2F2F2/#292929`, garis isian `#888888`, status positif `#116A47/#85DDB2`, peringatan `#AA2828/#FF9A9A`. Kartu saldo memakai `#191919/#262626` dan teks putih. Fokus memiliki garis 3 px berjarak 2 px dengan kontras terhadap permukaan sekitarnya.

## Screen inventory dan layout

| Kelompok layar | Isi dan aksi | Contoh di galeri |
|---|---|---|
| Login/register/reset | Google, email, validasi, loading/error, verifikasi | [Selamat datang](mockups/index.html#login) · [Buat akun](mockups/index.html#register) · [Lupa kata sandi](mockups/index.html#reset) · [Periksa email](mockups/index.html#verify) · [Periksa data masuk](mockups/index.html#login-error) |
| Onboarding | Auto-provision ruang keuangan, join workspace, periode, rekening awal, skip budget | [Mulai bersama berUang](mockups/index.html#onboard) · [Gabung workspace](mockups/index.html#join) · [Rekening awal](mockups/index.html#first) |
| Beranda | Saldo, arus periode, aksi cepat, budget, rekening dan transaksi terbaru | [Spesifikasi Beranda](#beranda-periode-aktif) |
| Workspace/settings | Ruang utama otomatis, anggota, periode, pengaturan, archive/delete | [Workspace](mockups/index.html#spaces) · [Pengaturan workspace](mockups/index.html#space) · [Periode bersama](mockups/index.html#period) · [Arsipkan workspace](mockups/index.html#archive) · [Workspace diarsipkan](mockups/index.html#delete) |
| Members/invite/join | Daftar role, copy link/kode, expiry, revoke, pratinjau nama, konfirmasi gabung, alih kepemilikan dan keluar terpisah | [Anggota](mockups/index.html#members) · [Undang anggota](mockups/index.html#invite) · [Gabung workspace](mockups/index.html#join) · [Undangan kedaluwarsa](mockups/index.html#expired) · [Alihkan kepemilikan](mockups/index.html#owner) · [Keluar dari workspace](mockups/index.html#leave) |
| Rekening list/detail/form | Saldo, jenis, limit kredit, opening balance, transaksi, transfer, rekonsiliasi, archive | [Rekening](mockups/index.html#accounts) · [Bank Utama](mockups/index.html#account) · [Tambah rekening](mockups/index.html#new-account) · [Transfer rekening](mockups/index.html#transfer) · [Rekonsiliasi](mockups/index.html#reconcile) · [Limit terlampaui](mockups/index.html#credit-limit) |
| Budget list/detail/form | Unallocated, progress, nama budget, periode, rollover, warning, transaksi, edit | [Budget](mockups/index.html#budgets) · [Belanja dapur](mockups/index.html#budget) · [Buat budget](mockups/index.html#new-budget) · [Aturan otomatis](mockups/index.html#rules) · [Tutup periode](mockups/index.html#close) |
| Budget allocation/transfer | Sumber/tujuan, nominal, saldo setelah aksi, validasi | [Alokasikan dana](mockups/index.html#allocate) · [Pindahkan budget](mockups/index.html#move) · [Defisit dana](mockups/index.html#deficit) · [Melebihi budget](mockups/index.html#over) |
| Private wallet funding | Pilih envelope dan penerima, consent, nominal, preview, penjelasan privasi, status transfer | [Danai dompet pribadi](mockups/index.html#fund) · [Tinjau dana pribadi](mockups/index.html#fund-preview) · [Menunggu persetujuan](mockups/index.html#pending) · [Transfer keluarga selesai](mockups/index.html#funded) · [Terima dana](mockups/index.html#consent) · [Dana diterima](mockups/index.html#received) · [Kembalikan dana](mockups/index.html#return) |
| Quick add | Sheet: jenis transaksi, nominal besar, keypad custom, rekening, kategori, budget/none, catatan, tanggal, scan, simpan | [Catat transaksi](mockups/index.html#quick) · [Catat pemasukan](mockups/index.html#income) · [Jenis transaksi](mockups/index.html#other) · [Pengembalian dana](mockups/index.html#refund) · [Draf offline](mockups/index.html#draft) |
| Split | Daftar bagian, kategori/budget, nominal, sisa pembagian, validasi | [Bagi transaksi](mockups/index.html#split) · [Pembagian belum sesuai](mockups/index.html#split-error) |
| Transaction list/detail/edit | Filter tanggal/anggota/kategori/rekening, audit, reversal/delete confirmation | [Transaksi](mockups/index.html#transactions) · [Filter transaksi](mockups/index.html#filter) · [Detail transaksi](mockups/index.html#transaction) · [Edit transaksi](mockups/index.html#edit) · [Perubahan bertabrakan](mockups/index.html#conflict) · [Hapus transaksi](mockups/index.html#reverse) · [Saldo tidak cukup](mockups/index.html#insufficient) |
| OCR capture/review | Kamera/file, progress, merchant/tanggal/total/item, edit, alokasi budget per item, mismatch warning, simpan/hapus foto | [Pindai struk](mockups/index.html#scan) · [Membaca struk](mockups/index.html#scanning) · [Periksa struk](mockups/index.html#review) · [Total struk berbeda](mockups/index.html#mismatch) · [Hapus foto struk](mockups/index.html#remove-photo) |
| Debt/receivable list/detail/form | Outstanding, kontak, jenis, jadwal, pembayaran, histori | [Utang dan piutang](mockups/index.html#debts) · [Daftar piutang](mockups/index.html#loans) · [Pinjaman Dimas](mockups/index.html#debt) · [Piutang Ayu](mockups/index.html#loan) · [Catat utang](mockups/index.html#new-debt) · [Catat piutang](mockups/index.html#new-loan) · [Paylater](mockups/index.html#paylater) |
| Installment/payment | Nominal tetap, jatuh tempo, pembayaran sebagian, sisa kewajiban | [Jadwal cicilan](mockups/index.html#installments) · [Bayar utang](mockups/index.html#pay) · [Terima pembayaran](mockups/index.html#collect) |
| Savings list/detail/form | Target, progres, tanggal opsional, alokasi, tarik dana | [Tabungan](mockups/index.html#goals) · [Target baru](mockups/index.html#new-goal) · [Liburan keluarga](mockups/index.html#goal) · [Setor tabungan](mockups/index.html#deposit) · [Tarik tabungan](mockups/index.html#withdraw) · [Target tercapai](mockups/index.html#reached) |
| Bills list/detail/form | Bulanan, tanggal, reminder, buka transaksi prefilled | [Tagihan](mockups/index.html#bills) · [Atur tagihan](mockups/index.html#new-bill) · [Internet rumah](mockups/index.html#bill) · [Catat tagihan](mockups/index.html#prefilled) |
| Reports | Cash flow, net worth, budget, kategori, rekening, anggota; date range, export | [Laporan](mockups/index.html#reports) · [Kekayaan bersih](mockups/index.html#worth) · [Budget](mockups/index.html#report-budget) · [Kategori](mockups/index.html#report-category) · [Rekening](mockups/index.html#report-account) · [Anggota](mockups/index.html#report-member) · [Rentang laporan](mockups/index.html#range) · [Cakupan laporan](mockups/index.html#report-scope) · [Konfirmasi ekspor](mockups/index.html#export) |
| Notifications/activity | Filter, read/unread, audit scope, preferences | [Notifikasi](mockups/index.html#activity) · [Belum dibaca](mockups/index.html#unread) · [Aktivitas bersama](mockups/index.html#audit) · [Preferensi notifikasi](mockups/index.html#notifications) |
| Account/settings | Profil, tema, kategori, keamanan, PIN/WebAuthn, notifikasi, export/backup, logout | [Akun](mockups/index.html#settings) · [Profil](mockups/index.html#profile) · [Kategori](mockups/index.html#categories) · [Tampilan](mockups/index.html#appearance) · [Keamanan](mockups/index.html#security) · [Aplikasi terkunci](mockups/index.html#locked) · [Cadangan data](mockups/index.html#backup) · [Tinjau pemulihan](mockups/index.html#restore) · [Pasang berUang](mockups/index.html#install) · [Keluar dari akun](mockups/index.html#logout) |

## Interaksi utama

| Alur | Respons antarlayar |
|---|---|
| Akses dan workspace | Setelah verifikasi, siapkan ruang utama otomatis. Konfirmasi undangan sekali pakai yang berlaku 24 jam tetap terpisah. Pemilik mengelola anggota dan undangan. Pemilik terakhir harus mengalihkan kepemilikan sebelum keluar. Pertahankan histori saat anggota keluar. Jangan tawarkan penghapusan permanen selama retensi belum diputuskan. |
| Gabung workspace · [R01](DECISIONS.md#r01) | Sampai login dan validasi token berhasil, sembunyikan identitas workspace dan nonaktifkan konfirmasi. Setelah validasi, tampilkan hanya nama dan tombol Gabung. Hapus nama lama saat token berubah atau validasi gagal. Periksa ulang saat konfirmasi. Jika undangan tidak tersedia, tampilkan pesan umum tanpa detail workspace. |
| Alih kepemilikan · [R02](DECISIONS.md#r02) | Pilih anggota aktif setempat. Konfirmasi menyebut penerima dan menjelaskan bahwa owner utama lama tetap menjadi anggota biasa. Setelah sukses, muat ulang role, hilangkan kontrol admin bagi anggota biasa dan pertahankan akses transaksi. Keluar tetap terpisah. |
| Kontrol per aksi · [K01](DECISIONS.md#k01) | Hanya owner aktif melihat kontrol untuk membuat, mengedit dan mengarsipkan rekening, mengubah label dan limit kredit, menentukan periode serta mengatur alokasi otomatis. Anggota aktif tetap dapat mengelola kategori, envelope, tujuan tabungan dan pengingat, bertransaksi, mengalokasikan manual dan menutup periode. Inbox dan preferensi hanya milik sendiri. Bila server menolak karena role berubah, muat ulang hak sebelum melanjutkan. |
| Catat | Buka keypad pada nominal. Tampilkan jenis, rekening, kategori, budget atau Tanpa budget, tanggal dan catatan opsional. Target untuk transaksi umum di bawah lima detik sejak form terbuka. Pertahankan isian setelah kembali dari split atau pemindaian. Tolak split yang belum sama dengan total. Bedakan peringatan kelebihan budget yang bisa dilanjutkan dari saldo historis atau limit kredit yang memblokir simpan. |
| Riwayat dan koreksi | Tampilkan aktor, waktu dan versi. Jelaskan pembalikan sebelum hapus dan penggantian sebelum edit. Jika terjadi konflik, tampilkan nilai terbaru dan draf pengguna tanpa menimpa versi baru. Tanggal lampau memerlukan perhitungan ulang. Rekonsiliasi menampilkan selisih dan meminta alasan. |
| Budget | Tampilkan sisa dan dana bebas sebelum dan sesudah alokasi. Blokir alokasi baru saat dana bebas negatif dan transfer jika sumber kurang. Aturan otomatis mengikuti urutan, dengan pemberitahuan saat dana kurang. Pratinjau penutupan menampilkan sisa yang dibawa atau dikembalikan serta defisit yang masih tersisa sesuai hasil backend. |
| Pendanaan pribadi | Pengirim memilih budget, rekening sumber, penerima dan nominal. Tampilkan ringkasan dan status menunggu. Hanya penerima memilih rekening pribadi terpisah dan menyetujui. Jangan tampilkan tujuan, saldo, riwayat, kategori, merchant atau struk pribadi pada sisi keluarga. Hanya pemilik pribadi memulai pengembalian. Tidak ada instruksi transfer bank. |
| Struk | Kamera atau file → kemajuan → koreksi toko, tanggal, barang, kuantitas, harga dan total → pilih budget tiap barang → pilihan simpan atau hapus foto → konfirmasi → satu transaksi pengeluaran. Selisih total memunculkan peringatan. Pengguna tetap perlu menyimpan transaksi secara eksplisit. |
| Utang, piutang dan paylater | Tampilkan sisa pokok, tanggal jatuh tempo, riwayat, cicilan tetap dan pembayaran sebagian atau penuh. Pisahkan pembiayaan dari pendapatan. Pembelian paylater memunculkan kewajiban, pembayaran memunculkan arus kas. Hindari menghitung pokok atau kewajiban dua kali. |
| Tabungan dan tagihan | Setor dan tarik mengubah alokasi virtual tanpa menambah aset. Pengingat bulanan membuka Catat yang terisi awal. Tanggal 29–31 mengikuti akhir bulan yang lebih pendek. Pengingat tidak menyimpan transaksi otomatis. |
| Laporan dan notifikasi | Pertahankan rentang dan workspace saat mengganti laporan. Filter hanya mencantumkan workspace yang dapat diakses. Eliminasi transfer gabungan hanya bila kedua sisi terlihat. Ekspor meninjau laporan, periode, workspace dan format. Aktivitas keluarga mengecualikan rincian pribadi. Push umum pada layar terkunci. |
| Keamanan | Kunci lokal menutup konten sampai verifikasi. Tawarkan WebAuthn bila didukung. Peringatkan tentang draf sebelum keluar. Setelah keluar atau akses dicabut, bersihkan cache terkait. Lindungi cadangan dengan enkripsi dan tinjau akses sebelum pemulihan. |

Nilai dan transisi pada mockup bersifat ilustratif. Sumber keputusan finansial tetap [PRD](PRD.md) dan [kontrak database](DATABASE.md). Pengajuan privat yang menunggu belum mencadangkan dana. Saat persetujuan, backend mengecek ulang saldo dan budget. Jangan menyimpulkan aturan baru dari urutan layar.

Untuk layar Gabung dan Alihkan kepemilikan, ikuti R01 dan R02 di atas. Abaikan tipe dan jumlah anggota pada ilustrasi Gabung serta keterangan penghapusan pada ilustrasi pengalihan. Kebijakan retensi tetap terbuka.

## States
Pemilih kondisi menyediakan enam variasi visual selain tampilan default. Pilih kondisi yang sesuai dengan tugas. Contoh generik dalam galeri memperlihatkan pola komponen. Teks final mengikuti tindakan di layar.

| Kondisi | Perilaku yang dituju |
|---|---|
| [Memuat](mockups/index.html?state=loading#home) | Skeleton mengikuti bentuk konten. Saat pindah akun atau workspace, kosongkan data sebelumnya sebelum memuat. |
| [Kosong](mockups/index.html?state=empty#goals) | Jelaskan data yang belum ada, tampilkan maskot dan satu aksi relevan seperti Buat target. Jika filter kosong, tawarkan Reset filter. |
| [Gagal](mockups/index.html?state=failed#reports) | Pertahankan isian, arahkan fokus ke kesalahan, sediakan Coba lagi. Jika hasil simpan belum pasti, periksa status dan ulangi dengan kunci yang sama. |
| [Offline](mockups/index.html?state=offline#quick) | Tampilkan cache yang diizinkan dalam mode baca. Tandai [draf](mockups/index.html#draft) terpisah dari saldo. Setelah tersambung, tinjau ulang sebelum kirim. |
| [Akses ditolak](mockups/index.html?state=forbidden#transactions) | Hapus konten lama, termasuk judul sensitif, foto dan pratinjau. Tawarkan pemilihan workspace yang masih diizinkan atau masuk kembali. |
| [Berhasil](mockups/index.html?state=done#settings) | Umumkan hasil sesudah konfirmasi server. Kembali ke konteks sebelumnya. Gunakan maskot sukses untuk [pencapaian](mockups/index.html#reached). |

Saat nominal disamarkan, tutup juga angka pada grafik, progres, rincian, pratinjau struk, label aksesibel dan notifikasi dalam aplikasi. Minta konfirmasi sebelum ekspor dan sebutkan bahwa file memuat nominal. Konfirmasi tindakan destruktif dengan objek dan konsekuensinya. Sediakan Batal. Semua kegagalan harus terlihat.

## Brand identity

Galeri memperlihatkan aset draft yang disediakan untuk peninjauan visual sesuai [BRAND.md](BRAND.md). Gunakan pasangan SVG terang/gelap dari `public/brand/` dan `public/mascot/` tanpa menggambar ulang. Ikon instalasi menggunakan `public/icons/icon-192.png`. Persetujuan geometri logo masih tertunda. Untuk produksi berlaku ketentuan wordmark di bawah. Ikon antarmuka berasal dari [subset Lucide lokal](mockups/LUCIDE-LICENSE.txt).

Wordmark berUang (kapital U). Logo resmi mengikuti tepat referensi https://chatgpt.com/s/i_6b25b723ea948191b2f2b8c6d17298dd ; kepala beruang monokrom. Jangan mengganti atau merekonstruksi tanpa persetujuan. Aset asli belum tersedia lokal; gunakan wordmark sementara. Maskot pendukung hanya untuk onboarding, empty state dan pencapaian. Siapkan varian light/dark dan icon PWA 192/512 serta maskable setelah aset asli diterima. Tagline usulan: Atur uang, lebih tenang.
