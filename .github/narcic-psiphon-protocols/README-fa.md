# Psiphon + AnyTLS/XHTTP/AmneziaWG — طبق سورس ولید، بدون Release

مبنا فقط سورس NarcicGateway ولید است:
`PsiphonServerList.kt`، `AetherCommands.kt` (readyNeedsWord / PSIPHON_READY /
withShippedList)، `AetherProfile.psiphonBundledList=true` و
`tools/fetch-psiphon-servers.sh`. از وب/حدس چیزی گرفته نشده.

## Psiphon چه درست شد (در narcic-ctl.patched + helper)
- لیست امضاشده `psiphon_servers.dat` در بیلد GitHub از همان URL سورس ولید
  گرفته و قبل از شیپ verify می‌شود (digest کلید + RSA-SHA256 + حداقل ۵۰ ورودی).
- روی مودم `narcic-psiphon-list` (پورت دقیق PsiphonServerList) دوباره verify و
  unpack می‌کند؛ لیست خراب/بیگانه هرگز به هسته نمی‌رسد و ورودی سالم قبلی می‌ماند
  (temp+rename، stamp=size:mtime).
- `--psiphon-server-entries <entries>` فقط وقتی لیست سالم هست؛ نبودنش یعنی حذف
  فلگ و fetch خود Psiphon (مثل withShippedList با null). کپی حفظ‌شده
  `/etc/narcic/psiphon/psiphon_servers.dat` بر نسخه شیپ‌شده
  `/usr/share/narcic/psiphon_servers.dat` مقدم است (filesDir قبل از assets) و
  `/etc/narcic/psiphon/` به preserve آپدیت آنلاین اضافه شد.
  خاموش‌کردن: `uci set narcic.main.aether_psiphon_bundled=0` (پیش‌فرض روشن، مثل ولید).
- Connected در chain/only فقط با دیدن `psiphon is ready` در لاگ هسته **و** جواب
  واقعی SOCKS (trace)؛ greeting به‌تنهایی هیچ‌چیز را ثابت نمی‌کند.
- سقف ثابت ۱۸۰ ثانیه برای Psiphon حذف شد: تا وقتی هسته زنده است صبر می‌کند،
  elapsed صادقانه لاگ/پیشرفت می‌شود؛ قطع دستی هسته را می‌کشد و انتظار تمام می‌شود.
  Tor تنها بودجه ۲۴۰ ثانیه خودش را نگه داشت.

## AnyTLS / XHTTP+REALITY / AmneziaWG
نتیجه تست کانفیگ روی هسته‌های دقیق مودم در لاگ همین run است
(XRAY_ANYTLS_SUPPORTED / SINGBOX_ANYTLS_SUPPORTED /
XRAY_XHTTP_REALITY_SUPPORTED / SINGBOX_AMNEZIAWG_*).
- AnyTLS: patterniha Xray 26.12.27 ندارد (`unknown config id: anytls` در تست run)،
  ولی sing-box 1.13.21 روی مودم دارد (config-check سبز). پس در ctl با outbound
  sing-box اجرا می‌شود (protocol=anytls، password=userid، SNI/ALPN/uTLS از همان
  فیلدهای Xray)، با اسم پروسه جدا `sing-box-anytls` تا killall مسیریابی LAN
  آن را نکشد؛ استخراج اشتراک و redact هم anytls:// را می‌شناسند. پارسر لینک در
  داشبورد هنوز کار جداگانه است؛ دستی/UCI کار می‌کند. باینری جدا لازم نیست.
- XHTTP+REALITY: از قبل در ctl قابل ساخت بود (network=xhttp, security=reality) و
  با هسته patterniha 26.12.27 تست شد؛ باینری جدا لازم نیست.
- AmneziaWG: اگر sing-box/xray پارامترهای junk را ندارند، باینری جدا
  `amneziawg-go` + `awg` (arm64، فقط بیلد GitHub) در artifact است؛ فقط نصب
  می‌شود، خودکار اجرا/مسیریابی نمی‌شود تا موتورش با تأیید رضا ساخته شود.

## اعمال روی مودم (حفظ تنظیمات/Discord/route2)
Artifact را در `/tmp/narcic-psiphon-pkg/` روی مودم بگذار و:
`sh apply-on-modem.sh /tmp/narcic-psiphon-pkg`
- بکاپ ctl + هش تنظیمات قبل/بعد (UCI دست نمی‌خورد)، موتور در حال اجرا قطع نمی‌شود،
  Discord (marked UDP) و route2 (1824) دست نمی‌خورند و بودنشان گزارش می‌شود.
- بعد با گفتن رضا: Psiphon only و بعد Psiphon chain تست واقعی (خروج/YouTube).
- Rollback در خروجی اسکریپت چاپ می‌شود.
- ادغام در سورس شاخه 25.12 (devices/.../narcic-ctl + مرحله fetch در
  narcic-fast.yml + شیپ helper/dat در overlay) و Release فقط بعد از تأیید رضا؛
  چون push به diy/** خودکار Release می‌سازد، الان عمداً push نشده.
