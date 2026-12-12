// ============================================================
// Conventity — org-bulletin Edge Function (kurucu kararı 2026-12-10)
//
// conventity.org haftalık bülteninin (Weekly Brief) e-postayla gönderimi.
// Kurucu: "Bir de bülten aboneliği önemli." Gönderimi ilk haftalarda süper yönetici yönetim uygulamasından
// (/yonetim/ → Üyeler → Bülten) başlatır; kendiliğinden gönderim ayrı bir karardır.
//
// İki kapı:
//  1) Yönetici (POST, Authorization: Bearer <oturum>): conventity_is_admin('ecosystem') değilse 403.
//     { action: 'status' }            → sayı, abone sayısı, bu sayı gönderildi mi, SMTP hazır mı
//     { action: 'test' }              → e-postanın aynısı yalnız çağıran yöneticinin adresine
//     { action: 'send', issue: N }    → N yayındaki sayı değilse ya da daha önce gönderildiyse reddeder;
//                                       her aboneye ayrı e-posta (alıcılar birbirini görmez)
//  2) Ayrılma (POST ?u=<anahtar>, oturumsuz): e-postadaki tek tıkla ayrılma bağlantısı (RFC 8058) ve
//     conventity.org/uye/?ayril=<anahtar> sayfası. Yalnız o üyenin bülten seçimini kapatır. Anahtar
//     yanlışsa da aynı yanıt döner (adres yoklanamaz).
//
// İçerik conventity.org'daki yayındaki veriden (assets/data/bulten.json) okunur; site kapalı önizlemedeyken
// üyelik kapı belirteci çerez olarak gönderilir. E-postaya yalnız sitede yayımlanmış metin girer:
// son tarihler, son sayıdan bu yana gelişmeler, bağlantılar. Değerlendirme yoktur.
// Gönderim kaydına adres yazılmaz; günlüğe adres yazılmaz.
//
// Gönderim: Conventity'nin Hostinger posta kutusu (org-notify ile aynı). Gizli değer: ORG_SMTP_PASS.
// Dağıtım: verify_jwt = false (ayrılma bağlantısı oturumsuz çalışmalı); yönetici yetkisi işlevin içinde denetlenir.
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
// Yanıt adresi oturum kullanıcısından ayrıdır: Amazon SES'te SMTP kullanıcı adı bir erişim anahtarıdır, posta adresi değil (2026-12-12).
const REPLY_TO  = Deno.env.get('ORG_SMTP_REPLYTO') || 'info@conventity.com'
const SITE = 'https://conventity.org'
const FN_URL = SUPABASE_URL + '/functions/v1/org-bulletin'
const MAX_DL = 8, MAX_WEEK = 5, MAX_TXT = 700, PAUSE_MS = 400

const ALLOWED = new Set(['https://conventity.com', 'https://www.conventity.com', 'https://conventity.org', 'https://www.conventity.org'])
function cors(origin: string | null): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origin && ALLOWED.has(origin) ? origin : 'https://conventity.com',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  }
}

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const dmy = (iso: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? `${+m[3]} ${MON[+m[2] - 1]} ${m[1]}` : '' }
// Metin kesilmez; yalnız çok uzunsa son tam cümlede durur (kaynaktaki çekince yarıda kalmasın).
const cut = (s: string, n: number) => { if (s.length <= n) return s; const m = s.slice(0, n).match(/^[\s\S]*[.!?](?=\s|$)/); return m ? m[0] : s }
const today = () => new Date().toISOString().slice(0, 10)

type Brief = { issue: number, asof: string, opps: any[], week: any[], src: Record<string, string> }

async function loadBrief(admin: any): Promise<Brief> {
  const { data: g } = await admin.from('conventity_org_settings').select('value').eq('key', 'gate_token').maybeSingle()
  const tok = g && typeof g.value === 'string' ? g.value : ''
  const r = await fetch(SITE + '/assets/data/bulten.json?b=' + Date.now(), { headers: tok ? { Cookie: 'cv_gate=' + tok } : {}, redirect: 'manual' })
  if (r.status !== 200) throw new Error('brief_unreachable')
  const d = await r.json()
  if (!Number.isInteger(d.issue) || !Array.isArray(d.opps)) throw new Error('brief_bad')
  return { issue: d.issue, asof: d.asof, opps: d.opps, week: Array.isArray(d.week) ? d.week : [], src: d.src || {} }
}

