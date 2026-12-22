import { createClient } from '@supabase/supabase-js';
import nodemailer from 'nodemailer';

const logoBytes = await Deno.readFile(new URL('./logo-light.png', import.meta.url));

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

function escapeHtml(value: string): string {
  const entities: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  };
  return value.replace(/[&<>"']/g, (character) => entities[character]);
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
  const safeWorkspaceName = escapeHtml(invite.workspace_name);
  const safeLoginUrl = escapeHtml(loginUrl);
  const safeExpiry = escapeHtml(expiry);

  try {
    await transporter.sendMail({
      from: smtpFrom,
      to: invite.invited_email,
      subject: 'Undangan bergabung ke workspace berUang',
      attachments: [{
        filename: 'beruang-logo.png',
        content: logoBytes,
        contentType: 'image/png',
        contentDisposition: 'inline',
        cid: 'beruang-logo',
      }],
      html: `
        <div style="margin:0;background:#f5f5f5;padding:32px 16px;font-family:Arial,Helvetica,sans-serif;color:#171717">
          <div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e5e5e5;border-radius:16px;padding:32px">
            <div style="text-align:center;margin-bottom:24px">
              <img src="cid:beruang-logo" alt="Logo beruang berUang" width="64" height="64" style="display:block;width:64px;height:64px;margin:0 auto 12px;object-fit:contain" />
              <div style="font-size:22px;font-weight:700;letter-spacing:-0.4px">berUang</div>
            </div>
            <h1 style="font-size:22px;line-height:1.3;margin:0 0 16px">Kamu diundang bergabung</h1>
            <p style="font-size:15px;line-height:1.6;margin:0 0 12px">Kamu diundang ke workspace <strong>“${safeWorkspaceName}”</strong>.</p>
            <p style="font-size:15px;line-height:1.6;margin:0 0 24px">Masuk menggunakan Google dengan alamat email ini, lalu konfirmasi undangan di berUang.</p>
            <p style="margin:0 0 24px;text-align:center">
              <a href="${safeLoginUrl}" style="display:inline-block;border-radius:10px;background:#171717;color:#ffffff;text-decoration:none;font-size:15px;font-weight:600;padding:12px 20px">Buka berUang</a>
            </p>
            <p style="font-size:13px;line-height:1.5;color:#666666;margin:0">Undangan berlaku sampai ${safeExpiry} WIB.</p>
          </div>
        </div>
      `,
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
