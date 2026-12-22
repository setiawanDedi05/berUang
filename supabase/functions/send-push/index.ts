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

const jsonHeaders = { 'Content-Type': 'application/json' };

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
        .select('status,workspace_id')
        .eq('id', event.transaction_id)
        .maybeSingle();
      if (!transaction || transaction.status !== 'active' || transaction.workspace_id !== event.workspace_id) {
        await admin.rpc('finish_push_outbox', { p_event_id: event.event_id, p_success: true });
        delivered += 1;
        continue;
      }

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
              JSON.stringify({ kind: 'partner_transaction' }),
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
