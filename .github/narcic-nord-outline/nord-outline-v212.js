
/* nrc-nord-outline-v212: full NordVPN settings page (account token,
   protocol NordLynx/OpenVPN UDP/TCP, country/city/server list with
   flags+load+real ping, Kill Switch, custom DNS, auto-connect),
   Outline ss://+ssconf:// page, and a persistent URnetwork row
   (re-injected whenever the engines list is re-rendered). */
(function(){
function esc(x){return String(x==null?'':x).replace(/[&<>\"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function flagImg(cc){
 if(!cc||String(cc).length!==2)return '<span>🌐</span>';
 return '<img src="/luci-static/resources/narcic/flags/'+String(cc).toLowerCase()+'.png" alt="" style="width:22px;height:16px;border-radius:3px;vertical-align:middle" onerror="this.outerHTML=\'🌐\'">';
}
function nmsg(t){var e=document.getElementById('nord-msg');if(e)e.textContent=t||'';}
function omsg(t){var e=document.getElementById('outline-msg');if(e)e.textContent=t||'';}
var nordState={account:null,countries:[],servers:[]};

function nordHtml(){
 return '<div class="card"><div class="card-h"><div><h3>NordVPN</h3>'
 +'<small>حساب Nord با Access Token · NordLynx / OpenVPN · انتخاب کشور و سرور</small></div></div>'
 +'<div class="card-b">'
 +'<div class="note" id="nord-account">…</div>'
 +'<h4>حساب NordVPN</h4>'
 +'<p class="note">Access Token را از Nord Account ← NordVPN ← Advanced settings ← Set up NordVPN manually بگیرید و فقط همین‌جا روی روتر بزنید؛ توکن و اعتبارنامه فقط روی مودم می‌مانند.</p>'
 +'<input class="input" id="nord-token" type="password" dir="ltr" placeholder="Access Token (فقط روی مودم)" autocomplete="off">'
 +'<div style="margin-top:8px"><button class="btn primary" id="nord-token-save" type="button">ورود به حساب Nord روی مودم</button></div>'
 +'<h4>پروتکل</h4>'
 +'<select class="input" id="nord-protocol">'
 +'<option value="nordlynx">NordLynx (WireGuard) — سریع‌ترین</option>'
 +'<option value="openvpn_udp">OpenVPN UDP</option>'
 +'<option value="openvpn_tcp">OpenVPN TCP</option></select>'
 +'<h4>کشور و سرور</h4>'
 +'<select class="input" id="nord-country"></select>'
 +'<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">'
 +'<button class="btn sm" id="nord-refresh" type="button">به‌روزرسانی کشورها و سرورها</button></div>'
 +'<div id="nord-servers" style="margin-top:10px"></div>'
 +'<h4>تنظیمات</h4>'
 +'<label class="fld">DNS سفارشی<input class="input" id="nord-dns" dir="ltr" placeholder="103.86.96.100"></label>'
 +'<label class="chk" style="margin-top:10px"><input type="checkbox" id="nord-kill"> Kill Switch — اگر تونل قطع شد اینترنت LAN بسته بماند</label>'
 +'<label class="chk" style="margin-top:6px"><input type="checkbox" id="nord-auto"> اتصال خودکار Nord هنگام روشن شدن مودم</label>'
 +'<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">'
 +'<button class="btn" id="nord-settings-save" type="button">ذخیره تنظیمات</button>'
 +'<button class="btn primary" id="nord-connect" type="button">اتصال</button>'
 +'<button class="btn" id="nord-disconnect" type="button">قطع</button></div>'
 +'<h4>کانفیگ دستی</h4>'
 +'<p class="note">یا فایل WireGuard ‏(.conf) یا OpenVPN ‏(.ovpn + خط username=/password=) را بچسبانید.</p>'
 +'<textarea class="input" id="nord-manual" rows="6" dir="ltr" placeholder="[Interface] / client ..."></textarea>'
 +'<div style="margin-top:8px"><button class="btn sm" id="nord-manual-save" type="button">ذخیره کانفیگ دستی</button></div>'
 +'<div class="note" id="nord-msg"></div>'
 +'</div></div>';
}
function nordRenderServers(){
 var box=document.getElementById('nord-servers');if(!box)return;
 if(!nordState.servers.length){box.innerHTML='<div class="note">سروری در لیست نیست؛ «به‌روزرسانی» را بزنید.</div>';return;}
 var sel=(nordState.account||{}).hostname||'';
 box.innerHTML=nordState.servers.map(function(s){
  var on=s.hostname===sel;
  return '<div class="eng-row" style="align-items:center'+(on?';border:2px solid #0052cc':'')+'">'
  +flagImg(s.code)
  +'<div style="flex:1"><b>'+esc(s.name)+'</b> <span class="chip">load '+esc(s.load)+'%</span>'
  +(on?' <span class="chip" style="color:#16a34a">انتخاب‌شده</span>':'')
  +'<div class="note">'+esc(s.city)+' · '+esc(s.country)+' · <span dir="ltr">'+esc(s.hostname)+'</span></div></div>'
  +'<span class="chip" id="nord-ping-'+esc(s.hostname)+'"></span>'
  +'<button class="btn sm nord-ping-btn" type="button" data-host="'+esc(s.hostname)+'">⚡ پینگ</button>'
  +'<button class="btn sm '+(on?'':'primary')+' nord-select-btn" type="button" data-host="'+esc(s.hostname)+'">انتخاب</button>'
  +'</div>';
 }).join('');
 box.querySelectorAll('.nord-ping-btn').forEach(function(b){
  b.onclick=function(){
   var h=b.getAttribute('data-host');var chip=document.getElementById('nord-ping-'+h);
   if(chip)chip.textContent='…';
   ctl(['nord-ping',h]).then(function(out){
    var j={};try{j=JSON.parse(out);}catch(e){}
    if(chip)chip.textContent=j.ok?(Math.round(j.ms)+' ms'):'fail';
   }).catch(function(){if(chip)chip.textContent='fail';});
  };
 });
 box.querySelectorAll('.nord-select-btn').forEach(function(b){
  b.onclick=function(){
   nmsg('در حال ساخت کانفیگ این سرور روی مودم…');
   ctl(['nord-select',b.getAttribute('data-host')]).then(function(out){
    nmsg(String(out||'').trim());nordRefresh(false);
   }).catch(function(e){nmsg('انتخاب سرور نشد: '+e);});
  };
 });
}
function nordFillCountries(){
 var sel=document.getElementById('nord-country');if(!sel)return;
 var cur=(nordState.account||{}).country_id||'';
 sel.innerHTML='<option value="">🌐 بهترین سرور خودکار (Recommended)</option>'
  +nordState.countries.map(function(c){
   var cities=(c.cities||[]).map(function(x){return x.name;}).join('، ');
   return '<option value="'+esc(c.id)+'"'+(String(c.id)===String(cur)?' selected':'')+'>'
    +esc(c.name)+' ('+esc(c.code)+') · '+esc(c.serverCount)+' سرور'
    +(cities?' · '+esc(cities):'')+'</option>';
  }).join('');
}
function nordLoadServers(){
 var sel=document.getElementById('nord-country');
 var cid=sel?sel.value:'';
 return ctl(['nord-servers',cid||'']).then(function(out){
  var j=[];try{j=JSON.parse(out);}catch(e){}
  if(j&&j.error){nmsg(j.error);return;}
  nordState.servers=Array.isArray(j)?j:[];
  nordRenderServers();
 }).catch(function(e){nmsg('لیست سرورها گرفته نشد: '+e);});
}
function nordRefresh(loadLists){
 return ctl(['nord-account']).then(function(out){
  var j={};try{j=JSON.parse(out);}catch(e){}
  nordState.account=j;
  var st=document.getElementById('nord-account');
  if(st)st.textContent=j.has_credentials
   ?('حساب Nord روی مودم وصل است'+(j.expiry?' · پایان اشتراک: '+j.expiry:'')
     +(j.hostname?' · سرور: '+j.server_name+' ('+j.city+'، '+j.country+')':' · هنوز سروری انتخاب نشده'))
   :'حساب Nord هنوز روی مودم وارد نشده؛ Access Token را بزنید.';
  var p=document.getElementById('nord-protocol');if(p&&j.protocol)p.value=j.protocol;
  var d=document.getElementById('nord-dns');if(d)d.value=j.dns||'103.86.96.100';
  var k=document.getElementById('nord-kill');if(k)k.checked=!!j.kill_switch;
  var a=document.getElementById('nord-auto');if(a)a.checked=!!j.auto_connect;
  if(loadLists){
   return ctl(['nord-countries']).then(function(out2){
    var c=[];try{c=JSON.parse(out2);}catch(e){}
    if(c&&c.error){nmsg(c.error);return;}
    nordState.countries=Array.isArray(c)?c:[];
    nordFillCountries();
    return nordLoadServers();
   });
  }
  nordRenderServers();
 }).catch(function(e){nmsg('وضعیت Nord خوانده نشد: '+e);});
}
function nordSaveSettings(){
 var proto=document.getElementById('nord-protocol').value;
 var dns=document.getElementById('nord-dns').value.trim();
 var auto=document.getElementById('nord-auto').checked?'1':'0';
 var kill=document.getElementById('nord-kill').checked?'1':'0';
 var cid=document.getElementById('nord-country').value;
 var text='protocol='+proto+'\ndns='+dns+'\nauto='+auto+'\nkill='+kill+'\ncountry_id='+cid+'\n';
 return fs.write('/tmp/narcic-nord.txt',text).then(function(){
  return ctl(['nord-settings-save']);
 }).then(function(out){nmsg(String(out||'').trim());return nordRefresh(true);});
}
function nordWire(){
 var ts=document.getElementById('nord-token-save');
 if(ts)ts.onclick=function(){
  var tok=document.getElementById('nord-token').value.trim();
  if(!tok){nmsg('Access Token را بزنید.');return;}
  nmsg('در حال ورود به حساب Nord از روی مودم…');
  fs.write('/tmp/narcic-nord-token.txt',tok).then(function(){
   document.getElementById('nord-token').value='';
   return ctl(['nord-token-save']);
  }).then(function(out){nmsg(String(out||'').trim());return nordRefresh(true);})
  .catch(function(e){nmsg('ورود به حساب Nord نشد: '+e);});
 };
 var rf=document.getElementById('nord-refresh');
 if(rf)rf.onclick=function(){nmsg('در حال گرفتن کشورها و سرورهای Nord…');nordRefresh(true).then(function(){nmsg('لیست Nord تازه شد.');});};
 var cs=document.getElementById('nord-country');
 if(cs)cs.onchange=function(){nordLoadServers();};
 var pr=document.getElementById('nord-protocol');
 if(pr)pr.onchange=function(){nordSaveSettings().catch(function(e){nmsg(String(e));});};
 var sv=document.getElementById('nord-settings-save');
 if(sv)sv.onclick=function(){nordSaveSettings().catch(function(e){nmsg('ذخیره نشد: '+e);});};
 var cn=document.getElementById('nord-connect');
 if(cn)cn.onclick=function(){
  nmsg('در حال اتصال NordVPN…');
  nordSaveSettings().then(function(){
   document.querySelectorAll('input[name="nrc-eng"]').forEach(function(r){r.checked=(r.value==='nordvpn');});
   return ctl(['engine-connect-bg','nordvpn']);
  }).then(function(){pollNord(100);}).catch(function(e){nmsg('شروع اتصال نشد: '+e);});
 };
 var dc=document.getElementById('nord-disconnect');
 if(dc)dc.onclick=function(){ctl(['stop']).then(function(){nmsg('قطع شد؛ اینترنت مستقیم برگشت.');});};
 var ms=document.getElementById('nord-manual-save');
 if(ms)ms.onclick=function(){
  var t=document.getElementById('nord-manual').value.trim();
  if(!t){nmsg('کانفیگ دستی خالی است.');return;}
  fs.write('/tmp/narcic-engine.txt',t).then(function(){
   return ctl(['engine-config-save','nordvpn']);
  }).then(function(out){
   document.getElementById('nord-manual').value='';
   nmsg(String(out||'').trim());nordRefresh(false);
  }).catch(function(e){nmsg('ذخیره کانفیگ دستی نشد: '+e);});
 };
}
function pollNord(tries){
 if(tries<=0){nmsg('اتصال در مهلت مقرر تأیید نشد؛ لاگ را ببینید.');return;}
 ctl(['status-json']).then(function(out){
  var j={};try{j=JSON.parse(out);}catch(e){}
  if(j.enabled&&j.engine==='nordvpn'&&j.connect_state==='ok'){
   nmsg('NordVPN متصل شد ✓ خروج واقعی: '+(j.exit_loc||'')+' '+(j.exit_city||''));return;}
  if(j.connect_state==='error'){nmsg('خطا: '+(j.connect_msg||'اتصال Nord نشد'));return;}
  nmsg('در حال اتصال Nord… '+((j.connect_pct||0)>0?j.connect_pct+'% ':'')+(j.connect_msg||''));
  setTimeout(function(){pollNord(tries-1);},3000);
 }).catch(function(){setTimeout(function(){pollNord(tries-1);},3000);});
}
function outlineHtml(){
 return '<div class="card"><div class="card-h"><div><h3>Outline</h3>'
 +'<small>Outline حساب کاربری ندارد؛ کلید دسترسی همان ورود است</small></div></div>'
 +'<div class="card-b">'
 +'<div class="note" id="outline-status">…</div>'
 +'<p class="note">کلید <span dir="ltr">ss://</span> یا کلید پویای <span dir="ltr">ssconf://</span> را بچسبانید. '
 +'کلید پویا تنظیماتش را از سرور خودش روی مودم می‌گیرد. کلید فقط روی روتر ذخیره می‌شود.</p>'
 +'<textarea class="input" id="outline-key" rows="4" dir="ltr" placeholder="ss://... یا ssconf://..."></textarea>'
 +'<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">'
 +'<button class="btn" id="outline-save" type="button">ذخیره و بررسی کلید</button>'
 +'<button class="btn primary" id="outline-connect" type="button">اتصال</button>'
 +'<button class="btn" id="outline-disconnect" type="button">قطع</button></div>'
 +'<div class="note" id="outline-msg"></div>'
 +'</div></div>';
}
function outlineRefresh(){
 ctl(['outline-check']).then(function(out){
  var j={};try{j=JSON.parse(out);}catch(e){}
  var st=document.getElementById('outline-status');
  if(st)st.textContent=j.ok
   ?('کلید روی مودم سالم است ('+j.kind+') · سرور: '+j.server+':'+j.port+' · '+j.method)
   :('کلید سالم روی مودم نیست: '+(j.error||''));
 }).catch(function(){});
}
function outlineSave(){
 var t=document.getElementById('outline-key').value.trim();
 if(!t){omsg('کلید Outline را بچسبانید.');return Promise.resolve(false);}
 return fs.write('/tmp/narcic-engine.txt',t).then(function(){
  return ctl(['engine-config-save','outline']);
 }).then(function(out){
  document.getElementById('outline-key').value='';
  omsg(String(out||'').trim());outlineRefresh();return true;
 }).catch(function(e){omsg('کلید ذخیره نشد: '+e);return false;});
}
function outlineWire(){
 var sv=document.getElementById('outline-save');
 if(sv)sv.onclick=function(){outlineSave();};
 var cn=document.getElementById('outline-connect');
 if(cn)cn.onclick=function(){
  var t=document.getElementById('outline-key').value.trim();
  var p=t?outlineSave():Promise.resolve(true);
  p.then(function(ok){
   if(!ok)return;
   omsg('در حال اتصال Outline…');
   document.querySelectorAll('input[name="nrc-eng"]').forEach(function(r){r.checked=(r.value==='outline');});
   ctl(['engine-connect-bg','outline']).then(function(){pollOutline(100);})
    .catch(function(e){omsg('شروع اتصال نشد: '+e);});
  });
 };
 var dc=document.getElementById('outline-disconnect');
 if(dc)dc.onclick=function(){ctl(['stop']).then(function(){omsg('قطع شد؛ اینترنت مستقیم برگشت.');outlineRefresh();});};
}
function pollOutline(tries){
 if(tries<=0){omsg('اتصال در مهلت مقرر تأیید نشد؛ لاگ را ببینید.');return;}
 ctl(['status-json']).then(function(out){
  var j={};try{j=JSON.parse(out);}catch(e){}
  if(j.enabled&&j.engine==='outline'&&j.connect_state==='ok'){
   omsg('Outline متصل شد ✓ خروج واقعی: '+(j.exit_loc||'')+' '+(j.exit_city||''));return;}
  if(j.connect_state==='error'){omsg('خطا: '+(j.connect_msg||'اتصال Outline نشد'));return;}
  omsg('در حال اتصال Outline… '+((j.connect_pct||0)>0?j.connect_pct+'% ':'')+(j.connect_msg||''));
  setTimeout(function(){pollOutline(tries-1);},3000);
 }).catch(function(){setTimeout(function(){pollOutline(tries-1);},3000);});
}
function enhance(id){
 var page=document.getElementById('page-eng-'+id);
 if(!page)return;
 if(id==='nordvpn'&&!page.querySelector('#nord-token')){
  page.innerHTML=nordHtml();nordWire();nordRefresh(true);
 }else if(id==='nordvpn'){
  nordRefresh(false);
 }
 if(id==='outline'&&!page.querySelector('#outline-key')){
  page.innerHTML=outlineHtml();outlineWire();outlineRefresh();
 }else if(id==='outline'){
  outlineRefresh();
 }
}
/* Persistent URnetwork row: the engines list is re-rendered, so keep
   re-injecting the row whenever it is missing. */
function injectUrRow(){
 var list=document.getElementById('eng-list');
 if(!list||list.querySelector('[data-eng="urnetwork"]'))return;
 var d=document.createElement('div');d.className='eng-row';
 d.setAttribute('data-eng','urnetwork');d.setAttribute('draggable','true');d.title='Drag to reorder';
 d.innerHTML='<input type="radio" name="nrc-eng" value="urnetwork">'
  +'<div style="flex:1"><b>URnetwork</b> <span class="chip" style="color:#16a34a">30 GB Daily Free</span>'
  +' <span class="chip eng-conn" style="display:none;color:#16a34a">Connected</span>'
  +'<div class="note">حساب فوری رایگان · Best/Auto + کشورها · provider network</div></div>'
  +'<button class="btn sm eng-gear" type="button" title="Settings">⚙</button>';
 list.appendChild(d);
 d.addEventListener('click',function(ev){
  if(ev.target.classList.contains('eng-gear'))return;
  ctl(['set-main','dashboard_engine','urnetwork']).then(function(){
   document.querySelectorAll('input[name="nrc-eng"]').forEach(function(r){r.checked=(r.value==='urnetwork');});
   var m=document.getElementById('eng-msg');if(m)m.textContent='Selected: urnetwork (shield synced)';
  });
 });
 d.querySelector('.eng-gear').addEventListener('click',function(ev){
  ev.stopPropagation();
  if(window.nrcExtraGear)window.nrcExtraGear('urnetwork');
 });
}
setInterval(injectUrRow,1000);
injectUrRow();
var prevGear2=window.nrcExtraGear;
window.nrcExtraGear=function(id){
 var r=prevGear2?prevGear2(id):false;
 if(id==='nordvpn'||id==='outline'){enhance(id);return true;}
 return r;
};
})();
