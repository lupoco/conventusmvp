// ============================================================
// Conventity — org-notify Edge Function (kurucu kararı 2026-12-07)
//
// conventity.org üyeliğinde adres tanımlanınca ya da talep onaylanınca
// kişiye tek bir bilgi e-postası gönderir: "erişiminiz açıldı, şuradan girin".
// Yönetim uygulaması (/yonetim/ → Üyeler) çağırır.
//
// HER çağrı, çağıranın ekosistem yöneticisi olduğunu
// conventity_is_admin('ecosystem') ile doğrular; değilse 403.
// Adres istemciden ALINMAZ: yalnız üye kaydının kimliği (id) gelir, adres
// veritabanından okunur ve kayıt 'invited' ya da 'active' değilse gönderilmez.
// E-postada kod, bağlantılı oturum ya da kişiye özel belirteç yoktur; yalnız
// giriş sayfasının adresi yazar. Günlüğe adres yazılmaz.
//
// Gönderim: Conventity'nin Hostinger posta kutusu (giriş kodu e-postasıyla aynı kutu).
// Gizli değer: ORG_SMTP_PASS (Supabase → Edge Functions → Secrets). Yoksa
// işlev { error: 'smtp_not_configured' } döner ve hiçbir şey göndermez.
// İsteğe bağlı: ORG_SMTP_HOST, ORG_SMTP_PORT, ORG_SMTP_USER, ORG_SMTP_FROM.
// ============================================================
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import nodemailer from 'npm:nodemailer@6.9.16'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const ANON_KEY     = Deno.env.get('SUPABASE_ANON_KEY')!
const SERVICE_KEY  = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const SMTP_HOST = Deno.env.get('ORG_SMTP_HOST') || 'smtp.hostinger.com'
const SMTP_PORT = Number(Deno.env.get('ORG_SMTP_PORT') || '465')
const SMTP_USER = Deno.env.get('ORG_SMTP_USER') || 'info@conventity.com'
const SMTP_PASS = Deno.env.get('ORG_SMTP_PASS') || ''
const SMTP_FROM = Deno.env.get('ORG_SMTP_FROM') || 'Conventity <info@conventity.com>'

const ALLOWED = new Set(['https://conventity.com', 'https://www.conventity.com'])
function cors(origin: string | null): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origin && ALLOWED.has(origin) ? origin : 'https://conventity.com',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  }
}

const SUBJECT = 'conventity.org: your access is open / erişiminiz açıldı'
const TEXT = [
  'Hello,',
  '',
  'Your email address has been added to the closed preview of conventity.org.',
  '',
  'To sign in:',
  '1. Open https://conventity.org/uye/',
  '2. Enter this email address.',
  '3. Type the 6-digit code that is emailed to you. There is no password.',
  'If the code is not in your inbox, check your junk folder.',
  '',
  'If you did not expect this message, you can ignore it. To have your address removed, reply to this email.',
  '',
  '---',
  '',
  'Merhaba,',
  '',
  'E-posta adresiniz conventity.org kapalı önizlemesine eklendi.',
  '',
  'Giriş için:',
  '1. https://conventity.org/uye/ adresini açın.',
  '2. Bu e-posta adresini yazın.',
  '3. Adresinize gelen 6 haneli kodu girin. Parola yoktur.',
  '',
  'Bu iletiyi beklemiyorsanız yok sayabilirsiniz. Adresinizin silinmesi için bu e-postayı yanıtlamanız yeterlidir.',
  '',
  'Kind regards / Saygılarımızla,',
  'Conventity Team',
  'info@conventity.com · conventity.org',
  '',
  'Conventity is an independent information service. It is not published on behalf of NATO, a government or a company. Publisher: Lupoco A.Ş.',
].join('\n')

