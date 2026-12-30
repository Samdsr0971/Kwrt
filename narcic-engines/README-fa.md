# موتورهای Geph / Outline / Proton / NordVPN برای Narcic روی NanoPi R2S

مبنا: سورس ولید **NarcicGateway** (نه وب/حدس). هرجا سورس پوشش نمی‌دهد صریح گفته شده.
بیلد فقط روی GitHub Actions (workflow جدا `narcic-engines.yml`)؛ Release داده نمی‌شود.

## Geph — باینری لازم دارد
- در سورس ولید: `GephConfig.kt` (ساخت کانفیگ دقیق `geph5-client`)، `GephDriver.kt`
  (اجرای `geph5-client --config`، انتظار session از control، تست واقعی از SOCKS)،
  `LocalPorts.kt`: ‏SOCKS ‏`127.0.0.1:10940`، control ‏`127.0.0.1:10941`.
- باینری: از سورس رسمی `geph-official/geph5` (پین‌شده) برای `aarch64-unknown-linux-musl`
  استاتیک ساخته می‌شود تا روی OpenWrt/Kwrt (musl) اجرا شود؛ artifact: `geph5-client` +
  قالب کانفیگ + اسکریپت نصب + init.
- کانفیگ قالب دقیقاً شکل `GephConfig.build` است (broker priority_race، broker_keys،
  `exit_constraint: auto` یا `{"country":"DE"}` یا `{"country_city":["DE","Frankfurt"]}`).
- credential فقط از پنل روی خود مودم: `{"secret":"..."}` (کد عددی Geph، در سورس ولید
  ۱۶ تا ۴۰ رقم نرمال می‌شود) یا `{"legacy_username_password":{...}}`. در سورس/artifact
  هیچ حسابی نیست. ساخت حساب رایگان با PoW در سورس ولید هست (`registerFree`) ولی در این
  بسته پورت نشده؛ کاربر secret را در پنل وارد می‌کند.
- اتصال به زنجیره: outbound ‏SOCKS در sing-box/Xray به `127.0.0.1:10940`.

## Outline — باینری جدا لازم ندارد
- در سورس ولید: `OutlineRuntime.buildXrayConfigJson` = ‏`ConfigParser.parse(ss://)` +
  ‏`XrayJsonBuilder` (outbound ‏shadowsocks)؛ حامل WARP اختیاری با chain/dialerProxy.
  ‏`SingBoxConvert` همان را به فرم sing-box می‌دهد.
- پس روی مودم با Xray/sing-box موجود اجرا می‌شود. اسکریپت `outline/ss2singbox.sh`
  کلید `ss://` را به outbound ‏sing-box یا Xray (`xray` به‌عنوان آرگومان سوم) تبدیل می‌کند؛
  رمزهای مجاز همان فهرست سورس ولید است و `plugin=` مثل `OutlineParser` رد می‌شود.
- کلید دینامیک `ssconf://`: در سورس ولید بدنه‌اش fetch و parse می‌شود
  (`OutlineParser.parseSsconfBody`)؛ پنل باید اول آن را به `ss://` تبدیل کند،
  sing-box/Xray مستقیم ssconf نمی‌خوانند.

## Proton — WireGuard ‏.conf کاربر (طبق سورس ولید)
- در سورس ولید: `ProtonBuiltInServers.parseWireGuardConf` فایل `.conf` دانلودشده از
  داشبورد Proton را می‌خواند (لینک ورود در سورس:
  `https://account.protonvpn.com/downloads#wireguard-configuration`) و
  `ProtonRuntime.buildWireGuardXrayJson` outbound ‏WireGuard در Xray می‌سازد
  (MTU ‏1280، keepAlive ‏25، DNS ‏10.2.0.1، آدرس 10.2.0.2/32).
- اسکریپت `wireguard/wg2singbox.sh` همان `.conf` را به endpoint ‏sing-box یا outbound
  ‏Xray تبدیل می‌کند. کلید خصوصی فقط در فایل روی مودم (chmod 600) می‌ماند.
- حالت Stealth (TLS 443) در سورس ولید relay جدا دارد (`ProtonStealthRelay`، JVM) و در
  این بسته روی روتر پورت نشده؛ حالت مستقیم UDP/WireGuard آماده است. OpenVPN مسیر
  Proton در سورس ولید نیست.

## NordVPN — در سورس ولید نیست
- در NarcicGateway هیچ Nordی وجود ندارد؛ پس از خودمان حساب/لاگین ساخته نشده.
- فقط کانفیگ دستی کاربر در پنل: اگر فایل WireGuard ‏`.conf` از حساب Nord گرفت، با همان
  `wg2singbox.sh` (sing-box/Xray) اجرا می‌شود. اگر فقط OpenVPN ‏`.ovpn` + service
  credentials بود، روی مودم پکیج `openvpn-openssl` از فید OpenWrt لازم است
  (workflow وجودش در فید 25.12 ‏aarch64 را چک می‌کند) و کانفیگ/رمز فقط روی مودم می‌ماند.
- NordLynx داخل اپ Nord است و باینری/سورس روتری ندارد؛ ادعای اجرایش نمی‌شود.

## نصب روی مودم بدون دست خوردن تنظیمات قبلی
1. artifactها را از run ‏workflow بگیر و روی مودم باز کن.
2. Geph: ‏`sh install-geph.sh` — باینری در `/opt/narcic/geph/` (بکاپ نسخه قبلی نگه
   داشته می‌شود)، کانفیگ فقط اگر نباشد ساخته می‌شود و هرگز روی کانفیگ موجود (secret
   کاربر) نوشته نمی‌شود، init نصب ولی enable/start نمی‌شود.
3. Outline/Proton/Nord: اسکریپت‌ها فقط خروجی JSON می‌دهند و هیچ فایلی روی مودم
   نمی‌نویسند؛ پنل خروجی را در کانفیگ sing-box/Xray خودش merge می‌کند و قبل از اعمال
   `sing-box check` / تست واقعی خروج (IP/کشور) می‌گیرد.
4. هیچ‌کدام تنظیمات قبلی (موتور فعال، اشتراک، شبکه، پسوردها) را تغییر نمی‌دهند؛
   فعال‌سازی هر موتور فقط با انتخاب کاربر در پنل است.
