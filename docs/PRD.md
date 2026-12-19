# PRD — berUang — Collaborative Finance PWA
Version 1.2 FINAL — 19 Desember 2026 | berUang | Bahasa Indonesia | IDR

## Tujuan
Aplikasi pribadi dan keluarga untuk mencatat arus kas, mengalokasikan uang aktual ke envelope budget, mengelola utang/piutang/cicilan, target tabungan dan tagihan. Mobile-first, installable PWA, desktop responsive, target biaya Rp0 dalam kuota gratis. Tidak ada integrasi bank atau approval transaksi pada MVP.

## Workspace dan privasi
Pengguna membuat workspace manual, jumlah bebas; workspace pribadi atau bersama, lebih dari dua anggota. Owner mengelola anggota, undangan, penghapusan workspace; semua anggota aktif setara dalam CRUD transaksi bersama. Undangan link/kode sekali pakai, kedaluwarsa 24 jam, dapat dicabut dan dibuat ulang. Keluar mencabut akses, histori tetap ada; owner terakhir wajib transfer kepemilikan sebelum keluar. Rekening pribadi berada di workspace pribadi; rekening bersama di workspace bersama. Workspace pribadi dapat didanai dari envelope keluarga melalui transfer internal eksplisit; parent tidak memberikan akses ke child. Keluarga melihat nominal transfer keluar, bukan saldo sisa, transaksi, merchant, struk, atau kategori pribadi. Owner keluarga tidak memiliki akses otomatis. Pengeluaran pribadi tidak muncul pada laporan/notifikasi keluarga. Transfer tidak boleh diklasifikasikan sebagai konsumsi; laporan lintas workspace hanya mengeliminasi transfer jika kedua sisi berhak diakses. Transfer aktual membutuhkan rekening tujuan pribadi atau subrekening virtual yang dipisahkan dari saldo rekening sumber; tidak boleh menghitung uang yang sama dua kali. Pengembalian dana pribadi memerlukan tindakan pemilik pribadi, bukan penarikan sepihak oleh keluarga.

[Keputusan akses workspace](DECISIONS.md) memperjelas tiga batas berikut.

- Setelah login dan validasi undangan, hanya nama workspace yang terlihat sebelum konfirmasi. Pratinjau tidak menandai token sebagai terpakai dan tidak memberi akses ke workspace.
- Saat kepemilikan dialihkan, anggota aktif yang dipilih menjadi owner utama. Owner utama sebelumnya tetap aktif sebagai anggota biasa. Role owner lain tetap. Keluar adalah tindakan terpisah.
- Di workspace bersama, hanya owner aktif yang membuat, mengubah atau mengarsipkan rekening, menentukan periode dan mengatur alokasi otomatis. Semua anggota aktif dapat membuat dan mengubah kategori, envelope, tujuan tabungan serta pengingat. Status baca dan preferensi notifikasi hanya untuk diri sendiri.

## Finance engine
- IDR integer rupiah; saldo aktual dari ledger immutable. Opening balance ditampilkan sebagai uang masuk awal tetapi bukan pendapatan reguler. Rekonsiliasi adjustment dengan alasan dan audit.
- Rekening cash, bank, e-wallet, kredit. Blokir saldo negatif kecuali kredit dengan limit yang ditetapkan. Transfer antar rekening bukan pemasukan/pengeluaran.
- Envelope satu kategori, periode workspace bersama (tanggal mulai/akhir custom; bulanan default), alokasi manual atau nominal/persentase pemasukan. Jangan alokasikan lebih dari dana tersedia. Aturan otomatis diproses berurutan, batasi pada dana tersedia dan beri notifikasi kekurangan. Transfer budget hanya jika sumber cukup. Pengeluaran boleh melebihi budget dengan warning. Tanpa budget mengurangi unallocated; jika negatif tampilkan defisit dan blokir alokasi baru. Budget rollover per envelope: carry atau reset ke unallocated. Defisit ditutup dari unallocated bila cukup; sisa defisit dibawa ke periode baru. Tidak ada dana fiktif.
- Pemasukan, pengeluaran, transfer, refund, adjustment; split per kategori/budget dengan jumlah split sama dengan total. Nominal, rekening, kategori, pilihan budget (termasuk tanpa budget), catatan tersedia; catatan opsional (usulan). Backdate merekalkulasi periode dan saldo berikutnya; tolak bila melanggar saldo historis rekening nonkredit. Edit/hapus melalui reversal dan replacement, audit aktor dan waktu.
- Utang pribadi, cicilan sederhana, piutang sebagian/penuh. Pencairan pinjaman adalah uang masuk pembiayaan, bukan pendapatan bersih. Pembayaran satu nominal dengan pokok default; bila ada biaya, pengguna dapat menandai selisih sebagai biaya (usulan). Paylater mencatat kewajiban saat pembelian dan cash expense saat pembayaran; net worth memasukkan kewajiban sejak awal. Piutang adalah aset, pencairan/pelunasan pokok bukan pendapatan konsumsi. Cicilan nominal tetap, tanggal jatuh tempo, pembayaran sebagian/penuh, sisa kewajiban.
- Tabungan target nominal dan tanggal opsional; virtual allocation, setoran/penarikan tercatat, tidak menambah aset. Reminder bulanan, membuka form prefilled, tidak posting otomatis.
- OCR foto struk: ekstrak merchant, tanggal, total, seluruh item best effort; review dan koreksi wajib, foto opsional simpan/hapus. Tidak menjanjikan akurasi sempurna.
- Online-first: cache read dan draft offline, posting hanya online. Idempotency key untuk retry; konflik edit ditolak dengan versi terbaru.
- Laporan cash flow, net worth, budget, kategori, rekening, anggota; harian/mingguan/bulanan/tahunan/custom; CSV/PDF. Net worth = aset aktual + piutang - kewajiban; jangan hitung envelope atau tabungan dua kali.
- Google dan email login, PIN/app lock atau WebAuthn bila tersedia, hide nominal, notifikasi budget menipis, transaksi pasangan sesuai jenis/nominal, tagihan. Notifikasi tidak membocorkan private workspace.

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
- Uji restore backup, instalasi PWA, draft offline, light/dark, keyboard, mobile dan desktop.
- Tidak ada temuan kritis keamanan atau inkonsistensi ledger terbuka.
- Aset logo asli, SMTP dan push scheduler diverifikasi sebelum rilis; tidak ada layanan berbayar tanpa persetujuan.
