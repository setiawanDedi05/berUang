import { createClient } from '@supabase/supabase-js';
import { sendNotification, setVapidDetails } from 'web-push';

interface OutboxEvent {
  event_id: string;
  workspace_id: string;
  transaction_id: string;
  actor_id: string | null;
  attempts: number;
}

interface PushSubscriptionRow {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

interface TransactionSplitDetail {
  amount_text: string;
  item_name: string | null;
  category: { name: string } | { name: string }[] | null;
  budget: { name: string } | { name: string }[] | null;
}

interface LedgerAccountDetail {
  account: { name: string } | { name: string }[] | null;
}

const jsonHeaders = { 'Content-Type': 'application/json' };

function relationName(value: { name: string } | { name: string }[] | null): string | null {
  const relation = Array.isArray(value) ? value[0] : value;
  return relation?.name ?? null;
}

function formatIdr(value: number | string): string {
  const rawAmount = String(value);
  if (!/^-?\d+$/.test(rawAmount)) return '';
  try {
    return `Rp${new Intl.NumberFormat('id-ID').format(BigInt(rawAmount))}`;
  } catch {
    return '';
  }
}

function formatEffectiveDate(value: string): string {
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return value;
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

function truncate(value: string, maxLength: number): string {
  const characters = Array.from(value);
  return characters.length > maxLength ? `${characters.slice(0, maxLength - 1).join('')}…` : value;
}

function buildTransactionNotification(
  transaction: { type: string; amount_text: string; effective_date: string; note: string | null },
  splits: TransactionSplitDetail[],
  ledgerEntries: LedgerAccountDetail[],
) {
  const typeLabel = transaction.type === 'income'
    ? 'Pemasukan'
    : transaction.type === 'expense'
      ? 'Pengeluaran'
      : transaction.type === 'transfer'
        ? 'Transfer'
        : 'Transaksi';
  const categoryDetails = splits.map((split) => {
    const categoryName = relationName(split.category) ?? relationName(split.budget) ?? 'Lainnya';
    const itemName = split.item_name?.trim();
    const item = itemName ? `${itemName} · ` : '';
    return `${item}${categoryName} ${formatIdr(split.amount_text)}`.trim();
  }).join(', ');
  const accountNames = ledgerEntries
    .map((entry) => relationName(entry.account))
    .filter((name): name is string => Boolean(name));
  const accounts = accountNames.length > 1
    ? `Rekening: ${accountNames.join(' → ')}`
    : accountNames.length === 1
      ? `Rekening: ${accountNames[0]}`
      : '';
  const details = [
    formatIdr(transaction.amount_text),
    formatEffectiveDate(transaction.effective_date),
    categoryDetails ? truncate(categoryDetails, 110) : '',
    accounts,
    transaction.note?.trim() ? `Catatan: ${truncate(transaction.note.trim(), 120)}` : '',
  ].filter(Boolean);

  return { title: `${typeLabel} baru`, body: truncate(details.join(' · '), 300) };
}

function isAllowedPushEndpoint(value: string): boolean {
  try {
    const endpoint = new URL(value);
    return endpoint.protocol === 'https:' && (
      endpoint.hostname === 'fcm.googleapis.com'
      || endpoint.hostname === 'updates.push.services.mozilla.com'
      || endpoint.hostname === 'push.services.mozilla.com'
      || endpoint.hostname === 'web.push.apple.com'
      || /^[a-z0-9-]+\.notify\.windows\.com$/i.test(endpoint.hostname)
    );
  } catch {
    return false;
  }
}

Deno.serve(async (request) => {
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  const workerSecret = Deno.env.get('PUSH_WORKER_SECRET');
  if (!workerSecret || request.headers.get('x-push-worker-secret') !== workerSecret) {
    return new Response('Unauthorized', { status: 401 });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const vapidPublicKey = Deno.env.get('VAPID_PUBLIC_KEY');
  const vapidPrivateKey = Deno.env.get('VAPID_PRIVATE_KEY');
  const vapidSubject = Deno.env.get('VAPID_SUBJECT');
  if (!supabaseUrl || !serviceRoleKey || !vapidPublicKey || !vapidPrivateKey || !vapidSubject) {
    return Response.json({ error: 'Push worker is not configured.' }, { status: 503, headers: jsonHeaders });
  }

  setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data, error } = await admin.rpc('claim_push_outbox', { p_limit: 20 });
  if (error) return Response.json({ error: 'Push queue is unavailable.' }, { status: 503, headers: jsonHeaders });

  const events = (data ?? []) as OutboxEvent[];
  let delivered = 0;
  let retried = 0;
  for (const event of events) {
    let shouldRetry = false;
    try {
      const { data: transaction } = await admin
        .from('transactions')
        .select('status,workspace_id,type,amount_text:amount::text,effective_date,note')
        .eq('id', event.transaction_id)
        .maybeSingle();
      if (!transaction || transaction.status !== 'active' || transaction.workspace_id !== event.workspace_id) {
        await admin.rpc('finish_push_outbox', { p_event_id: event.event_id, p_success: true });
        delivered += 1;
        continue;
      }

      const [{ data: splitRows, error: splitError }, { data: ledgerRows, error: ledgerError }] = await Promise.all([
        admin
          .from('transaction_splits')
          .select('amount_text:amount::text,item_name,category:categories(name),budget:budgets(name)')
          .eq('transaction_id', event.transaction_id)
          .order('line_no'),
        admin
          .from('ledger_entries')
          .select('account:accounts(name)')
          .eq('transaction_id', event.transaction_id)
          .order('line_no'),
      ]);
      if (splitError || ledgerError) throw new Error('TRANSACTION_DETAIL_LOOKUP_FAILED');
      const notification = buildTransactionNotification(
        transaction,
        (splitRows ?? []) as TransactionSplitDetail[],
        (ledgerRows ?? []) as LedgerAccountDetail[],
      );

      const { data: workspace } = await admin
        .from('workspaces')
        .select('type,archived_at')
        .eq('id', event.workspace_id)
        .maybeSingle();
      if (!workspace || workspace.type !== 'shared' || workspace.archived_at) {
        await admin.rpc('finish_push_outbox', { p_event_id: event.event_id, p_success: true });
        delivered += 1;
        continue;
      }

      let membersQuery = admin
        .from('memberships')
        .select('user_id')
        .eq('workspace_id', event.workspace_id)
        .eq('status', 'active');
      if (event.actor_id) membersQuery = membersQuery.neq('user_id', event.actor_id);
      const { data: members, error: membersError } = await membersQuery;
      if (membersError) throw new Error('MEMBERSHIP_LOOKUP_FAILED');

      for (const member of members ?? []) {
        const { data: preference, error: preferenceError } = await admin
          .from('notification_preferences')
          .select('enabled')
          .eq('workspace_id', event.workspace_id)
          .eq('user_id', member.user_id)
          .eq('kind', 'partner_transaction')
          .maybeSingle();
        if (preferenceError) throw new Error('PREFERENCE_LOOKUP_FAILED');
        if (!preference?.enabled) continue;

        const { data: subscriptions, error: subscriptionsError } = await admin
          .from('push_subscriptions')
          .select('id,user_id,endpoint,p256dh,auth')
          .eq('user_id', member.user_id)
          .eq('active', true);
        if (subscriptionsError) throw new Error('SUBSCRIPTION_LOOKUP_FAILED');

        for (const subscription of (subscriptions ?? []) as PushSubscriptionRow[]) {
          if (!isAllowedPushEndpoint(subscription.endpoint)) {
            await admin
              .from('push_subscriptions')
              .update({
                active: false,
                user_id: null,
                endpoint: null,
                p256dh: null,
                auth: null,
                revoked_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
              })
              .eq('id', subscription.id)
              .eq('active', true);
            continue;
          }
          const { data: priorDelivery, error: deliveryLookupError } = await admin
            .from('push_deliveries')
            .select('event_id')
            .eq('event_id', event.event_id)
            .eq('subscription_id', subscription.id)
            .maybeSingle();
          if (deliveryLookupError) throw new Error('DELIVERY_LOOKUP_FAILED');
          if (priorDelivery) continue;

          const { data: stillMember } = await admin
            .from('memberships')
            .select('user_id')
            .eq('workspace_id', event.workspace_id)
            .eq('user_id', member.user_id)
            .eq('status', 'active')
            .maybeSingle();
          const { data: latestWorkspace } = await admin
            .from('workspaces')
            .select('type,archived_at')
            .eq('id', event.workspace_id)
            .maybeSingle();
          const { data: latestPreference } = await admin
            .from('notification_preferences')
            .select('enabled')
            .eq('workspace_id', event.workspace_id)
            .eq('user_id', member.user_id)
            .eq('kind', 'partner_transaction')
            .maybeSingle();
          const { data: latestSubscription } = await admin
            .from('push_subscriptions')
            .select('id,user_id,endpoint,p256dh,auth')
            .eq('id', subscription.id)
            .eq('user_id', member.user_id)
            .eq('active', true)
            .maybeSingle();
          if (!stillMember || !latestWorkspace || latestWorkspace.type !== 'shared' || latestWorkspace.archived_at
              || !latestPreference?.enabled || !latestSubscription || !isAllowedPushEndpoint(latestSubscription.endpoint)) continue;

          try {
            await sendNotification(
              {
                endpoint: latestSubscription.endpoint,
                keys: { p256dh: latestSubscription.p256dh, auth: latestSubscription.auth },
              },
              JSON.stringify({
                kind: 'partner_transaction',
                title: notification.title,
                body: notification.body,
              }),
              { TTL: 60 * 60, urgency: 'normal' },
            );
            const { error: deliveryError } = await admin.from('push_deliveries').insert({
              event_id: event.event_id,
              subscription_id: subscription.id,
            });
            if (deliveryError) throw new Error('DELIVERY_RECORD_FAILED');
          } catch (cause) {
            const statusCode = (cause as { statusCode?: number } | null)?.statusCode;
            if (statusCode === 404 || statusCode === 410) {
              await admin
                .from('push_subscriptions')
                .update({
                  active: false,
                  user_id: null,
                  endpoint: null,
                  p256dh: null,
                  auth: null,
                  revoked_at: new Date().toISOString(),
                  updated_at: new Date().toISOString(),
                })
                .eq('id', subscription.id)
                .eq('active', true);
            } else {
              shouldRetry = true;
            }
          }
        }
      }
    } catch {
      shouldRetry = true;
    }

    const { error: finishError } = await admin.rpc('finish_push_outbox', {
      p_event_id: event.event_id,
      p_success: !shouldRetry,
      p_error_code: shouldRetry ? 'SEND_FAILED' : null,
    });
    if (finishError || shouldRetry) retried += 1;
    else delivered += 1;
  }

  return Response.json({ processed: events.length, delivered, retried }, { headers: jsonHeaders });
});
