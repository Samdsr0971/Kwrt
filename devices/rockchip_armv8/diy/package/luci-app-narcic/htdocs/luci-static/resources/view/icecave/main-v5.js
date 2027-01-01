'use strict';
'require view';
'require fs';

/* IceCave (غار سرد) by Samdsr0971 — big chic panel, Nord-style layout,
   normal light/blue colours. All Aether-menu dropdowns, prominent
   Tor/Psiphon ticks, one "گرفتن همه کلیدها" button, real endpoint
   scanner, profiles (add/select/edit/delete, no duplicates). */

var COUNTRIES = [['auto','خودکار (غیر ایران)'],['GB','انگلستان GB — NAT64'],['NL','هلند NL — NAT64'],['FI','فنلاند FI — NAT64'],['US','آمریکا US — NAT64'],['DE','آلمان DE — تلاش'],['FR','فرانسه FR — تلاش'],['SE','سوئد SE — تلاش'],['CH','سوئیس CH — تلاش'],['AT','اتریش AT — تلاش'],['BE','بلژیک BE — تلاش'],['DK','دانمارک DK — تلاش'],['NO','نروژ NO — تلاش'],['IE','ایرلند IE — تلاش'],['ES','اسپانیا ES — تلاش'],['IT','ایتالیا IT — تلاش'],['PL','لهستان PL — تلاش'],['CZ','چک CZ — تلاش'],['RO','رومانی RO — تلاش'],['BG','بلغارستان BG — تلاش'],['GR','یونان GR — تلاش'],['PT','پرتغال PT — تلاش'],['HU','مجارستان HU — تلاش'],['SK','اسلواکی SK — تلاش'],['HR','کرواسی HR — تلاش'],['SI','اسلوونی SI — تلاش'],['EE','استونی EE — تلاش'],['LV','لتونی LV — تلاش'],['LT','لیتوانی LT — تلاش'],['IS','ایسلند IS — تلاش'],['LU','لوکزامبورگ LU — تلاش'],['MT','مالت MT — تلاش'],['CY','قبرس CY — تلاش'],['TR','ترکیه TR — تلاش'],['AE','امارات AE — تلاش'],['IL','اسرائیل IL — تلاش'],['GE','گرجستان GE — تلاش'],['AM','ارمنستان AM — تلاش'],['AZ','آذربایجان AZ — تلاش'],['KZ','قزاقستان KZ — تلاش'],['SG','سنگاپور SG — تلاش'],['JP','ژاپن JP — تلاش'],['HK','هنگ‌کنگ HK — تلاش'],['KR','کره جنوبی KR — تلاش'],['TW','تایوان TW — تلاش'],['IN','هند IN — تلاش'],['AU','استرالیا AU — تلاش'],['NZ','نیوزیلند NZ — تلاش'],['CA','کانادا CA — تلاش'],['BR','برزیل BR — تلاش'],['MX','مکزیک MX — تلاش'],['AR','آرژانتین AR — تلاش'],['CL','شیلی CL — تلاش'],['ZA','آفریقای جنوبی ZA — تلاش']];
var REGIONS = [['auto','خودکار Auto'],['AT','اتریش AT'],['AU','استرالیا AU'],['BE','بلژیک BE'],['BG','بلغارستان BG'],['CA','کانادا CA'],['CH','سوئیس CH'],['CZ','چک CZ'],['DE','آلمان DE'],['DK','دانمارک DK'],['EE','استونی EE'],['ES','اسپانیا ES'],['FI','فنلاند FI'],['FR','فرانسه FR'],['GB','انگلستان GB'],['HR','کرواسی HR'],['HU','مجارستان HU'],['IE','ایرلند IE'],['IN','هند IN'],['IT','ایتالیا IT'],['JP','ژاپن JP'],['KR','کره جنوبی KR'],['LV','لتونی LV'],['MX','مکزیک MX'],['NL','هلند NL'],['NO','نروژ NO'],['PL','لهستان PL'],['PT','پرتغال PT'],['RO','رومانی RO'],['RS','صربستان RS'],['SE','سوئد SE'],['SG','سنگاپور SG'],['SK','اسلواکی SK'],['UA','اوکراین UA'],['US','آمریکا US']];
var KEY_MODES = [['wireguard','WireGuard'],['warp-in-warp','WARP-in-WARP'],['masque','MASQUE'],['masque-in-masque','MASQUE-in-MASQUE'],['wg-over-masque','WG over MASQUE']];

