# PRD — berUang — Collaborative Finance PWA
Version 1.3 FINAL — 22 Desember 2026 | berUang | Bahasa Indonesia | IDR

## Tujuan
Aplikasi pribadi dan keluarga untuk mencatat arus kas, mengalokasikan uang aktual ke envelope budget, mengelola utang/piutang/cicilan, target tabungan dan tagihan. Mobile-first, installable PWA, desktop responsive, target biaya Rp0 dalam kuota gratis. Tidak ada integrasi bank atau approval transaksi pada MVP.

## Workspace dan privasi
Setiap akun otomatis memperoleh satu ruang keuangan utama saat pertama kali masuk dan dapat mengundang anggota lain. Tidak ada alur buat workspace manual. Owner mengelola nama workspace, anggota dan undangan; anggota aktif dapat mencatat transaksi serta melihat laporan sesuai scope ruang tersebut. Owner memasukkan email penerima; undangan terkait ke email akun terverifikasi, berlaku 24 jam dan dapat dicabut. Setelah login, penerima melihat undangan tertunda dan harus mengonfirmasi sebelum menjadi anggota. Keluar mencabut akses, histori tetap ada; owner terakhir wajib transfer kepemilikan sebelum keluar. Workspace tetap menjadi scope keamanan internal, tetapi pengguna tidak perlu mengelola banyak workspace utama. Transfer tidak boleh diklasifikasikan sebagai konsumsi. Pengeluaran pribadi dan data di luar ruang keuangan tidak boleh muncul pada laporan ruang ini.

[Keputusan akses workspace](DECISIONS.md) memperjelas tiga batas berikut.

- Undangan hanya dapat dilihat dan diterima oleh sesi dengan email terverifikasi yang sama dengan alamat tujuan. Daftar undangan hanya memuat nama workspace dan masa berlaku; belum memberi akses sampai penerima mengonfirmasi.
- Saat kepemilikan dialihkan, anggota aktif yang dipilih menjadi owner utama. Owner utama sebelumnya tetap aktif sebagai anggota biasa. Role owner lain tetap. Keluar adalah tindakan terpisah.
- Di workspace bersama, hanya owner aktif yang membuat, mengubah atau mengarsipkan rekening, menentukan periode dan mengatur alokasi otomatis. Semua anggota aktif dapat membuat dan mengubah kategori, envelope, tujuan tabungan serta pengingat. Status baca dan preferensi notifikasi hanya untuk diri sendiri.

## Beranda periode aktif

Setelah login biasa, pengguna langsung melihat ringkasan satu ruang keuangan. Beranda menjawab tiga pertanyaan harian. Berapa saldo sekarang, berapa uang masuk dan keluar selama periode aktif, dan budget mana yang perlu diperhatikan? Tampilkan nama ruang sebagai konteks. Pindah ruang melalui Akun jika ada akses tambahan dari undangan. Pertahankan alur konfirmasi undangan, pemulihan akun dan tujuan tautan yang sah.

