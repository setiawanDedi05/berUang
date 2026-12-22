-- Jalankan setelah pg_cron, pg_net aktif dan dua secret tersedia di Supabase Vault:
--   push_project_url   = URL project Supabase
--   push_worker_secret = nilai yang sama dengan Edge Function secret PUSH_WORKER_SECRET
-- Secret dibuat lewat Vault UI; jangan commit nilainya.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'push_project_url')
     OR NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'push_worker_secret') THEN
    RAISE EXCEPTION 'PUSH_WORKER_VAULT_SECRETS_MISSING';
  END IF;
END;
$$;

SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'beruang-push-outbox';

SELECT cron.schedule(
  'beruang-push-outbox',
  '* * * * *',
  $$
    SELECT net.http_post(
      url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'push_project_url') || '/functions/v1/send-push',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-push-worker-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'push_worker_secret')
      ),
      body := '{}'::jsonb
    );
  $$
);