function esc(x){return String(x==null?'':x).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function opts(list){return list.map(function(o){return '<option value="'+esc(o[0])+'">'+esc(o[1])+'</option>';}).join('');}

var CSS = '<style>'
+'.icecaveapp{position:relative;background:#f4f7fb;color:#16233a;border-radius:20px;width:100%;box-sizing:border-box;overflow:hidden;border:1px solid #dbe5f3;font-size:16px;box-shadow:0 18px 44px rgba(30,64,175,.10)}'
+'.icecaveapp *{box-sizing:border-box}'
+'.k-top{display:flex;align-items:center;gap:16px;padding:20px 28px;background:linear-gradient(120deg,#ffffff,#eaf1fe);border-bottom:1px solid #dbe5f3;flex-wrap:wrap}'
+'.k-logo{font-size:30px;font-weight:900;color:#16233a}.k-logo span{color:#4687ff}'
+'.k-status{font-size:14px;color:#5b6b85}.k-status b{color:#00a86b}'
+'.k-sel{font-size:14px;color:#33465f;margin-inline-start:auto;background:#fff;border:1px solid #dbe5f3;border-radius:999px;padding:7px 14px}'
+'.k-grid{display:grid;grid-template-columns:360px 1fr;min-height:760px}'
+'.k-side{background:#ffffff;border-inline-end:1px solid #dbe5f3;padding:22px 18px;display:flex;flex-direction:column;gap:14px}'
+'.k-side h4{margin:4px 4px 0;font-size:16px}'
+'.k-main{padding:28px 34px;background:radial-gradient(900px 460px at 50% -90px,#dbeafe 0,#f4f7fb 62%)}'
+'.k-hero{text-align:center;padding:14px 10px 4px}'
+'.k-shield{width:140px;height:140px;margin:0 auto 14px;border-radius:50%;background:#fff;border:3px solid #4687ff;display:flex;align-items:center;justify-content:center;font-size:62px;color:#4687ff;box-shadow:0 14px 34px rgba(70,135,255,.22)}'
+'.k-shield.on{border-color:#00b67a;color:#00b67a}'
+'.k-hero h3{margin:0;font-size:30px}'
+'.k-note{color:#5b6b85;font-size:13px;margin-top:3px;line-height:1.7}'
+'.k-actions{display:flex;gap:12px;justify-content:center;flex-wrap:wrap;margin:22px auto 6px;max-width:760px}'
+'.k-bigbtn{flex:1;min-width:180px;padding:18px 20px;border:0;border-radius:999px;background:#4687ff;color:#fff;font-size:20px;font-weight:800;cursor:pointer;box-shadow:0 10px 24px rgba(70,135,255,.30)}'
+'.k-bigbtn:hover{background:#5b96ff}.k-bigbtn.danger{background:#e5484d;box-shadow:0 10px 24px rgba(229,72,77,.25)}'
+'.k-bigbtn.green{background:#00a86b;box-shadow:0 10px 24px rgba(0,168,107,.28)}'
+'.k-bigbtn:disabled{opacity:.55;cursor:wait}'
+'.k-card{background:#fff;border:1px solid #dbe5f3;border-radius:16px;padding:22px;margin-top:20px;box-shadow:0 8px 24px rgba(30,64,175,.06)}'
+'.k-card h4{margin:0 0 8px;font-size:17px}'
+'.k-input{width:100%;padding:11px 13px;border-radius:11px;border:1px solid #c9d8ee;background:#fbfdff;color:#16233a;font-size:15px;margin-top:6px}'
+'.k-input:focus{border-color:#4687ff;outline:none;box-shadow:0 0 0 4px rgba(70,135,255,.16)}'
+'.k-row2{display:grid;grid-template-columns:1fr 1fr;gap:14px}'
+'.k-row3{display:grid;grid-template-columns:1fr 1fr 1fr;gap:14px}'
+'.k-lab{display:block;font-size:14px;font-weight:700;color:#33465f;margin-top:12px}'
+'.k-setrow{display:flex;align-items:center;gap:12px;padding:13px 2px;border-bottom:1px solid #e6eef8}'
+'.k-setrow:last-child{border-bottom:0}'
+'.k-switch{position:relative;width:54px;height:31px;flex:none}'
+'.k-switch input{opacity:0;width:100%;height:100%;position:absolute;margin:0;cursor:pointer;z-index:2}'
+'.k-switch i{position:absolute;inset:0;background:#c9d8ee;border-radius:999px;transition:.2s}'
+'.k-switch i:before{content:"";position:absolute;width:25px;height:25px;border-radius:50%;background:#fff;top:3px;inset-inline-start:3px;transition:.2s;box-shadow:0 2px 6px rgba(0,0,0,.18)}'
+'.k-switch input:checked+i{background:#4687ff}'
+'.k-switch input:checked+i:before{transform:translateX(-23px)}'
+'.k-carrier{border:2px solid #4687ff;background:linear-gradient(150deg,#ffffff,#eaf1fe)}'
+'.k-carrier h4{font-size:19px}'
+'.k-btn{background:#eaf1fe;color:#1d4ed8;border:1px solid #c9d8ee;border-radius:999px;padding:9px 17px;cursor:pointer;font-size:14px;font-weight:700}'
+'.k-btn.primary{background:#4687ff;color:#fff;border-color:#4687ff}'
+'.k-btn.danger{background:#fff1f2;color:#be123c;border-color:#fecdd3}'
+'.k-btn:hover{filter:brightness(1.05)}'
+'.k-chip{background:#eaf1fe;color:#1d4ed8;border-radius:999px;padding:2px 10px;font-size:12px;white-space:nowrap;font-weight:700}'
+'.k-chip.ok{background:#dcfce7;color:#15803d}.k-chip.bad{background:#ffe4e6;color:#be123c}'
+'.k-prof{display:flex;align-items:center;gap:9px;padding:11px 12px;border:1px solid #dbe5f3;border-radius:13px;margin-top:9px;background:#fbfdff}'
+'.k-prof.on{border-color:#4687ff;background:#eaf1fe}'
+'.k-prof .grow{flex:1;min-width:0}.k-prof b{font-size:15px}'
+'.k-keyrow{display:flex;align-items:center;gap:9px;padding:9px 4px;border-bottom:1px solid #e6eef8;font-size:14px}'
+'.k-keyrow:last-child{border-bottom:0}'
+'.k-table{width:100%;border-collapse:collapse;font-size:14px;margin-top:12px}'
+'.k-table th,.k-table td{padding:9px 10px;border-bottom:1px solid #e6eef8;text-align:start}'
+'.k-table tr.ok td{background:#f0fdf4}'
+'.k-msg{color:#33465f;font-size:14px;padding:13px 24px;min-height:22px;text-align:center;background:#fff;border-top:1px solid #dbe5f3;white-space:pre-wrap}'
+'.k-log{background:#0f1c30;color:#cfe3ff;border-radius:12px;padding:14px;font-size:12.5px;white-space:pre-wrap;max-height:240px;overflow:auto;direction:ltr;text-align:left}'
+'.k-backbar{display:flex;align-items:center;gap:12px;padding:12px 18px;background:#16233a;color:#fff}'
+'.k-back{background:#fff;color:#16233a;border:0;border-radius:999px;padding:10px 20px;font-size:16px;font-weight:800;cursor:pointer;text-decoration:none}'
+'.k-locgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:8px;max-height:300px;overflow:auto;margin-top:10px}'
+'.k-loc{display:flex;align-items:center;gap:9px;padding:9px 11px;border:1px solid #dbe5f3;border-radius:12px;background:#fbfdff;cursor:pointer;font-size:14px}'
+'.k-loc:has(input:checked){border-color:#4687ff;background:#eaf1fe;font-weight:800}'
+'.k-loc img{border-radius:6px;flex:none}'
+'@media(max-width:980px){.k-grid{grid-template-columns:1fr}.k-main{order:-1;padding:18px}.k-row2,.k-row3{grid-template-columns:1fr}.k-sel{margin-inline-start:0}}'
+'</style>';

function flagImg(cc){cc=String(cc||'').toUpperCase();if(!/^[A-Z]{2}$/.test(cc))return '<span style="font-size:20px">🌐</span>';return '<img alt="'+cc+'" width="36" height="27" loading="lazy" src="/luci-static/resources/narcic/flags/'+cc.toLowerCase()+'.png" onerror="this.outerHTML=\'<span>'+cc+'</span>\'">';}
function exitGrid(){return '<div class="k-locgrid" id="k-exit-grid">'+COUNTRIES.map(function(c){return '<label class="k-loc" data-text="'+esc(c[1]+' '+c[0])+'"><input type="radio" name="k-exit-loc" value="'+esc(c[0])+'">'+flagImg(c[0])+'<span>'+esc(c[1])+'</span></label>';}).join('')+'</div>';}
function sel(id,label,list){return '<label class="k-lab">'+label+'<select class="k-input" id="k-'+id+'">'+opts(list)+'</select></label>';}
function inp(id,label,ph,type){return '<label class="k-lab">'+label+'<input class="k-input" id="k-'+id+'" '+(type?'type="'+type+'" ':'')+'dir="ltr" placeholder="'+esc(ph||'')+'"></label>';}
function sw(id,label,note){return '<div class="k-setrow"><div style="flex:1"><b>'+label+'</b>'+(note?'<div class="k-note">'+note+'</div>':'')+'</div><label class="k-switch"><input type="checkbox" id="k-'+id+'"><i></i></label></div>';}

function html(){
 return CSS+'<div class="icecaveapp" dir="rtl">'
 +'<div class="k-backbar"><a class="k-back" href="/cgi-bin/luci/admin/services/narcic#/dashboard">→ برگشت به Narcic Gateway</a><span>منوی Narcic سمت راست همیشه هست؛ از آنجا هم می‌توانی برگردی.</span></div>'
 +'<div class="k-top"><div class="k-logo">IceCave <span>غار سرد</span></div>'
 +'<div class="k-status" id="k-status">…</div><div class="k-sel" id="k-selected"></div></div>'
 +'<div class="k-grid"><aside class="k-side">'
 +'<h4>پروفایل‌ها</h4><div class="k-note">تنظیمات را بچین، ذخیره کن، بعد با اسم دلخواه پروفایل بساز. پروفایل تکراری (اسم یا تنظیمات یکسان) ساخته نمی‌شود.</div>'
 +'<input class="k-input" id="k-prof-name" placeholder="نام پروفایل جدید…">'
 +'<button class="k-btn primary" id="k-prof-add" type="button" style="width:100%;padding:13px">＋ افزودن پروفایل</button>'
 +'<div id="k-profiles"></div>'
 +'<h4 style="margin-top:14px">کلید / هویت (Key / Identity)</h4>'
 +'<div id="k-keys"></div>'
 +'<button class="k-bigbtn green" id="k-keys-btn" type="button" style="width:100%;min-width:0;font-size:18px;flex:none;padding:15px 20px">🔑 گرفتن همه کلیدها</button>'
 +'<div class="k-note">برای هر پنج حالت کلید می‌گیرد: WireGuard، WARP-in-WARP، MASQUE، MASQUE-in-MASQUE و WG over MASQUE. کلید موجود نگه داشته می‌شود؛ رمزها هیچ‌جا نمایش داده نمی‌شوند.</div>'
 +'</aside><main class="k-main">'
 +'<div class="k-hero"><div class="k-shield" id="k-shield">🛡</div><h3 id="k-hero-title">IceCave — غار سرد</h3>'
 +'<div class="k-note" id="k-hero-sub">پروتکل را انتخاب کن، Endpoint را اسکن کن، ذخیره کن و وصل شو</div>'
 +'<div class="k-actions">'
 +'<button class="k-bigbtn" id="k-connect" type="button">⚡ اتصال</button>'
 +'<button class="k-bigbtn green" id="k-scan-btn" type="button">🔍 اسکن Endpoint</button>'
 +'<button class="k-bigbtn" id="k-save" type="button" style="background:#16233a;box-shadow:0 10px 24px rgba(22,35,58,.25)">💾 ذخیره</button>'
 +'</div><div class="k-actions" style="margin-top:10px">'
 +'<button class="k-btn danger" id="k-disconnect" type="button">قطع اتصال</button>'
 +'<button class="k-btn" id="k-probe" type="button">تست حمل‌ها (Probe)</button>'
 +'<button class="k-btn" id="k-refresh" type="button">به‌روزرسانی وضعیت</button>'
 +'</div></div>'

 /* Tor + Psiphon prominent ticks */
 +'<div class="k-card k-carrier"><h4>🧅 Tor</h4>'
 +sw('tor_tick','Tor — تیک بزن کشو باز شود','زنجیره‌ای، Reverse یا Tor خالی؛ نزن یعنی IceCave تنها')
 +'<div id="k-tor-box" style="display:none"><div class="k-row2">'
 +sel('tor_mode','حالت Tor',[['chain','زنجیره‌ای — IceCave ← Tor (خروج Tor)'],['reverse','Reverse — Tor دور IceCave'],['only','Tor خالی — بدون زنجیره (فقط Tor)']])
 +'<label class="k-lab">جستجوی لوکیشن Tor<input class="k-input" id="k-tor_region_search" placeholder="جستجو…"></label>'
 +sel('tor_region','لوکیشن Tor',REGIONS)
 +'</div><div class="k-note">Tor فرانتینگ CDN ندارد و فقط TCP رد می‌کند؛ UDP از Tor رد نمی‌شود و در Probe با صدای بلند خطا می‌دهد، بی‌صدا دور انداخته نمی‌شود.</div></div></div>'
 +'<div class="k-card k-carrier"><h4>🌀 Psiphon</h4>'
 +sw('psiphon_tick','Psiphon — تیک بزن کشو باز شود','زنجیره‌ای یا Psiphon خالی؛ نزن یعنی IceCave تنها')
 +'<div id="k-psiphon-box" style="display:none"><div class="k-row3">'
 +sel('psiphon_mode','حالت Psiphon',[['chain','زنجیره‌ای — IceCave ← Psiphon (خروج Psiphon)'],['only','Psiphon خالی — بدون زنجیره']])
 +sel('psiphon_conn','اتصال Psiphon',[['auto','Automatic — خودکار (منوی CDN باز)'],['cdn','CDN fronting — فرانتینگ CDN'],['direct','Direct — مستقیم خصوصی (بدون CDN)']])
 +'<label class="k-lab">جستجوی لوکیشن Psiphon<input class="k-input" id="k-psiphon_region_search" placeholder="جستجو…"></label>'
 +sel('psiphon_region','لوکیشن Psiphon',REGIONS)
 +'</div><div id="k-psiphon-cdn-box"><div class="k-row2">'
 +'<label class="k-lab">IPهای CDN فرانتینگ Psiphon<textarea class="k-input" id="k-psiphon_cdn_ips" rows="2" dir="ltr" placeholder="23.215.0.206, 23.215.0.203"></textarea></label>'
 +'<label class="k-lab">دامنه‌های SNI فرانتینگ Psiphon<textarea class="k-input" id="k-psiphon_cdn_sni" rows="2" dir="ltr" placeholder="a248.e.akamai.net, www.akamai.com"></textarea></label>'
 +'</div></div><div class="k-note">فرانتینگ CDN فقط برای Psiphon است؛ Direct مستقیم خصوصی است و CDN مخفی می‌شود.</div></div></div>'

 /* Protocol / transport */
 +'<div class="k-card"><h4>پروتکل و انتقال</h4><div class="k-row2">'
 +sel('mode','پروتکل',[['auto','Auto (MASQUE اول؛ gool خروج خارجی)'],['masque','MASQUE'],['wireguard','WireGuard'],['gool','gool (خروج خارجی)'],['warp-in-warp','WARP-in-WARP'],['masque-in-masque','MASQUE-in-MASQUE'],['wg-over-masque','WireGuard over MASQUE']])
 +sel('transport','انتقال (Transport)',[['h3','HTTP/3'],['h2','HTTP/2']])
 +'</div><div class="k-row2">'
 +inp('sni','MASQUE SNI','chatgpt.com')
 +sel('sni_mode','حالت SNI',[['free','Free — دستی'],['auto','Auto — خودکار']])
 +'</div>'
 +sw('fragment','Fragment (فقط HTTP/2)','ClientHello تکه‌تکه فرستاده می‌شود')
 +'<div class="k-row2">'
 +inp('fragment_size','اندازه Fragment','8-16','number')
 +inp('fragment_delay','تأخیر Fragment (ms)','2-10','number')
 +'</div><div class="k-row3">'
 +sel('ech','ECH',[['auto','Auto'],['off','Off'],['manual','Manual']])
 +inp('ech_domain','دامنه ECH','')
 +inp('ech_dns','DNS برای ECH','')
 +'</div>'
 +sw('ech_grease','ECH GREASE','')
 +'</div>'

 /* Scan / obfuscation */
 +'<div class="k-card"><h4>اسکن و مبهم‌سازی</h4><div class="k-row2">'
 +sel('scan','حالت اسکن',[['turbo','Turbo'],['balanced','Balanced'],['thorough','Thorough'],['verified','Verified'],['ironclad','Ironclad']])
 +sel('obfuscation','مبهم‌سازی (Obfuscation)',[['auto','Auto'],['off','Off'],['light','Light'],['firewall','Firewall'],['balanced','Balanced'],['gfw','GFW'],['aggressive','Aggressive']])
 +'</div><div class="k-row2">'
 +sel('opener','بازکننده (Opener)',[['auto','Auto'],['stun','STUN'],['quic-v2','QUIC v2'],['off','Off']])
 +sel('fingerprint','اثر انگشت TLS',[['chrome','Chrome'],['chrome-120','Chrome 120'],['firefox','Firefox'],['semi-python','Semi-Python'],['go','Go'],['chrome-shuffle','Chrome shuffle extensions'],['chrome-120-shuffle','Chrome 120 shuffle extensions'],['firefox-shuffle','Firefox shuffle extensions'],['semi-python-shuffle','Semi-Python shuffle extensions'],['go-shuffle','Go shuffle extensions'],['safari','Safari'],['edge','Edge'],['random','Random']])
 +'</div><div class="k-note">پیش‌فرض: shuffle خاموش و SNI برابر chatgpt.com؛ shuffle فقط با انتخاب خودت روشن می‌شود.</div></div>'

 /* Endpoint / exit */
 +'<div class="k-card"><h4>Endpoint و کشور خروج</h4><div class="k-row3">'
 +inp('endpoint','Endpoint','خالی = اسکن خودکار')
 +inp('port','پورت','','number')
 +sel('ip_version','نسخه IP',[['v4','IPv4'],['v6','IPv6'],['both','IPv4 + IPv6']])
 +'</div><h4 style="margin-top:18px">کشور خروج</h4>'
 +'<div class="k-note">خودکار (غیر ایران) یا کشور دلخواه با پرچم؛ GB/NL/FI/US با NAT64، بقیه تلاش با exit-loc و ممکن است در دسترس نباشد. ترکیه در Aether نیست و فقط تلاش است.</div>'
 +'<input class="k-input" id="k-exit-search" placeholder="جستجوی کشور…">'
 +exitGrid()
 +'<div class="k-row2">'
 +sel('nat64','NAT64',[['off','Off'],['NL','NL'],['GB','GB'],['FI','FI'],['US','US']])
 +sel('handshake_via','Handshake via',[['direct','Direct'],['masque','MASQUE'],['warp','WARP'],['psiphon','Psiphon'],['tor','Tor']])
 +inp('handshake_country','Handshake through country (کد دوحرفی Psiphon)','DE')
 +'</div><div class="k-note">اگر کشور دوحرفی بدهی، اول Psiphon با همان کشور بالا می‌آید و Endpoint از داخلش تست می‌شود؛ اگر نشد با صدای بلند در لاگ می‌گوید و مستقیم ادامه می‌دهد.</div></div>'
 +'<div class="k-card"><h4>Exit Node و TLS پیشرفته</h4><div class="k-row2">'
 +'<label class="k-lab">exit-node finalMask raw JSON (اختیاری)<textarea class="k-input" id="k-exit_final_mask" rows="3" dir="ltr" placeholder="{&quot;tcp&quot;:[{&quot;type&quot;:&quot;fragment&quot;}]}"></textarea></label>'
 +sel('exit_dial_mode','exit-node dialMode',[['default','default'],['tcp','tcp'],['udp','udp'],['both','both']])
 +'</div><div class="k-row2">'
 +sel('curve_preferences','Curve preferences',[['default','default'],['x25519','x25519'],['x25519:p-256','x25519:p-256'],['p-256','p-256'],['p-384','p-384'],['p-521','p-521']])
 +sel('cipher_suites','Cipher suites (unsafe fp)',[['default','default'],['3des','3DES'],['aes128-gcm','AES128-GCM'],['aes256-gcm','AES256-GCM'],['chacha20','CHACHA20']])
 +'</div>'
 +inp('core_command_line','Core command line (آرگومان اضافه هسته)','--tls-groups X25519MLKEM768:X25519:P-256:P-384')
 +'<div class="k-note">اعمال واقعی: finalMask داخل streamSettings خروجی Xray می‌رود، dialMode تست TCP/UDP را تعیین می‌کند، Curve/Cipher روی TLS خود IceCave اعمال می‌شود و Core command line به هسته‌ها (usque/Xray/Psiphon/Tor) اضافه می‌شود. محدودیت صادقانه: داخل خود MASQUE (هسته usque) پرچمی برای Curve/Cipher/finalMask نیست و در لاگ هم نوشته می‌شود.</div></div>'

 /* Scanner */
 +'<div class="k-card"><h4>🔍 اسکنر Endpoint واقعی</h4>'
 +'<div class="k-note">MASQUE با پروب QUIC روی پورت‌های 443/500/1701/4500/4443/8443/8095 و WireGuard با هندشیک واقعی WireGuard تست می‌شود؛ نتیجه زنده همین‌جا می‌آید و بهترین را می‌توانی اعمال کنی تا در تنظیمات ذخیره شود و موتور از همان استفاده کند.</div>'
 +'<div class="k-row2">'
 +sel('scan_proto','پروب اسکن',[['auto','خودکار (طبق پروتکل)'],['masque','MASQUE / QUIC'],['wg','WireGuard handshake']])
 +'<div><label class="k-lab">&nbsp;</label><button class="k-btn primary" id="k-scan2" type="button" style="width:100%;padding:13px">شروع اسکن</button></div>'
 +'</div><div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:12px">'
 +'<button class="k-btn" id="k-scan-pause" type="button">⏸ Pause</button>'
 +'<button class="k-btn" id="k-scan-copy" type="button">📋 Copy</button>'
 +'<button class="k-btn danger" id="k-scan-clear" type="button">🗑 Clear</button>'
 +'</div><div class="k-log" id="k-scan-log" style="margin-top:12px;max-height:220px">—</div>'
 +'<div id="k-scan-box"></div></div>'

 /* DNS / routing / advanced */
 +'<div class="k-card"><h4>Other settings — تنظیمات دیگر</h4>'
 +sw('other_settings','Other settings','نمایش تنظیمات پیشرفته DNS، مسیریابی و Kill Switch')
 +'<div id="k-other-box" style="display:none">'
 +'<h4>DNS، مسیریابی و پیشرفته</h4><div class="k-row3">'
 +inp('dns','DNS','1.1.1.1')
 +sel('routing','مسیریابی (Routing)',[['global','سراسری — همه از تونل'],['lan-bypass','LAN مستقیم، بقیه از تونل'],['split','Split — تقسیم‌شده'],['direct','مستقیم']])
 +inp('wg_keepalive','WG Keepalive (ثانیه)','25','number')
 +'</div><div class="k-row2">'
 +inp('zerotrust_jwt','ZeroTrust JWT (فقط روی مودم)','','password')
 +inp('carrier_profile','Carrier Profile','default')
 +'</div>'
 +sw('lan_bypass','عبور مستقیم شبکهٔ محلی (LAN bypass)','')
 +sw('kill_switch','Kill Switch','اگر تونل قطع شد اینترنت LAN بسته بماند')
 +'<div class="k-note">وضعیت Kill Switch: <span class="k-chip" id="k-ks-status">…</span></div>'
 +sw('auto_connect','اتصال خودکار','اتصال IceCave هنگام روشن شدن مودم')
 +sw('data_check','Data check','بررسی رد شدن داده بعد از اتصال')
 +'<div class="k-row3">'
 +inp('validate_secs','Validate (ثانیه)','10','number')
 +inp('startup_secs','Startup (ثانیه)','30','number')
 +inp('reconnect_secs','Reconnect (ثانیه)','5','number')
 +'</div><div class="k-row2">'
 +inp('socks_listen','SOCKS5 Listen','0.0.0.0:1819')
 +inp('probe_addr','Probe Address','1.1.1.1:53')
 +'</div>'
 +'<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:18px">'
 +'<button class="k-btn primary" id="k-save2" type="button" style="padding:13px 26px;font-size:16px">💾 ذخیره تنظیمات</button>'
 +'<button class="k-btn" id="k-connect2" type="button" style="padding:13px 26px;font-size:16px">⚡ ذخیره و اتصال</button>'
 +'</div></div></div>'
 +'<div class="k-card"><h4>خروجی</h4><div class="k-log" id="k-log">—</div></div>'
 +'</main></div><div class="k-msg" id="k-msg"></div></div>';
}

return view.extend({
	render: function() {
		var root = E('div', {});
		root.innerHTML = html();
		var cfg = {}, profiles = [], selectedProfile = '', editingId = '', scanRows = [], scanPaused = false, scanLogBuffer = [];
		function el(id){ return root.querySelector('#'+id); }
		function msg(t){ el('k-msg').textContent = t || ''; }
		function log(t){ el('k-log').textContent = t || '—'; }
		function exec(args){
			return fs.exec('/usr/bin/icecave', args).then(function(r){
				var out = (r.stdout||'') + (r.stderr ? '\n'+r.stderr : '');
				if (r.code && r.code !== 0) throw new Error(out.trim() || ('exit '+r.code));
				return out;
			});
		}
		var SEL = ['mode','transport','sni_mode','ech','scan','obfuscation','opener','fingerprint','ip_version','nat64','handshake_via','routing','tor_mode','tor_region','psiphon_mode','psiphon_conn','psiphon_region','exit_dial_mode','curve_preferences','cipher_suites'];
		var INP = ['sni','ech_domain','ech_dns','endpoint','dns','zerotrust_jwt','carrier_profile','socks_listen','probe_addr','psiphon_cdn_ips','psiphon_cdn_sni','handshake_country','exit_final_mask','core_command_line'];
		var NUM = ['fragment_size','fragment_delay','port','wg_keepalive','validate_secs','startup_secs','reconnect_secs'];
		var CHK = ['fragment','ech_grease','tor_tick','psiphon_tick','lan_bypass','kill_switch','auto_connect','data_check','other_settings'];
		function fill(){
			SEL.forEach(function(k){ var e=el('k-'+k); if(e) e.value = cfg[k]==null ? (['exit_dial_mode','curve_preferences','cipher_suites'].indexOf(k)>=0?'default':e.value) : String(cfg[k]); });
			if (!cfg.obfuscation && cfg.noize) el('k-obfuscation').value = cfg.noize;
			INP.forEach(function(k){ var e=el('k-'+k); if(e) e.value = cfg[k]==null?'':String(cfg[k]); });
			NUM.forEach(function(k){ var e=el('k-'+k); if(e) e.value = cfg[k]==null?'':String(cfg[k]); });
			CHK.forEach(function(k){ var e=el('k-'+k); if(e) e.checked = !!cfg[k]; });
			root.querySelectorAll('input[name="k-exit-loc"]').forEach(function(r){ r.checked = r.value === (cfg.exit_loc||'auto'); });
			syncDrawers();
			el('k-selected').textContent = (cfg.profile_name ? 'پروفایل: '+cfg.profile_name+' · ' : '') + (cfg.endpoint || 'endpoint خودکار');
		}
		function collect(){
			SEL.forEach(function(k){ cfg[k] = el('k-'+k).value; });
			INP.forEach(function(k){ cfg[k] = el('k-'+k).value.trim(); });
			NUM.forEach(function(k){ var v=parseInt(el('k-'+k).value,10); cfg[k] = isNaN(v)?0:v; });
			CHK.forEach(function(k){ cfg[k] = el('k-'+k).checked; });
			cfg.exit_loc = (root.querySelector('input[name="k-exit-loc"]:checked')||{}).value || 'auto';
			cfg.noize = cfg.obfuscation;
			if (cfg.endpoint && !cfg.port) { var p=cfg.endpoint.split(':').pop(); cfg.port=parseInt(p,10)||0; }
			if (cfg.endpoint && cfg.port && cfg.endpoint.indexOf(':')<0) cfg.endpoint = cfg.endpoint+':'+cfg.port;
			return cfg;
		}
		function save(){
			collect();
			return fs.write('/etc/icecave.json', JSON.stringify(cfg)).then(function(){
				msg('تنظیمات IceCave ذخیره شد ✓'); fill();
			});
		}
		function loadCfg(){
			return fs.read('/etc/icecave.json').then(function(t){
				try { cfg = JSON.parse(t) || {}; } catch(e){ cfg = {}; }
				fill();
			}).catch(function(){ cfg = {}; fill(); });
		}
		function syncDrawers(){
			el('k-tor-box').style.display = el('k-tor_tick').checked ? '' : 'none';
			el('k-psiphon-box').style.display = el('k-psiphon_tick').checked ? '' : 'none';
			el('k-psiphon-cdn-box').style.display = el('k-psiphon_conn').value === 'direct' ? 'none' : '';
			el('k-other-box').style.display = el('k-other_settings').checked ? '' : 'none';
		}
		function renderKeys(keys){
			el('k-keys').innerHTML = KEY_MODES.map(function(m){
				var ok = keys && (keys[m[0]] || keys[m[0].replace(/-/g,'_')]);
				return '<div class="k-keyrow"><span style="flex:1">'+esc(m[1])+'</span>'
					+'<span class="k-chip '+(ok?'ok':'bad')+'">'+(ok?'کلید هست ✓':'کلید نیست')+'</span></div>';
			}).join('');
		}
		function refreshStatus(){
			return exec(['status']).then(function(out){
				var j={}; try{j=JSON.parse(out);}catch(e){}
				el('k-status').innerHTML = j.running ? '<b>متصل است</b> · IceCave در حال اجراست' : 'قطع است · IceCave اجرا نمی‌شود';
				el('k-shield').className = 'k-shield' + (j.running ? ' on' : '');
				el('k-hero-title').textContent = j.running ? 'متصل است' : 'IceCave — غار سرد';
				renderKeys(j.keys);
				var ks=j.kill_switch||{}; var kse=el('k-ks-status');
				kse.textContent=(ks.enabled?'روشن':'خاموش')+' · '+(ks.state||'');
				kse.className='k-chip '+(ks.active?'ok':(ks.enabled?'':'bad'));
				return j;
			}).catch(function(e){ el('k-status').textContent = 'وضعیت خوانده نشد: '+e.message; });
		}
		function renderProfiles(){
			el('k-profiles').innerHTML = profiles.map(function(p){
				var on = p.id === selectedProfile;
				return '<div class="k-prof'+(on?' on':'')+'"><div class="grow"><b>'+esc(p.name)+'</b>'
					+'<div class="k-note">'+esc((p.config&&p.config.mode)||'')+(p.config&&p.config.endpoint?' · '+esc(p.config.endpoint):'')+'</div></div>'
					+(on?'<span class="k-chip ok">انتخاب‌شده</span>':'<button class="k-btn primary" type="button" data-prof-sel="'+esc(p.id)+'">انتخاب</button>')
					+'<button class="k-btn" type="button" data-prof-edit="'+esc(p.id)+'">ویرایش</button>'
					+'<button class="k-btn danger" type="button" data-prof-del="'+esc(p.id)+'">حذف</button></div>';
			}).join('') || '<div class="k-note">هنوز پروفایلی نیست؛ تنظیمات را بچین و «افزودن پروفایل» را بزن.</div>';
			root.querySelectorAll('[data-prof-sel]').forEach(function(b){ b.onclick=function(){ selectProfile(b.getAttribute('data-prof-sel')); }; });
			root.querySelectorAll('[data-prof-edit]').forEach(function(b){ b.onclick=function(){
				var id=b.getAttribute('data-prof-edit');
				selectProfile(id).then(function(){
					var p=profiles.filter(function(x){return x.id===id;})[0];
					editingId=id; el('k-prof-name').value=p?p.name:'';
					el('k-prof-add').textContent='💾 ذخیره ویرایش پروفایل';
					msg('در حال ویرایش پروفایل «'+(p?p.name:'')+'» — تنظیمات را عوض کن و ذخیره ویرایش را بزن.');
				});
			}; });
			root.querySelectorAll('[data-prof-del]').forEach(function(b){ b.onclick=function(){
				var id=b.getAttribute('data-prof-del');
				var p=profiles.filter(function(x){return x.id===id;})[0];
				if (!confirm('پروفایل «'+(p?p.name:id)+'» حذف شود؟')) return;
				exec(['profile','delete',id]).then(function(){ msg('پروفایل حذف شد ✓'); return loadProfiles(); })
					.catch(function(e){ msg('حذف نشد: '+e.message); });
			}; });
		}
		function loadProfiles(){
			return exec(['profile','list']).then(function(out){
				var j={}; try{j=JSON.parse(out);}catch(e){}
				profiles=j.profiles||[]; selectedProfile=j.selected||'';
				renderProfiles();
			}).catch(function(e){ el('k-profiles').innerHTML='<div class="k-note">پروفایل‌ها خوانده نشد: '+esc(e.message)+'</div>'; });
		}
		function selectProfile(id){
			return exec(['profile','select',id]).then(function(){
				selectedProfile=id; return loadCfg();
			}).then(function(){ renderProfiles(); msg('پروفایل انتخاب و اعمال شد ✓'); });
		}
		function renderScan(){
			if (!scanRows.length){ el('k-scan-box').innerHTML='<div class="k-note">هنوز اسکنی شروع نشده است.</div>'; return; }
			scanRows.sort(function(a,b){ if(a.ok!==b.ok) return a.ok?-1:1; return (a.latency_ms||99999)-(b.latency_ms||99999); });
			var okN=scanRows.filter(function(r){return r.ok;}).length;
			el('k-scan-box').innerHTML='<div class="k-note" style="margin-top:10px">'+scanRows.length+' endpoint تست شد · '+okN+' تا جواب داد · سریع‌ترین اول'
				+(okN?' <button class="k-btn primary" id="k-apply-best" type="button">اعمال بهترین</button>':'')+'</div>'
				+'<table class="k-table"><tr><th>Endpoint</th><th>پورت</th><th>پروتکل</th><th>پینگ</th><th>وضعیت</th><th>روش</th><th></th></tr>'
				+scanRows.map(function(r,i){
					return '<tr class="'+(r.ok?'ok':'')+'"><td dir="ltr">'+esc(r.endpoint)+'</td><td>'+esc(r.port)+'</td>'
					+'<td dir="ltr">'+esc(r.protocol||'')+'</td><td>'+(r.ok?esc(r.latency_ms)+' ms':'—')+'</td>'
					+'<td><span class="k-chip '+(r.ok?'ok':'bad')+'">'+(r.ok?'جواب داد ✓':'جواب نداد')+'</span></td>'
					+'<td dir="ltr">'+esc(r.method||'')+'</td>'
					+'<td>'+(r.ok?'<button class="k-btn primary" type="button" data-apply="'+i+'">اعمال</button>':'')+'</td></tr>';
				}).join('')+'</table>';
			root.querySelectorAll('[data-apply]').forEach(function(b){ b.onclick=function(){ applyEndpoint(scanRows[parseInt(b.getAttribute('data-apply'),10)]); }; });
			var ab=el('k-apply-best');
			if (ab) ab.onclick=function(){ applyEndpoint(scanRows.filter(function(r){return r.ok;})[0]); };
		}
		function applyEndpoint(r){
			if(!r) return;
			el('k-endpoint').value=r.endpoint+':'+r.port; el('k-port').value=r.port;
			return save().then(function(){ msg('بهترین Endpoint اعمال و ذخیره شد: '+r.endpoint+':'+r.port+' ✓ موتور از همین استفاده می‌کند.'); });
		}
		function scanLogLine(r){
			return r.endpoint+':'+r.port+' '+(r.protocol||'')+' '+(r.ok?('OK '+r.latency_ms+'ms'):'FAIL')+(r.error?' '+r.error:'');
		}
		function renderScanLog(){
			if (scanPaused) return;
			el('k-scan-log').textContent = scanLogBuffer.join('\n') || '—';
			el('k-scan-log').scrollTop = el('k-scan-log').scrollHeight;
		}
		function doScan(){
			collect();
			var proto=el('k-scan_proto').value;
			var b1=el('k-scan-btn'),b2=el('k-scan2');
			b1.disabled=b2.disabled=true; b1.textContent='🔍 در حال اسکن…';
			scanRows=[]; scanLogBuffer=[]; scanPaused=false;
			el('k-scan-pause').textContent='⏸ Pause';
			renderScanLog();
			el('k-scan-box').innerHTML='<div class="k-note" style="margin-top:10px">در حال اسکن واقعی Endpointها… لاگ زنده پایین می‌آید.</div>';
			msg('اسکن Endpoint شروع شد…');
			var poll=setInterval(function(){
				fs.read('/tmp/icecave-scan.log').then(function(t){
					var rows=t.split('\n').filter(Boolean).map(function(l){try{return JSON.parse(l);}catch(e){return null;}}).filter(Boolean);
					if (rows.length>scanRows.length){
						scanRows=rows;
						scanLogBuffer=rows.map(scanLogLine);
						renderScanLog(); renderScan();
					}
				}).catch(function(){});
			},700);
			return save().then(function(){ return exec(['scan', cfg.mode||'auto', proto]); })
			.then(function(out){
				clearInterval(poll);
				scanRows=out.split('\n').filter(Boolean).map(function(l){ try{return JSON.parse(l);}catch(e){return null;} }).filter(Boolean);
				scanLogBuffer=scanRows.map(scanLogLine);
				scanPaused=false; renderScanLog(); renderScan();
				var okRows=scanRows.filter(function(r){return r.ok;});
				if (okRows.length){
					/* بهترین انتخاب کنه: lowest-latency OK endpoint is
					   applied and saved automatically. */
					var best=okRows[0];
					scanLogBuffer.push('★ بهترین انتخاب شد: '+best.endpoint+':'+best.port+' ('+(best.protocol||'')+', '+best.latency_ms+'ms) — در Endpoint ذخیره شد');
					renderScanLog();
					return applyEndpoint(best).then(function(){
						msg('اسکن تمام شد و بهترین Endpoint خودکار انتخاب و ذخیره شد: '+best.endpoint+':'+best.port+' · '+best.latency_ms+'ms ✓');
					});
				}
				msg('اسکن تمام شد: هیچ endpoint جواب نداد ('+scanRows.length+' تست). Endpoint قبلی دست نخورد.');
			}).catch(function(e){ clearInterval(poll); msg('اسکن نشد: '+e.message); log(e.message); })
			.then(function(){ b1.disabled=b2.disabled=false; b1.textContent='🔍 اسکن Endpoint'; });
		}
		function ctl(args){
			return fs.exec('/usr/sbin/narcic-ctl', args).then(function(r){
				var out=(r.stdout||'')+(r.stderr?'\n'+r.stderr:'');
				if (r.code && r.code!==0) throw new Error(out.trim()||('exit '+r.code));
				return out;
			});
		}
		function doConnect(){
			/* Manual connect only, Aether pattern: no init script, no
			   rc.d link, no auto-connect at boot, no carrier change.
			   Chaining stays available inside IceCave settings and is
			   tested manually after install. */
			msg('در حال ذخیره و اتصال دستی IceCave…');
			return save()
			.then(function(){ return exec(['connect']); })
			.then(function(out){ log(out); msg('IceCave دستی شروع شد.'); return refreshStatus(); })
			.catch(function(e){ msg('اتصال نشد: '+e.message); log(e.message); });
		}
		/* wiring */
		el('k-tor_tick').onchange=syncDrawers;
		el('k-psiphon_tick').onchange=syncDrawers;
		el('k-psiphon_conn').onchange=syncDrawers;
		el('k-other_settings').onchange=syncDrawers;
		function locSearch(inputId, selectId){
			var inp=el(inputId), selEl=el(selectId);
			var all=Array.prototype.map.call(selEl.options,function(o){return [o.value,o.text];});
			inp.oninput=function(){
				var q=this.value.trim().toLowerCase(), cur=selEl.value;
				selEl.innerHTML=all.filter(function(o){return !q||o[1].toLowerCase().indexOf(q)>=0||o[0].toLowerCase().indexOf(q)>=0;})
					.map(function(o){return '<option value="'+esc(o[0])+'">'+esc(o[1])+'</option>';}).join('');
				if (Array.prototype.some.call(selEl.options,function(o){return o.value===cur;})) selEl.value=cur;
			};
		}
		locSearch('k-tor_region_search','k-tor_region');
		locSearch('k-psiphon_region_search','k-psiphon_region');
		el('k-scan-pause').onclick=function(){
			scanPaused=!scanPaused;
			this.textContent=scanPaused?'▶ Resume':'⏸ Pause';
			if(!scanPaused) renderScanLog();
		};
		el('k-scan-copy').onclick=function(){
			var t=scanLogBuffer.join('\n');
			if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function(){msg('لاگ اسکن کپی شد ✓');});
			else { var ta=document.createElement('textarea'); ta.value=t; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); msg('لاگ اسکن کپی شد ✓'); }
		};
		el('k-scan-clear').onclick=function(){ scanLogBuffer=[]; scanRows=[]; renderScanLog(); renderScan(); };
		el('k-save').onclick=function(){ save().catch(function(e){msg('ذخیره نشد: '+e.message);}); };
		el('k-save2').onclick=el('k-save').onclick;
		el('k-connect').onclick=doConnect;
		el('k-connect2').onclick=doConnect;
		el('k-scan-btn').onclick=doScan;
		el('k-scan2').onclick=doScan;
		el('k-disconnect').onclick=function(){
			exec(['disconnect'])
			.then(function(out){ log(out); msg('IceCave قطع شد.'); return refreshStatus(); })
			.catch(function(e){ msg('قطع نشد: '+e.message); });
		};
		el('k-probe').onclick=function(){
			msg('در حال تست حمل‌ها…');
			save().then(function(){ return exec(['probe']); })
				.then(function(out){ log(out); msg('تست حمل‌ها تمام شد.'); })
				.catch(function(e){ log(e.message); msg('Probe: '+e.message); });
		};
		el('k-refresh').onclick=function(){ loadCfg(); loadProfiles(); refreshStatus(); };
		el('k-keys-btn').onclick=function(){
			var b=this; b.disabled=true; b.textContent='🔑 در حال گرفتن کلیدها…';
			msg('در حال گرفتن کلید هر پنج حالت از Cloudflare… کمی صبر کن.');
			save().then(function(){ return exec(['register-all']); })
			.then(function(out){
				var rows=out.split('\n').filter(Boolean).map(function(l){try{return JSON.parse(l);}catch(e){return null;}}).filter(Boolean);
				log(rows.map(function(r){return r.mode+': '+(r.ok?'OK':'FAIL')+' — '+r.detail;}).join('\n'));
				var okN=rows.filter(function(r){return r.ok;}).length;
				msg('کلیدها: '+okN+' از '+rows.length+' حالت آماده است ✓');
				return refreshStatus();
			}).catch(function(e){ msg('گرفتن کلیدها نشد: '+e.message); log(e.message); })
			.then(function(){ b.disabled=false; b.textContent='🔑 گرفتن همه کلیدها'; });
		};
		el('k-prof-add').onclick=function(){
			var name=el('k-prof-name').value.trim();
			if(!name){ msg('اول نام پروفایل را بنویس.'); el('k-prof-name').focus(); return; }
			save().then(function(){
				return editingId ? exec(['profile','edit',editingId,name]) : exec(['profile','add',name]);
			}).then(function(){
				msg(editingId?'پروفایل ویرایش و ذخیره شد ✓':'پروفایل «'+name+'» افزوده شد ✓');
				editingId=''; el('k-prof-name').value=''; el('k-prof-add').textContent='＋ افزودن پروفایل';
				cfg.profile_name=name; return loadProfiles();
			}).catch(function(e){ msg(e.message); });
		};
		renderScan();
		loadCfg().then(function(){ loadProfiles(); refreshStatus(); });
		return root;
	}
});
