# URnetwork روی Narcic R2S

طبق سورس NarcicGateway ولید: موتور مستقل `BuiltInEngineKind.Urnetwork`
(«30 GB Daily Free»)، حساب فوری بدون ایمیل/رمز بعد از قبول قوانین،
Best/Auto + کشورها از `api.bringyour.com/network/provider-locations`،
blocker تبلیغات/ردیاب، SOCKS5 روی `127.0.0.1:10930`، Connected فقط بعد
از join شدن provider و عبور ترافیک واقعی.

هسته: wrapper ‏MLM VPN (`third_party/urnetwork-core`، GPLv3) روی SDK
‏urnetwork (MPL-2.0) با همان commitهای پین‌شدهٔ
`NarcicGateway/.github/workflows/android-natives.yml` (job ‏urnetwork).
بیلد linux/arm64 استاتیک فقط روی GitHub Actions:
`.github/workflows/urnetwork-build.yml` (run ‏52729235468 سبز،
sha256 ‏04472b52a6804bb17332398c60daf869880cc50a49aa65a0a210fabb6d34e3e8).

روی مودم زنده (v1.0.111 + dashboard-v211) اعمال و تست شد:
حساب روی روتر ساخته شد، موجودی 30 GiB، Best/US و Germany/Frankfurt
با blocker وصل شدند، یوتیوب 204، قطع دستی و برگشت Windscribe زنجیره‌ای.
توکن/seed فقط روی روتر (`/etc/narcic/profiles/urnetwork/account/`، 600).

## ادغام در ایمیج (بعد از تأیید رضا، قبل از Release بعدی)
1. در `narcic-fast.yml` یک step مثل Lantern اضافه شود که هسته را با
   همان منابع پین‌شده بسازد و در `overlay/opt/narcic/urnetwork/urnetwork`
   بگذارد (یا artifact ‏urnetwork-linux-arm64 را بگیرد).
2. بعد از `patch_all.py`: ‏`python3 .github/urnetwork/apply-patch.py overlay`
3. چک‌ها: `sh -n` روی ctl/engines، `node --check dashboard-v211.js`،
   grep ‏`shield-connect-urnetwork` و `nrc-urnetwork-v211`.
4. نسخه بالا برود و Release فقط بعد از تأیید رضا روی سخت‌افزار.
