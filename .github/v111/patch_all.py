#!/usr/bin/env python3
"""Narcic v1.0.111 build-time patches. Runs ONLY on GitHub Actions.
Patches overlay copies of dashboard-v208.js (live panel, exact),
narcic-ctl, narcic-ws. Fails loudly on any missing anchor.
Usage: patch_all.py <overlay_root>
"""
import re, sys, pathlib
root = pathlib.Path(sys.argv[1])
def find(name):
    hits = list(root.rglob(name))
    assert len(hits) == 1, f"{name}: {len(hits)} hits {hits}"
    return hits[0]
ENGINES = [
    ("lantern", "Lantern / فانوس", "Lantern Radiance · novpn SOCKS · smart routing · ad-block"),
    ("nordvpn", "NordVPN", "WireGuard .conf / OpenVPN .ovpn از حساب خودتان"),
    ("amneziawg", "AmneziaWG", "WireGuard مبهم‌شده · .conf با Jc/Jmin/H1-H4"),
    ("anytls", "AnyTLS", "sing-box AnyTLS · لینک anytls://"),
    ("xhttp-reality", "XHTTP + REALITY", "Xray VLESS · type=xhttp · security=reality"),
    ("geph", "Geph", "Geph5 · SOCKS 10940 · secret"),
    ("proton", "Proton VPN", "WireGuard .conf از داشبورد Proton"),
    ("outline", "Outline", "Shadowsocks · کلید ss://"),
    ("openconnect", "OpenConnect", "AnyConnect/GlobalProtect/Pulse/Fortinet"),
    ("ikev2", "IKEv2", "strongSwan · EAP-MSCHAPv2/PSK"),
]
IDS = [e[0] for e in ENGINES]
dash = find("dashboard-v208.js")
s = dash.read_text(encoding="utf-8")
assert "nrc-extra-engines-v111" not in s, "dashboard already patched"
for sym in ["function selectEngineUI(engine)", "function go(name)", "function ctl(args)"]:
    assert sym in s, f"dashboard missing {sym}"
for marker in ["ping", "flags/"]:
    assert marker in s, f"dashboard v208 marker missing: {marker}"
eng_rows = ",".join("['%s','%s','%s',1]" % (i, l.replace("'", "\\'"), d.replace("'", "\\'")) for i, l, d in ENGINES)
anchor_eng = "['firefox','Firefox VPN','Mozilla IP Protection · free Firefox account',1]];"
assert s.count(anchor_eng) == 1, f"ENG anchor count {s.count(anchor_eng)}"
s = s.replace(anchor_eng, "['firefox','Firefox VPN','Mozilla IP Protection · free Firefox account',1]," + eng_rows + "];")
anchor_allow = "if(['aether','xray','windscribe','tor','psiphon','auto','firefox'].indexOf(id)<0){"
assert s.count(anchor_allow) == 1, f"allowlist anchor count {s.count(anchor_allow)}"
s = s.replace(anchor_allow, "if(['aether','xray','windscribe','tor','psiphon','auto','firefox'," + ",".join("'%s'" % i for i in IDS) + "].indexOf(id)<0){")
anchor_gear = "else engMsg(id+': settings come with its engine stage / تنظیماتش با مرحله موتورش می‌آید');"
assert s.count(anchor_gear) == 1, f"gear anchor count {s.count(anchor_gear)}"
s = s.replace(anchor_gear, "else if(window.nrcExtraGear&&window.nrcExtraGear(id)){}else engMsg(id+': settings come with its engine stage / تنظیماتش با مرحله موتورش می‌آید');")
found = sorted(set(re.findall(r"['\"]([a-z0-9-]*ping[a-z0-9-]*)['\"]", s)))
print("dashboard ping commands found:", found)
for name in found:
    if name in ("ping", "ping-live", "ws-ping", "ping-all", "ping-all-status"):
        continue
    if "xray" in name and "status" in name:
        s = s.replace("'%s'" % name, "'xray-ping-all-status'").replace('"%s"' % name, '"xray-ping-all-status"')
    elif "xray" in name and "stop" in name:
        s = s.replace("'%s'" % name, "'xray-ping-stop'").replace('"%s"' % name, '"xray-ping-stop"')
    elif "xray" in name and "all" in name:
        s = s.replace("'%s'" % name, "'xray-ping-all'").replace('"%s"' % name, '"xray-ping-all"')
    elif "xray" in name:
        s = s.replace("'%s'" % name, "'xray-ping'").replace('"%s"' % name, '"xray-ping"')
