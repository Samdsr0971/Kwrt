
/* nrc-urnetwork-v211: URnetwork engine row + settings page.
   Valid NarcicGateway: BuiltInEngineKind.Urnetwork "30 GB Daily Free",
   instant account after terms acceptance, Best/Auto + per-country
   provider locations, ad/tracker blocker, recovery phrase on device. */
(function(){
var CURATED=[
 ['us','018bab1d-60e8-27a7-3757-6b11fd7e747c','United States'],['fr','018bab1d-6bf9-39cb-6503-0c129a3a29ba','France'],
 ['de','018bab1d-5b38-1698-e335-d5ad3a486f25','Germany'],['gb','018bab1d-6148-7905-b87f-0f9a95d31cac','United Kingdom'],
 ['nl','018bab1d-78d0-299a-c4d7-ea9f8610ae7e','The Netherlands'],['se','018bab1d-4ea0-4bd2-d15a-683802e0873e','Sweden'],
 ['fi','018bab1d-5338-7ce4-1756-9b0e006d5a3c','Finland'],['sg','018bab1d-72ce-3373-16b8-99bb0c4a4fea','Singapore'],
 ['ca','018bab1d-7c56-ce30-3029-b57965555c68','Canada'],['es','018bab1d-4d84-c5fa-b0e8-6930d2f6b75f','Spain'],
 ['it','018bab1d-4dac-9275-4a8e-bb6c1c1679f7','Italy'],['ch','018bab1d-7b34-eb4b-d0b8-9c0f5b5b8d4e','Switzerland'],
 ['ae','018bab1d-6551-2409-247a-0fe165f37f9b','United Arab Emirates'],['tr','018bab1d-4dc7-e509-5691-e8462f7182e0','Türkiye'],
 ['jp','018bab1d-6d7a-aa78-e7ef-960cf3d2e5bc','Japan'],['kr','018bab1d-7a47-a10d-1f45-a2b4e6459a4a','South Korea'],
 ['hk','018bab1d-7f43-4aa4-662e-fc393d0546a6','Hong Kong'],['au','018bab1d-55f4-7c77-f942-7ad368a7f17e','Australia'],
 ['nz','018bab1d-67de-3ca9-6546-40930d820382','New Zealand']];
function esc(x){return String(x==null?'':x).replace(/[&<>\"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function flag(cc){if(!cc||cc.length!==2)return'🌐';return String.fromCodePoint.apply(null,cc.toUpperCase().split('').map(function(c){return 127397+c.charCodeAt(0);}));}
function gb(b){return (Number(b||0)/1073741824).toFixed(2)+' GB';}
function msg(t){var e=document.getElementById('ur-msg');if(e)e.textContent=t||'';}
function pageHtml(){
 return '<div class="page" data-page="eng-urnetwork" id="page-eng-urnetwork">'
 +'<div class="card"><div class="card-h"><div><h3>URnetwork</h3>'
 +'<small>30 GB Daily Free · حساب فوری بدون ایمیل/رمز · ترافیک از providerهای شبکه عبور می‌کند؛ برای کار حساس HTTPS</small></div></div>'
 +'<div class="card-b">'
 +'<div class="note" id="ur-status">…</div>'
 +'<div class="note" id="ur-balance"></div>'
 +'<div id="ur-create-box">'
 +'<p class="note">• حساب رایگان است (۳۰ گیگ سهمیه روزانه) و بدون ایمیل و رمز ساخته می‌شود.<br>'
 +'<a href="https://ur.io/terms" target="_blank" rel="noopener">قوانین (ur.io/terms)</a> · '
 +'<a href="https://ur.io/privacy" target="_blank" rel="noopener">حریم خصوصی (ur.io/privacy)</a></p>'
 +'<label class="chk"><input type="checkbox" id="ur-terms"> قوانین استفاده و حریم خصوصی URnetwork را می‌پذیرم</label>'
 +'<div style="margin-top:8px"><button class="btn primary" id="ur-create" type="button">ساخت حساب رایگان روی مودم</button></div>'
 +'</div>'
 +'<div id="ur-account-box" style="display:none;margin-top:10px">'
 +'<div style="display:flex;gap:8px;flex-wrap:wrap">'
 +'<button class="btn sm" id="ur-seed-show" type="button">نمایش عبارت بازیابی</button>'
 +'<button class="btn sm" id="ur-balance-btn" type="button">موجودی</button></div>'
 +'<pre class="note" id="ur-seed" style="display:none;white-space:pre-wrap;word-break:break-word" dir="ltr"></pre>'
 +'</div>'
 +'<h4>کشور خروج</h4>'
 +'<label class="fld">Best / کشور<select class="input" id="ur-country"></select></label>'
 +'<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px">'
 +'<button class="btn sm" id="ur-locations-btn" type="button">به‌روزرسانی لیست کشورها</button></div>'
 +'<label class="chk" style="margin-top:10px"><input type="checkbox" id="ur-blocker"> مسدودکنندهٔ تبلیغات و ردیاب (blocker)</label>'
 +'<h4>ورود با عبارت بازیابی قبلی</h4>'
 +'<textarea class="input" id="ur-restore-in" rows="2" dir="ltr" placeholder="recovery phrase (فقط روی مودم)"></textarea>'
 +'<div style="margin-top:6px"><button class="btn sm" id="ur-restore" type="button">ورود با عبارت بازیابی</button></div>'
 +'<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px">'
 +'<button class="btn" id="ur-save" type="button">ذخیره روی مودم</button>'
 +'<button class="btn primary" id="ur-connect" type="button">اتصال</button>'
 +'<button class="btn" id="ur-disconnect" type="button">قطع</button></div>'
 +'<div class="note" id="ur-msg"></div>'
 +'</div></div></div>';
}
function fillCountries(list,selected){
 var sel=document.getElementById('ur-country');if(!sel)return;
 var cur=selected||sel.value||'best';
 sel.innerHTML='<option value="best">🌐 Best (Automatic) / بهترین خودکار</option>'
  +list.map(function(c){
    var v=c.code+'|'+c.id+'|'+c.name;
    return '<option value="'+esc(v)+'">'+flag(c.code)+' '+esc(c.name)
      +(c.providers?' · '+c.providers+' provider':'')+'</option>';}).join('');
 var opts=Array.prototype.map.call(sel.options,function(o){return o.value;});
 var match=opts.filter(function(v){return v===cur||v.split('|')[0]===cur;})[0];
 sel.value=match||'best';
}
function refresh(){
 return ctl(['urnetwork-status']).then(function(out){
  var j={};try{j=JSON.parse(out);}catch(e){}
  var st=document.getElementById('ur-status');
  if(st)st.textContent=j.account
    ?('حساب روی مودم هست'+(j.account_name?' ('+j.account_name+')':'')
      +(j.running?' · هسته در حال اجرا · provider: '+(j.providers||0):'')
      +' · کشور: '+(j.country==='best'?'Best':String(j.country||'').toUpperCase()))
    :'هنوز حسابی روی مودم نیست؛ قوانین را بپذیرید و حساب رایگان بسازید.';
  var cb=document.getElementById('ur-create-box'),ab=document.getElementById('ur-account-box');
  if(cb)cb.style.display=j.account?'none':'';
  if(ab)ab.style.display=j.account?'':'none';
  var bl=document.getElementById('ur-blocker');if(bl)bl.checked=!!j.blocker;
  var sel=document.getElementById('ur-country');
  if(sel&&j.country&&j.country!=='best'){
    var opts=Array.prototype.map.call(sel.options,function(o){return o.value;});
    var m=opts.filter(function(v){return v.split('|')[0]===j.country;})[0];
    if(m)sel.value=m;
  }else if(sel)sel.value='best';
  if(j.account)balance();
  return j;
 }).catch(function(e){msg(String(e));});
}
function balance(){
 return ctl(['urnetwork-balance']).then(function(out){
  var j={};try{j=JSON.parse(out);}catch(e){}
  var el=document.getElementById('ur-balance');if(!el)return;
  if(j.account&&j.total!==undefined&&!j.error){
    el.textContent='موجودی: '+gb(j.remaining)+' مانده از '+gb(j.total)
      +' · مصرف‌شده '+gb(j.used)+(j.reset?' · ریست: '+j.reset:'');
  }else if(j.error){el.textContent='موجودی خوانده نشد: '+j.error;}
 }).catch(function(){});
}
function locations(){
 msg('در حال گرفتن لیست کشورها…');
 return ctl(['urnetwork-locations']).then(function(out){
  var list=[];try{list=JSON.parse(out);}catch(e){}
  if(list&&list.length){fillCountries(list);msg('لیست کشورها به‌روز شد ('+list.length+' کشور).');}
  else msg('لیست زنده نیامد؛ لیست داخلی نمایش داده می‌شود.');
  refresh();
 }).catch(function(){msg('لیست زنده نیامد؛ لیست داخلی نمایش داده می‌شود.');});
}
function save(){
 var sel=document.getElementById('ur-country');
 var v=sel?sel.value:'best';
 var parts=v==='best'?['best','','']:v.split('|');
 var text='country='+parts[0]+'\nlocation_id='+(parts[1]||'')
   +'\ncountry_name='+(parts[2]||'')+'\nblocker='
   +(document.getElementById('ur-blocker').checked?'1':'0')+'\n';
 return fs.write('/tmp/narcic-engine.txt',text).then(function(){
  return ctl(['engine-config-save','urnetwork']);
 }).then(function(out){msg(String(out||'ذخیره شد').trim());return true;})
 .catch(function(e){msg('ذخیره نشد: '+e);return false;});
}
function poll(tries){
 if(tries<=0){msg('اتصال در مهلت مقرر تأیید نشد؛ لاگ را ببینید.');return;}
 ctl(['status-json']).then(function(out){
  var j={};try{j=JSON.parse(out);}catch(e){}
  if(j.enabled&&j.engine==='urnetwork'&&j.connect_state==='ok'){
    msg('متصل شد ✓ خروج واقعی: '+(j.exit_loc||'')+' '+(j.exit_city||''));refresh();return;}
  if(j.connect_state==='error'){msg('خطا: '+(j.connect_msg||'اتصال نشد'));return;}
  msg('در حال اتصال… '+((j.connect_pct||0)>0?j.connect_pct+'% ':'')+(j.connect_msg||''));
  setTimeout(function(){poll(tries-1);},3000);
 }).catch(function(){setTimeout(function(){poll(tries-1);},3000);});
}
function wire(){
 var c=document.getElementById('ur-create');
 if(c)c.onclick=function(){
  if(!document.getElementById('ur-terms').checked){
    msg('اول قوانین URnetwork را بپذیرید.');return;}
  msg('در حال ساخت حساب روی مودم…');
  ctl(['urnetwork-create','terms-accepted']).then(function(out){
    msg(String(out).trim());refresh();locations();
  }).catch(function(e){msg(String(e));});
 };
 var ss=document.getElementById('ur-seed-show');
 if(ss)ss.onclick=function(){
  var pre=document.getElementById('ur-seed');
  if(pre.style.display!=='none'){pre.style.display='none';pre.textContent='';return;}
  ctl(['urnetwork-seed']).then(function(out){
    pre.textContent=String(out).trim();pre.style.display='';
  }).catch(function(e){msg(String(e));});
 };
 var bb=document.getElementById('ur-balance-btn');if(bb)bb.onclick=balance;
 var lb=document.getElementById('ur-locations-btn');if(lb)lb.onclick=locations;
 var rs=document.getElementById('ur-restore');
 if(rs)rs.onclick=function(){
  var ta=document.getElementById('ur-restore-in');
  var text=ta?ta.value.trim():'';
  if(!text){msg('عبارت بازیابی خالی است.');return;}
  fs.write('/tmp/narcic-urnetwork-seed.txt',text).then(function(){
    return ctl(['urnetwork-restore']);
  }).then(function(out){msg(String(out).trim());if(ta)ta.value='';refresh();})
  .catch(function(e){msg(String(e));});
 };
 var sv=document.getElementById('ur-save');if(sv)sv.onclick=save;
 var cn=document.getElementById('ur-connect');
 if(cn)cn.onclick=function(){
  save().then(function(ok){if(!ok)return;
   document.querySelectorAll('input[name="nrc-eng"]').forEach(function(r){r.checked=(r.value==='urnetwork');});
   msg('در حال اتصال URnetwork…');
   ctl(['engine-connect-bg','urnetwork']).then(function(){poll(80);})
    .catch(function(e){msg('شروع اتصال نشد: '+e);});
  });
 };
 var dc=document.getElementById('ur-disconnect');
 if(dc)dc.onclick=function(){
  ctl(['stop']).then(function(){msg('قطع شد؛ اینترنت مستقیم برگشت.');refresh();});};
}
function ensurePage(){
 if(document.getElementById('page-eng-urnetwork'))return;
 var host=document.querySelector('.nrc2 .content')||document.querySelector('.content')
   ||document.querySelector('.nrc2')||document.body;
 var wrap=document.createElement('div');wrap.innerHTML=pageHtml();
 host.appendChild(wrap.firstChild);
 fillCountries(CURATED.map(function(c){return{code:c[0],id:c[1],name:c[2]};}));
 wire();
}
function openPage(){
 ensurePage();
 document.querySelectorAll('.page').forEach(function(pg){
  pg.classList.toggle('on',pg.getAttribute('data-page')==='eng-urnetwork');});
 var pt=document.getElementById('page-title');if(pt)pt.textContent='URnetwork';
 document.querySelectorAll('.nav-btn').forEach(function(b){b.classList.remove('on');});
 var sb=document.getElementById('sidebar');if(sb)sb.classList.remove('open');
 var p=document.getElementById('page-eng-urnetwork');
 if(p){p.classList.add('on');try{p.scrollIntoView();}catch(e){}}
 refresh();
}
function injectRow(){
 var list=document.getElementById('eng-list');
 if(!list||list.querySelector('[data-eng="urnetwork"]'))return !!list;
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
  ev.stopPropagation();openPage();});
 return true;
}
var tries=0;
var iv=setInterval(function(){
 tries++;
 if(injectRow()||tries>60)clearInterval(iv);
},500);
var prevGear=window.nrcExtraGear;
window.nrcExtraGear=function(id){
 if(id==='urnetwork'){openPage();return true;}
 return prevGear?prevGear(id):false;
};
})();
