# berUang — Desain database

Kontrak desain PostgreSQL untuk [PRD v1.2](PRD.md) dan [arsitektur](ARCHITECTURE.md). Dokumen ini menetapkan model, batas transaksi dan hasil yang wajib diuji. Belum ada migrasi. [Keputusan yang masih terbuka](#keputusan-yang-masih-terbuka) membatasi operasi yang bergantung padanya.

- [ERD dan kunci](#erd-dan-kunci)
- [Jurnal dan koreksi](#jurnal-dan-koreksi)
- [Budget dan periode](#budget-dan-periode)
- [Pendanaan privat](#pendanaan-privat)
- [Akses dan RLS](#akses-dan-rls)
- [Transaksi RPC dan konkurensi](#transaksi-rpc-dan-konkurensi)
- [Skenario verifikasi](#skenario-verifikasi)

## ERD dan kunci

Setiap diagram memperlihatkan sebagian model yang sama. Nama berulang merujuk tabel yang sama. Garis menunjukkan relasi utama. Dalam daftar kolom, tanda `?` berarti opsional. Kolom standar seperti ID dan workspace tidak diulang. Kunci komposit, peran ganda dan batas jumlah baris dijelaskan di bawah diagram.

### Identitas dan workspace

```mermaid
erDiagram
    profiles ||--o{ memberships : bergabung
    workspaces ||--|{ memberships : memiliki
    workspaces ||--o{ invitations : menerbitkan
    periods ||--o{ accounts : memiliki
    workspaces ||--o{ categories : mendefinisikan
    workspaces ||--o{ periods : membagi
    workspaces ||--o{ mutation_requests : menerima
    mutation_requests {
        uuid workspace_id PK, FK
        uuid idempotency_key PK
        uuid actor_id FK
        text operation
        text fingerprint
    }
    memberships {
        uuid workspace_id PK, FK
        uuid user_id PK, FK
        text role
        text status
    }
    workspaces {
        uuid id PK
        uuid owner_id FK
        text type
        text timezone
        bigint version
    }
```

- Kecuali disebut lain, PK `id` UUID, kolom wajib `NOT NULL`, jenis/status dibatasi daftar nilai. Setiap tabel tenant membawa `workspace_id` dengan FK ke workspace. Target lokal memiliki kunci unik `(workspace_id,id)`. Setiap FK lokal membawa **kedua** kolom, termasuk FK antarbaris dalam tabel yang sama. Referensi pengguna global dipisahkan dari hak akses lokal. Hanya jembatan funding internal boleh menghubungkan data keuangan dua workspace.
- `profiles.id` mengikuti identitas Auth. Satu baris membership per pengguna dan workspace. Aktor lokal merujuk membership historis. Keluar atau dicabut mengubah status, tanpa menghapus histori. FK histori memakai `RESTRICT`, tanpa cascade penghapusan jurnal, bukti persetujuan atau audit.
- `workspaces(type, name, timezone, period_rule, owner_id, version, archived_at?)` memakai `personal` atau `shared`. FK tertunda `(id,owner_id) → memberships(workspace_id,user_id)` menunjuk owner utama. Saat commit wajib ada owner aktif dan owner utama harus termasuk di dalamnya. Hak berasal dari role aktif. Workspace pribadi hanya memiliki pemiliknya sebagai anggota aktif. Label pemilik rekening bersama hanya untuk tampilan.
- `ensure_primary_workspace` secara lazy membuat satu ruang keuangan utama dan owner sekaligus pada login pertama; lock per pengguna mencegah duplikasi. Workspace tetap menjadi scope keamanan internal untuk undangan dan membership. `transfer_ownership`, `leave_workspace` dan `revoke_member` mengunci workspace, mengecek role kembali dan menjaga invariant owner. Alihkan penunjuk owner utama sebelum menonaktifkannya. `archive_workspace` perlu konfirmasi owner, menghentikan mutasi keuangan serta undangan dan mempertahankan histori. Penghapusan permanen menunggu kebijakan retensi.
- [R02](DECISIONS.md#r02) — Untuk `transfer_ownership`, cek owner aktif di workspace bersama dan kunci membership terkait sesuai T1. Penerima harus anggota aktif setempat. Jadikan penerima owner utama, ubah owner utama lama menjadi anggota biasa aktif, pertahankan role owner lain. Perubahan `owner_id`, dua role, versi workspace, audit dan hasil idempotensi harus commit bersama atau seluruhnya batal. Keluar memerlukan `leave_workspace` tersendiri.
- `invitations(invited_email, created_at, expires_at, used_at?, used_by?, revoked_at?)` hanya untuk workspace bersama. Email ternormalisasi menjadi tujuan undangan, berlaku 24 jam. `list_pending_invites` menampilkan hanya nama workspace dan masa berlaku kepada sesi dengan email terverifikasi yang cocok. `accept_invite` mengunci workspace dan undangan, mengecek ulang email, waktu server, status dan workspace, lalu menandai pemakai dan mengaktifkan membership dalam satu commit. Retry sukses hanya mengembalikan hasil bagi pemakai yang sama dan masih menjadi anggota aktif. `revoke_invite` hanya untuk undangan belum terpakai. Terpakai dan dicabut saling eksklusif. Undangan pending untuk email yang sama diganti saat undangan baru dibuat.
- [R01](DECISIONS.md#r01) — pratinjau daftar undangan hanya memproyeksikan nama workspace dan masa berlaku. Tanpa akses tabel, anggota, data keuangan atau perubahan membership. `accept_invite` memvalidasi ulang email terverifikasi dan status setelah lock.

### Jurnal, kewajiban dan struk

```mermaid
erDiagram
    workspaces ||--o{ transactions : mencatat
    transactions ||--o{ ledger_entries : membukukan
    accounts ||--o{ ledger_entries : menerima
    transactions ||--o{ transaction_splits : membagi
    categories ||--o{ transaction_splits : mengelompokkan
    budgets o|--o{ transaction_splits : membebani
    accounts ||--o| debts : merinci
    debts ||--o{ installments : menjadwalkan
    debts ||--o{ debt_payments : dilunasi
    transactions ||--o| debt_payments : membayar
    debt_payments ||--o{ installment_payments : merinci
    installments ||--o{ installment_payments : dibayar
    transactions ||--o{ receipts : melampirkan
    receipts ||--o{ receipt_items : memuat
    transactions {
        uuid id PK
        uuid workspace_id FK
        uuid root_id FK
        uuid reverses_id FK
        uuid replaces_id FK
        date effective_date
        bigint version
    }
    ledger_entries {
        uuid id PK
        uuid workspace_id FK
        uuid transaction_id FK
        uuid account_id FK
        bigint amount_signed
    }
```

- `accounts(period_id, type, credit_limit?, owner_label?, archived_at?)` adalah instance rekening per periode. Salin setup dari periode sebelumnya dengan ID baru tanpa menyalin jurnal atau saldo; saldo awal periode baru nol sampai ada posting opening. Tipe membatasi fungsi akun. Akun lawan tidak bisa dipilih pengguna. Limit wajib positif untuk kredit, kosong untuk tipe lain. Arsip menghentikan posting baru pada periode itu, saldo lama tetap dihitung.
- `transactions(type, amount?, effective_date, effective_order, created_at, created_by, root_id, version, reverses_id?, replaces_id?, refund_of_id?, idempotency_key, note?, reason?)` merupakan header immutable. Status aktif atau dibalik diturunkan dari rantai revisi. Satu RPC bisa menghasilkan beberapa header. Jenis posting menentukan apakah nominal, alasan, split dan entri rekening wajib ada. Nominal header untuk perpindahan uang harus sama dengan total satu sisi jurnal. Kunci retry unik berada di `mutation_requests`. Setiap header merujuk catatan lokal melalui `(workspace_id,idempotency_key)`. Pada header, kunci lokal mengelompokkan hasil dan tidak boleh menghubungkan dua workspace melalui API.
- `ledger_entries(transaction_id, line_no, account_id, amount_signed)` dan `transaction_splits(transaction_id, line_no, category_id?, budget_id?, item_name?, amount)` masing-masing unik per transaksi dan nomor baris. Akun jurnal harus berasal dari periode transaksi. Nama barang opsional di penyimpanan untuk kompatibilitas transaksi lama, maksimal 120 karakter bila terisi. Pengeluaran manual memakai satu baris ke satu budget atau tanpa budget; posting baris kedua ditolak. Pengecualian BU-28 membuka beberapa baris hanya melalui RPC receipt terkonfirmasi atau voice-item terkonfirmasi. Setiap baris voice terikat ke satu produk; budget boleh kosong jika frasa budget tak dikenal dan pengguna diberi tahu. Jumlah semua baris sama dengan nominal transaksi. Setiap split berbudget menghasilkan satu dampak belanja pada budget dan periode yang sama, termasuk saat retry. Pembatalan membalik dampak ini.
- `debts(account_id UNIQUE, kind, principal, contact, terms)` merinci satu akun kontrol per utang, piutang atau fasilitas paylater. Jika sudah diwakili rekening kredit, gunakan akun itu juga. Pokok kontrak dan jadwal tidak menambah kewajiban di luar jurnal. Outstanding berasal dari jurnal akun tersebut. `installments(debt_id, sequence, due_date, amount)` unik per kontrak dan urutan. `debt_payments(debt_id, transaction_id UNIQUE, principal_paid, fee, amount)` mengikat rincian pembayaran ke posting. Pembalikan mengikuti header asal. Bila pembayaran dibagi ke cicilan, `installment_payments(debt_id, payment_id, installment_id, amount)` unik per pasangan dan kedua FK mencakup utang yang sama. Total bagian sama dengan pokok terjadwal yang dibayar.
- `receipts(transaction_id, merchant?, object_path?)` dan `receipt_items(receipt_id, label, quantity, amount, budget_id)` hanya untuk hasil OCR yang dikonfirmasi. Kuantitas boleh desimal eksak. Nominal tetap rupiah bulat. Setiap item hasil OCR wajib menunjuk tepat satu budget; nominal item sama dengan baris split berjurnal yang dipasangkan. Total item harus sama dengan total transaksi yang disimpan. Validasi dan posting jurnal/receipt atomik; baris OCR tidak menentukan total jurnal. Foto opsional, path objek unik bila ada. Penghapusan foto tidak menghapus transaksi. Voice item memakai `transaction_splits` pada satu transaksi; audio dan transkrip tidak disimpan. Pemetaan per item hanya untuk jalur BU-28, bukan transaksi manual.

### Budget, periode dan tabungan

```mermaid
erDiagram
    categories ||--o{ budgets : menggolongkan
    budgets ||--o{ allocation_rules : menerima
    budgets ||--o{ budget_entries : berubah
    periods ||--o{ budget_entries : menampung
    periods ||--o{ period_closures : direvisi
    transactions ||--o| period_closures : menutup
    transactions ||--o{ budget_entries : menghasilkan
    transactions ||--o{ savings_entries : mencatat
    savings_goals ||--o{ savings_entries : berubah
    workspaces ||--o{ savings_goals : memiliki
    budget_entries {
        uuid id PK
        uuid workspace_id FK
        uuid transaction_id FK
        uuid period_id FK
        uuid budget_id FK
        text kind
        bigint amount_signed
    }
```

- `budgets(category_id?, name, rollover_rule)` tidak wajib memakai kategori; aturan `carry` atau `reset` mengatur saldo envelope. Kategori tetap menjadi klasifikasi transaksi, sedangkan pengeluaran dapat memilih budget langsung. `allocation_rules(budget_id, kind, value, priority, rule_set_version)` menyimpan aturan nominal atau persentase beserta urutannya. Versi yang sudah dipakai tetap tersedia.
- `periods(start_date, end_date, status, version)` menyimpan tanggal lokal inklusif dengan awal ≤ akhir. Default bulanan. Larang irisan per workspace dengan exclusion constraint pada kesamaan workspace dan irisan `daterange(start_date,end_date,'[]')`. Verifikasi dukungan [GiST untuk kombinasi skalar dan rentang](https://www.postgresql.org/docs/current/rangetypes.html#RANGETYPES-CONSTRAINT) sebelum migrasi. Posting harus menemukan tepat satu periode. Tanggal di celah kalender membutuhkan definisi periode dahulu.
- `period_closures(period_id, revision, transaction_id UNIQUE, previous_revision?, rule_snapshot, results, closed_by, closed_at)` unik per periode dan revisi. Simpan aturan, urutan dan hasil per envelope agar keputusan tutup dapat direproduksi. `budget_entries(budget_id, period_id, transaction_id, line_no, kind, amount_signed)` unik per transaksi dan baris. Pengeluaran ber-split membuat satu entri `spend` negatif per split berbudget di transaksi posting yang sama. Pembatalan membuat entri positif yang sama besar untuk versi aktif asal. Kedua jalur berada di transaksi DB/RPC yang sama dengan jurnal; kegagalan membatalkan seluruh perubahan. Gunakan FK opsional `split_id`, `allocation_rule_id` atau `closure_id` sesuai jenis entri, termasuk referensi dari saldo masuk ke penutupan periode sebelumnya. FK mencakup workspace dan induk yang sesuai.
- `savings_goals(name, target_amount, target_date?)` memiliki target positif. `savings_entries(workspace_id, period_id, goal_id, transaction_id, amount_signed)` unik per transaksi dan memiliki tanda positif untuk setoran, negatif untuk penarikan atau reversal. Saldo goal lintas periode; atribusi periode mengikuti transaksi. Budget dan tabungan memakai header transaksi juga untuk perpindahan reservasi tanpa mutasi rekening.

### Jembatan pendanaan privat

```mermaid
erDiagram
    memberships ||--o{ private_funding : mengajukan
    profiles ||--o{ private_funding : menerima
    budgets ||--o{ private_funding : mendanai
    accounts ||--o{ private_funding : sumber
    accounts o|--o{ private_funding : tujuan
    private_funding ||--o{ funding_pairs : menautkan
    transactions ||--o| funding_pairs : sisiKeluarga
    transactions ||--o| funding_pairs : sisiPribadi
    private_funding {
        uuid id PK
        uuid source_workspace_id FK
        uuid source_account_id FK
        uuid source_budget_id FK
        uuid recipient_user_id FK
        uuid destination_workspace_id FK
        uuid destination_account_id FK
        bigint amount
        text status
        bigint version
    }
```

`private_funding` menyimpan juga pengaju, waktu pengajuan, aktor dan waktu keputusan. FK sumber memakai workspace keluarga. Kedua kolom tujuan kosong bersama sebelum persetujuan dan wajib terisi bersama saat berhasil. FK tujuan memakai workspace pribadi. `funding_pairs(funding_id, kind, source_workspace_id, source_tx_id, destination_workspace_id, destination_tx_id)` merujuk kedua workspace yang sama dengan permintaan serta dua header lokal. Peran sumber/tujuan tetap mengikuti pengajuan awal, termasuk ketika arah uang berbalik. Maksimal satu pasangan pencairan per permintaan, setiap header funding dipakai tepat satu kali. Kedua tabel berada di schema internal. Pasangan pencairan memakai indeks unik bersyarat pada `funding_id`. Kedua referensi ke transaksi unik di sisi masing-masing. Constraint tertunda mencocokkan jenis transaksi, peran workspace, rekening, envelope, nominal, tanda dan status agar tidak ada header tanpa pasangan.

### Layanan pendukung

```mermaid
erDiagram
    workspaces ||--o{ audit_events : mencatat
    workspaces ||--o{ outbox_events : mengantrekan
    workspaces ||--o{ reminders : menjadwalkan
    memberships ||--o{ notification_preferences : mengatur
    memberships ||--o{ notifications : menerima
    profiles ||--o{ push_subscriptions : mendaftarkan
    outbox_events ||--o{ notifications : menghasilkan
```

- `audit_events(actor_id, action, entity_id, version, occurred_at, metadata)` append-only per workspace. Simpan alasan koreksi, aktor dan waktu server. Metadata dibatasi per aksi. Referensi entitas audit bersifat lokal dan divalidasi RPC. Hindari salinan payload, token, struk atau data tenant lain.
- `reminders(day_of_month, template)` untuk tagihan bulanan, hari 1–31 yang melampaui panjang bulan bergeser ke hari terakhir bulan. Satu kejadian per reminder dan bulan lokal hanya membuka form. `notifications(user_id, workspace_id, kind, event_key, local_ref, read_at)` unik per pengguna dan kejadian; detail nominal tidak disimpan. `notification_preferences(user_id, workspace_id, kind, enabled, threshold, version)` hanya dapat diubah sesi pemilik; threshold IDR positif hanya untuk pengingat sisa budget. `outbox_events(kind, dedupe_key, payload, status)` unik per workspace dan kunci kejadian. Implementasi push awal memakai `push_outbox_events` untuk transaksi baru di workspace bersama, klaim berlease, retry terbatas dan `push_deliveries` untuk deduplikasi per perangkat. `push_subscriptions(user_id, endpoint, ...)` milik pengguna dengan satu pengikatan aktif per endpoint. Endpoint dan kunci hanya dapat dimutasi lewat RPC dan tidak dibaca ulang; cabut server-side sebelum berganti pengguna.

### Batas penyimpanan dan penegakan

| Cakupan | Mekanisme yang wajib dipakai |
| --- | --- |
| Nilai satu baris | `NOT NULL` dan `CHECK` untuk tipe, status, versi positif, tanggal, nominal masukan positif, komponen biaya nonnegatif, tanda yang diizinkan dan entri bertanda selain nol. Saldo nol boleh, jurnal nol tidak diperlukan. |
| Uang | Simpan IDR sebagai `bigint`. RPC dan JSON membawa string desimal bulat kanonis, UI memakai integer eksak. Tolak pecahan, eksponen, NaN dan overflow. Hitung jumlah, perkalian dan negasi dengan presisi lebih lebar sebelum konversi. Setiap entri harus dapat dibalik dalam rentang bigint. Pertahankan presisi pada hasil agregat dan ekspor. |
| Relasi | FK komposit, kunci unik termasuk indeks unik bersyarat, exclusion periode. Indeks FK anak diawali workspace. Indeks pembacaan utama pada membership aktif per user, transaksi per workspace/tanggal/urutan, entri per akun/transaksi, budget per periode/envelope, funding per penerima/status dan antrean belum terkirim. |
| Banyak baris | RPC di bawah lock memeriksa histori dan otorisasi. Constraint trigger tertunda memeriksa kelengkapan jurnal, split, owner dan pasangan funding saat commit, termasuk header tanpa baris. [CHECK PostgreSQL](https://www.postgresql.org/docs/current/ddl-constraints.html#DDL-CONSTRAINTS-CHECK-CONSTRAINTS) hanya untuk kondisi baris sendiri. Tolak perubahan dan penghapusan fakta immutable, termasuk lewat fungsi internal biasa. |

## Jurnal dan koreksi

**J1.** Setiap transaksi yang mengubah aset atau kewajiban memiliki sedikitnya dua entri dan `Σ amount_signed = 0` per header lokal, termasuk akun lawan. Positif menambah aset atau mengurangi kewajiban. Negatif mengurangi aset atau menambah kewajiban. Akun lawan teknis dikecualikan dari saldo pengguna, dana bebas dan kekayaan bersih. Header reservasi atau penutupan murni tidak memiliki entri rekening.

**J2.** Untuk setiap titik historis, saldo akun adalah jumlah entri efektifnya. Kas, bank, e-wallet dan subrekening riil tidak boleh negatif. Kredit tidak boleh di bawah `−credit_limit`. Pokok terbayar dibatasi sisa pokok, tanpa otomatis memindahkan selisih ke biaya. Piutang adalah aset, outstanding utang adalah besaran saldo kewajiban. Kekayaan bersih menjumlahkan saldo bertanda akun aset, piutang dan kewajiban masing-masing sekali. Keluarkan limit yang belum dipakai, kontrak, jadwal, envelope dan tabungan dari perhitungan itu.

| Operasi dan nominal N | Entri positif | Entri negatif | Dampak laporan |
| --- | --- | --- | --- |
| Opening aset | Rekening N | Ekuitas awal N | Masuk awal, pisah dari pendapatan reguler |
| Pemasukan | Rekening N | Pendapatan N | Pendapatan reguler satu kali |
| Belanja tunai | Konsumsi N | Rekening N | Pengeluaran dan split terkait |
| Transfer antar rekening berbeda | Tujuan N | Sumber N | Transfer internal, tanpa konsumsi atau pendapatan |
| Refund tunai | Rekening N | Kontra konsumsi N | Pengurang belanja, terpisah dari pemasukan reguler |
| Rekonsiliasi naik | Rekening N | Selisih rekonsiliasi N | Adjustment tersendiri, alasan wajib. Untuk turun tukar tanda |
| Pencairan pinjaman | Kas N | Kewajiban N | Pembiayaan masuk |
| Bayar utang pokok P dan biaya F | Kewajiban P dan beban F | Kas P + F | Pokok mengurangi utang, hanya F menjadi beban tambahan |
| Beri piutang | Piutang N | Kas N | Perpindahan aset |
| Terima pokok piutang | Kas N | Piutang N | Perpindahan aset |
| Beli dengan kredit atau paylater | Konsumsi N | Kewajiban N | Kewajiban timbul saat beli, kas tetap |
| Bayar pokok paylater | Kewajiban N | Kas N | Cash expense saat bayar, hindari penghitungan konsumsi kedua |
| Funding keluarga | Kliring internal N | Rekening keluarga N | Transfer keluar |
| Funding pribadi | Rekening pribadi N | Kliring internal N | Transfer masuk |
| Reversal | Negasi semua baris negatif asal | Negasi semua baris positif asal | Membatalkan dampak asal, termasuk dimensi pelaporan |

Akun teknis dibatasi per jenis operasi. RPC menyusun sendiri baris lawan dan memeriksa akun, arah dan jumlah persis sesuai matriks. Dua baris yang berjumlah nol saja belum menjamin transfer sah. Gunakan jenis transaksi untuk membedakan arus kas, beban dan perpindahan pokok. Hindari menjumlahkan dua sudut pandang laporan sebagai satu pengeluaran.

**J3.** `post_transaction` mencatat pemasukan langsung ke rekening tanpa split kategori. Pengeluaran membentuk satu atau beberapa split budget; setiap bagian positif dan totalnya tepat sama dengan nominal header. Split adalah rincian, tidak menambah entri kas kedua. Semua akun pada satu transaksi, termasuk kedua sisi `transfer_accounts` dan jurnal `reconcile_account`, harus berasal dari periode transaksi. `reconcile_account` memeriksa versi dan menghitung selisih dari saldo terkunci. `record_debt` dan `record_payment` memeriksa jenis, pokok, outstanding dan jadwal yang sama. Seluruh pembayaran secara default adalah pokok. Kolom biaya mendukung usulan PRD, tetap nol sampai aturan biaya disetujui. `amount = principal_paid + fee`. Pokok terbayar tidak dapat membuat outstanding negatif.

**J4.** `revise_transaction` dan `reverse_transaction` menargetkan versi aktif. Header awal memiliki `root_id = id` dan versi 1. Reversal menunjuk header aktif lewat `reverses_id` unik dan menyalin dimensi asal dengan tanda efek terbalik, termasuk efek budget, tabungan dan pembayaran. Replacement opsional menunjuk header yang sama lewat `replaces_id` unik. Keduanya memakai versi berikutnya dan satu commit. Unik per `(workspace_id, root_id, version, peran)`, peran berupa nilai bisnis atau reversal. Larang membalik reversal, mengganti tanpa reversal dan membuat cabang. Hapus berhenti pada reversal. Riwayat audit memuat pelaku koreksi dan versi lama maupun baru. Jangan izinkan koreksi satu sisi funding melalui RPC umum.

**J5.** Jumlah seluruh entri bertanda, termasuk pembalik, harus sama dengan hasil replay versi bisnis aktif. Laporan berbasis split positif, jadwal dan pembayaran membaca hanya versi aktif. Gunakan jenis transaksi untuk memberikan tanda pada refund. Jangan sekaligus membuang header lama dan menjumlahkan reversal. Proyeksi saldo, outstanding, pemakaian dan laporan dapat dibangun ulang dari fakta immutable beserta aturan historis.

## Budget dan periode

**B1.** Pada satu periode dan satu titik waktu, gunakan saldo setelah seluruh efek transaksi pada titik itu diterapkan bersama. `Bᵢ` adalah saldo envelope periode berjalan termasuk saldo masuk, `Sⱼ` saldo goal sejak awal dan `C` jumlah saldo rekening kas periode itu yang memenuhi syarat. Jangan sertakan rekening periode lain, limit kredit, piutang atau akun lawan.

```text
reservasi    = Σ max(Bᵢ, 0) + Σ Sⱼ
unallocated  = C − reservasi
defisit      = Σ max(−Bᵢ, 0)
tersedia     = max(unallocated, 0)
```

Defisit mengukur kelebihan belanja per envelope. Kas sudah mencerminkan belanja itu. Jangan menambah dana bebas dari saldo negatif atau menguranginya lagi dengan defisit. Dana bebas boleh negatif. Kondisi ini memblokir alokasi baru dan harus terlihat pada laporan.

**B2.** Selalu hitung ulang dari saldo sesudah operasi. Perubahan dana bebas dapat berbeda dari nominal bila saldo envelope melintasi nol. Pastikan saldo per periode sama dengan jumlah seluruh `budget_entries` bertanda untuk pasangan periode dan envelope tersebut. Saldo goal adalah jumlah `savings_entries` sejak awal.

| Operasi | Syarat dan efek dalam commit yang sama |
| --- | --- |
| `allocate_budget` | Nominal positif ≤ tersedia. Tambah entri envelope, kas tetap. |
| `transfer_budget` | Envelope berbeda, satu workspace dan periode. Sumber ≥ N. Catat −N dan +N, tanpa entri rekening. |
| Belanja tunai | Kurangi rekening sebesar total dan kurangi setiap envelope sebesar bagiannya. Bagian tanpa budget hanya mengurangi kas. Izinkan envelope minus dengan warning jika saldo rekening sah. |
| `allocate_savings` / `withdraw_savings` | Setor ≤ tersedia. Tarik ≤ saldo goal. Catat +N atau −N, selalu `Sⱼ ≥ 0`. Kas dan kekayaan bersih tetap. |
| Pendanaan privat berhasil | Kurangi rekening dan envelope keluarga masing-masing N. Tambah rekening pribadi N. Tidak membawa kategori keluarga ke pribadi. |
| Koreksi | Balik efek asli lalu terapkan pengganti bila ada. Periksa ulang histori terhadap semua batas di atas. |

**B3.** Pada pemasukan reguler, simpan versi kumpulan aturan dan hasil per aturan bersama transaksi. Jalankan menurut prioritas dalam versi aturan yang sama. Setiap langkah mengambil nilai terkecil antara permintaan dan dana yang masih tersedia. Untuk persentase, simpan pembilang dan skala integer yang eksplisit dalam versi aturan. Hitung dengan aritmetika eksak dan konversi ke rupiah sesuai keputusan pembulatan sebelum menerapkan batas. Hitung ulang dana bebas setelah setiap langkah. Bila kurang, simpan selisih dan satu kejadian notifikasi per aturan terdampak. Hindari entri nol. Opening, pinjaman, transfer dan refund tidak memicu alokasi sebagai pendapatan reguler.

**B4.** `close_period` mengunci periode dan penerusnya. Untuk setiap saldo positif, carry memasukkan sisa sekali ke periode berikut, reset membebaskannya. Hitung kapasitas menutup defisit sesudah reset, batasi total pemakaian kapasitas itu sekali untuk seluruh envelope. Untuk defisit D dengan bagian tertutup X, bawa `−(D−X)` walaupun aturan envelope reset. Catat X dalam rincian penutupan. Jangan debet kas kedua kali. Saldo masuk hanya dibaca pada periode penerima. Tabungan berlanjut tanpa disalin. Penutupan tanpa perubahan tidak boleh menghasilkan saldo masuk kedua.

**B5.** Gunakan tanggal efektif lokal masing-masing workspace (default Asia/Jakarta), timestamp audit UTC dan urutan stabil `(effective_date, effective_order, root_id)`. Backend menetapkan urutan di bawah lock dan menyimpan zona waktu serta aturan yang berlaku. Penutupan sesudah seluruh transaksi hari terakhir. Koreksi pada tanggal yang sama mempertahankan posisi asal. Reversal menetralkan posisi lama. Jangan menguji saldo di tengah pasangan koreksi atomik.

1. Untuk posting mundur, perubahan tanggal, reversal atau replacement, mulai dari periode paling awal di antara efek lama dan baru. Ambil saldo tepat sebelumnya, lalu jalankan ulang versi aktif sampai periode terakhir termasuk penutupan yang sudah terjadi.
2. Pakai aturan historis, periksa setiap saldo antara, limit, alokasi, pembayaran, tabungan dan funding yang sudah keluar. Tolak seluruh perubahan bila suatu titik menjadi tidak sah meski saldo terkini cukup. Jangan mengubah nominal transfer privat yang sudah disetujui saat replay.
3. Bila hasil otomatis atau rollover berubah, tambahkan pembalik untuk entri turunan yang diganti dan entri baru. Simpan revisi penutupan yang menautkan revisi sebelumnya dan sebab perubahan. Jangan menghitung hasil lama dan baru bersamaan atau mengirim ulang notifikasi yang sama.
4. Ganti seluruh proyeksi terdampak, versi, audit dan outbox dalam transaksi yang sama. Periode yang sudah tutup tetap tutup. Bila terjadi timeout, rollback dan coba lagi dengan kunci sama. Jangan pernah menampilkan hasil akhir parsial.

## Pendanaan privat

**F1.** `fund_private_workspace` memeriksa anggota aktif keluarga, rekening, envelope, nominal dan penerima. Simpan permintaan `pending` beserta versi. **Tidak ada reservasi, debit, kredit atau akses privat** pada tahap ini. Pengirim tidak mengirim ID workspace atau rekening pribadi. Penggantian sumber, penerima atau nominal memerlukan permintaan baru dan consent baru.

**F2.** Hanya penerima terautentikasi yang memilih workspace pribadi miliknya dan rekening terpisah saat `accept_private_funding`. Kunci kedua workspace dan permintaan sesuai T1. Persetujuan terikat pada ID permintaan, versi, sumber, nominal, identitas penerima dan rekening tujuan yang dipilih. Periksa kembali versi, status, hak pengaju, identitas penerima, kepemilikan tujuan, status rekening dan periode. Cek saldo sumber dan envelope masing-masing ≥ N, termasuk efek pada histori berikutnya. Subrekening virtual harus memiliki saldo ledger sendiri yang dikeluarkan dari saldo sumber. Jangan membuat alias atas saldo yang sama.

| Dari | Aksi | Keadaan sesudah commit |
| --- | --- | --- |
| Belum ada | Pengajuan valid | `pending`, tanpa entri keuangan |
| `pending` | Penerima menyetujui dan semua syarat lolos | `posted`, satu pasangan lengkap, dua audit lokal |
| `pending` | Dana kurang, versi usang, akses tidak sah atau kegagalan salah satu sisi | Tidak ada perubahan oleh percobaan tersebut, tanpa debit parsial |
| `posted` | Terima kembali atau ubah sepihak | Retry sah mengembalikan hasil lama. Perintah baru tidak boleh mencairkan lagi |

**F3.** `Δkas_keluarga + Δkas_pribadi = 0` dan total kliring pasangan nol. Kedua header lokal, entri budget, pasangan, status, persetujuan, audit dan outbox disimpan dalam satu transaksi. Header keluarga menunjuk pengaju lokal. Bukti siapa yang menerima tetap internal. Gunakan waktu kejadian bersama dan turunkan tanggal lokal masing-masing. Hanya laporan gabungan berhak atas **kedua** sisi dalam cakupan laporan yang boleh memasangkan dan mengeliminasi keduanya. Satu sisi tetap berlabel transfer dan tidak menjadi konsumsi.

**F4.** Hanya pemilik pribadi dapat memulai pengembalian melalui RPC khusus `return_private_funding` yang merujuk pencairan asal. Gunakan pasangan baru berarah terbalik, validasi saldo pribadi dan hak terkini kedua sisi. Biarkan histori pencairan tetap utuh. Jalur transfer biasa, rekonsiliasi dan penghapusan anggota tidak memberi hak menarik saldo pribadi. Ketentuan yang belum diputuskan tercantum di bagian akhir.

## Akses dan RLS

**R1.** Aktifkan RLS dengan default deny pada semua tabel aplikasi, termasuk tabel anak, proyeksi dan tabel internal. Cabut grant bawaan untuk `PUBLIC` dan `anon`. Hak di bawah merupakan batas data yang dapat diperoleh melalui API. Jangan memberikan akses mentah bila hanya beberapa kolom yang diizinkan. Klien tidak menerima DML langsung atas tabel finansial, keanggotaan, audit, proyeksi atau tabel internal.

| Data | Siapa yang boleh membaca | Perubahan yang diizinkan |
| --- | --- | --- |
| Profil, push subscription | Pengguna sendiri. Daftar anggota hanya menampilkan identitas lokal minimum | Pengguna sendiri lewat operasi terbatasi |
| Workspace, anggota | Anggota aktif workspace tersebut | Owner mengelola akses, undangan, alih kepemilikan dan arsip. Anggota boleh keluar dengan syarat owner tetap terpenuhi |
| Undangan | Owner mengelola undangan; sesi dengan email terverifikasi cocok hanya melihat nama workspace dan masa berlaku | Owner membuat/mencabut, penerima memakai sekali |
| Rekening, kategori, jurnal, split, budget, periode, utang, tabungan, struk, reminder dan laporan | Anggota aktif workspace baris. Workspace pribadi hanya pemiliknya | Semua anggota aktif setara untuk transaksi bersama lewat RPC, sesuai syarat operasi. Konfigurasi mengikuti K01 di bawah. Akses privat tidak diwariskan |
| Audit dan aktivitas | Proyeksi lokal tersanitasi untuk anggota aktif | Append oleh fungsi sesuai aksi, tanpa edit klien |
| Preferensi dan inbox | Pemilik baris sekaligus anggota aktif | Preferensi dan status dibaca milik sendiri |
| `private_funding`, `funding_pairs`, `mutation_requests`, outbox dan metadata internal | Tanpa SELECT langsung, termasuk oleh owner | Fungsi khusus dan worker terbatas sesuai tugas |

**[K01](DECISIONS.md#k01).** Periksa [hak tiap RPC pendukung](SUPABASE_CONTRACTS.md#operasi-pendukung) setelah lock dan sebelum replay. Tolak perubahan langsung lewat tabel maupun view.

| Perubahan | Predikat tambahan pada membership aktif |
| --- | --- |
| Buat atau edit rekening termasuk label dan limit, arsip rekening, definisi periode, pengaturan alokasi otomatis | Role owner aktif |
| Buat atau edit kategori, envelope, tujuan tabungan dan pengingat | Semua anggota aktif di workspace baris |
| Status baca dan preferensi notifikasi | Penerima atau pemilik baris sama dengan `auth.uid()`, termasuk untuk owner |

Penutupan periode, alokasi manual, transfer budget, setor dan tarik tabungan tetap mengikuti hak anggota aktif. Saat anggota mencatat pemasukan, server menjalankan aturan yang berlaku tanpa memberi hak edit aturan.

**R2.** Gunakan `auth.uid()` dari sesi dan membership aktif di database. Jangan percaya role, aktor atau daftar workspace dari payload/JWT lama. Sesi tanpa identitas ditolak. Helper membership menghindari rekursi policy dan tidak menerima ID aktor bebas. Terapkan predikat baris dengan `USING` dan syarat nilai baru dengan `WITH CHECK` sesuai aksi. Batasi role eksekutor agar tidak memiliki tabel atau `BYPASSRLS`. Pisahkan role dan policy internal yang diperlukan untuk operasi dua tenant. Uji sebagai pengguna nyata melalui API, termasuk akses langsung dan join.

Anggota biasa tidak boleh mengubah role sendiri atau memindahkan baris antar-workspace. Untuk semua tabel anak, cek membership terhadap workspace baris itu sendiri. FK komposit menjamin konsistensi dengan induk. Undangan belum dipakai dan funding pending tidak memenuhi predikat membership. Tabel `profiles` dan `push_subscriptions` memakai predikat identitas sendiri tanpa bergantung pada membership keluarga.

**R3.** Utamakan [view security invoker dan RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) untuk data yang aman dibaca langsung. Untuk jembatan privat gunakan fungsi terbatasi dengan daftar kolom eksplisit. Batasi [SECURITY DEFINER](https://supabase.com/docs/guides/database/functions) pada fungsi yang perlu hak tambahan, `search_path` tetap kosong, nama objek lengkap, EXECUTE hanya untuk pemanggil yang sesuai, otorisasi eksplisit di dalam fungsi. Jangan mengekspos schema internal, role servis, payload mentah atau fungsi pembantu melalui API publik.

- **Keluarga** hanya menerima referensi lokal, tanggal, nominal, arah, status, rekening dan budget sumber milik keluarga. Hilangkan ID pasangan, akun/workspace tujuan, identitas privat, kunci retry, detail saldo, kategori, merchant, struk dan audit penerima. Untuk pengajuan gunakan referensi tindakan yang tidak dapat dipakai membaca tujuan.
- **Penerima** dapat membaca ringkasan permintaan yang ditujukan kepadanya melalui RPC sempit untuk memberi consent. Akses ini tidak membuka data workspace lain. Setelah pencairan, proyeksi pribadi hanya memuat sisi lokal. Pemetaan untuk eliminasi laporan tetap di server.
- **Semua kanal** menerapkan pembatasan yang sama sebelum agregasi, pencarian, hitungan, ekspor CSV/PDF, audit atau notifikasi. Sembunyikan perbedaan antara ID asing dan tidak ditemukan. Jangan kembalikan nama constraint, saldo pihak lain atau versi terbaru kepada penelepon tanpa hak.
- **Storage** memakai bucket privat dan policy `storage.objects` yang memeriksa pengguna, workspace, path dan relasi struk. URL bertanda tangan hanya setelah otorisasi dan berumur pendek. URL lama dapat berlaku sampai kedaluwarsa. Unggah/hapus objek terpisah dari commit SQL, bersihkan objek yatim. Jangan mencatat isi struk atau nominal ke log.
- **Realtime** hanya membawa invalidasi lokal. Push transaksi dapat membawa jenis, nominal, tanggal, rincian split, nama rekening dan catatan untuk transaksi workspace bersama yang baru. Jangan publikasikan tabel jembatan dan jurnal mentah. Worker memeriksa ulang membership, preferensi dan pemilik endpoint sebelum mengirim, lalu deduplikasi per kejadian/penerima. Push tidak memuat data private workspace. Refetch selalu melewati RLS. Hapus cache saat logout, ganti pengguna atau terdeteksi pencabutan. Akses offline yang sudah tersimpan tidak bisa ditarik seketika.

## Transaksi RPC dan konkurensi

**T1.** Satu perintah online adalah satu transaksi PostgreSQL. Draf offline dan hasil OCR yang belum direview tidak memanggil posting. Gunakan `READ COMMITTED` dan satu protokol lock untuk **semua** penulis, termasuk koreksi, perubahan aturan, membership dan worker. Serialisasi per workspace sengaja mengorbankan paralelisme di satu keluarga untuk melindungi dana bebas bersama. Workspace yang tidak berkaitan bisa berjalan paralel.

1. Validasi sesi, bentuk payload, tanggal efektif, kunci idempotensi dan `expected_version` untuk perubahan. Tentukan semua workspace dari referensi tepercaya. Lookup awal hanya untuk menentukan lock. Jangan jadikan hasilnya otorisasi final.
2. Kunci baris `workspaces` satu per satu menurut UUID menaik, termasuk kedua sisi funding sebelum mengunci baris lain. Lanjutkan dalam urutan tetap membership → undangan/funding → catatan idempotensi → periode → header yang dikoreksi → rekening → envelope → goal → utang/cicilan. Dalam tiap kelompok urutkan menurut workspace dan PK. Bila cakupan ternyata berbeda, rollback dan mulai ulang. Jangan menambahkan lock workspace di tengah proses.
3. Setelah memperoleh lock, gunakan pernyataan baru untuk membaca ulang data terkini sesuai [isolasi transaksi PostgreSQL](https://www.postgresql.org/docs/current/transaction-iso.html). Otorisasi ulang aktor dan cakupan hasil sebelum memeriksa retry. Untuk pengajuan periksa pengirim, untuk persetujuan periksa penerima dan hak pada tujuan. Permintaan tidak memberi keanggotaan baru.
4. Periksa catatan idempotensi lebih dahulu. Hanya untuk perintah baru, periksa versi, status transisi, semua FK lokal, hak pihak terkait, saldo, periode dan histori. Versi usang memberi `CONFLICT` dan versi terbaru yang boleh dibaca. Kegagalan lain antara lain `FORBIDDEN`, `INSUFFICIENT_FUNDS` dan `INVALID_SPLIT`. `OFFLINE` ditangani sebelum pengiriman.
5. Tulis header, seluruh entri, referensi, proyeksi, audit, outbox dan hasil retry. Periksa invariant sebelum commit. Kesalahan di tahap mana pun membatalkan semuanya. Kembalikan sukses hanya setelah commit. Kirim notifikasi dan invalidasi setelah commit melalui outbox. Retry deadlock atau kegagalan serialisasi mengulang **seluruh** RPC dengan key semula dan jeda terbatas.

Khusus `accept_invite` dan `ensure_primary_workspace`, keanggotaan aktif baru terbentuk dalam commit. Validasi email undangan atau identitas pembuat terlebih dahulu. Provisioning pertama dikunci per pengguna agar dua pembukaan sesi tidak membuat workspace ganda. Jangan mengambil alih workspace yang sudah ada.

**T2.** `mutation_requests(workspace_id, idempotency_key, actor_id, operation, fingerprint, result_ref, result_version, committed_at)` memiliki PK `(workspace_id,idempotency_key)`. Satu key mewakili satu maksud pengguna. Fingerprint dihitung server dari payload bertipe yang dikanonisasi, termasuk target, tanggal, versi, nominal dan urutan split yang bermakna. Jangan simpan payload sensitif sebagai respons cache.

| Keadaan | Hasil |
| --- | --- |
| Key baru | Klaim melalui kunci unik di transaksi yang menulis efek. Kegagalan rollback juga melepaskan klaim |
| Key, aktor, operasi dan fingerprint sama | Setelah cek akses, kembalikan ID dan versi hasil awal tanpa mengeksekusi ulang atau memeriksa versi lama terhadap keadaan baru. Ambil proyeksi terkini secara terpisah |
| Key sama, aktor, operasi atau isi berbeda | Tolak konflik tanpa membocorkan hasil pertama |
| Hak sudah dicabut | Tolak bahkan untuk retry identik. Jangan kembalikan hasil lama |
| Dua request bersamaan atau respons hilang | Pemanggil kedua menunggu commit/rollback. Satu efek, satu audit per aksi lokal dan satu kejadian logis per tujuan |

Untuk funding, scope key pengajuan adalah workspace keluarga, scope penerimaan adalah workspace pribadi yang dipilih. Hubungkan hasil lewat pasangan internal. Untuk sisi keluarga, tulis catatan mutasi internal dengan key lokal baru, pengaju sebagai aktor lokal dan operasi penyelesaian funding yang hanya bisa dijalankan fungsi internal. Hubungkan header keluarga ke catatan tersebut. Catatan retry milik penerima tidak menjadi FK lintas tenant pada header keluarga. Kunci unik pencairan dan transisi status tetap melindungi permintaan bila key diganti. Simpan bukti deduplikasi selama efek finansial masih ada. Untuk `ensure_primary_workspace`, kunci per pengguna dan gunakan kembali ruang utamanya saat retry. Untuk join, cari workspace lewat ID undangan setelah email sesi cocok, lalu otorisasi retry bagi pemakai yang sama dan masih aktif.

## Skenario verifikasi

Berikut kriteria uji untuk `supabase/tests` dan E2E sesudah implementasi. Gunakan data sintetis. Untuk operasi bersamaan, gunakan dua koneksi, tahan transaksi pertama setelah lock, jalankan kedua, lalu uji kedua urutan commit serta rollback pertama. Bandingkan jurnal, proyeksi hasil rebuild, audit, outbox dan hasil RPC.

| PRD | Skenario | Hasil wajib |
| --- | --- | --- |
| AC1 | Dua anggota masing-masing membelanjakan 80 dari rekening berisi 100 | Satu berhasil, saldo 20, tanpa efek percobaan gagal |
| AC1 | Dana bebas 100, dua rekening berbeda, alokasi 80 ke envelope A bersamaan dengan 80 ke B atau goal | Maksimal satu alokasi manual berhasil, sisa 20 |
| AC1 | Ulangi key setelah respons hilang, ganti nominal, aktor atau RPC, lalu cabut akses | Retry sah mendapat ID lama, variasi konflik, akses dicabut ditolak. Tidak ada duplikasi |
| AC1, AC2 | Dua edit versi sama, revoke melawan posting, dua pemakai satu undangan, dua owner keluar serentak | Satu edit menang, tidak ada commit baru dengan hak yang sudah dicabut sebelum lock, satu pemakai undangan, tetap ada owner aktif |
| AC2 | [ACL-10–12](TEST_CASES.md#acl-rls-dan-otorisasi) untuk pratinjau, alih owner dan tiap aksi K01 | Hanya nama tanpa konsumsi token. Alih owner atomik. Hak saat ini membatasi penulisan dan retry, termasuk lewat sesi lama |
| AC2, AC8 | Owner keluarga A, penerima B, anggota ketiga C dan mantan anggota mencoba ID privat B, FK campuran, join, audit, objek, laporan, export, realtime dan push | Hanya B dapat mengakses data pribadi. A dan C hanya mendapat ringkasan keluarga. Mantan anggota tidak mendapat hasil baru. Tidak ada metadata privat di error atau event |
| AC3 | Kas keluarga 2.000.000, envelope 1.500.000, kas pribadi 100.000. Ajukan 1.500.000, terima serentak dua kali dengan key berbeda | Pending tidak mengubah saldo. Setelah commit saldo 500.000, 0 dan 1.600.000. Total aset tetap 2.100.000. Satu pasangan, konsumsi nol |
| AC3 | Habiskan dana saat pending, cabut akses pengaju, gagalkan kredit sesudah debit, atau coba tarik kembali sebagai owner keluarga | Uji terpisah. Tidak ada pencairan parsial, reservasi tertinggal atau penarikan sepihak |
| AC4 | Belanja 150.000 terbagi 100.000 ke envelope dan 50.000 tanpa budget. Ulangi dengan total split kurang 1 atau error sebelum outbox | Sukses menurunkan kas 150.000 dan envelope 100.000. Kedua kegagalan tidak meninggalkan baris maupun perubahan saldo |
| AC4, AC5 | Kas 300, envelope A 100 dan B 80, goal 40. Belanja 150 dari A lalu 40 tanpa budget | Setelah belanja pertama kas 150, A −50, defisit 50, dana bebas 30. Setelah kedua dana bebas −10, alokasi baru ditolak |
| AC4, AC5 | Dana bebas 100, aturan nominal 80 lalu 50, ulangi request pemasukan | Alokasi 80 dan 20, satu notifikasi kekurangan 30, dana bebas 0. Tidak ada efek tambahan saat retry |
| AC5 | Kas 200, carry 70, reset 50, defisit 30, goal 20. Tutup lalu retry | Kas 200, carry 70 sekali, reset 0, defisit tertutup, goal 20. Ulangi dengan kas 90 sehingga sisa defisit 30 dibawa |
| AC5 | Saldo awal 100, belanja 80, pemasukan berikutnya 100. Sisipkan belanja 30 sebelum belanja 80 | Saldo antara −10 menyebabkan rollback walau saldo akhir calon 90. Ulangi dengan 10 melawan close, hasil akhir 110 dan riwayat revisi konsisten |
| AC5 | Periode bersinggungan satu hari, akhir bulan, perubahan tanggal lintas periode, pembalikan kedua, edit pemasukan yang sudah dialokasikan | Tolak overlap dan reversal ganda. Hasil koreksi yang sah sama dengan replay dari awal. Tidak ada saldo masuk atau alokasi otomatis ganda |
| AC5 | Transfer budget 40 dari saldo 30, penarikan 40 dari goal 30, belanja kredit melampaui limit, lalu jurnal pembalik dengan nominal berbeda | Setiap operasi gagal secara utuh. Jurnal pembalik yang seimbang sendiri tetap harus menegasikan semua baris asal |
| AC6 | Paylater 120, bayar 40 lalu 80. Dua pembayaran terakhir bersaing atas sisa yang sama | Saat beli kekayaan bersih turun 120. Outstanding 120 → 80 → 0. Kas keluar total 120, pelunasan tidak mengurangi kekayaan bersih lagi. Tidak ada pokok ganda |
| AC6 | Pinjam 100, bayar pokok 40, balik pembayaran. Beri piutang 50 dan terima 20 | Utang kembali 100 dan kas pembayaran pulih. Piutang tersisa 30. Tidak muncul pendapatan pokok |
| AC7, AC8 | Draf offline, OCR belum dikonfirmasi, ganti pengguna dan ekspor setelah revoke | Tidak ada posting implisit, cache akun lama tidak tampil, akses baru atas ekspor dicabut |
| Lintas AC | Uji nominal 9.007.199.254.740.993, overflow, pecahan rupiah, split besar dan jurnal satu sisi | Nilai sah tetap persis sampai ekspor. Nilai tidak valid dan jurnal tidak seimbang gagal seluruhnya |

## Keputusan yang masih terbuka

[Audit A03–A16](AUDIT.md) mencatat risiko awal. Butir berikut masih membutuhkan keputusan produk sebelum operasi terkait diimplementasikan. Jangan menyimpulkan aturan dari mockup atau menjadikan contoh uji sebagai nilai default.

- **Budget** — basis dan pembulatan persentase serta pemecah prioritas sama. Tentukan urutan penutupan bila beberapa envelope defisit bersaing atas dana terbatas.
- **Kredit dan utang** — saat pembebanan budget/kategori pembelian kredit, perlakuan saldo awal utang, biaya tambahan, pembagian cicilan serta kelebihan bayar. Jangan otomatis mengakui selisih sebagai biaya atau pendapatan.
- **Refund** — kewajiban tautan ke asal, batas kumulatif, pengembalian parsial per split, pemulihan envelope lintas periode serta refund kredit sebelum atau sesudah pelunasan.
- **Privat** — masa berlaku, penolakan atau pembatalan pengajuan dan aturan pengembalian sebagian, termasuk tujuan budget keluarga. Jangan meminjam TTL undangan untuk funding.
- **Lifecycle** — perubahan kalender atau zona waktu yang sudah dipakai, retensi dan penghapusan permanen. Backup/restore tidak termasuk scope saat ini sesuai K10; bila dibuka kembali, pemulihan akses perlu keputusan terpisah. Arsip tetap mempertahankan histori.