extra = r"""
/* nrc-extra-engines-v111: real config pages for the new engines. */
(function(){
var DESC={
 lantern:{t:'Lantern / فانوس',ph:'server=auto\nsmart_routing=0\nad_block=1\ncountry=',note:'خالی = خودکار. server=نام سرور از لیست، smart_routing=1 یعنی سایت‌های بدون فیلتر مستقیم بروند (پیش‌فرض خاموش روی روتر)، ad_block=1 تبلیغات را می‌بندد.'},
 nordvpn:{t:'NordVPN',ph:'[Interface]\nPrivateKey=...\n[Peer]\nPublicKey=...\nEndpoint=...',note:'WireGuard .conf یا OpenVPN .ovpn از حساب Nord خودتان. برای OpenVPN خط username= و password= (service credentials) را آخر فایل اضافه کنید.'},
 amneziawg:{t:'AmneziaWG',ph:'[Interface]\nPrivateKey=...\nJc=...\n[Peer]\nPublicKey=...\nEndpoint=...',note:'فایل .conf کامل AmneziaWG با پارامترهای Jc/Jmin/Jmax/S1/S2/H1-H4.'},
 anytls:{t:'AnyTLS',ph:'anytls://password@host:port?sni=...#name',note:'لینک anytls:// کامل.'},
 'xhttp-reality':{t:'XHTTP + REALITY',ph:'vless://uuid@host:443?type=xhttp&security=reality&pbk=...&sid=...&sni=...#name',note:'لینک VLESS با type=xhttp و security=reality.'},
 geph:{t:'Geph',ph:'secret عددی Geph\nexit=auto',note:'secret عددی (۱۶ تا ۴۰ رقم) یا username=/password=. exit=auto یا کد کشور مثل DE.'},
 proton:{t:'Proton VPN',ph:'[Interface]\nPrivateKey=...\n[Peer]\nPublicKey=...\nEndpoint=...',note:'WireGuard .conf از داشبورد Proton.'},
 outline:{t:'Outline',ph:'ss://...#name',note:'کلید دسترسی Outline با ss:// یا ssconf://.'},
 openconnect:{t:'OpenConnect',ph:'server=vpn.example.com\nprotocol=anyconnect\nusername=\npassword=\nauthgroup=',note:'protocol: anyconnect/gp/pulse/nc/f5/fortinet/array. servercert=pin اختیاری.'},
 ikev2:{t:'IKEv2',ph:'server=vpn.example.com\nusername=\npassword=\nremote_id=',note:'EAP-MSCHAPv2 با username/password یا psk= برای کلید مشترک.'}
};
function esc(x){return String(x==null?'':x).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function pageHtml(id){
 var d=DESC[id];
 return '<div class="page" data-page="eng-'+id+'" id="page-eng-'+id+'">'
 +'<div class="card"><div class="card-h">'+esc(d.t)+'</div><div class="card-b">'
 +'<div class="note" id="eng-'+id+'-status">…</div>'
 +'<textarea class="input" id="eng-'+id+'-cfg" rows="9" dir="ltr" placeholder="'+esc(d.ph)+'"></textarea>'
 +'<div class="note">'+esc(d.note)+'</div>'
 +'<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">'
 +'<button class="btn" id="eng-'+id+'-save">ذخیره روی مودم</button>'
 +'<button class="btn primary" id="eng-'+id+'-connect">اتصال</button>'
 +'<button class="btn" id="eng-'+id+'-disconnect">قطع</button>'
 +'</div><div class="note" id="eng-'+id+'-msg"></div>'
 +'</div></div></div>';
}
function msg(id,t){var e=document.getElementById('eng-'+id+'-msg');if(e)e.textContent=t;}
function refreshStatus(id){
 ctl(['engine-config-status',id]).then(function(out){
  var st=document.getElementById('eng-'+id+'-status');if(!st)return;
  try{var j=JSON.parse(out);
   st.textContent=j.configured?('کانفیگ روی مودم ذخیره است ('+j.bytes+' بایت)؛ برای تعویض، کانفیگ جدید را بچسبانید.'):'هنوز کانفیگی ذخیره نشده.';
  }catch(e){st.textContent='وضعیت کانفیگ خوانده نشد.';}
 }).catch(function(){});
}
function saveCfg(id){
 var ta=document.getElementById('eng-'+id+'-cfg');
 var text=ta?ta.value.trim():'';
 if(!text){msg(id,'کانفیگ خالی است.');return Promise.resolve(false);}
 return fs.write('/tmp/narcic-engine.txt',text).then(function(){
  return ctl(['engine-config-save',id]);
 }).then(function(out){
  msg(id,String(out||'ذخیره شد').trim());
  if(ta)ta.value='';
  refreshStatus(id);
  return true;
 }).catch(function(e){msg(id,'ذخیره نشد: '+e);return false;});
}
function pollConnect(id,tries){
 if(tries<=0){msg(id,'اتصال در مهلت مقرر تأیید نشد؛ لاگ را ببینید.');return;}
 ctl(['status-json']).then(function(out){
  var j;try{j=JSON.parse(out);}catch(e){j={};}
  if(j.enabled&&j.engine===id&&j.connect_state==='ok'){msg(id,'متصل شد ✓ خروج واقعی: '+(j.exit_loc||'')+' '+(j.exit_city||''));return;}
  if(j.connect_state==='error'){msg(id,'خطا: '+(j.connect_msg||'اتصال نشد'));return;}
  msg(id,'در حال اتصال… '+((j.connect_pct||0)>0?j.connect_pct+'% ':'')+(j.connect_msg||''));
  setTimeout(function(){pollConnect(id,tries-1);},3000);
 }).catch(function(){setTimeout(function(){pollConnect(id,tries-1);},3000);});
}
function wire(id){
 var sv=document.getElementById('eng-'+id+'-save');
 var cn=document.getElementById('eng-'+id+'-connect');
 var dc=document.getElementById('eng-'+id+'-disconnect');
 if(sv)sv.addEventListener('click',function(){saveCfg(id);});
 if(cn)cn.addEventListener('click',function(){
  var ta=document.getElementById('eng-'+id+'-cfg');
  var p=(ta&&ta.value.trim())?saveCfg(id):Promise.resolve(true);
  p.then(function(ok){if(!ok)return;
   document.querySelectorAll('input[name="nrc-eng"]').forEach(function(r){r.checked=(r.value===id);});
   ctl(['engine-connect-bg',id]).then(function(){pollConnect(id,100);})
    .catch(function(e){msg(id,'شروع اتصال نشد: '+e);});
  });
 });
 if(dc)dc.addEventListener('click',function(){
  ctl(['stop']).then(function(){msg(id,'قطع شد؛ اینترنت مستقیم برگشت.');refreshStatus(id);});
 });
}
function ensurePages(){
 var host=document.querySelector('.nrc2 .content')||document.querySelector('.content')||document.querySelector('.nrc2')||document.body;
 Object.keys(DESC).forEach(function(id){
  if(!document.getElementById('page-eng-'+id)){
   var wrap=document.createElement('div');wrap.innerHTML=pageHtml(id);
   host.appendChild(wrap.firstChild);
   wire(id);
  }
 });
}
window.nrcExtraGear=function(id){
 if(!DESC[id])return false;
 ensurePages();
 Object.keys(DESC).forEach(function(k){
  var p=document.getElementById('page-eng-'+k);
  if(p)p.classList.toggle('on',k===id);
 });
 document.querySelectorAll('.page').forEach(function(pg){pg.classList.toggle('on',pg.getAttribute('data-page')==='eng-'+id);});var pt=document.getElementById('page-title');if(pt&&DESC[id])pt.textContent=DESC[id].t;document.querySelectorAll('.nav-btn').forEach(function(b){b.classList.remove('on');});var sb=document.getElementById('sidebar');if(sb)sb.classList.remove('open');
 var p=document.getElementById('page-eng-'+id);
 if(p){p.classList.add('on');try{p.scrollIntoView();}catch(e){}}
 refreshStatus(id);
 return true;
};
})();
"""
anchor_bridge = "/* Muse Bridge page (under Settings) + live activity prototype 1 */"
assert s.count(anchor_bridge) == 1, f"bridge anchor count {s.count(anchor_bridge)}"
s = s.replace(anchor_bridge, extra + "\n" + anchor_bridge)
s2 = re.sub(r"NRC_JS_VERSION\s*=\s*'[^']*'", "NRC_JS_VERSION='1.0.111'", s, count=1)
assert s2 != s or "1.0.111" in s, "NRC_JS_VERSION not bumped"
s = s2
s = re.sub(r"narcic-v\d+\.css(\?v=[^'\"]*)?", "narcic-v210.css", s)
s = s.replace("'?v=208'", "'?v=211'")
assert "narcic-v210.css') + '?v=211'" in s, "css link not fixed"
for i in IDS:
    assert ("'%s'" % i) in s, f"engine {i} missing after patch"