const HTML = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#F4F4F4;padding:24px 0"><tr><td align="center">
<table role="presentation" width="570" cellpadding="0" cellspacing="0" style="max-width:570px;width:100%;background-color:#FFFFFF;font-family:Helvetica,Arial,sans-serif;color:#212121">
<tr><td style="background-color:#0E2148;padding:18px 28px"><span style="font-size:18px;letter-spacing:6px;font-weight:bold;color:#FFFFFF">CONVENTITY</span></td></tr>
<tr><td style="padding:28px 28px 8px 28px;font-size:16px;line-height:1.55">
<p style="margin:0 0 14px 0">Hello,</p>
<p style="margin:0 0 14px 0">Your email address has been added to the closed preview of conventity.org.</p>
<p style="margin:0 0 6px 0"><b>To sign in:</b></p>
<ol style="margin:0 0 14px 20px;padding:0"><li>Open <a href="https://conventity.org/uye/" style="color:#004990">conventity.org/uye</a></li><li>Enter this email address.</li><li>Type the 6-digit code that is emailed to you. There is no password.</li></ol>
<p style="margin:0 0 14px 0;font-size:14px;color:#424242">If the code is not in your inbox, check your junk folder. If you did not expect this message, you can ignore it; to have your address removed, reply to this email.</p>
</td></tr>
<tr><td style="padding:0 28px"><hr style="border:0;border-top:1px solid #EAEAEA;margin:8px 0"></td></tr>
<tr><td style="padding:8px 28px;font-size:15px;line-height:1.55;color:#424242">
<p style="margin:0 0 12px 0">Merhaba,</p>
<p style="margin:0 0 12px 0">E-posta adresiniz conventity.org kapalı önizlemesine eklendi. Giriş için <a href="https://conventity.org/uye/" style="color:#004990">conventity.org/uye</a> adresini açın, bu e-posta adresini yazın ve gelen 6 haneli kodu girin. Parola yoktur. Kod gelen kutusunda yoksa önemsiz klasörüne bakın. Adresinizin silinmesi için bu e-postayı yanıtlamanız yeterlidir.</p>
</td></tr>
<tr><td style="padding:12px 28px 24px 28px;font-size:15px;line-height:1.5">
<p style="margin:0">Kind regards / Saygılarımızla,</p>
<p style="margin:6px 0 0 0;font-weight:bold;color:#0E2148">Conventity Team</p>
<p style="margin:2px 0 0 0;font-size:14px"><a href="mailto:info@conventity.com" style="color:#004990;text-decoration:none">info@conventity.com</a> · <a href="https://conventity.org" style="color:#004990;text-decoration:none">conventity.org</a></p>
</td></tr>
<tr><td style="background-color:#F4F4F4;padding:14px 28px;font-size:12px;line-height:1.5;color:#616161">Conventity is an independent information service. It is not published on behalf of NATO, a government or a company. Publisher: Lupoco A.Ş.</td></tr>
</table></td></tr></table>`

Deno.serve(async (req: Request): Promise<Response> => {
  const origin = req.headers.get('Origin')
  const H = { ...cors(origin), 'Content-Type': 'application/json' }
  const out = (status: number, obj: unknown) => new Response(JSON.stringify(obj), { status, headers: H })
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(origin) })
  if (req.method !== 'POST') return out(405, { error: 'method_not_allowed' })
  try {
    const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '')
    if (!token) return out(401, { error: 'no_token' })
    const asUser = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } })
    const { data: u, error: uErr } = await asUser.auth.getUser()
    if (uErr || !u?.user) return out(401, { error: 'invalid_token' })
    const { data: isAdmin, error: aErr } = await asUser.rpc('conventity_is_admin', { p_scope: 'ecosystem' })
    if (aErr || isAdmin !== true) return out(403, { error: 'forbidden' })

    const b = await req.json().catch(() => ({} as Record<string, unknown>))
    const id = String(b.id || '')
    if (!/^[0-9a-f-]{36}$/i.test(id)) return out(400, { error: 'bad_id' })

    const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })
    const { data: row, error: rErr } = await admin.from('conventity_org_members').select('email,status').eq('id', id).maybeSingle()
    if (rErr || !row) return out(404, { error: 'not_found' })
    if (row.status !== 'invited' && row.status !== 'active') return out(409, { error: 'not_open' })
    if (!SMTP_PASS) return out(503, { error: 'smtp_not_configured' })

    const tx = nodemailer.createTransport({ host: SMTP_HOST, port: SMTP_PORT, secure: SMTP_PORT === 465, auth: { user: SMTP_USER, pass: SMTP_PASS } })
    await tx.sendMail({ from: SMTP_FROM, to: row.email, replyTo: SMTP_USER, subject: SUBJECT, text: TEXT, html: HTML })
    return out(200, { ok: true })
  } catch (_) {
    return out(502, { error: 'send_failed' })
  }
})
