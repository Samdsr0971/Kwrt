# NordVPN کامل + Outline طبق سورس ولید + ردیف URnetwork

- `narcic-nord`: بک‌اند روی مودم. Nord با Access Token خودش
  (اعتبارنامه NordLynx/OpenVPN فقط روی روتر)، کشورها/سرورها از API
  عمومی Nord، پینگ واقعی، انتخاب سرور و ساخت کانفیگ NordLynx یا
  OpenVPN UDP/TCP، Kill Switch، DNS سفارشی، اتصال خودکار.
- Outline طبق NarcicGateway ولید
  (`domain/outline/OutlineParser.kt`، `OutlineModels.kt`،
  `OutlineSyncClient.kt`، `ui/outline/OutlineManagementPanel.kt`):
  کلید شخصی ss:// و ssconf:// پویا + منابع داخلی Shadowmere و
  لیست‌های عمومی GitHub، همگام‌سازی، لیست سرور، پینگ، انتخاب.
  Outline حساب کاربری ندارد؛ کلید همان دسترسی است.
- `nord-outline-v212.js` + `outline-sources-v213.js`: صفحه‌های پنل
  و ردیف ماندگار URnetwork در Engines.
- روی مودم زنده اعمال و تست شد؛ Release بعد از تأیید رضا.
