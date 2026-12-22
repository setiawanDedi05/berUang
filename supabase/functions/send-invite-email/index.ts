import { createClient } from '@supabase/supabase-js';
import nodemailer from 'nodemailer';

interface ClaimedInvite {
  invited_email: string;
  expires_at: string;
  workspace_name: string;
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(body: Record<string, string>, status = 200): Response {
  return Response.json(body, { status, headers: { ...corsHeaders, 'Cache-Control': 'no-store' } });
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return jsonResponse({ error: 'METHOD_NOT_ALLOWED' }, 405);

  const authorization = request.headers.get('Authorization');
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const appUrl = Deno.env.get('APP_URL')?.replace(/\/$/, '');
  const smtpHost = Deno.env.get('SMTP_HOST');
  const smtpPort = Number(Deno.env.get('SMTP_PORT') ?? '465');
  const smtpUser = Deno.env.get('SMTP_USER');
  const smtpPass = Deno.env.get('SMTP_PASS');
  const smtpFrom = Deno.env.get('SMTP_FROM');

  if (!authorization || !supabaseUrl || !anonKey) return jsonResponse({ error: 'UNAUTHENTICATED' }, 401);
  if (!appUrl || !smtpHost || !smtpUser || !smtpPass || !smtpFrom || !Number.isInteger(smtpPort)) {
    return jsonResponse({ error: 'EMAIL_NOT_CONFIGURED' }, 503);
  }

  let inviteId: string;
  try {
    const body = await request.json() as { invite_id?: unknown };
    inviteId = typeof body.invite_id === 'string' ? body.invite_id : '';
  } catch {
    return jsonResponse({ error: 'INVALID_REQUEST' }, 400);
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(inviteId)) {
    return jsonResponse({ error: 'INVALID_REQUEST' }, 400);
  }

  const client = createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: authorization } },
  });
  const { data: claimedRows, error: claimError } = await client.rpc('claim_invitation_email', {
    p_request: { invite_id: inviteId },
  });
  const invite = (claimedRows?.[0] ?? null) as ClaimedInvite | null;
  if (claimError || !invite) {
    const unavailable = claimError?.message.includes('INVITE_EMAIL_UNAVAILABLE');
    return jsonResponse({ error: unavailable ? 'INVITE_EMAIL_UNAVAILABLE' : 'EMAIL_SEND_FAILED' }, unavailable ? 409 : 502);
  }

  const transporter = nodemailer.createTransport({
    host: smtpHost,
    port: smtpPort,
    secure: smtpPort === 465,
    auth: { user: smtpUser, pass: smtpPass },
  });
  const expiry = new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone: 'Asia/Jakarta',
  }).format(new Date(invite.expires_at));
  const loginUrl = `${appUrl}/login`;

  try {
    await transporter.sendMail({
      from: smtpFrom,
      to: invite.invited_email,
      subject: 'Undangan bergabung ke workspace berUang',
      text: [
        `Kamu diundang untuk bergabung ke workspace berUang “${invite.workspace_name}”.`,
        '',
        `Masuk dengan Google menggunakan email ini di ${loginUrl}, lalu konfirmasi undangan di aplikasi.`,
        '',
        `Undangan berlaku sampai ${expiry} WIB.`,
      ].join('\n'),
    });
  } catch {
    await client.rpc('release_invitation_email', { p_request: { invite_id: inviteId } });
    return jsonResponse({ error: 'EMAIL_SEND_FAILED' }, 502);
  } finally {
    transporter.close();
  }

  const { error: finishError } = await client.rpc('finish_invitation_email', {
    p_request: { invite_id: inviteId },
  });
  if (finishError) return jsonResponse({ error: 'EMAIL_SEND_FAILED' }, 502);
  return jsonResponse({ status: 'sent' });
});