- Pilih periode terbuka yang mencakup hari ini menurut zona waktu ruang, termasuk tanggal awal dan akhir. Jangan membuat periode otomatis. Jika belum ada periode aktif, pandu pengguna sesuai perannya. Histori periode lalu tetap tersedia dalam mode baca melalui Laporan.
- Owner dapat menghapus periode mendatang yang belum memiliki transaksi atau alokasi budget. Setup rekening kosong yang dibuat untuk periode itu ikut dihapus.
- Saldo kas dan dana yang belum dialokasikan memiliki arti berbeda dan dihitung dari rekening periode aktif. Tampilkan pemasukan dan pengeluaran periode berjalan secara terpisah. Saldo awal, rekonsiliasi, transfer internal dan alokasi budget tidak masuk keduanya. Pembatalan mengembalikan dampak transaksi asal tanpa menambah arus reguler baru.
- Satu belanja tampil satu kali di histori. Setiap budget hanya menanggung nominal bagiannya. Ikuti [aturan saldo dan defisit](DATABASE.md#budget-dan-periode), [spesifikasi Beranda](DESIGN.md#beranda-periode-aktif) dan [uji penerimaan](TEST_CASES.md#home-beranda).

## Finance engine
- IDR integer rupiah; saldo aktual dari ledger immutable. Opening balance ditampilkan sebagai uang masuk awal tetapi bukan pendapatan reguler. Rekonsiliasi adjustment dengan alasan dan audit.
- Setiap periode memiliki instance rekening dan saldo ledger sendiri: cash, bank, e-wallet, kredit. Setup rekening periode sebelumnya disalin saat membuat periode, tetapi instance baru tidak membawa jurnal atau saldo. Saldo awal dapat dicatat tersendiri pada periode baru. Blokir saldo negatif kecuali kredit dengan limit yang ditetapkan. Transfer hanya antar rekening dalam periode yang sama dan bukan pemasukan/pengeluaran.
- Envelope budget dapat dipakai ulang lintas periode. Alokasi, belanja dan saldo masuk tercatat per periode; rollover carry/reset tetap mengikuti aturan tiap envelope. Budget tidak wajib terikat kategori. Alokasi manual atau nominal/persentase pemasukan tidak boleh melebihi dana tersedia. Transfer budget hanya jika sumber cukup. Pengeluaran boleh melebihi budget dengan warning. Tanpa budget mengurangi unallocated; jika negatif tampilkan defisit dan blokir alokasi baru. Defisit ditutup dari unallocated bila cukup; sisanya dibawa ke periode baru. Tidak ada dana fiktif.
- Pemasukan dicatat langsung ke rekening tanpa kategori. Pengeluaran dibagi ke satu atau beberapa budget, dan total pembagian harus sama dengan nominal transaksi. Catatan opsional. Backdate merekalkulasi periode dan saldo berikutnya; tolak bila melanggar saldo historis rekening nonkredit. Edit/hapus melalui reversal dan replacement, audit aktor dan waktu.
- Utang pribadi, cicilan sederhana, piutang sebagian/penuh. Pencairan pinjaman adalah uang masuk pembiayaan, bukan pendapatan bersih. Pembayaran satu nominal dengan pokok default; bila ada biaya, pengguna dapat menandai selisih sebagai biaya (usulan). Paylater mencatat kewajiban saat pembelian dan cash expense saat pembayaran; net worth memasukkan kewajiban sejak awal. Piutang adalah aset, pencairan/pelunasan pokok bukan pendapatan konsumsi. Cicilan nominal tetap, tanggal jatuh tempo, pembayaran sebagian/penuh, sisa kewajiban.
- Tabungan target nominal dan tanggal opsional; virtual allocation, setoran/penarikan tercatat, tidak menambah aset. Reminder bulanan, membuka form prefilled, tidak posting otomatis.
- OCR foto struk: ekstrak merchant, tanggal, total, nama barang, kuantitas dan harga per item secara best effort. Pengguna wajib meninjau/mengoreksi hasil, memilih budget per item, lalu menyimpan satu transaksi pengeluaran; foto opsional disimpan atau dihapus. Tidak menjanjikan akurasi sempurna.
- Online-first: cache read dan draft offline, posting hanya online. Idempotency key untuk retry; konflik edit ditolak dengan versi terbaru.
- Laporan cash flow, net worth, budget, kategori, rekening, anggota; harian/mingguan/bulanan/tahunan/custom; CSV/PDF. Net worth = aset aktual + piutang - kewajiban; jangan hitung envelope atau tabungan dua kali.
- Login dan pendaftaran dengan Google, PIN/app lock atau WebAuthn bila tersedia, hide nominal, notifikasi budget menipis, transaksi pasangan sesuai jenis/nominal, tagihan. Push transaksi anggota dapat menampilkan detail transaksi workspace bersama; tidak boleh memuat data private workspace.

## Acceptance criteria
1. Dua anggota mencatat bersamaan: saldo tidak negatif pada rekening nonkredit, retry tidak menduplikasi transaksi.
2. Anggota A tidak dapat membaca transaksi, audit, struk, laporan atau realtime event workspace pribadi B, termasuk melalui API langsung.
3. Transfer Rp1,5 juta ke private wallet mengurangi dana keluarga dan menambah dana pribadi tepat sekali; laporan gabungan tidak menggandakan aset.
4. Pengeluaran Rp150 ribu mengurangi rekening dan budget dalam satu commit; split total tepat sama; kegagalan rollback semua.
5. Reset/carry dan backdate menghasilkan saldo konsisten dan audit dapat ditelusuri.
6. Pembayaran utang mengurangi saldo dan kewajiban tanpa pengeluaran ganda; net worth benar.
7. Draft offline tidak dianggap transaksi final; login ulang tidak mengekspos cache pengguna lain.
8. OCR tidak menyimpan transaksi tanpa konfirmasi; export mengikuti scope akses.

## Keberhasilan
Quick add transaksi umum ditargetkan <5 detik setelah form terbuka (bukan SLA); tidak ada double count; seluruh operasi keuangan dapat diaudit; privasi diuji di backend. MVP mencakup seluruh fitur discovery, dirilis bertahap internal.

## Brand dan efisiensi development
Nama berUang; maskot beruang monokrom. Tagline usulan: Atur uang, lebih tenang. AI development mengikuti AGENTS.md dan PROMPTS.md dengan context selektif, perubahan kecil, dan verifikasi berbasis risiko.

## Keputusan final v1.2
- Logo resmi: referensi pilihan pengguna https://chatgpt.com/s/i_6b25b723ea948191b2f2b8c6d17298dd ; jangan mengganti dengan hasil pencarian atau menggambar ulang tanpa persetujuan. Aset asli belum tersedia lokal.
- Feature-based Clean Architecture, modular monolith, vertical slices pragmatis; lihat ARCHITECTURE.md.
- Rekening dapat diberi label pemilik dalam workspace bersama; label bukan kontrol privasi. Untuk transaksi privat gunakan workspace pribadi dan saldo terpisah. Pendanaan dari Jajan Baba adalah pencatatan transfer, bukan instruksi transfer bank.
- Semua fitur discovery termasuk OCR item, utang, cicilan, tabungan dan reminder merupakan scope MVP, meskipun dibangun bertahap.
- Periode custom bersama: tanggal mulai/akhir eksplisit, tidak tumpang tindih; default bulanan. Reminder tanggal 29–31 jatuh pada hari terakhir bulan pendek.
- Pengajuan pendanaan privat tidak mencadangkan dana. Saat pemilik pribadi memilih rekening tujuan dan menyetujui, cek ulang saldo dan budget sumber. Debit dan kredit harus berhasil bersama.
- Dana bebas dihitung dari kas yang memenuhi syarat dikurangi saldo positif setiap envelope dan saldo tabungan. Catat envelope minus sebagai defisit terpisah. Kas sudah berkurang saat belanja sehingga defisit tidak dikurangkan lagi.
- Backdate dan koreksi yang menyentuh periode tutup menghitung ulang periode terdampak dan seluruh periode berikutnya dalam satu transaksi. Simpan riwayat revisi penutupan. Lihat [invariant database](DATABASE.md).
- Asumsi implementasi: catatan opsional, saldo kredit memiliki limit, penghapusan workspace melalui arsip terlebih dahulu. Retensi penghapusan permanen perlu diputuskan sebelum rilis.

## Release gates
- Semua acceptance criteria lulus dengan data sintetis dan minimal dua akun berbeda; uji anggota ketiga, owner, anggota dicabut dan akses langsung API/storage.
- Uji instalasi PWA, draf offline terenkripsi, light/dark, keyboard, mobile dan desktop. Backup/restore dikeluarkan dari scope saat ini melalui [K10](DECISIONS.md#k10).
- Tidak ada temuan kritis keamanan atau inkonsistensi ledger terbuka.
- Aset logo asli, SMTP dan push scheduler diverifikasi sebelum rilis; tidak ada layanan berbayar tanpa persetujuan.
