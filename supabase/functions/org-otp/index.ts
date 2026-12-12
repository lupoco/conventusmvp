// v8 (2026-12-12): gönderim hatasında yeniden deneme. Hostinger SMTP bağlantıyı kesince ("gomail: EOF", 2026-12-11)
//   kod hiç gitmiyordu ama yanıt yine { ok: true } idi. Artık geçici hatada (5xx, ağ) iki kez daha denenir;
//   sık istek (429) yeniden denenmez. Yanıt yine her durumda aynıdır (adres var/yok sızdırılmaz);
//   son hata yalnız işlev kaydına, adres YAZILMADAN düşer.
// v7 (2026-12-10, sql/25): talepte tür seçimi (firm, institution, subscriber). Canlıdaki v6'nın üstüne kuruldu.
// ⚠ KURULUM SIRASI (v4 notu, geçmiş) (etik kapısı 2026-12-07): bu kaynak TALEP YAZAN sürümdür (v4).
//   1) sql/23_org_requests.sql kurucu onayıyla çalışır, cron.job 'conventity_org_purge' ve tetikleyici doğrulanır;
//   2) conventity.org v3.30 metinleri yayımlanır; 3) ancak sonra bu kaynak kurulur.
//   O zamana kadar canlıda talep yazmayan v5 durur.
// ============================================================
// Conventity — org-otp Edge Function (conventity.org üyelik girişi)
//
// conventity.org /uye/ sayfası giriş kodunu doğrudan Auth'tan değil
// buradan ister. Kod yalnız şu durumlarda gönderilir:
//   • adres conventity_org_members'ta 'invited' ya da 'active' ise (A açılışı), ya da
//   • conventity_org_settings.membership_open = true ise (B açılışı, herkese).
// Tanımlı olmayan adres üyelik talebi olarak yönetim uygulamasına düşer (status 'pending');
// kod gönderilmez ve hesap açılmaz; kurucu onaylayınca adres 'invited' olur.
// Yanıt her durumda aynıdır: { ok: true } (adres var/yok sızdırılmaz; sık istek dahil).
//
// verify_jwt = false: çağıran giriş yapmamış ziyaretçidir; işlev kişisel
// veri döndürmez. Satır okuma service_role ile, yalnız var/yok için.
// ============================================================
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const ANON_KEY     = Deno.env.get('SUPABASE_ANON_KEY')!
const SERVICE_KEY  = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

const ALLOWED = new Set(['https://conventity.org', 'https://www.conventity.org'])
const MIN_MS = 1200 // yanıt süresini eşitler
const TRIES = 3     // ilk deneme + iki yeniden deneme

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

// Geçici hata mı? 429 (sık istek) ve 4xx kalıcıdır, yeniden denenmez; 5xx ve ağ hatası geçicidir.
function transient(err: { status?: number } | null): boolean {
  if (!err) return false
  const st = Number(err.status || 0)
  return st === 0 || st >= 500
}

function cors(origin: string | null): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origin && ALLOWED.has(origin) ? origin : 'https://conventity.org',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  }
}

Deno.serve(async (req: Request): Promise<Response> => {
  const origin = req.headers.get('Origin')
  const H = { ...cors(origin), 'Content-Type': 'application/json' }
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(origin) })
  if (req.method !== 'POST') return new Response('{"error":"method_not_allowed"}', { status: 405, headers: H })
  if (!origin || !ALLOWED.has(origin)) return new Response('{"error":"origin"}', { status: 403, headers: H })

  const t0 = Date.now()
  let status = 200
  let body = { ok: true } as Record<string, unknown>
  try {
    const b = await req.json().catch(() => ({} as Record<string, unknown>))
    const email = String(b.email || '').trim().toLowerCase()
    if (!/^[\x21-\x7e]+@[\x21-\x7e]+\.[a-z]{2,}$/.test(email) || /[@.]xn--/.test(email) || email.length > 254) {
      status = 400; body = { error: 'bad_email' }
    } else {
      const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })
      const org = String(b.org || '').trim().replace(/[\u0000-\u001f<>]/g, '').slice(0, 160) || null
      // v7 (2026-12-10): talepte kişinin seçtiği tür. Yalnız bu üçü; gruplar (ör. NATO paydaşları) asla buradan seçilmez.
      // Eski sayfa tür göndermezse 'subscriber' kalır. Yönetici onaylarken değiştirebilir.
      const kind = ['firm', 'institution', 'subscriber'].includes(String(b.kind)) ? String(b.kind) : 'subscriber'
      const [{ data: open }, { data: rows }] = await Promise.all([
        admin.from('conventity_org_settings').select('value').eq('key', 'membership_open').maybeSingle(),
        admin.from('conventity_org_members').select('status').eq('email', email).limit(1),
      ])
      const isOpen = open?.value === true
      const st = rows && rows[0] ? rows[0].status : null
      // Tanımlı olmayan adres: üyelik talebi olarak yöneticiye düşer (status 'pending'); kod gitmez, hesap açılmaz.
      // Onaylanınca 'invited' olur ve kişi kod isteyerek girer. Talep 30 günde onaylanmazsa silinir (sql/23).
      // Kötüye kullanıma karşı: bekleyen talep sayısı 500'ü aşarsa yeni talep yazılmaz. Yanıt yine aynı.
      if (!st && !isOpen) {
        const { count: pend } = await admin.from('conventity_org_members').select('id', { count: 'exact', head: true }).eq('status', 'pending').is('auth_user_id', null)
        if ((pend ?? 0) < 500) {
          await admin.from('conventity_org_members').insert({ email, kind, status: 'pending', org_name: org })
        }
      }
      if (isOpen || st === 'invited' || st === 'active') {
        const anon = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false } })
        // src:'org' — yalnız bu işlevin açtığı hesap; kabul edilmezse 30 günde silinir (sql/22).
        // Sık istek hatası bile dışarıya yansıtılmaz: yanıt tanımlı/tanımsız adreste aynı kalır.
        for (let i = 1; i <= TRIES; i++) {
          const { error } = await anon.auth.signInWithOtp({ email, options: { shouldCreateUser: true, data: { src: 'org' } } })
          if (!error) break
          // Kayda adres yazılmaz; yalnız deneme sırası, durum kodu ve hata kodu.
          console.error(JSON.stringify({ ev: 'otp_send_failed', try: i, status: error.status ?? 0, code: (error as { code?: string }).code ?? '' }))
          if (!transient(error) || i === TRIES) break
          await sleep(600 * i)
        }
      }
    }
  } catch (_) { /* yanıt yine aynı */ }
  const wait = MIN_MS - (Date.now() - t0)
  if (wait > 0) await new Promise((r) => setTimeout(r, wait))
  return new Response(JSON.stringify(body), { status, headers: H })
})