function compose(b: Brief, unsubPage: string) {
  const nn = String(b.issue).padStart(2, '0')
  const t = today()
  const dls = b.opps.filter((o) => o.st === 'open' && o.deadline && o.deadline >= t)
    .sort((x, y) => (x.deadline < y.deadline ? -1 : x.deadline > y.deadline ? 1 : 0)).slice(0, MAX_DL)
  const week = b.week.slice(0, MAX_WEEK)
  const brief = SITE + '/bulten/', pdf = b.issue >= 3 ? `${SITE}/assets/pdf/bulten-${nn}.pdf` : ''
  const subject = `Conventity Weekly Brief · Issue ${b.issue} · ${dmy(b.asof)}`

  const text = [
    `Conventity Weekly Brief · Issue ${b.issue} · ${dmy(b.asof)}`, '',
    dls.length ? 'UPCOMING DEADLINES' : '',
    ...dls.map((o) => `- ${dmy(o.deadline)} · ${o.body} · ${o.t?.en || ''}`),
    dls.length ? '' : '',
    week.length ? 'SINCE THE LAST ISSUE' : '',
    ...week.map((w) => `- ${cut(w.t?.en || '', MAX_TXT)} (${w.src?.[1] || ''})`),
    '', `Read the full Brief: ${brief}`, pdf ? `Weekly Brief (PDF): ${pdf}` : '',
    'The site is in closed preview: sign in with your membership email to open the links.', '',
    '--',
    'Conventity is an independent information service. It is not published on behalf of NATO, the European Commission or any other institution. Every entry links to its source; the source alone is authoritative. Publisher: Lupoco A.Ş. · info@conventity.com',
    `You receive this email because you chose to receive the Weekly Brief in your conventity.org membership. Unsubscribe: ${unsubPage}`,
  ].filter((x, i, a) => !(x === '' && a[i - 1] === '')).join('\n')

  const row = (o: any) => `<tr><td style="padding:8px 0;border-bottom:1px solid #E6E9F0;font-size:14px;line-height:1.45;vertical-align:top;white-space:nowrap;color:#0E2148;font-weight:bold;width:96px">${esc(dmy(o.deadline))}</td><td style="padding:8px 0 8px 12px;border-bottom:1px solid #E6E9F0;font-size:14px;line-height:1.45"><span style="font-size:12px;color:#5A6478">${esc(o.body)}</span><br>${esc(o.t?.en || '')}</td></tr>`
  const wk = (w: any) => `<li style="margin:0 0 10px 0">${esc(cut(w.t?.en || '', MAX_TXT))} <span style="color:#5A6478">(${esc(w.src?.[1] || '')})</span></li>`
  const html = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#F4F4F4;padding:24px 0"><tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background-color:#FFFFFF;font-family:Helvetica,Arial,sans-serif;color:#212121">
<tr><td style="background-color:#0E2148;padding:18px 28px"><span style="font-size:18px;letter-spacing:6px;font-weight:bold;color:#FFFFFF">CONVENTITY</span><br><span style="font-size:12px;letter-spacing:2px;color:#8CBBF5">WEEKLY BRIEF · ISSUE ${b.issue} · ${esc(dmy(b.asof).toUpperCase())}</span></td></tr>
${dls.length ? `<tr><td style="padding:24px 28px 4px 28px"><p style="margin:0 0 6px 0;font-size:12px;letter-spacing:2px;font-weight:bold;color:#C2603F">UPCOMING DEADLINES</p><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${dls.map(row).join('')}</table></td></tr>` : ''}
${week.length ? `<tr><td style="padding:20px 28px 4px 28px"><p style="margin:0 0 10px 0;font-size:12px;letter-spacing:2px;font-weight:bold;color:#C2603F">SINCE THE LAST ISSUE</p><ul style="margin:0 0 0 18px;padding:0;font-size:14px;line-height:1.5">${week.map(wk).join('')}</ul></td></tr>` : ''}
<tr><td style="padding:16px 28px 24px 28px"><a href="${brief}" style="display:inline-block;background-color:#004990;color:#FFFFFF;text-decoration:none;font-weight:bold;font-size:15px;padding:12px 22px;border-radius:6px">Read the full Brief</a>${pdf ? ` <a href="${pdf}" style="display:inline-block;margin-left:8px;color:#004990;font-size:14px;font-weight:bold">Weekly Brief (PDF)</a>` : ''}<p style="margin:12px 0 0 0;font-size:12px;color:#5A6478">The site is in closed preview: sign in with your membership email to open the links.</p></td></tr>
<tr><td style="background-color:#F4F4F4;padding:14px 28px;font-size:11px;line-height:1.5;color:#616161"><p style="margin:0 0 8px 0">Conventity is an independent information service. It is not published on behalf of NATO, the European Commission or any other institution. Every entry links to its source; the source alone is authoritative. Publisher: Lupoco A.Ş. · info@conventity.com</p><p style="margin:0">You receive this email because you chose to receive the Weekly Brief in your conventity.org membership. <a href="${esc(unsubPage)}" style="color:#004990">Unsubscribe</a> with one click, or turn it off on your membership page.</p></td></tr>
</table></td></tr></table>`
  return { subject, text, html }
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))

Deno.serve(async (req: Request): Promise<Response> => {
  const origin = req.headers.get('Origin')
  const H = { ...cors(origin), 'Content-Type': 'application/json' }
  const out = (status: number, obj: unknown) => new Response(JSON.stringify(obj), { status, headers: H })
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(origin) })
  if (req.method !== 'POST') return out(405, { error: 'method_not_allowed' })
  const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })

  // 2) Ayrılma
  const u = new URL(req.url).searchParams.get('u')
  if (u !== null) {
    if (/^[0-9a-f-]{36}$/i.test(u)) {
      await admin.from('conventity_org_members').update({ bulletin: false, bulletin_at: null }).eq('unsub_token', u).eq('bulletin', true)
    }
    return out(200, { ok: true })
  }

  // 1) Yönetici
  try {
    const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '')
    if (!token) return out(401, { error: 'no_token' })
    const asUser = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } })
    const { data: me, error: uErr } = await asUser.auth.getUser()
    if (uErr || !me?.user) return out(401, { error: 'invalid_token' })
    const { data: isAdmin, error: aErr } = await asUser.rpc('conventity_is_admin', { p_scope: 'ecosystem' })
    if (aErr || isAdmin !== true) return out(403, { error: 'forbidden' })

    const body = await req.json().catch(() => ({} as Record<string, unknown>))
    const action = String(body.action || 'status')
    let b: Brief
    try { b = await loadBrief(admin) } catch (e) { return out(502, { error: String((e as Error).message || 'brief_unreachable') }) }

    const { count: subs } = await admin.from('conventity_org_members').select('id', { count: 'exact', head: true }).eq('status', 'active').eq('bulletin', true)
    const { data: prev } = await admin.from('conventity_org_bulletin_sends').select('kind,recipients,failed,status,sent_at,done_at').eq('issue', b.issue).order('sent_at', { ascending: false })
    const sent = (prev || []).find((x: any) => x.kind === 'send') || null
    const lastTest = (prev || []).find((x: any) => x.kind === 'test') || null

    if (action === 'status') return out(200, { issue: b.issue, asof: b.asof, subscribers: subs || 0, sent, last_test: lastTest, smtp: !!SMTP_PASS })
    if (!SMTP_PASS) return out(503, { error: 'smtp_not_configured' })
    const tx = nodemailer.createTransport({ host: SMTP_HOST, port: SMTP_PORT, secure: SMTP_PORT === 465, pool: true, maxConnections: 1, auth: { user: SMTP_USER, pass: SMTP_PASS } })

    if (action === 'test') {
      const to = me.user.email
      if (!to) return out(400, { error: 'no_email' })
      const m = compose(b, SITE + '/uye/')
      await tx.sendMail({ from: SMTP_FROM, to, replyTo: REPLY_TO, subject: '[Test] ' + m.subject, text: m.text, html: m.html })
      await admin.from('conventity_org_bulletin_sends').insert({ issue: b.issue, kind: 'test', recipients: 1, status: 'done', done_at: new Date().toISOString(), by_uid: me.user.id })
      tx.close()
      return out(200, { ok: true, issue: b.issue })
    }

    if (action === 'send') {
      if (Number(body.issue) !== b.issue) return out(409, { error: 'issue_mismatch', issue: b.issue })
      if (sent) return out(409, { error: 'already_sent', issue: b.issue })
      const { data: list, error: lErr } = await admin.from('conventity_org_members').select('email,unsub_token').eq('status', 'active').eq('bulletin', true)
      if (lErr) return out(500, { error: 'list_failed' })
      const { data: rec, error: iErr } = await admin.from('conventity_org_bulletin_sends').insert({ issue: b.issue, kind: 'send', recipients: (list || []).length, by_uid: me.user.id }).select('id').single()
      if (iErr || !rec) return out(409, { error: 'already_sent', issue: b.issue })
      let failed = 0
      for (const r of list || []) {
        const page = `${SITE}/uye/?ayril=${r.unsub_token}`
        const m = compose(b, page)
        try {
          await tx.sendMail({
            from: SMTP_FROM, to: r.email, replyTo: REPLY_TO, subject: m.subject, text: m.text, html: m.html,
            headers: { 'List-Unsubscribe': `<${FN_URL}?u=${r.unsub_token}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
          })
        } catch (_) { failed++ }
        await pause(PAUSE_MS)
      }
      tx.close()
      await admin.from('conventity_org_bulletin_sends').update({ failed, status: failed && failed === (list || []).length ? 'failed' : 'done', done_at: new Date().toISOString() }).eq('id', rec.id)
      return out(200, { ok: true, issue: b.issue, recipients: (list || []).length, failed })
    }
    return out(400, { error: 'bad_action' })
  } catch (_) {
    return out(502, { error: 'send_failed' })
  }
})