anchor_psi = "else if(id==='aether'||id==='psiphon'||id==='tor'){var a=document.querySelector('[data-nav=\"aether\"]');if(a)a.click();}"
assert s.count(anchor_psi) == 1, f"psiphon gear anchor count {s.count(anchor_psi)}"
s = s.replace(anchor_psi, "else if(id==='aether'||id==='psiphon'||id==='tor'){var a=document.querySelector('[data-nav=\"aether\"]');if(a)a.click();if(id==='psiphon'){var pb=document.getElementById('ae-psiphon-box');if(pb){pb.style.display='block';try{pb.scrollIntoView();}catch(e){}}}}")
dash.write_text(s, encoding="utf-8")
# v210 rename (browser-cache bust, live-proven 2026-12-30): menu points to v210
dash.with_name("dashboard-v210.js").write_text(s, encoding="utf-8")
css = find("narcic-v208.css")
css.with_name("narcic-v210.css").write_text(css.read_text(encoding="utf-8"), encoding="utf-8")
menu = find("luci-app-narcic.json")
menu.write_text(menu.read_text(encoding="utf-8").replace("dashboard-v208", "dashboard-v210"), encoding="utf-8")
print("panel v210 rename ok")
print("patched dashboard:", dash, len(s))
ws = find("narcic-ws")
s = ws.read_text(encoding="utf-8")
def rep_ws(old, new, label):
    global s
    assert s.count(old) == 1, f"ws {label}: {s.count(old)}"
    s = s.replace(old, new)
