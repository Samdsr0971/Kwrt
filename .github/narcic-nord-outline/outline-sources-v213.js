
/* nrc-outline-sources-v213: Valid NarcicGateway Outline built-in
   sources (OutlineModels.kt BUILT_IN + OutlineSyncClient.kt):
   Shadowmere + public GitHub ss lists, server list, ping, select.
   Public servers are third-party; personal key stays separate. */
(function(){
function esc(x){return String(x==null?'':x).replace(/[&<>\"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function flagImg(cc){
 if(!cc||String(cc).length!==2)return '<span>🌐</span>';
 return '<img src="/luci-static/resources/narcic/flags/'+String(cc).toLowerCase()+'.png" alt="" style="width:22px;height:16px;border-radius:3px;vertical-align:middle" onerror="this.outerHTML=\'🌐\'">';
}
function msg(t){var e=document.getElementById('outline-src-msg');if(e)e.textContent=t||'';}
function renderServers(j){
 var box=document.getElementById('outline-servers');if(!box)return;
 var list=(j&&j.servers)||[];
 if(!list.length){box.innerHTML='<div class="note">سروری نیست؛ همگام‌سازی منابع را بزنید.</div>';return;}
 box.innerHTML='<div class="note">'+esc(j.total)+' سرور از منابع داخلی Outline (نمایش ۱۵۰ تای اول)</div>'
  +list.map(function(s){
   return '<div class="eng-row" style="align-items:center">'+flagImg(s.code)
   +'<div style="flex:1"><b>'+esc(s.name||s.server)+'</b> <span class="chip">'+esc(s.source)+'</span>'
   +'<div class="note" dir="ltr">'+esc(s.server)+':'+esc(s.port)+'</div></div>'
   +'<span class="chip" id="outline-ping-'+esc(s.id)+'"></span>'
   +'<button class="btn sm outline-ping-btn" type="button" data-id="'+esc(s.id)+'">⚡ پینگ</button>'
   +'<button class="btn sm primary outline-select-btn" type="button" data-id="'+esc(s.id)+'">انتخاب</button></div>';
  }).join('');
 box.querySelectorAll('.outline-ping-btn').forEach(function(b){
  b.onclick=function(){
   var id=b.getAttribute('data-id');var chip=document.getElementById('outline-ping-'+id);
   if(chip)chip.textContent='…';
   ctl(['outline-ping',id]).then(function(out){
    var r={};try{r=JSON.parse(out);}catch(e){}
    if(chip)chip.textContent=r.ok?(r.ms+' ms'):'fail';
   }).catch(function(){if(chip)chip.textContent='fail';});
  };
 });
 box.querySelectorAll('.outline-select-btn').forEach(function(b){
  b.onclick=function(){
   msg('در حال ذخیره این سرور روی مودم…');
   ctl(['outline-select',b.getAttribute('data-id')]).then(function(out){
    msg(String(out||'').trim()+' حالا «اتصال» را بزنید.');
   }).catch(function(e){msg('انتخاب سرور نشد: '+e);});
  };
 });
}
function loadServers(){
 return ctl(['outline-servers']).then(function(out){
  var j={};try{j=JSON.parse(out);}catch(e){}
  if(j.error){msg(j.error);renderServers({servers:[]});return;}
  renderServers(j);
 }).catch(function(e){msg('لیست سرورهای Outline خوانده نشد: '+e);});
}
function enhanceOutline(){
 var page=document.getElementById('page-eng-outline');
 if(!page||page.querySelector('#outline-sync'))return;
 var card=page.querySelector('.card-b')||page;
 var div=document.createElement('div');
 div.innerHTML='<h4>سرورهای داخلی Outline</h4>'
  +'<p class="note">منابع طبق سورس NarcicGateway: Shadowmere و لیست‌های عمومی GitHub. '
  +'سرورهای عمومی را اشخاص ثالث اداره می‌کنند؛ برای کار حساس کلید شخصی بزنید.</p>'
  +'<div style="display:flex;gap:8px;flex-wrap:wrap">'
  +'<button class="btn sm" id="outline-sync" type="button">همگام‌سازی منابع Outline</button></div>'
  +'<div id="outline-servers" style="margin-top:10px"></div>'
  +'<div class="note" id="outline-src-msg"></div>';
 card.appendChild(div);
 document.getElementById('outline-sync').onclick=function(){
  msg('در حال همگام‌سازی منابع Outline از Shadowmere و GitHub…');
  ctl(['outline-sync']).then(function(out){
   msg(String(out||'').trim());return loadServers();
  }).catch(function(e){msg('همگام‌سازی نشد: '+e);});
 };
 loadServers();
}
var prevGear3=window.nrcExtraGear;
window.nrcExtraGear=function(id){
 var r=prevGear3?prevGear3(id):false;
 if(id==='outline'){setTimeout(enhanceOutline,50);return true;}
 return r;
};
})();
