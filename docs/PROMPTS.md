# berUang — Token-efficient prompts
Use from repository root. AGENTS.md routes context; no need to paste the PRD each time. These are templates, not executable skills.

## Implement
Implement [feature] per AGENTS.md and relevant spec sections. Inspect only affected code. Reuse existing patterns; minimal safe diff. Run relevant checks. Report changes, tests, risks.

## Implementasi Beranda

Salin blok berikut ke model pelaksana dari root proyek berUang.

```text
Implementasikan Beranda periode aktif sampai siap diuji QA di berUang. Kerjakan perubahan kode dan pengujian, lalu perbarui docs/PROGRESS.md dengan hasil nyata. Jangan berhenti di rencana.

Baca AGENTS.md, bagian "Beranda periode aktif" di docs/PRD.md, docs/DESIGN.md dan docs/PLAN.md, serta HOME-01 sampai HOME-06 di docs/TEST_CASES.md. Untuk data dan akses, ikuti docs/ARCHITECTURE.md, K01 dan K02 di docs/DECISIONS.md, B1–B2 di docs/DATABASE.md dan kontrak RPC terkait di docs/SUPABASE_CONTRACTS.md.

Periksa git status, diff dan file baru. Lanjutkan pekerjaan BU-11 di branch aktif. Pertahankan perubahan yang sudah ada. Jangan commit, push, deploy, reset database, mengubah Auth remote atau menjalankan migrasi remote.

1. Telusuri src/app/page.tsx, src/shared/ui/app-shell.tsx, src/features/auth/presentation/onboarding-view.tsx dan provider workspace. Pertahankan kompatibilitas /onboarding/ dan redirect login, undangan serta pemulihan. Tunggu sesi valid sebelum ensure_primary_workspace. Ganti daftar ruang dengan dashboard langsung. Pindahkan pemilihan ruang tambahan ke Akun dan pastikan pengaturan ruang, periode, anggota serta undangan tetap bisa dibuka.
2. Verifikasi get_dashboard, get_budget_overview, list_transactions dan get_transaction terhadap SQL aktual. Periksa migrasi 202612200014 dan 202612200015 serta migrasi setelahnya. Pastikan post_transaction mencatat belanja pada paling banyak satu budget di budget_entries dan pembatalan memulihkannya persis sekali. Periksa juga filter ruang, periode dan budget sebelum LIMIT, arah nominal dan identitas pencatat yang boleh dilihat. Buktikan dengan tes. Bila ada kekurangan, tambahkan migrasi maju yang terfokus, jaga RLS, isolasi ruang, atomicity serta idempotensi. Jangan mengubah migrasi yang sudah diterapkan atau menghitung saldo dari potongan histori di klien.
3. Buat fitur dashboard modular dengan route tipis dan API publik fitur. Pakai ulang komponen shadcn/ui, Lucide, form Catat, Transfer, Budget dan detail transaksi. Tampilkan header, ringkasan, empat aksi cepat, maksimal empat budget, tiga rekening dan lima transaksi sesuai urutan dan kondisi di DESIGN.md. Sediakan penyamaran nominal, skeleton, toast humanis, retry dan refetch tanpa reload halaman.
4. Sambungkan semua aksi dan detail. Periksa menu Laporan yang sebelumnya masih ditandai upcoming. Aktifkan histori berfilter periode dan budget yang diperlukan untuk Beranda, termasuk periode lalu yang hanya bisa dibaca. Gunakan kembali histori yang ada. Jangan memperluas pekerjaan ke grafik, ekspor atau seluruh BU-30.
5. Tambahkan tes regresi untuk HOME-01 sampai HOME-06. Gunakan data sintetis. Jalankan npm run ci, npm run test:rls, npm run test:bu06, npm run test:e2e dan git diff --check. Periksa cakupan runner SQL agar migrasi dan tes baru benar-benar dijalankan di database uji terisolasi. Verifikasi tampilan ponsel dan desktop, tema terang/gelap dan keyboard.
6. Laporkan file yang berubah, hasil per skenario, migrasi lokal yang diperlukan, langkah QA manual, risiko dan hambatan. Bedakan lulus, gagal dan belum diuji. Jangan menandai Beranda selesai bila saldo, pembatalan atau isolasi akses belum terbukti.
```

## Bug fix
Fix [symptom/repro]. Trace affected path, confirm root cause, add regression test, minimal fix. Report evidence and verification.

## Review
Review current diff for correctness, privacy/RLS, financial invariants, concurrency, security, performance and accessibility as relevant. Findings only: severity, file:line, impact, fix. State unverified areas.

## UI
Implement [screen] per relevant DESIGN.md section. Reuse components/tokens. Verify mobile, desktop, light/dark and accessibility. No unrelated changes.

## Resume
Read latest checkpoint and git status/diff. Continue [task] from unfinished step; do not redo verified work. Validate changed assumptions.

## Checkpoint
Summarize current task, decisions, changed files, checks/results, blockers, next step in <= 200 words. Do not include secrets.

## Verification policy
Use focused tests during iteration, broader regression checks at integration/release or when shared finance/security code changes. Short prompts alone do not guarantee lower usage: retrieved context, tool output and reasoning also count. Do not truncate failure evidence needed for diagnosis.

## Start project
Read AGENTS.md. Implement phase 1 from docs/ARCHITECTURE.md only. Scaffold feature-based Clean Architecture, static PWA, auth/workspace/RLS and tests. Use relevant PRD/design sections. No paid services or deployment. Report changes, checks, blockers; checkpoint next phase.