rep_ws(" servers-json)\n  [ -f \"$SRV\" ] && cat \"$SRV\" || echo '[]' ;;",
       " servers-json)\n  [ -f \"$SRV\" ] && jq -c '[.[]|{id,cc,city,nick,load}]' \"$SRV\" || echo '[]' ;;", "slim")
rep_ws('+ (if $dialer!="" then {streamSettings:{sockopt:{dialerProxy:"carrier"}}}',
       '+ (if $dialer!="" and $tweaks=="1" then {streamSettings:{sockopt:{dialerProxy:"wg-junk"}}}\n           elif $dialer!="" then {streamSettings:{sockopt:{dialerProxy:"carrier"}}}', "tweaks-chain")
rep_ws('+ (if $dialer=="" and $tweaks=="1" then [{tag:"wg-junk",protocol:"freedom",',
       '+ (if $tweaks=="1" then [{tag:"wg-junk",protocol:"freedom",', "wg-junk-cond")
old = """          settings:{noises:[{type:"rand",packet:"40-70",delay:"1-3"}],
                    domainStrategy:"ForceIPv4"}}] else [] end)),"""
assert s.count(old) == 1, f"wg-junk anchor {s.count(old)}"
s = s.replace(old, """          settings:{noises:[{type:"rand",packet:"40-70",delay:"1-3"}],
                    domainStrategy:"ForceIPv4"}}
         + (if $dialer!="" then {streamSettings:{sockopt:{dialerProxy:"carrier"}}} else {} end)] else [] end)),""")
