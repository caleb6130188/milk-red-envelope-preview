/* 梦角拼字卡：复用现有自定义字卡库。 */
(function () {
 const esc=v=>String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 function pool(){
  let disabled=new Set(),groups=new Set();
  try{disabled=new Set(JSON.parse(localStorage.getItem('disabledReplyItems')||'[]'));}catch(e){}
  (window.customReplyGroups||[]).forEach(g=>{if(g&&g.disabled&&Array.isArray(g.items))g.items.forEach(x=>groups.add(x));});
  const source=Array.isArray(window._customReplies)?window._customReplies:(typeof customReplies!=='undefined'?customReplies:[]);
  return source.filter(x=>typeof x==='string'&&x.trim()&&!disabled.has(x)&&!groups.has(x)).map(x=>x.trim());
 }
 const rand=(a,b)=>a+Math.floor(Math.random()*(b-a+1));
 function arrange(cards){
  const rank=x=>{x=String(x);if(/^(我|你|我们|梦角|今天|明天|其实|现在|有时候|因为|如果)/.test(x))return 0;if(/^(很|特别|真的|有点|一直|总是|非常|好像)/.test(x))return 1;if(/(想|喜欢|希望|觉得|感觉|可以|愿意|陪|抱抱|一起)/.test(x))return 2;if(/[，。！？…～,.!?]$/.test(x))return 4;return 3;};
  return cards.map((card,i)=>({card,i,r:rank(card),t:Math.random()})).sort((a,b)=>a.r-b.r||a.t-b.t).map(x=>x.card);
 }
 window.createPartnerWordCardData=function(forceMode){
  if(typeof settings==='undefined'||settings.wordCardEnabled===false)return null;
  const p=pool();if(!p.length)return null;
  const f=settings.wordCardFreeEnabled!==false,r=settings.wordCardRandomEnabled!==false;if(!f&&!r)return null;
  let mode=forceMode||(f&&r?(Math.random()<.5?'free':'random'):(f?'free':'random'));
  if(mode==='free'&&!f)mode='random';if(mode==='random'&&!r)mode='free';
  const min=Math.max(1,Math.min(12,Math.floor(Number(settings.wordCardMin)||2))),max=Math.max(min,Math.min(12,Math.floor(Number(settings.wordCardMax)||6)));
  const chosen=Array.from({length:rand(min,max)},()=>p[Math.floor(Math.random()*p.length)]);
  const ordered=mode==='free'?arrange(chosen):chosen;
  const lines=[];
  if(settings.wordCardMultiLineEnabled!==false&&ordered.length>=4&&Math.random()<.35){const n=Math.min(3,rand(2,Math.ceil(ordered.length/2))),size=Math.ceil(ordered.length/n);for(let i=0;i<ordered.length;i+=size)lines.push(ordered.slice(i,i+size));}
  else lines.push(ordered);
  return {mode,lines};
 };
 window.renderWordCardMessageHTML=function(msg){
  const rows=(msg.wordCardLines||[]).map(line=>'<div class="word-card-line">'+line.map(x=>'<span class="word-card-tile">'+esc(x)+'</span>').join('')+'</div>').join('');
  return '<div class="word-card-message-inner"><div class="word-card-caption"><i class="fas fa-layer-group"></i><span>拼接字卡</span><span class="word-card-mode">'+(msg.wordCardMode==='random'?'随机拼接':'自由拼接')+'</span></div><div class="word-card-lines">'+rows+'</div></div>';
 };
})();

/* 自主发起：页面打开期间按随机间隔判断，关闭页面后自然暂停。 */
(function(){
 let timer=null;
 window.scheduleWordCardAutonomy=function(reset){
  if(timer){clearTimeout(timer);timer=null;}
  if(typeof settings==='undefined'||settings.wordCardEnabled===false||settings.wordCardAutonomousEnabled===false)return;
  const min=Math.max(1,Math.min(168,Number(settings.wordCardAutonomousIntervalMin)||6));
  const max=Math.max(min,Math.min(168,Number(settings.wordCardAutonomousIntervalMax)||18));
  const delay=(min+Math.random()*(max-min))*3600000;
  timer=setTimeout(()=>{
   const chance=Math.max(0,Math.min(100,Number(settings.wordCardAutonomousChance??35)))/100;
   if(settings.wordCardEnabled!==false&&settings.wordCardAutonomousEnabled!==false&&Math.random()<chance&&typeof window.createPartnerWordCardData==='function'){
    const data=window.createPartnerWordCardData();
    if(data&&data.lines&&data.lines.length){
     if(typeof showTypingIndicator==='function')showTypingIndicator();
     setTimeout(()=>{
      const text=data.lines.map(line=>line.join('')).join('\n');
      addMessage({id:Date.now()+Math.random(),sender:settings.partnerName||'对方',text,timestamp:new Date(),status:'received',favorited:false,note:null,type:'word_cards',wordCardLines:data.lines,wordCardMode:data.mode});
      if(typeof window._sendPartnerNotification==='function')window._sendPartnerNotification(settings.partnerName||'对方',text);
      if(typeof playSound==='function')playSound('message');
      const indicator=document.getElementById('typing-indicator-wrapper');if(indicator)indicator.style.display='none';
     },Math.max(1200,Math.min(8000,Number(settings.replyDelayMin)||3000)));
    }
   }
   window.scheduleWordCardAutonomy(false);
  },delay);
 };
 document.addEventListener('DOMContentLoaded',()=>window.scheduleWordCardAutonomy(false));
})();
