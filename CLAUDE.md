# CLAUDE.md — Conventity (.com · conventusmvp)

**Çalışma dili: Türkçe.** Bu depo `conventity.com` içindir. 3 Aralık 2026'da sıfırdan kuruldu;
eski sürüm `arsiv/com-eski-2026-12-03` dalındadır (yalnız okunur, `main` ile birleştirilmez).

## İzolasyon
- `lupoco/conventityme` (conventity.org) buradan yalnız okunur; oraya yazılmaz.
- Arka uç: Supabase `conventity-fra` (Frankfurt). Eski İrlanda projelerine SQL yok.

## Tasarım
conventity.org ile aynı aile: `assets/css/cv-base.css` (.org `bulten.css` kopyası), DM Sans,
token'lar (`--nblue`, `--clay`, `--mint`, `--lav`, `--band`). Bileşene sabit renk yazılmaz;
yalnız platform aksanları `yonetim.css` sonunda. Koyu ve açık tema birlikte, 390 px'te yatay kaydırma yok.

## Stack
- Vanilla HTML/CSS/JS; derleme yok; dış sunucudan betik/stil/yazı tipi yüklenmez
  (Supabase istemcisi `assets/vendor/supabase/`).
- Satır içi betik ve stil yok (sayfa CSP'si `script-src 'self'; style-src 'self'`).
- Ortam tek kaynak: `assets/js/cv-config.js`. `sb_secret_…` depoya hiç girmez.
- Veriden gelen her metin `esc()` ile yazılır. Çalışan JS'te sabit metin yok (i18n dosyası).
- `localStorage` her zaman try/catch. Yollar kökten mutlak.
- Sürüm: `?v=` değerleri ve `yonetim/sw.js` içindeki önbellek adı birlikte artırılır.

## Yetki
Tek kaynak `conventity_roles`. `conventity_is_admin(scope)` yalnız etkin ve süresi dolmamış,
hesaba bağlı rolü sayar. Panel yetkiyi istemcide değil veritabanında denetletir.
Platform yöneticisi etkinlik kayıtlarının kişisel verisini görmez (yalnız sayılar);
kayıtları o etkinliğin yöneticisi görür.

## Yönetim paneli (`/yonetim/`)
E-posta + 6 haneli kod, kod haftada bir yeniden sorulur. Bölümler: Genel bakış, Conventus,
Üyeler, Platformlar, Roller, Denetim. Yeni platform bölümü eklerken: `NAV` + `PLATS` + i18n
anahtarları (`nav_X`, `eb_X`, `h_X`, `p_X`).

## SQL kuralları
İdempotent; `text + CHECK`; her yönetici fonksiyonu içeride `conventity_is_admin()` denetler ve
`anon`'dan `EXECUTE` alınır. Her değişiklik `sql/` altında tarihli dosya olarak kalır.

## Yasaklar
Tasnif şeridi yok; "SACEUR" ve toplantıya özgü etiket yok; NATO mührü/logosu yok;
`conventity_evidence` ve `conventity_audit` için düzenle/sil arayüzü yok.