ws.write_text(s, encoding="utf-8")
print("patched narcic-ws")
ctl = find("narcic-ctl")
s = ctl.read_text(encoding="utf-8")
def rep(old, new, cnt=1, label=""):
    global s
    n = s.count(old)
    assert n == cnt, f"ctl {label}: anchor count {n} != {cnt}: {old[:140]!r}"
    s = s.replace(old, new)
NEW = "lantern|nordvpn|amneziawg|anytls|xhttp-reality|geph|proton|outline|openconnect|ikev2"
rep("case \"$_p\" in 1819|1822|1823) echo \"$_p\";; *) echo 1819;; esac",
    "case \"$_p\" in 1818|1819|1822|1823|10940|10970) echo \"$_p\";; *) echo 1819;; esac", 1, "active-socks")
m = re.search(r"dashboard_engine\(\)\{[^}]*\}", s)
assert m, "dashboard_engine() not found"
print("dashboard_engine():", m.group(0)[:300])
rep('dashboard_engine(){ _e=$(uci_get dashboard_engine); case "$_e" in xray|windscribe|tor|psiphon|auto|firefox) echo "$_e";; *) echo aether;; esac; }',
    'dashboard_engine(){ _e=$(uci_get dashboard_engine); case "$_e" in xray|windscribe|tor|psiphon|auto|firefox|' + NEW + ') echo "$_e";; *) echo aether;; esac; }', 1, "dashboard_engine")
rep('  _eng="$1"; case "$_eng" in xray|windscribe|tor|psiphon|auto|firefox) ;; *) _eng=aether;; esac',
    '  _eng="$1"; case "$_eng" in xray|windscribe|tor|psiphon|auto|firefox|' + NEW + ') ;; *) _eng=aether;; esac', 1, "shield whitelist")
helper = """
extra_engine_connect(){ # $1 engine; real start + routing, shield verifies
  _ee="$1"
  case "$_ee" in
  lantern|geph|outline|amneziawg|openconnect|ikev2)
    _out=$(/usr/sbin/narcic-engines "start-$_ee" 2>/tmp/narcic/eng-$_ee.log); _rc=$?
    if [ $_rc != 0 ] || [ -z "$_out" ]; then log_add ERROR engines "$_ee start failed: $(tail -n 1 /tmp/narcic/eng-$_ee.log)"; return 1; fi
    set -- $_out; _port=$1; _cfg=$2
    echo "$_ee" >/tmp/narcic/active-engine; echo "$_port" >/tmp/narcic/active-socks-port
    if [ -n "$_cfg" ]; then ROUTE_CFG="$_cfg" ROUTE_SOCKS="$_port" ROUTE_NAME="$_ee" routing_up
    else ROUTE_SOCKS="$_port" ROUTE_NAME="$_ee" routing_up; fi
    return $? ;;
  proton|nordvpn)
    if [ "$_ee" = nordvpn ] && [ ! -s /etc/narcic/profiles/nordvpn.conf ]; then
      _out=$(/usr/sbin/narcic-engines start-nord-ovpn 2>/tmp/narcic/eng-nordvpn.log); _rc=$?
      if [ $_rc != 0 ] || [ -z "$_out" ]; then log_add ERROR engines "nordvpn openvpn start failed"; return 1; fi
      set -- $_out; echo nordvpn >/tmp/narcic/active-engine; echo "$1" >/tmp/narcic/active-socks-port
      ROUTE_CFG="$2" ROUTE_SOCKS="$1" ROUTE_NAME=nordvpn routing_up; return $?
    fi
    uci set narcic.main.wg_profile="$_ee"; uci set narcic.main.wg_aether_tick=0; uci set narcic.main.wg_provider="$_ee"; uci commit narcic
    echo "$_ee" >/tmp/narcic/active-engine; echo 1818 >/tmp/narcic/active-socks-port
    wg_connect; return $? ;;
  anytls|xhttp-reality)
    echo "$_ee" >/tmp/narcic/active-engine
    xray_connect; return $? ;;
  esac
  return 1
}
"""
rep("shield_connect(){ # $1=engine", helper + "shield_connect(){ # $1=engine", 1, "extra helper")
rep('  else connect_flow; _rc=$?; fi',
    '  elif [ "$_eng" = lantern ] || [ "$_eng" = nordvpn ] || [ "$_eng" = amneziawg ] || [ "$_eng" = anytls ] || [ "$_eng" = xhttp-reality ] || [ "$_eng" = geph ] || [ "$_eng" = proton ] || [ "$_eng" = outline ] || [ "$_eng" = openconnect ] || [ "$_eng" = ikev2 ]; then extra_engine_connect "$_eng"; _rc=$?;\n  else connect_flow; _rc=$?; fi', 1, "shield elif")
