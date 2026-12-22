(function () {
'use strict';
const KEY='privateSplashCopy';
const DEFAULTS={topList:['A LITTLE WORLD, JUST FOR US'],bottomList:['无论天空如何变换，我们都在彼此身边']};
function clean(values,fallback){const result=Array.isArray(values)?values.filter(v=>typeof v==='string').map(v=>v.trim()).filter(Boolean):[];return result.length?result:fallback.slice();}
function readLists(){try{const saved=JSON.parse(localStorage.getItem(KEY)||'{}');return{topList:clean(Array.isArray(saved.topList)?saved.topList:(typeof saved.top==='string'?[saved.top]:DEFAULTS.topList),DEFAULTS.topList),bottomList:clean(Array.isArray(saved.bottomList)?saved.bottomList:(typeof saved.bottom==='string'?[saved.bottom]:DEFAULTS.bottomList),DEFAULTS.bottomList)};}catch(e){return{topList:DEFAULTS.topList.slice(),bottomList:DEFAULTS.bottomList.slice()};}}
function el(tag,text){const node=document.createElement(tag);if(text!==undefined)node.textContent=text;return node;}
function lines(value){return value.split(/\r?\n/).map(v=>v.trim()).filter(Boolean);}
function renderPanel(){
 const list=document.getElementById('custom-replies-list');if(!list)return;
 ['cr-toolbar','batch-ops-toolbar','add-custom-reply'].forEach(id=>{const node=document.getElementById(id);if(node)node.style.display='none';});
 const saved=readLists();list.innerHTML='';
 const panel=el('div');panel.style.cssText='display:flex;flex-direction:column;gap:14px;padding:14px 14px 24px;';
 const intro=el('div');intro.style.cssText='padding:14px 15px;border:1px solid rgba(var(--accent-color-rgb),.2);border-radius:14px;background:linear-gradient(135deg,rgba(var(--accent-color-rgb),.1),rgba(var(--accent-color-rgb),.025));';
 const heading=el('div','开屏文案库');heading.style.cssText='font-size:13px;font-weight:650;color:var(--text-primary);margin-bottom:6px;';
 const note=el('div','上下两组文案分别管理。每行是一条文案；每次开屏时，两组各自独立等概率随机抽取一条，允许重复抽中。');note.style.cssText='font-size:11px;line-height:1.7;color:var(--text-secondary);';intro.append(heading,note);panel.appendChild(intro);
 function editor(title,hint,values,id){const label=el('label');label.style.display='block';const caption=el('span',title+'（每行一条）');caption.style.cssText='display:block;font-size:12px;font-weight:600;color:var(--text-primary);margin-bottom:7px;';const area=el('textarea');area.id=id;area.rows=5;area.value=values.join('\n');area.placeholder=hint;area.spellcheck=false;area.style.cssText='width:100%;box-sizing:border-box;padding:11px 12px;border:1px solid var(--border-color);border-radius:10px;background:var(--primary-bg);color:var(--text-primary);font:13px/1.7 var(--font-family);outline:none;resize:vertical;';label.append(caption,area);return{label,area};}
 const top=editor('上方文字库',DEFAULTS.topList[0],saved.topList,'private-splash-top-list');
 const bottom=editor('下方文字库',DEFAULTS.bottomList[0],saved.bottomList,'private-splash-bottom-list');panel.append(top.label,bottom.label);
 const actions=el('div');actions.style.cssText='display:flex;gap:8px;';
 const save=el('button','保存文案库');save.type='button';save.className='modal-btn modal-btn-primary';save.style.flex='1';
 const reset=el('button','恢复默认');reset.type='button';reset.className='modal-btn modal-btn-secondary';reset.style.flex='1';actions.append(save,reset);panel.appendChild(actions);
 const feedback=el('div');feedback.setAttribute('aria-live','polite');feedback.style.cssText='min-height:16px;font-size:11px;color:var(--text-secondary);text-align:center;';panel.appendChild(feedback);list.appendChild(panel);
 save.addEventListener('click',()=>{const topList=lines(top.area.value),bottomList=lines(bottom.area.value);if(!topList.length||!bottomList.length){feedback.textContent='上下两组都至少保留一条文案哦。';return;}try{localStorage.setItem(KEY,JSON.stringify({topList,bottomList}));if(typeof window.applyPrivateSplashCopy==='function')window.applyPrivateSplashCopy();feedback.textContent='已保存！下次开屏将分别随机抽取上下文案。';if(typeof showNotification==='function')showNotification('开屏文案库已保存','success');}catch(e){feedback.textContent='保存失败，请检查浏览器存储空间。';}});
 reset.addEventListener('click',()=>{top.area.value=DEFAULTS.topList.join('\n');bottom.area.value=DEFAULTS.bottomList.join('\n');try{localStorage.removeItem(KEY);if(typeof window.applyPrivateSplashCopy==='function')window.applyPrivateSplashCopy();feedback.textContent='已恢复默认文案库。';if(typeof showNotification==='function')showNotification('已恢复开屏默认文案','success');}catch(e){feedback.textContent='恢复默认失败，请重试。';}});
}
function appendTab(){
 if(typeof currentMajorTab==='undefined'||currentMajorTab!=='atmosphere')return;
 const container=document.getElementById('cr-sub-tabs');if(!container||container.querySelector('[data-id="splash-copy"]'))return;
 const button=el('button','开场动画');button.type='button';button.className='reply-tab-btn';button.dataset.id='splash-copy';button.dataset.mode='text';
 if(currentSubTab==='splash-copy')button.classList.add('active');
 button.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();currentSubTab='splash-copy';if(typeof _batchModeActive!=='undefined')_batchModeActive=false;if(typeof _batchSelectedIndices!=='undefined')_batchSelectedIndices.clear();if(typeof _activeGroupFilter!=='undefined')_activeGroupFilter=null;if(typeof _searchVisible!=='undefined')_searchVisible=false;if(typeof _searchQuery!=='undefined')_searchQuery='';if(typeof renderReplyLibrary==='function')renderReplyLibrary();});
 container.appendChild(button);
}
if(typeof window.renderReplyLibrary==='function'&&!window.renderReplyLibrary.__splashCopyWrapped){
 const original=window.renderReplyLibrary;
 const wrapped=function(){if(typeof currentMajorTab!=='undefined'&&currentMajorTab==='atmosphere'&&currentSubTab==='intros')currentSubTab='splash-copy';original.apply(this,arguments);appendTab();if(typeof currentMajorTab!=='undefined'&&currentMajorTab==='atmosphere'&&currentSubTab==='splash-copy'){const tab=document.querySelector('#cr-sub-tabs [data-id="splash-copy"]');if(tab)tab.classList.add('active');renderPanel();}};
 wrapped.__splashCopyWrapped=true;window.renderReplyLibrary=wrapped;
}
window.renderSplashCopySettings=renderPanel;
})();