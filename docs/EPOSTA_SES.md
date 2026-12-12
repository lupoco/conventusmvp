# Giriş kodu ve bildirim e-postaları: Amazon SES'e geçiş

Tarih: 2026-12-12 · Kurucu kararı: “Sen yapacaklarına başla” (2026-12-12)

## Neden

- Kodlar Hostinger'ın paylaşılan SMTP sunucusundan gidiyordu. 2026-12-11 23:59'da Hostinger bağlantıyı kesti
  (`gomail: could not send email 1: EOF`). Kod gitmedi, sayfa yine “gönderildi” dedi, kişi dört kez geçersiz kod denedi.
- 2026-12-08'de nato.int'te SPF, DKIM ve DMARC denetimlerinin üçü de geçti, posta yine Junk'a düştü.
  Alan adı ayarları doğru; sorun paylaşılan sunucuların itibarı.
- Supabase kodu 0,5 saniyede üretip gönderiyor. Gecikme ve Junk, gönderim yolundan geliyor.

Seçim: Amazon SES, **Frankfurt (eu-central-1)**. Veri Supabase ile aynı bölgede, NATO toprağında kalır.
`info@conventity.com` posta kutusu Hostinger'da kalır; yalnız otomatik e-postaların gönderim yolu değişir.

## Kurucunun adımları

1. AWS hesabı (info@conventity.com, Basic support).
2. Bölge: Europe (Frankfurt) eu-central-1.
3. SES → Get started: gönderen `info@conventity.com`, alan adı `conventity.com`, custom MAIL FROM `mail.conventity.com`.
4. Request production access (metin aşağıda, “Production access metni”).
5. SMTP settings → Create SMTP credentials. Kullanıcı adı ve parola yalnız kurucuda kalır; depoya, sohbete, panele girmez.

## DNS kayıtları (Hostinger → Alan adları → conventity.com → DNS)

SES sihirbazı gerçek değerleri verir; ofis kurucunun ekran görüntüsüne göre satır satır yazar. Biçim:

| Tür | Ad | Değer | Not |
|---|---|---|---|
| CNAME | `<anahtar1>._domainkey` | `<anahtar1>.dkim.amazonses.com` | Easy DKIM, 3 satırın 1'i |
| CNAME | `<anahtar2>._domainkey` | `<anahtar2>.dkim.amazonses.com` | 2'si |
| CNAME | `<anahtar3>._domainkey` | `<anahtar3>.dkim.amazonses.com` | 3'ü |
| MX | `mail` | `10 feedback-smtp.eu-central-1.amazonses.com` | MAIL FROM, yalnız `mail.` alt alanı |
| TXT | `mail` | `v=spf1 include:amazonses.com ~all` | MAIL FROM için SPF |

- Kök alan adının (`conventity.com`) mevcut MX, SPF ve DMARC kayıtlarına **dokunulmaz**. Gelen posta Hostinger'da kalır.
- Hostinger DKIM kaydı (`hostingermail…._domainkey`) silinmez; info@ kutusundan elle gönderilen postalar onu kullanır.

## Geçiş günü (production access onayı geldikten sonra)

### Supabase → Authentication → Emails → SMTP Settings (proje `conventity-fra`)

| Alan | Değer |
|---|---|
| Host | `email-smtp.eu-central-1.amazonaws.com` |
| Port | `465` |
| Username / Password | SES SMTP kullanıcı adı ve parolası (kurucu girer) |
| Sender email | `info@conventity.com` |
| Sender name | `Conventity` |

Aynı sayfada (Rate limits): e-posta gönderim sınırı saatte 30'dan **100**'e çıkar. Kod süresi 600 sn kalır.

### Supabase → Authentication → Email Templates

`supabase/templates/kod.html` hem **Magic link** hem **Confirm sign up** şablonuna yapıştırılır. İkisinin konusu:

```
{{ .Token }} is your Conventity sign-in code
```

Kod konu satırında olunca telefon bildiriminde görünür; kişi postayı açmadan girer.
Yeni hesap ilk kodunu “Confirm sign up” şablonuyla alır, sonrakileri “Magic link” ile; ikisi aynı olmalı.

### Edge Functions → Secrets (`org-notify`, `org-bulletin` ortak)

| Ad | Değer |
|---|---|
| `ORG_SMTP_HOST` | `email-smtp.eu-central-1.amazonaws.com` |
| `ORG_SMTP_PORT` | `465` |
| `ORG_SMTP_USER` | SES SMTP kullanıcı adı (kurucu girer) |
| `ORG_SMTP_PASS` | SES SMTP parolası (kurucu girer) |
| `ORG_SMTP_REPLYTO` | `info@conventity.com` |

`ORG_SMTP_FROM` değişmez (`Conventity <info@conventity.com>`). Yanıt adresi artık `ORG_SMTP_REPLYTO`'dan gelir;
SES'te kullanıcı adı bir erişim anahtarıdır, posta adresi değildir (org-notify ve org-bulletin bu yüzden güncellendi).
Bu sırlar SMTP ayarıyla **aynı anda** değiştirilir; HOST tek başına değişirse org-notify Hostinger parolasıyla SES'e bağlanmaya çalışır.

### Deneme

1. conventity.org `/uye/` → gmail, outlook/hotmail ve nato.int adresine kod iste. Hedef: bir dakikadan kısa sürede, gelen kutusunda.
2. Gelen postanın üst bilgisinde: `dkim=pass header.d=conventity.com`, `spf=pass smtp.mailfrom=mail.conventity.com`, `dmarc=pass`.
3. Yönetim uygulamasında ikinci adım kodu ve bir “erişim açıldı” bildirimi gönder.
4. Supabase `auth_logs`: `/otp` 200, `gomail` hatası yok.

### Geri dönüş

SMTP ayarını ve dört sırrı eski Hostinger değerlerine (`smtp.hostinger.com`, 465, info@conventity.com) döndürmek yeter. DNS kayıtları kalabilir, zararı yok.

## SES tarafında açık kalacaklar

- Account-level suppression list: **bounce ve complaint açık** (varsayılan). Geri dönen ve şikâyet eden adrese yeniden gönderilmez.
- Open/click tracking **kapalı** (Configuration set kullanılmaz). Bağlantı izleme kod postasında bağlantıları bozar ve süzgeçleri kızdırır.

## Production access metni

```
Conventity (Lupoco A.S.) operates two closed, invite-only information sites, conventity.org and conventity.com. We send only transactional email: 6-digit sign-in codes, "access approved" notices to people an administrator has defined, and a weekly bulletin that members opt into at sign-up. Volume is low: under 500 emails per day. Recipients are only addresses an administrator defined or people who requested access themselves; we never use purchased or rented lists. Bounces and complaints will be handled through SES notifications: hard-bounced and complaining addresses are suppressed automatically, and every bulletin email has an unsubscribe link. The domain has SPF, DKIM and DMARC in place.
```

## Kod tarafında yapılanlar (2026-12-12)

- `org-otp` v8: gönderim geçici hatada (5xx, ağ) iki kez daha denenir; 429 yeniden denenmez. Yanıt yine her durumda aynı;
  hata kaydına adres yazılmaz.
- `org-notify`, `org-bulletin`: yanıt adresi `ORG_SMTP_REPLYTO` (varsayılan info@conventity.com).
- `supabase/templates/kod.html`: hafif kod postası, kod konu satırında.
- conventity.org `/uye/` ve yönetim uygulamasında “Kodu yeniden gönder” (60 sn) zaten vardı; Supabase aynı adrese 60 saniyeden sık kod göndermez, süre buna göre.