rep("case \"$_eng\" in aether|xray|windscribe|tor|psiphon|auto|firefox) ;; geph|urnetwork|tunnelbear|outline)",
    "case \"$_eng\" in aether|xray|windscribe|tor|psiphon|auto|firefox|" + NEW + ") ;; urnetwork|tunnelbear)", 1, "bg whitelist")
rep("case \"$_eng\" in aether|xray|windscribe|tor|psiphon|auto|firefox) shield_connect",
    "case \"$_eng\" in aether|xray|windscribe|tor|psiphon|auto|firefox|" + NEW + ") shield_connect", 1, "fg whitelist")
for e in IDS:
    rep(" shield-connect-firefox) shield_connect firefox ;;",
        " shield-connect-firefox) shield_connect firefox ;;\n shield-connect-%s) shield_connect %s ;;" % (e, e), 1, "shield-connect-" + e)
rep("killall aether psiphon-tunnel-core lyrebird 2>/dev/null; ff_power_off;",
    "killall aether psiphon-tunnel-core lyrebird 2>/dev/null; /usr/sbin/narcic-engines stop-all >/dev/null 2>&1; ff_power_off;", 1, "clean stop")
rep("""  rm -f "$_raw"
  cp "$_out" /etc/narcic/profiles/xray-sub.txt; chmod 600 /etc/narcic/profiles/xray-sub.txt""",
    """  rm -f "$_raw"
  _newn=$(grep -c . "$_out"); _oldn=0; [ -s /etc/narcic/profiles/xray-sub.txt ] && _oldn=$(grep -c . /etc/narcic/profiles/xray-sub.txt)
  if [ "$_oldn" -gt 0 ] && [ "$_newn" -lt $((_oldn/2)) ]; then
    log_add ERROR xray "subscription fetch incomplete new=$_newn old=$_oldn; previous list kept"
    echo "اشتراک ناقص آمد ($_newn از $_oldn)؛ لیست قبلی حفظ شد"; rm -f "$_out"; return 1
  fi
  [ -s /etc/narcic/profiles/xray-sub.txt ] && cp /etc/narcic/profiles/xray-sub.txt /etc/narcic/profiles/xray-sub.prev.txt
  cp "$_out" /etc/narcic/profiles/xray-sub.txt.tmp && mv /etc/narcic/profiles/xray-sub.txt.tmp /etc/narcic/profiles/xray-sub.txt; chmod 600 /etc/narcic/profiles/xray-sub.txt""", 1, "sub hardening")
rep('(.outbounds[]|select(.tag==\\"aether\\")|.server_port)=\\$route_port',
    '(.outbounds[]|select(.tag==\\"aether\\" and .type==\\"socks\\")|.server_port)=\\$route_port', 1, "routing direct-bind")
m = re.search(r"\n\s*\*\) echo \"usage: narcic-ctl[^\n]*\n", s)
assert m, "ctl usage line not found"
new_cmds = """
  engine-config-save) /usr/sbin/narcic-engines save "$2" ;;
  engine-config-status) /usr/sbin/narcic-engines status "$2" ;;
  xray-ping) /usr/sbin/narcic-engines xray-ping "$2" ;;
  xray-ping-all) /usr/sbin/narcic-engines xray-ping-all ;;
  xray-ping-all-status) /usr/sbin/narcic-engines xray-ping-all-status ;;
  xray-ping-stop) /usr/sbin/narcic-engines xray-ping-stop ;;
  lantern-servers) /usr/sbin/narcic-engines lantern-servers ;;
"""
s = s[:m.start()] + new_cmds + s[m.start():]
ctl.write_text(s, encoding="utf-8")
print("patched narcic-ctl:", len(s))
print("ALL PATCHES OK")
