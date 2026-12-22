# Aktivasi push notification

Implementasi ini mengirim detail transaksi baru oleh anggota lain di workspace bersama: jenis, nominal, tanggal, kategori/item, nama rekening dan catatan. Detail dapat terlihat di layar terkunci. Worker hanya mengirim kepada anggota aktif workspace yang menyalakan preferensi **Aktivitas anggota**. Push tidak memuat data private workspace.

## 1. Buat kunci VAPID

Jalankan dari terminal lokal. Simpan output privat dan jangan tempel ke chat, commit, atau masukkan ke `.env.local` untuk dibagikan:

```sh
npm exec --yes --package=web-push -- web-push generate-vapid-keys --json
```

Jangan ganti pasangan VAPID setelah pengguna mendaftar; penggantian kunci dapat membuat subscription lama tidak berlaku.

## 2. Pasang public key pada build web

Tambahkan hanya `publicKey` ke `.env.local` untuk lokal dan ke environment build Cloudflare Pages:

```dotenv
NEXT_PUBLIC_VAPID_PUBLIC_KEY=<publicKey>
```

Nilai ini memang publik. Private key tetap hanya di Supabase Edge Function secrets.

## 3. Terapkan migration

Login dan tautkan CLI ke project Supabase yang benar, lalu:

```sh
supabase db push
```

Migration membuat tabel subscription/outbox privat, RPC registrasi/pencabutan, preferensi transaksi anggota, serta claim/retry worker. Jangan jalankan langsung terhadap project yang salah.

## 4. Pasang secret Edge Function

Gunakan Supabase Dashboard **Edge Functions → Secrets** atau CLI. Buat token dengan `openssl rand -hex 32` sebagai `PUSH_WORKER_SECRET`, lalu simpan token yang sama di Vault pada langkah 6.

```sh
supabase secrets set VAPID_PUBLIC_KEY='paste-public-key' VAPID_PRIVATE_KEY='paste-private-key' VAPID_SUBJECT='mailto:contact@your-domain' PUSH_WORKER_SECRET='paste-random-token'
```

`SUPABASE_URL` dan `SUPABASE_SERVICE_ROLE_KEY` disediakan runtime Supabase. Jangan tambahkan `service_role` ke browser.

## 5. Deploy worker

```sh
supabase functions deploy send-push --no-verify-jwt
```

Worker memvalidasi header rahasia sendiri. Jangan panggil endpoint ini dari aplikasi web.

## 6. Jadwalkan worker

Aktifkan extension `pg_cron` dan `pg_net` dari Supabase Dashboard. Di Vault, simpan dua secret:

- `push_project_url`: URL project Supabase, misalnya `https://<project-ref>.supabase.co`.
- `push_worker_secret`: nilai yang sama dengan `PUSH_WORKER_SECRET`.

Jalankan `supabase/scripts/schedule-push-worker.sql` di SQL Editor. Job memanggil Edge Function tiap menit. SQL tersebut hanya membaca secret dari Vault dan tidak menyimpan nilainya di repo.

## 7. Deploy dan uji perangkat

Deploy ulang web agar `NEXT_PUBLIC_VAPID_PUBLIC_KEY` masuk ke build. Login, buka **Akun & pengaturan**, tekan **Aktifkan notifikasi**, lalu aktifkan **Aktivitas anggota** di workspace bersama. Uji transaksi oleh akun anggota kedua.

Di iPhone/iPad, buka situs dan tambahkan berUang ke Home Screen sebelum meminta izin push. Android dan desktop perlu HTTPS. Logout harus online supaya server dapat mencabut subscription sebelum sesi ditutup.

Worker hanya mencakup transaksi bersama saat ini. Notifikasi budget dan tagihan menunggu sumber event domainnya tersedia.
