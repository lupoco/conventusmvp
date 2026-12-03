# conventusmvp — conventity.com

Temiz kurulum (3 Aralık 2026). Eski sürümün tamamı `arsiv/com-eski-2026-12-03` dalında durur;
gerektiğinde oradan parça alınır, toptan geri getirilmez.

| Yol | Ne |
|---|---|
| `/` | "Yakında" ekranı (`under-construction.html`) |
| `/yonetim/` | Yönetim paneli (telefona kurulabilir) |
| `/legal/` | Yasal metinler |
| `/assets/` | conventity.org tasarımı (`cv-base.css`, yazı tipleri), ortam (`js/cv-config.js`) |

Arka uç: Supabase `conventity-fra` (Frankfurt). Adres ve herkese açık anahtar yalnız
`/assets/js/cv-config.js` içinde. Veritabanı değişiklikleri `sql/` altında tarihli dosyalardır.

Yerelde: `python3 -m http.server 8000` → http://localhost:8000/yonetim/
