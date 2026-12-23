# berUang — Kontrak query dan RPC Supabase

Kontrak v1 untuk adapter Supabase pada [arsitektur](ARCHITECTURE.md#api-contract-logical). [PRD](PRD.md) menentukan perilaku produk. [Desain database](DATABASE.md) menentukan kebenaran jurnal, hak akses dan batas commit. Dokumen ini menetapkan data yang boleh dikirim dan diterima aplikasi. Belum ada fungsi, view, policy atau migrasi yang diterapkan.

- [Aturan bersama](#aturan-bersama) dan [otorisasi](#otorisasi)
- [Query baca](#query-baca) untuk daftar, detail, laporan dan consent
- [RPC mutasi](#rpc-mutasi) untuk 23 operasi yang dinamai dalam desain
- [Operasi pendukung](#operasi-pendukung) dengan hak per aksi sesuai [K01](DECISIONS.md#k01)
- [Idempotensi dan konkurensi](#idempotensi-dan-konkurensi), [error](#error) dan [contoh](#contoh)
- [Batas keputusan](#batas-keputusan) dan [uji kontrak](#uji-kontrak)

## Aturan bersama

### Transport dan tipe

| Bentuk | Request | Hasil sukses HTTP 200 |
| --- | --- | --- |
| Query view | GET `/rest/v1/<view>` dengan proyeksi kolom tetap, filter dan urutan yang tercantum | Array baris, termasuk `[]` bila kosong atau tidak terlihat oleh RLS |
| RPC baca | POST `/rest/v1/rpc/<nama>` dengan satu argumen bernama `p_request` berisi objek filter | Objek detail atau halaman `{items, next_cursor}`. Tidak menulis atau mengklaim key |
| RPC mutasi | POST pada jalur RPC yang sama, `p_request` berisi metadata perintah dan `payload` | Satu objek `{result, replayed, warnings}` sesudah commit. Hasil error terpisah |

Format argumen mengikuti [Supabase RPC](https://supabase.com/docs/reference/javascript/rpc) dan [PostgREST Functions](https://docs.postgrest.org/en/stable/references/api/functions.html). Di sisi SDK, objek sukses berada di `data`, kegagalan di `error`. Format tabel di bawah mendeskripsikan isi respons HTTP. Adapter memetakan ke DTO aplikasi. UI tidak memilih tabel, merakit jurnal atau menjalankan beberapa mutasi untuk satu aksi finansial.

- Semua panggilan memakai sesi Supabase Auth pengguna. Kirim token sesi melalui header otorisasi. Rahasia undangan dan parameter consent hanya melalui body. Jangan simpan body, nominal, token, URL bertanda tangan atau endpoint push dalam log.
- Nama field memakai `snake_case`. Field ID berupa UUID. Referensi opak dan cursor berbentuk string. Flag seperti `confirmed` dan `unread_only` berupa boolean. `?` berarti input boleh dihilangkan, hasil boleh bernilai null. `[]` berarti daftar. Semua field lain wajib. Tolak field tak dikenal, tipe salah dan string wajib yang kosong. Null hanya diterima bila disebut eksplisit. Jangan menerima identitas pelaku, role, saldo hasil, status posting atau timestamp audit dari klien.
- IDR dikirim sebagai **string desimal bulat** kanonis. Nominal operasi positif, saldo dan delta dapat bertanda, nol berbentuk `"0"`. Tolak angka JSON untuk uang, spasi, awalan plus, nol di depan, pecahan, eksponen, `-0`, overflow dan nilai yang tidak dapat dibalik. Periksa rentang bigint pada penyimpanan dan gunakan presisi lebar untuk agregasi. Versi, revisi dan urutan bigint juga string desimal. Jumlah baris dan batas halaman berupa integer JSON kecil.
- Tanggal lokal `YYYY-MM-DD` wajib valid. Rentang `from_date, to_date` inklusif dengan awal ≤ akhir. Waktu kejadian memakai RFC 3339 UTC. Gunakan zona workspace, default Asia/Jakarta. Satu tanggal posting harus cocok tepat satu periode. Validasi ulang setiap FK, tipe, status dan kepemilikan dalam workspace yang sama.
- Kolom `version` mengacu pada objek yang disebutkan. Untuk objek tanpa kolom versi sendiri, gunakan versi agregat yang terlihat pada query dan berubah secara atomik setiap kali keadaan yang dilindungi berubah. Misalnya `account_version` melindungi saldo dan histori saat rekonsiliasi, `workspace_version` melindungi perubahan membership. Ini persyaratan kontrak optimistis, bukan asumsi bahwa setiap tabel sudah memiliki kolom versi.

## Otorisasi

| Kode | Predikat yang diperiksa server |
| --- | --- |
| U | Pengguna terautentikasi, hanya data milik `auth.uid()` |
| M | U dan membership aktif di workspace baris. Workspace pribadi hanya pemilik aktifnya |
| O | M dengan role owner aktif. Label pemilik rekening tidak memberi hak tambahan |
| S | M pada workspace bersama. Semua anggota aktif setara dalam transaksi bersama |
| P | Pemilik aktif workspace pribadi yang dipilih |
| R | U adalah penerima permintaan yang dimaksud. Hanya ringkasan consent yang boleh dibaca tanpa membership sumber |
| I | U memiliki email terverifikasi yang cocok dengan undangan workspace bersama aktif. Sebelum join, hanya undangan cocok yang mengungkap nama workspace dan masa berlaku |

Gabungan kode berarti semua syarat harus terpenuhi. Tolak sesi anonim. Untuk mutasi keuangan, workspace dan objek sasaran harus masih dapat ditulis. Arsip menghentikan posting dan undangan. Histori tetap mengikuti hak baca saat ini. Tidak ada akses turunan dari keluarga, pendanaan atau undangan.

Terapkan [R1–R3](DATABASE.md#akses-dan-rls) pada baris induk, anak, proyeksi dan semua jalur alternatif. Pakai view `security_invoker` hanya bila grant kolom dasar dan RLS aman juga saat dipanggil langsung. Jika penyaringan membutuhkan hak tambahan, gunakan RPC sempit dengan otorisasi eksplisit, hak minimal dan `search_path` tetap. Cabut EXECUTE bawaan, izinkan hanya operasi yang diterbitkan. Tidak ada DML klien pada tabel bisnis. Schema internal, jurnal mentah, pasangan funding, outbox, alamat email undangan dan catatan retry tidak diekspos. Role servis tidak masuk aplikasi.

## Query baca

Nama view dan RPC baca di bawah menjadi kontrak adapter. Kolom hasil adalah daftar izin. Jangan menerima perluasan relasi, filter, agregat atau pengurutan yang dapat membuka data tambahan. Terapkan akses sebelum pencarian, hitungan, pagination dan ekspor. Parameter filter hanya mempersempit hasil.

### View sederhana

Pilih kolom yang tercantum. Tambahkan `workspace_id` pada semua baris berlingkup workspace. Filter dengan kesamaan `workspace_id` untuk M dan O. Pembatasan klien tidak menggantikan RLS. Urutkan menurut ID stabil menaik, gunakan `user_id` untuk anggota, `workspace_id` untuk daftar workspace. Baca halaman berikut dengan ID lebih besar dari ID terakhir. Ukuran halaman yang diminta adapter 1–100, default 25. Profil hanya satu baris.

| View | Akses dan filter tambahan | Kolom hasil |
| --- | --- | --- |
| `v_my_profile` | U, tanpa ID pemilik dari klien | `id, display_name` |
| `v_my_workspaces` | U, hanya membership aktif milik sesi | `workspace_id, name, type, my_role, timezone, period_rule, workspace_version, archived_at?` |
| `v_members` | M, `status?` | `user_id, display_name, role, status, is_primary_owner`. Tanpa email, profil privat atau daftar workspace lain |
| `v_invitations` | O pada workspace bersama | `id, status, expires_at, used_at?, revoked_at?`. Tanpa token, hash atau URL |
| `v_categories` | M | `id, name` |
| `v_periods` | M, `status?` | `id, start_date, end_date, status, version, closure_revision?` |
| `list_reminders` | M | W | `reminder_id, day_of_month, template, next_due_date, version`. Tanggal 29–31 mengikuti hari terakhir bulan lokal; template hanya memuat field form yang sah di workspace itu |
| `v_my_push_subscriptions` | U, tanpa workspace | `id` saja. Endpoint dan kunci perangkat tidak dapat dibaca kembali |

### RPC baca dan halaman

`W` berarti `workspace_id` wajib di `p_request`. `D` berarti kedua tanggal rentang wajib. `L` menambahkan `limit?` 1–100 (default 25) dan `cursor?`. Baris L menghasilkan halaman. `next_cursor` null menandai akhir. Cursor opak terikat pengguna, ruang lingkup, filter dan urutan. Tolak cursor yang berubah atau tidak sesuai. Periksa ulang hak di **setiap** halaman. Urutan standar berdasarkan ID menaik, kecuali riwayat transaksi menurut tanggal efektif, waktu pencatatan dan root ID menurun, serta aktivitas menurut waktu dan ID menurun. Mulai ulang daftar saat data berubah. Pagination interaktif tidak menjamin snapshot lintas request.

| RPC | Hak | Filter | Hasil detail atau satu item L |
| --- | --- | --- | --- |
| `list_pending_invites` | U dengan email terverifikasi | tanpa input | `invite_id, workspace_name, expires_at` untuk alamat sesi saja; tanpa anggota atau data keuangan |
| `get_dashboard` | M | W, `period_id` | `period_id, cash, income, expense, unallocated, deficit, savings, net_worth, as_of`. Agregat dalam satu snapshot |
| `list_accounts` | M | W, `period_id`, L, `include_archived?` | `account_id, name, type, owner_label?, balance, credit_limit?, account_version, archived_at?`. Hanya instance rekening periode itu; saldo periode lain tidak dihitung. Tanpa akun lawan |
| `list_transactions` | M | W, L, `period_id?, budget_id?, type?, before_date?, before_created_at?, before_transaction_id?` | `transaction_id, root_id, version, effective_date, created_at, period_id, type, amount, signed_amount, status, member_id?, splits[]`. Terapkan filter ruang, periode, budget dan jenis sebelum limit. Urut menurun menurut tanggal, waktu pencatatan dan ID; ketiganya membentuk cursor stabil halaman berikut. Satu versi bisnis aktif per root |
| `list_notifications` | M + U | W, `limit?` (1–100, default 50) | `notification_id, kind, occurred_at, local_ref?, read_at?`. Hanya milik sesi; saat dibuka, materialisasi pengingat bulanan jatuh tempo satu kali per anggota dan bulan lokal |
| `get_transaction` | M | W, `root_id` | Semua field ringkasan transaksi untuk versi terakhir termasuk status dibalik, `account_ids[], splits[], note?, reason?, receipt_ids[], revisions[]`. Tiap revisi berisi `transaction_id, version, action, occurred_at`. Funding hanya proyeksi lokal |
| `get_budget_overview` | M | W, `period_id` | `period_id, version, eligible_cash, savings, unallocated, available, deficit, budgets[]`. Tiap envelope memuat `budget_id, name, category_id?, rollover_rule, opening, allocated, spent, balance` |
| `get_allocation_rules` | M | W | `rule_set_version, rules[]` berurutan dengan `budget_id, kind, value, priority`. `kind=amount` memakai IDR, `kind=percentage` memakai `{numerator, scale}` dalam string integer dengan skala positif |
| `preview_close_period` | M | W, `period_id` | `period_id, version, next_period_id, unallocated, results[]`. Tiap hasil berisi `budget_id, carry, reset, covered_deficit, remaining_deficit`. Pratinjau tidak mengunci hasil untuk commit |
| `list_debts` | M | W, L, `kind?` | `debt_id, kind, contact, principal, outstanding, next_due_date?` |
| `get_debt` | M | W, `debt_id` | Ringkasan utang, `terms, account_id, installments[], payments[]`. Cicilan memuat `installment_id, sequence, due_date, amount, outstanding`. Pembayaran memuat `transaction_id, effective_date, principal_paid, fee` |
| `list_savings_goals` | M | W | `goal_id, name, target_amount, target_date?, balance` |
| `list_savings_entries` | M | W, `goal_id`, `limit?` (1–100, default 50) | `entry_id, transaction_id, effective_date, amount_signed` |
| `get_receipt` | M | W, `receipt_id` | `receipt_id, transaction_id, merchant?, items[], has_photo`. Item memuat `label, quantity, amount`. Tanpa path atau URL |
| `list_audit_events` | M | W, D, L, `entity_id?` | `id, occurred_at, action, local_entity_id, version, actor_id?`. Tanpa metadata mentah atau identitas penerima privat |
| `list_notifications` | M + U | W, `limit?` (1–100, default 50) | `notification_id, kind, occurred_at, local_ref?, read_at?`. Hanya inbox sendiri; materialisasi bill due satu kali per reminder, penerima dan bulan lokal saat inbox dibuka |
| `get_notification_preferences` | M + U | W | `preferences[]` milik sesi dengan `kind, enabled, threshold?, version` |
| `get_report` | M di setiap workspace | `workspace_ids[], kind, group_by`, D, L, `account_id?, category_id?, member_id?` | Halaman dengan `items, next_cursor, totals, as_of` sesuai ketentuan laporan |

### Laporan dan akses privat

`workspace_ids` wajib tidak kosong dan unik. Tolak seluruh permintaan bila satu scope tidak sah, tanpa menyebut workspace penyebab. Filter ID lokal harus cocok dengan scope. Jenis laporan `cash_flow`, `net_worth`, `budget`, `category`, `account` atau `member`. Pengelompokan `day`, `week`, `month`, `year` atau `range`. Gunakan tanggal lokal masing-masing workspace. Baris diurutkan menurut awal interval dan ID dimensi stabil. Setiap baris berisi `from_date, to_date, dimension_id?, label?, metrics`. `totals` mencakup seluruh hasil terotorisasi, jangan dijumlahkan lagi antarhalaman.

- Arus kas memisahkan `opening, income, expense, financing, transfers_in, transfers_out, adjustment`. Kekayaan bersih memuat `assets, receivables, liabilities, net_worth` pada akhir interval. Aset di sini tidak termasuk piutang. Jangan menjumlahkan saldo akhir antarinterval.
- Budget memuat `allocated, spent, balance, deficit`. Kategori, rekening dan anggota mengembalikan `income, expense, transfers_in, transfers_out` sesuai dimensi yang berlaku. Transfer tidak menjadi konsumsi. Eliminasi hanya untuk dua sisi yang sama-sama berhak dan masuk hasil setelah filter. Pasangan ditentukan di server.
- Ekspor CSV/PDF memakai scope, filter dan proyeksi identik. Baca ulang hak saat ekspor. Batalkan hasil parsial bila akses berubah. Untuk ekspor konsisten, gunakan satu snapshot atau ulangi bila revisi data berubah. Jangan menjadikan cache atau `as_of` sebagai bukti akses.

| RPC | Hak | Filter | Satu item L |
| --- | --- | --- | --- |
| `list_outgoing_funding` | S | W sumber, L, `status?` | `local_ref, date, amount, direction, status, source_account_id, source_budget_id` |
| `list_funding_requests` | R | L, tanpa workspace tujuan | Hanya pending untuk sesi, `request_ref, version, requested_at, amount, source_label`. Label ringkas untuk mengenali asal, tanpa ID rekening atau hak baca sumber |
| `list_incoming_funding` | P | W pribadi, L | `local_ref, transaction_id, date, amount, direction, status, account_id` milik pribadi |

Untuk daftar funding, urutkan menurut waktu lalu referensi lokal menurun. Referensi pengirim, referensi consent dan referensi tujuan berbeda. Tidak ada ID jembatan bersama. Proyeksi sisi keluarga tetap sama di detail, histori, laporan, aktivitas dan error. Jangan sertakan ID atau nama penerima privat, rekening tujuan, saldo, kategori, merchant, catatan, foto atau kunci retry. Gunakan `local_ref` untuk penelusuran dalam daftar funding lokal. Jangan gunakan `local_ref` sebagai `root_id` atau membuka header funding mentah.

## RPC mutasi

Metadata berikut berada langsung di `p_request`. Kolom **Payload** pada tabel berisi field di dalam objek `payload`. Kolom **Hasil** mendefinisikan `result` pada sukses pertama. Semua operasi tunduk pada [aturan retry](#idempotensi-dan-konkurensi) dan [error umum](#error).

| Notasi | Metadata wajib selain `idempotency_key` UUID dan objek `payload` |
| --- | --- |
| W | `workspace_id`. Gunakan UUID calon workspace untuk pembuatan |
| T | `effective_date` lokal untuk transaksi finansial. Tanggal posting, penutupan dan koreksi divalidasi ulang server |
| V | `expected_version` dari query objek yang ditunjuk. Tolak bila versi sudah berubah. Untuk membership dan undangan gunakan `workspace_version` |
| J | Singkatan hasil jurnal `{transaction_id, root_id, version}`. Semua ID dan versi bersifat lokal dan merujuk hasil saat commit |

`replayed` boolean. `warnings` selalu array objek `{code, budget_id?, rule_id?}`. Peringatan `BUDGET_EXCEEDED` dapat membawa `budget_id` dan `UNALLOCATED_DEFICIT` menandai dana bebas negatif. `ALLOCATION_SHORTFALL` menunjuk aturan lokal yang tidak terpenuhi. Peringatan tidak menggagalkan transaksi yang sah. Sesudah sukses, ambil ulang proyeksi yang berubah. Jangan menambahkan nominal ke saldo lokal berdasarkan respons retry.

### Workspace dan undangan

| RPC | Hak dan metadata | Payload | Validasi dan efek | Hasil |
| --- | --- | --- | --- | --- |
| `ensure_primary_workspace` | U | `name?` | Secara atomik membuat ruang keuangan utama bila akun belum memiliki owner workspace. Jika sudah ada, mengembalikan workspace yang sama. Tidak menyentuh `auth.users` | `workspace_id, workspace_version, my_role` |
| `rename_workspace` | O, W V | `name` | Nama dipangkas, wajib 1–120 karakter. Hanya owner aktif pada workspace yang belum diarsipkan; lock baris dan cek ulang versi sebelum update | `workspace_id, workspace_version` |
| `create_invite` | O + S, W | `email, replace_invite_id?` | Normalisasi email, ikat ke undangan yang berlaku 24 jam. Cabut undangan pending sebelumnya untuk alamat yang sama dalam workspace | `invite_id, expires_at, workspace_version, invited_email` |
| `accept_invite` | I, tanpa W | `invite_id` | Email JWT terverifikasi harus cocok. Setelah lock, periksa ulang workspace bersama aktif, belum dipakai, tidak dicabut dan belum kedaluwarsa. Konsumsi dan aktifkan membership bersama, tanpa memilih role | `workspace_id, workspace_version, my_role` |
| `revoke_invite` | O + S, W V | `invite_id` | Harus milik workspace dan belum dipakai. Tidak boleh menjadi terpakai sekaligus dicabut | `invite_id, revoked_at, workspace_version` |
| `revoke_member` | O + S, W V | `member_id` | Anggota aktif lokal. Lindungi owner utama dan owner terakhir. Pertahankan histori, hentikan akses baru | `member_id, status, workspace_version` |
| `transfer_ownership` | O + S, W V | `new_owner_id` | Penerima anggota aktif lokal. [R02](DECISIONS.md#r02) menetapkan penerima sebagai owner utama, owner utama lama sebagai anggota biasa aktif dan owner lain tetap. Terapkan bersama dalam satu commit tanpa membuat anggota keluar. Tidak memberi akses ke workspace lain | `owner_id, workspace_version` |
| `leave_workspace` | M, W V | Objek kosong | Hanya diri sendiri. Alihkan owner utama dahulu. Tolak jika tidak ada owner aktif tersisa | `workspace_id, status` sebagai tanda keluar tanpa data tenant lain |
| `archive_workspace` | O, W V | `confirmed` | Harus true. Hentikan posting dan undangan, pertahankan histori. Tidak menghapus permanen | `workspace_id, archived_at, workspace_version` |

Perubahan membership dan siklus undangan memperbarui versi workspace yang dipakai V. Memakai undangan tidak boleh menurunkan role owner. `member_id` adalah `user_id` dari membership lokal. Gunakan `INVITE_UNAVAILABLE` untuk token tidak dikenal, kedaluwarsa, terpakai pihak lain atau dicabut. Gunakan `OWNER_REQUIRED` hanya setelah otorisasi untuk tindakan yang melanggar invariant owner.

**[R01](DECISIONS.md#r01) · Undangan email.** `list_pending_invites()` membaca undangan yang alamatnya cocok dengan email sesi terverifikasi dan hanya mengembalikan ID undangan, nama workspace dan masa berlaku. Pembacaan tidak mengubah membership atau memakai undangan. `accept_invite` memeriksa kembali email, status undangan serta workspace di bawah lock sebelum konsumsi atomik. Email pemberitahuan disiapkan oleh aplikasi email perangkat; tidak ada tautan bearer atau pengiriman dari server.

Gunakan 401 `UNAUTHENTICATED` tanpa sesi, 400 `INVALID_REQUEST` untuk struktur salah dan 409 `INVITE_UNAVAILABLE` yang seragam untuk ID asing, email tidak cocok, terpakai, dicabut, kedaluwarsa atau workspace tidak tersedia. Retry penerimaan yang sudah berhasil mengikuti [aturan replay](#idempotensi-dan-konkurensi).

### Jurnal dan koreksi

`split` memuat `category_id, budget_id, item_name?, amount`. Pilihan tanpa budget wajib mengirim `budget_id: null`. Pemasukan memakai kategori sumber. Pengeluaran berbudget memakai `budget_id` dan boleh mengirim `category_id: null`; satu budget boleh dipilih pada beberapa baris terpisah. `item_name` opsional untuk kompatibilitas klien lama, maksimal 120 karakter saat diberikan. Validasi tiap referensi di ruang transaksi. Setiap bagian harus positif dan jumlahnya sama persis dengan total. Catat dampak tiap bagian berbudget pada `budget_entries` bersama posting rekening. `INVALID_SPLIT` untuk kesalahan bagian yang boleh dilihat. ID asing ditangani seperti ID tak dikenal. Server menyusun entri lawan dan menerapkan [J1–J5](DATABASE.md#jurnal-dan-koreksi).

| RPC | Hak dan metadata | Payload | Validasi dan efek | Hasil |
| --- | --- | --- | --- | --- |
| `post_transaction` | M, W T | `type, account_id, amount, splits?, note?, refund_of_id?` | `opening` aset tanpa split, `income` dengan split sesuai aturan server, pengeluaran manual dengan satu split ke satu budget atau tanpa budget. Baris pengeluaran manual kedua ditolak. Refund dan kredit mengikuti batas keputusan. Periksa histori rekening dan limit, tulis semua dampak bersama | J |
| `post_receipt_transaction` | M, W T | `account_id, amount, effective_date, idempotency_key, splits[], receipt` | Khusus BU-28. Setiap produk wajib memiliki satu budget dan cocok satu-ke-satu dengan split serta nominal; item harus berjumlah sama dengan total transaksi. Catat transaksi, receipt dan item dalam satu commit. Fingerprint menolak retry dengan payload berbeda | J |
| `post_voice_transaction` | M, W T | `account_id, amount, effective_date, idempotency_key, items[]` | Khusus input suara BU-28. Setiap item berisi nama, nominal dan budget opsional; item tanpa budget tetap dicatat dan tidak mengubah alokasi budget. Jumlah item wajib sama dengan total. Catat semua baris dan satu transaksi dalam satu commit. Audio/transkrip tidak dikirim atau disimpan oleh RPC. Fingerprint menolak retry berbeda | J |
| `transfer_accounts` | M, W T | `source_account_id, destination_account_id, amount, note?` | Dua rekening aktif berbeda dalam W dan berasal dari periode transaksi yang sama. Debit dan kredit sama besar. Tidak ada split konsumsi atau instruksi bank | J |
| `reconcile_account` | M, W T V akun | `account_id, observed_balance, reason` | Saldo observasi bertanda sesuai tipe akun. Wajib alasan. Server menghitung selisih pada posisi efektif terkunci. Selisih nol tidak membuat jurnal nol | `account_id, account_version, adjustment?` dengan adjustment berbentuk J bila ada |
| `revise_transaction` | M, W T V root | `root_id, reason, replacement` | T adalah tanggal pengganti. `replacement` berisi `operation, payload` lengkap sesuai operasi asal yang dapat dikoreksi. Validasi seperti input baru, tanpa key, aktor atau tanggal bersarang. Balik versi aktif dan terbitkan pengganti bersama | J pengganti dan `reversal_id` |
| `reverse_transaction` | M, W V root | `root_id, reason` | Tanggal dan seluruh dimensi diambil dari versi aktif. Batalkan sekali, tanpa nominal atau rekening dari klien | `root_id, reversal_id, version, status` |

Koreksi memakai root dari transaksi bisnis. Nilai `replacement.operation` harus sama dengan operasi asal, terbatas pada `post_transaction`, `transfer_accounts`, `reconcile_account`, `record_debt`, `record_payment`, `allocate_budget`, `transfer_budget`, `allocate_savings` dan `withdraw_savings`. Tolak percabangan, reversal atas reversal, koreksi langsung atas baris turunan, penutupan dan kedua sisi funding. Khusus rekonsiliasi, sertakan juga `replacement.account_version` dari rekening yang diamati, terpisah dari V root. Jangan izinkan `operation` memanggil RPC arbitrer. Terapkan ulang pemeriksaan akses dan aturan jenis transaksi asal. Revisi dan pembatalan yang mengubah periode lalu menjalankan [B5](DATABASE.md#budget-dan-periode) dalam commit yang sama, termasuk revisi penutupan. Kegagalan satu titik historis membatalkan seluruh perintah.

`receipt` pada `post_receipt_transaction` berupa `{confirmed, merchant?, items[]}` dan wajib `confirmed=true`. Setiap item berisi `label, quantity, amount, budget_id`; kuantitas desimal eksak dikirim sebagai string. Untuk BU-28, tiap item struk berkorespondensi satu-ke-satu dengan baris jurnal produk yang memiliki budget yang sama; jumlah nominal item harus sama dengan jumlah baris jurnal dan total transaksi. Backend menolak item yang belum dipetakan atau nominal yang tidak cocok. Validasi transaksi manual tetap single-budget. Simpan header receipt, item, semua split dan jurnal dalam satu RPC/transaksi atomik yang idempoten. Nominal transaksi tidak boleh diganti oleh total yang diklaim OCR. Jangan terima path, isi file, teks OCR mentah atau URL dari klien sebagai bukti akses. Foto ditangani terpisah.

### Budget, periode, tabungan dan utang

| RPC | Hak dan metadata | Payload | Validasi dan efek | Hasil |
| --- | --- | --- | --- | --- |
| `allocate_budget` | M, W T | `period_id, budget_id, amount` | T dalam periode, nominal ≤ dana tersedia menurut B1–B2. Tidak membuat kas | J |
| `transfer_budget` | M, W T | `period_id, source_budget_id, destination_budget_id, amount` | Envelope berbeda pada periode yang sama, saldo sumber cukup. Dua entri berlawanan, kas tetap | J |
| `close_period` | M, W V periode | `period_id, next_period_id` | Server memakai akhir periode dan penerus yang sah. Validasi ulang pratinjau, jalankan carry, reset dan penutupan defisit sekali. Tolak duplikasi penutupan tanpa perubahan | `period_id, version, closure_revision, transaction_id` |
| `save_savings_goal` | M, W | `goal_id?, name, target_amount, target_date?` | Target positif; buat atau perbarui goal | `goal_id, workspace_version` |
| `allocate_savings` | M, W T | `goal_id, amount` | Dana tersedia cukup, tambah reservasi goal | J |
| `withdraw_savings` | M, W T | `goal_id, amount` | Saldo goal cukup, kurangi reservasi. Tidak menciptakan pemasukan | J |
| `record_debt` | M, W T | `kind, principal, contact, terms, account_id, installments?, splits?` | `loan` mencairkan pinjaman ke rekening, `receivable` mengeluarkan pokok dari rekening. `paylater` mengacu rekening kewajiban dan split pembelian, sesuai batas keputusan. Jangan menggandakan kewajiban kredit | J dan `debt_id` |
| `record_payment` | M, W T | `debt_id, account_id, amount, principal_paid?, fee?, installment_parts?` | Server menentukan arah dari jenis utang. Default seluruh nominal adalah pokok, biaya nol. Cek persamaan nominal, outstanding, rekening dan jadwal dalam lock yang sama | J dan `payment_id, debt_id` |

`terms` memuat keterangan kontrak, tanpa rumus bunga atau biaya tersirat. `installments[]` memuat `sequence, due_date, amount` positif dengan urutan unik per utang. `installment_parts[]` memuat `installment_id, amount` positif dan unik dari utang yang sama. Jumlah bagian harus sama dengan pokok terjadwal yang dibayar. Gunakan `INVALID_PAYMENT` jika alokasi tidak sesuai, jangan mengubah kelebihan menjadi biaya. Aplikasi tidak mengirim saldo baru, outstanding hasil hitung atau nilai rollover.

### Pendanaan privat

| RPC | Hak dan metadata | Payload | Validasi dan efek | Hasil |
| --- | --- | --- | --- | --- |
| `fund_private_workspace` | S, W keluarga | `source_account_id, source_budget_id, recipient_user_id, amount` | Validasi sumber dan penerima. Tolak field tujuan privat. Buat pending tanpa reservasi, tanpa jurnal dan tanpa hak baca baru | `local_ref, status` sisi keluarga |
| `accept_private_funding` | R + P, W pribadi V permintaan | `request_ref, destination_account_id, amount, confirmed` | `confirmed=true`, nominal harus identik dengan permintaan terkunci. Sumber dan pengaju diambil dari permintaan. Pilih rekening pribadi terpisah. Jalankan F2–F3 | J sisi pribadi dan `local_ref, status` sisi pribadi saja |
| `return_private_funding` | P, W pribadi | `local_ref, amount, confirmed` | `confirmed=true`, referensi pencairan pribadi yang sudah posted. Periksa kembali kedua sisi. Pasangan baru berarah balik sesuai F4. Tertahan pada keputusan pengembalian | J sisi pribadi dan `local_ref` baru |

Tanggal kedua sisi diturunkan dari satu waktu kejadian server sesuai zona masing-masing. Pada penerimaan, cek kembali versi pending, hak pengaju, penerima, rekening, saldo historis, envelope dan periode **setelah** mengunci kedua workspace. Jangan pakai saldo saat pengajuan. Perubahan nominal, sumber atau penerima memerlukan pengajuan dan consent baru. Dana kurang mengembalikan `INSUFFICIENT_FUNDS` tanpa saldo atau identitas pihak lain. Tidak ada debit parsial atau perubahan status oleh percobaan gagal. Tolak pemakaian referensi dari sisi lain. Hanya pemilik pribadi boleh memulai pengembalian.

## Operasi pendukung

[K01](DECISIONS.md#k01) menetapkan hak tulis per aksi untuk sepuluh operasi berikut. M mencakup owner aktif. M + U membatasi aksi ke data sesi sendiri, termasuk bagi owner. Di workspace pribadi hanya pemilik aktif yang berhak. Periksa hak sesuai operasi setelah lock dan sebelum replay. Tolak kekurangan hak dengan `FORBIDDEN` tanpa efek. Semua mutasi W mengikuti protokol key yang sama. [Batas keputusan](#batas-keputusan) tetap berlaku.

| RPC pendukung | Hak dan metadata | Payload dan validasi | Hasil |
| --- | --- | --- | --- |
| `save_account` | O, W | `period_id, account_id?, name, type, owner_label?, credit_limit?`. V akun saat edit. Tipe `cash`, `bank`, `e_wallet` atau `credit`. Limit positif wajib hanya untuk kredit. Tolak perubahan tipe yang mengubah makna histori. Saldo awal lewat jurnal periode yang sama | `account_id, account_version` |
| `archive_account` | O, W V akun | `account_id`. Hentikan posting baru tanpa menghapus saldo | `account_id, account_version, archived_at` |
| `save_category` | M, W | `category_id?, name`. V workspace saat edit. Nama wajib | `category_id, workspace_version` |
| `save_budget` | M, W | `budget_id?, name, category_id?, rollover_rule`. V workspace saat edit. Kategori opsional, `carry` atau `reset`, pertahankan versi historis | `budget_id, workspace_version` |
| `define_period` | O, W V workspace | `start_date, end_date`. Owner boleh menyiapkan periode berikutnya sebelum periode aktif selesai. Kalender lokal tanpa overlap. Jangan menggeser periode lama | `period_id, version, workspace_version` |
| `delete_future_period` | O, W V workspace, P V | `period_id`. Hanya periode open yang tanggal mulainya masih di masa depan. Tolak bila ada transaksi atau entri alokasi budget; hapus instance rekening kosong dalam transaksi yang sama | `period_id, workspace_version` |
| `set_allocation_rules` | O, W V kumpulan aturan | `rules[]` sesuai query. Simpan versi baru. Tolak aturan yang bergantung pada keputusan terbuka | `rule_set_version` |
| `save_savings_goal` | M, W | `goal_id?, name, target_amount, target_date?`. V workspace saat edit. Target positif, tanpa setoran implisit | `goal_id, workspace_version` |
| `save_reminder` | M, W | `reminder_id?, day_of_month, template{name, amount?, note?, budget_id?}` | V workspace saat edit. Hari 1–31, gunakan akhir bulan pendek. Template disaring ke field yang sah dan tanpa posting otomatis | `reminder_id, workspace_version, next_due_date` |
| `mark_notification_read` | M + U, W | `notification_id` milik sesi. Pertahankan waktu baca pertama | `notification_id, read_at` |
| `set_notification_preference` | M + U, W | `kind, enabled, threshold?` (threshold IDR positif wajib saat mengaktifkan `budget_threshold`). Preferensi sesi sendiri; tidak menerima user target | `kind, enabled, version` |

`define_period` dan `set_allocation_rules` khusus O. Hak M untuk `close_period`, `allocate_budget`, `transfer_budget`, `allocate_savings`, `withdraw_savings` dan transaksi bersama tetap berlaku. Pemasukan oleh M tetap menjalankan aturan aktif.

Pada operasi `save_*`, tanpa ID berarti buat, ID yang diberikan harus menunjuk objek yang sudah ada di W. Perubahan yang dilindungi V workspace juga menaikkan versi workspace. Jangan menggunakan versi workspace bersama untuk mengungkap perubahan privat antar-workspace.

**Batas layanan lain.** Login, pemulihan sesi dan logout melalui Supabase Auth. Ikuti [K09](DECISIONS.md#k09): endpoint terikat satu pengguna, endpoint milik akun lain ditolak, cabut di server sebelum akun berganti dan tahan pergantian offline sampai revoke terkonfirmasi. `register_my_push_subscription` dan revoke RPC hanya menerima subscription milik sesi; `v_my_push_subscriptions` mengembalikan ID saja. Worker outbox mengecek ulang endpoint, preferensi dan membership sebelum mengirim detail transaksi baru dari workspace bersama: jenis, nominal, tanggal, split kategori/item, nama rekening dan catatan. Worker tidak membaca atau mengirim data private workspace. Jangan membuat workspace semu untuk idempotensi profil atau perangkat. Kontrak mutasi identitas global memerlukan scope tersendiri. Akses foto memerlukan pengecekan membership dan relasi struk untuk setiap penerbitan URL Storage privat berumur pendek. Upload, penghapusan objek dan pembersihan file yatim di luar commit jurnal. URL lama bisa tetap berlaku sampai kedaluwarsa. Realtime hanya mengirim invalidasi lokal. Refetch memakai sesi aktif, kosongkan cache saat pengguna berganti, logout atau pencabutan terdeteksi.

## Idempotensi dan konkurensi

Ikuti [T1–T2](DATABASE.md#transaksi-rpc-dan-konkurensi). Key adalah identitas satu maksud pengguna, berbeda dari ID transaksi. Buat sebelum kirim pertama, pertahankan UUID dan isi perintah saat timeout atau retry. Perubahan maksud, koreksi setelah konflik dan payload yang diperbaiki memakai key baru. Query baca tidak memerlukan key.

1. Validasi sesi dan struktur dasar. Tentukan scope dari referensi tepercaya. Dengan `READ COMMITTED`, kunci **semua** workspace terdampak menurut UUID menaik sebelum lock lain. Ikuti urutan T1 untuk membership, undangan atau funding, key, periode, header, rekening, envelope, goal, utang dan cicilan. Gunakan urutan yang sama untuk semua penulis termasuk revoke dan close.
2. Baca ulang keadaan setelah lock. Periksa akses aktor dan hak atas respons saat ini sebelum mencari hasil lama. Jangan menyamakan syarat transisi baru, misalnya status pending, dengan hak membaca kembali hasil sendiri.
3. Keunikan `(workspace_id, idempotency_key)` berlaku lintas aktor dan RPC. Bandingkan aktor, nama operasi dan fingerprint server atas request kanonis termasuk target, versi, tanggal, nominal dan urutan split. Urutan properti objek tidak berarti. Normalkan default yang setara. Jangan menyimpan token, payload mentah atau respons sensitif. Jangan memasukkan waktu server yang berubah pada tiap percobaan.
4. Bila cocok, kembalikan identitas dan versi **hasil commit semula** yang masih boleh dilihat, `replayed=true`, `warnings=[]`. Pada replay, `result` hanya memuat field identitas (ID dan referensi lokal), versi serta revisi dari hasil awal. Pertahankan struktur J termasuk bila berada di dalam `adjustment`. Untuk preferensi, `kind` adalah bagian identitas. Field status, waktu, role, token dan URL tidak diulang. Jangan mengecek versi lama terhadap versi sekarang atau melakukan posting kedua. Bila berbeda, `CONFLICT` tanpa hasil sebelumnya. Bila hak hilang, `FORBIDDEN` bahkan untuk key identik.
5. Untuk key baru, klaim dan periksa V, status, role, seluruh referensi, dana serta histori di dalam transaksi. Tulis semua efek, proyeksi, audit, outbox dan referensi hasil atau rollback semuanya termasuk klaim. Permintaan bersamaan menunggu hasil commit atau rollback. Pengiriman eksternal hanya setelah commit. Pertahankan bukti deduplikasi selama efek finansial masih ada.

| Kasus khusus | Perilaku yang harus dipertahankan |
| --- | --- |
| `ensure_primary_workspace` | Kunci per pengguna terautentikasi. Dua sesi bersamaan memperoleh ID ruang utama yang sama dan hanya satu membership owner. |
| Buat dan terima undangan | Pembuatan menghasilkan satu undangan untuk email ternormalisasi dan mencabut undangan pending sebelumnya untuk tujuan sama. Join mencocokkan email sesi terverifikasi setelah lock dan memakai undangan sekali. Retry join tidak mengaktifkan membership ganda |
| Alih kepemilikan | Periksa O + S sebelum replay. Bila pelaku kehilangan role owner setelah commit, kembalikan `FORBIDDEN` meski key sama. Muat ulang `v_my_workspaces` dan `v_members`. Retry yang masih berhak hanya menerima identitas dan versi awal |
| Keluar atau mencabut akses sendiri | Tanda sukses pertama terbatas. Setelah akses hilang, retry tidak mengungkap histori. Perbarui daftar workspace dari sesi |
| Funding | Pengajuan memakai key keluarga. Persetujuan dan pengembalian memakai key pribadi. Sisi lawan mempunyai catatan lokal internal terpisah. Key baru atau workspace tujuan berbeda tidak boleh mencairkan permintaan posted kedua kali |
| Dua edit atau close bersamaan | Satu versi menang. Pesaing dengan key berbeda menerima `CONFLICT` jika versi berubah. Pengulangan key sah mengembalikan hasil lama. Backdate yang sah tetap menjalankan replay histori dan revisi penutupan atomik |

## Error

Gunakan bentuk [error PostgREST](https://docs.postgrest.org/en/stable/references/errors.html) untuk kegagalan RPC yang dikendalikan aplikasi. `code` adalah kode domain stabil, `message` ringkas dan aman, `details` null atau **string JSON** berisi hanya `field?`, `reason?` atau `current_version?` yang diizinkan, `hint` null. Jangan parsing teks pesan untuk menentukan tindakan. Error autentikasi, gateway, jaringan atau database tak terduga dapat berbentuk lain. Adapter menormalkan ke kode di bawah, membuang detail mentah. Jangan mengembalikan sukses palsu ketika commit belum diketahui.

| HTTP | Kode | Kapan dan tindakan klien |
| --- | --- | --- |
| 400 | `INVALID_REQUEST`, `INVALID_CURSOR` | Tipe, UUID, versi, tanggal, field, filter atau halaman salah. Perbaiki input atau mulai daftar dari awal |
| 401 | `UNAUTHENTICATED` | Sesi hilang atau kedaluwarsa. Pulihkan sesi, jangan kirim ulang sebagai pengguna lain |
| 403 | `FORBIDDEN` | Hak aksi tidak cukup, akses dicabut, objek tidak tersedia atau lintas tenant. Perlakukan ID asing dan ID tidak ditemukan secara identik. Hentikan retry dan bersihkan data yang tidak lagi berhak diakses |
| 409 | `CONFLICT` | Versi usang, transisi tidak sah, pencairan ganda atau key berbeda isi/aktor/operasi. Hanya konflik versi pada objek yang berhak dibaca dapat memuat `current_version`. Refetch, jangan menimpa otomatis |
| 409 | `INVITE_UNAVAILABLE`, `OWNER_REQUIRED` | Undangan tidak dapat dipakai atau aksi menghilangkan owner wajib. Minta undangan baru atau selesaikan alih kepemilikan |
| 422 | `INVALID_AMOUNT`, `INVALID_SPLIT`, `INVALID_PAYMENT` | Nominal tidak sah, rincian tidak cocok atau pokok melampaui outstanding. Tunjuk field yang aman untuk diperbaiki |
| 422 | `INVALID_PERIOD`, `INVALID_ACCOUNT`, `ACCOUNT_PERIOD_MISMATCH` | Tanggal tanpa periode, kalender overlap, tipe rekening atau status tidak memenuhi syarat, atau rekening bukan milik periode transaksi. Hanya untuk objek yang berhak dilihat |
| 422 | `INSUFFICIENT_FUNDS`, `CREDIT_LIMIT_EXCEEDED` | Saldo rekening, dana bebas, sumber transfer, tabungan atau batas historis gagal. Refetch data lokal. Overspend envelope biasa hanya warning |
| 422 | `UNSUPPORTED_OPERATION` | Varian yang belum memiliki aturan final pada RPC yang sudah diterbitkan. Jangan menyimpan sebagian atau memakai aturan pengganti |
| 429 | `RATE_LIMITED` | Batasi upaya undangan dan mutasi. Hormati waktu tunggu server bila tersedia |
| 503 | `RETRYABLE` | Deadlock atau kegagalan serialisasi yang dipastikan rollback. Ulangi seluruh RPC dengan jeda terbatas dan key sama |
| 5xx atau tanpa respons | `UNKNOWN_OUTCOME` | Timeout, koneksi terputus sesudah kirim atau kegagalan yang tidak dapat diklasifikasi. Untuk mutasi, cek dengan mengulang request dan key identik. Jangan membuat key baru untuk menebak hasil |
| Lokal | `OFFLINE` | Belum dikirim. Simpan draf terpisah, tanpa transaksi final atau posting otomatis |

Utamakan kerahasiaan ketika beberapa kondisi berlaku. Jangan mengirim nama constraint, SQLSTATE internal, stack trace, detail FK, versi objek asing atau identitas/saldo pihak lain. Pada query view, hasil kosong akibat RLS tidak mengonfirmasi keberadaan objek.

## Contoh

Seluruh ID dan angka berikut sintetis. Jalur relatif terhadap `/rest/v1`. Setiap blok berisi satu body JSON.

### Query persetujuan penerima

Request POST `/rpc/list_funding_requests` dengan sesi penerima.

```json
{"p_request":{"limit":25}}
```

Respons 200 sebelum ada pilihan tujuan pribadi.

```json
{
  "items": [
    {
      "request_ref": "req_sintetis_01",
      "version": "1",
      "requested_at": "2026-12-19T02:10:00Z",
      "amount": "1500000",
      "source_label": "Keluarga contoh"
    }
  ],
  "next_cursor": null
}
```

Request POST `/rpc/accept_private_funding`. Workspace dan rekening di sini milik penerima.

```json
{
  "p_request": {
    "workspace_id": "10000000-0000-4000-8000-000000000001",
    "idempotency_key": "20000000-0000-4000-8000-000000000001",
    "expected_version": "1",
    "payload": {
      "request_ref": "req_sintetis_01",
      "destination_account_id": "30000000-0000-4000-8000-000000000001",
      "amount": "1500000",
      "confirmed": true
    }
  }
}
```

Respons 200 kepada penerima. Pengirim mengambil ulang `list_outgoing_funding` dan tidak menerima objek ini.

```json
{
  "result": {
    "transaction_id": "40000000-0000-4000-8000-000000000001",
    "root_id": "40000000-0000-4000-8000-000000000001",
    "version": "1",
    "local_ref": "priv_sintetis_01",
    "status": "posted"
  },
  "replayed": false,
  "warnings": []
}
```

### Pengeluaran dengan dua bagian

Request POST `/rpc/post_transaction`. Bagian kedua tidak memakai budget.

```json
{
  "p_request": {
    "workspace_id": "10000000-0000-4000-8000-000000000002",
    "idempotency_key": "20000000-0000-4000-8000-000000000002",
    "effective_date": "2026-12-19",
    "payload": {
      "type": "expense",
      "account_id": "30000000-0000-4000-8000-000000000002",
      "amount": "150000",
      "splits": [
        {
          "category_id": "50000000-0000-4000-8000-000000000001",
          "budget_id": "60000000-0000-4000-8000-000000000001",
          "amount": "100000"
        },
        {
          "category_id": "50000000-0000-4000-8000-000000000002",
          "budget_id": null,
          "amount": "50000"
        }
      ]
    }
  }
}
```

Respons 200 setelah commit.

```json
{
  "result": {
    "transaction_id": "40000000-0000-4000-8000-000000000002",
    "root_id": "40000000-0000-4000-8000-000000000002",
    "version": "1"
  },
  "replayed": false,
  "warnings": []
}
```

Respons 200 jika respons pertama hilang dan request identik diulang oleh aktor yang masih berhak.

```json
{
  "result": {
    "transaction_id": "40000000-0000-4000-8000-000000000002",
    "root_id": "40000000-0000-4000-8000-000000000002",
    "version": "1"
  },
  "replayed": true,
  "warnings": []
}
```

Respons 422 pada perintah baru dengan total split kurang satu rupiah. Mengubah isi key yang sudah berhasil akan menghasilkan 409.

```json
{
  "code": "INVALID_SPLIT",
  "message": "Jumlah bagian harus sama dengan total transaksi.",
  "details": "{\"field\":\"payload.splits\"}",
  "hint": null
}
```

## Batas keputusan

Ikuti [keputusan yang masih terbuka](DATABASE.md#keputusan-yang-masih-terbuka). Tahan hanya tindakan yang memerlukan aturan tersebut. Jangan menerbitkan varian tulis yang belum disepakati. Bila varian masuk ke RPC yang tersedia, tolak tanpa efek.

- Perhitungan dana tersedia mengikuti [K02](DECISIONS.md#k02). Alokasi persentase memerlukan basis, pembulatan dan aturan prioritas. Penutupan beberapa defisit dengan kapasitas terbatas memerlukan urutan penyelesaian.
- Pengakuan budget/kategori kredit dan paylater, utang awal, biaya nonnol, aturan pembagian cicilan serta kelebihan bayar belum ditentukan. Kontrak tidak menciptakan default biaya.
- `refund` dan `refund_of_id` dicadangkan hingga batas kumulatif, tautan asal, split dan periode ditentukan. Jangan meniru refund sebagai income.
- Pengajuan privat tidak memakai TTL undangan. Belum ada aksi cancel, reject atau expiry yang disetujui. `return_private_funding` mencatat bentuk kontrak, belum dapat dieksekusi sampai aturan nominal dan tujuan budget keluarga ditentukan.
- Perubahan kalender historis dan penghapusan permanen memerlukan keputusan lifecycle. Backup/restore tidak disediakan dalam scope saat ini sesuai K10. Jangan menyediakan jalur lain melalui update biasa.

## Uji kontrak

Rencana pengujian setelah implementasi, melengkapi [skenario database](DATABASE.md#skenario-verifikasi). Jalankan melalui API sebagai pengguna berbeda dan cocokkan dengan efek database dalam pengujian terisolasi.

| Kasus | Hasil wajib |
| --- | --- |
| Sesi kosong, anggota aktif, owner keluarga, pemilik pribadi, anggota ketiga dan mantan anggota | Periksa view, RPC, join, hitungan, cursor, audit, ekspor, Storage dan Realtime. Tidak ada perluasan akses melalui ID atau filter |
| [ACL-10](TEST_CASES.md#acl-rls-dan-otorisasi) | Periksa himpunan field persis pada pratinjau berulang. Cabut token sebelum konfirmasi dan pastikan join gagal tanpa efek |
| [ACL-11 dan ACL-12](TEST_CASES.md#acl-rls-dan-otorisasi) | Uji role sebelum dan sesudah alih owner, hak sepuluh operasi pendukung, batas data sendiri serta retry setelah perubahan role |
| Token join dipakai bersamaan, kedaluwarsa, dicabut atau dicoba ulang oleh pemakai semula | Maksimal satu aktivasi. Retry sah tidak menambah membership atau mengembalikan token. Tidak ada informasi tambahan kepada pihak lain |
| IDR di atas batas aman JavaScript, string pecahan, overflow, FK campuran dan split berbeda satu rupiah | Nominal sah tetap persis, input salah ditolak tanpa efek, referensi asing tidak dapat dibedakan dari ID tak dikenal |
| Dua anggota membelanjakan saldo terakhir atau mengalokasikan dana bebas yang sama ke envelope berbeda | Hasil setara urutan serial yang sah. Tidak ada saldo rekening negatif atau alokasi ganda |
| Edit bersamaan, close melawan backdate, reversal kedua, kegagalan sesudah debit | Konflik aman atau replay histori yang sah. Rollback mencakup key, semua jurnal, proyeksi, audit dan outbox |
| Timeout setelah commit, retry dengan key identik, aktor berbeda, payload berubah dan revoke sebelum retry | ID dan versi awal hanya untuk retry sah. Tidak ada efek kedua. Konflik atau larangan akses tidak membocorkan hasil sebelumnya |
| Pending tanpa reservasi, saldo dihabiskan sebelum consent, dua accept dengan key berbeda, penarikan oleh keluarga | Hanya satu pasangan dapat berhasil. Kegagalan tidak mendebit. Tidak ada akses tujuan atau penarikan sepihak |
| Laporan satu sisi, kedua sisi, satu sisi di luar rentang, akses hilang antarhalaman | Eliminasi hanya atas pasangan yang terlihat lengkap. Hentikan ekspor saat otorisasi gagal |
| Draft offline, OCR belum direview, reminder jatuh tempo, replay notifikasi | Tidak ada posting otomatis. Satu kejadian logis per penerima yang masih berhak |
