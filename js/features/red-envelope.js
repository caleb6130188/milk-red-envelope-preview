(function () {
  'use strict';
  const DEFAULTS = { redEnvelopeMin: 0.01, redEnvelopeMax: 200, redEnvelopeChance: 20, redEnvelopeReturnChanceMin: 5, redEnvelopeReturnChanceMax: 30, redEnvelopeReplyDelayMin: 5, redEnvelopeReplyDelayMax: 43200 };
  const money = n => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  const setting = (k) => {
    if (!settings || settings[k] == null || settings[k] === '') settings[k] = DEFAULTS[k];
    return Number(settings[k]);
  };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function save() { if (typeof throttledSaveData === 'function') throttledSaveData(); }
  function partnerName() { return String(settings.partnerName || '梦角'); }
  function greetingPool() {
    const source = typeof customReplies !== 'undefined' && Array.isArray(customReplies) ? customReplies : [];
    let disabled = new Set();
    try { disabled = new Set(JSON.parse(localStorage.getItem('disabledReplyItems') || '[]')); } catch (e) {}
    return source.map(x => typeof x === 'string' ? x : x && (x.text || x.content || x.reply || x.value) || '')
      .map(x => String(x).trim()).filter(x => x && !disabled.has(x));
  }
  function randomGreeting() {
    const exclusive = Array.isArray(settings.redEnvelopeGreetingCards)
      ? settings.redEnvelopeGreetingCards.map(x => String(x || '').trim()).filter(Boolean) : [];
    const exclusiveSet = new Set(exclusive);
    const regular = greetingPool().filter(x => !exclusiveSet.has(x));
    if (!exclusive.length && !regular.length) return '';
    let pool;
    if (!exclusive.length) pool = regular;
    else if (!regular.length) pool = exclusive;
    else pool = Math.random() < 0.7 ? exclusive : regular;
    return pool[Math.floor(Math.random() * pool.length)] || '';
  }
  function randomAmount() {
    const min = Math.max(0.01, money(setting('redEnvelopeMin')));
    const max = Math.max(min, money(setting('redEnvelopeMax')));
    const a = Math.round(min * 100), b = Math.round(max * 100);
    return (a + Math.floor(Math.random() * (b - a + 1))) / 100;
  }
  function refresh() { if (typeof renderMessages === 'function') renderMessages(true); save(); }
  function addEnvelope(sender, amount, greeting) {
    const msg = { id: 'redenv_' + Date.now() + '_' + Math.random().toString(36).slice(2,8), sender, nameSnapshot: { partner: partnerName(), forMe: String(settings.nicknameForMeCurrent || '你') }, type: 'red_envelope', amount: money(amount), greeting: String(greeting), status: 'unclaimed', timestamp: new Date(), favorited: false, replyTo: null };
    if (typeof addMessage === 'function') addMessage(msg);
    save();
    if (typeof playSound === 'function') playSound('message');
    if (sender === 'user') {
      maybeReturn(msg.id);
      if (typeof window._schedulePartnerResponseForUserMessage === 'function') window._schedulePartnerResponseForUserMessage();
    }
    return msg;
  }
  function maybeReturn(id) {
    // 对方的处理完全由系统随机决定：每次红包独立抽取退回概率，再随机判定收下或退回。
    const low = Math.max(0, Math.min(100, setting('redEnvelopeReturnChanceMin')));
    const high = Math.max(low, Math.min(100, setting('redEnvelopeReturnChanceMax')));
    const returnChance = low + Math.random() * (high - low);
    const shouldReturn = Math.random() * 100 < returnChance;
    const delayMin = Math.max(5, Math.min(43200, setting('redEnvelopeReplyDelayMin')));
    const delayMax = Math.max(delayMin, Math.min(43200, setting('redEnvelopeReplyDelayMax')));
    const delayMs = (delayMin + Math.random() * (delayMax - delayMin)) * 1000;
    window.setTimeout(() => {
      const msg = messages.find(x => String(x.id) === String(id));
      if (!msg || msg.sender !== 'user' || msg.status !== 'unclaimed') return;
      msg.status = shouldReturn ? 'returned' : 'claimed';
      msg[shouldReturn ? 'returnedAt' : 'claimedAt'] = new Date();
      refresh();
      if (shouldReturn && typeof showNotification === 'function') showNotification(partnerName() + '退回了你的红包', 'info', 2600);
    }, delayMs);
  }
  window.maybeSendRandomRedEnvelope = function () {
    const greeting = randomGreeting();
    if (!greeting) return;
    if (Math.random() * 100 >= Math.max(0, Math.min(100, setting('redEnvelopeChance')))) return;
    window._pendingPartnerRedEnvelope = { amount: randomAmount(), greeting, createdAt: Date.now() };
  };
  window.addPartnerRedEnvelope = function(amount, greeting) { addEnvelope(null, amount, greeting); };
  function ensureModal() {
    if (document.getElementById('red-envelope-modal')) return;
    const modal = document.createElement('div');
    modal.id = 'red-envelope-modal'; modal.className = 'red-envelope-modal';
    modal.innerHTML = '<div class="red-envelope-dialog"><div class="red-envelope-dialog-head"><strong>发红包</strong><button type="button" data-close>×</button></div><label>金额（元）<input id="red-envelope-amount" type="number" min="0.01" step="0.01" value="8.88"></label><label>祝福语<input id="red-envelope-greeting" type="text" maxlength="120" placeholder="写一句祝福语"></label><div class="red-envelope-dialog-actions"><button type="button" data-close>取消</button><button type="button" id="red-envelope-send">发送红包</button></div></div>';
    document.body.appendChild(modal);
    modal.addEventListener('click', e => { if (e.target === modal || e.target.closest('[data-close]')) modal.classList.remove('open'); });
    modal.querySelector('#red-envelope-send').addEventListener('click', () => {
      const amount = money(document.getElementById('red-envelope-amount').value);
      const greeting = document.getElementById('red-envelope-greeting').value.trim();
      if (!Number.isFinite(amount) || amount < 0.01 || !greeting) { if (typeof showNotification === 'function') showNotification('请填写有效金额和祝福语', 'warning'); return; }
      addEnvelope('user', amount, greeting); modal.classList.remove('open');
      if (typeof showNotification === 'function') showNotification('红包已发送', 'success');
    });
  }
  function openSend() { ensureModal(); document.getElementById('red-envelope-modal').classList.add('open'); }
  function ensureDecisionModal() {
    if (document.getElementById('red-envelope-decision')) return;
    const el = document.createElement('div'); el.id = 'red-envelope-decision'; el.className = 'red-envelope-modal';
    el.innerHTML = '<div class="red-envelope-dialog red-envelope-decision-dialog"><button class="red-envelope-close" type="button" data-close aria-label="关闭">×</button><div class="red-envelope-decor"><span>✦</span><span class="red-envelope-seal"><i class="fas fa-envelope-open"></i></span><span>✦</span></div><h2 id="re-decision-title">梦角给你发了一个红包</h2><div class="red-envelope-divider"><span>✦</span></div><p id="re-decision-greeting" class="red-envelope-decision-greeting"></p><div class="red-envelope-detail-amount"><small>红包金额</small><strong id="re-decision-amount">¥0.00</strong></div><div class="red-envelope-dialog-actions red-envelope-decision-actions"><button type="button" data-return>退回红包</button><button type="button" id="re-accept">接收红包</button></div></div>';
    document.body.appendChild(el);
    el.addEventListener('click', e => { if (e.target === el || e.target.closest('[data-close]')) el.classList.remove('open'); });
    el.querySelector('#re-accept').addEventListener('click', () => settle('claimed'));
    el.querySelector('[data-return]').addEventListener('click', () => settle('returned'));
  }
  let activeId = null;
  function settle(status) {
    const msg = messages.find(x => String(x.id) === String(activeId));
    if (!msg || msg.status !== 'unclaimed') return;
    msg.status = status; msg[status === 'claimed' ? 'claimedAt' : 'returnedAt'] = new Date();
    document.getElementById('red-envelope-decision').classList.remove('open');
    refresh();
    if (typeof showNotification === 'function') showNotification(status === 'claimed' ? '已收下红包' : '已退回' + partnerName() + '的红包', 'success', 2400);
  }
  function openDecision(card) {
    const msg = messages.find(x => String(x.id) === String(card.dataset.envelopeId));
    if (!msg || msg.sender === 'user') return; // 自己发出的红包不可点击，也不能代替对方处理。
    if (msg.status !== 'unclaimed') {
      if (typeof showNotification === 'function') showNotification(msg.status === 'returned' ? '你已退回这个红包' : '这个红包已处理', 'info');
      return;
    }
    ensureDecisionModal(); activeId = msg.id;
    document.getElementById('re-decision-title').textContent = partnerName() + '给你发了一个红包';
    document.getElementById('re-decision-greeting').textContent = msg.greeting || '';
    document.getElementById('re-decision-amount').textContent = '¥' + money(msg.amount).toFixed(2);
    document.getElementById('red-envelope-decision').classList.add('open');
  }
  document.addEventListener('click', e => {
    const card = e.target.closest && e.target.closest('.red-envelope-card');
    if (!card) return;
    e.preventDefault(); e.stopPropagation(); openDecision(card);
  }, true);
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const card = e.target.closest && e.target.closest('.red-envelope-card');
    if (!card) return;
    e.preventDefault(); e.stopPropagation(); openDecision(card);
  }, true);
  function ensureSettingsModal() {
    if (document.getElementById('red-envelope-settings')) return;
    const el = document.createElement('div'); el.id = 'red-envelope-settings'; el.className = 'red-envelope-modal';
    el.innerHTML = '<div class="red-envelope-dialog"><div class="red-envelope-dialog-head"><strong>红包设置</strong><button type="button" data-close>×</button></div><p class="red-envelope-help">每次发送普通消息、红包或礼物后独立判定。祝福语按 70% 红包专属字卡、30% 主字卡库其他字卡混合随机；两边均无可用内容时不会触发。</p><label>最低金额（元）<input id="re-min" type="number" min="0.01" step="0.01"></label><label>最高金额（元）<input id="re-max" type="number" min="0.01" step="0.01"></label><label>对方发红包概率（%）<input id="re-chance" type="number" min="0" max="100"></label><label>对方退回红包概率下限（%）<input id="re-return-min" type="number" min="0" max="100"></label><label>对方退回红包概率上限（%）<input id="re-return-max" type="number" min="0" max="100"></label><label>对方处理红包最短等待时间（秒）<input id="re-delay-min" type="number" min="5" max="43200"></label><label>对方处理红包最长等待时间（秒）<input id="re-delay-max" type="number" min="5" max="43200"></label><p class="red-envelope-help">每次处理都会在这个时间范围内随机等待；设为相同数值则固定等待该时长。</p><label>对方每轮发送消息条数下限<input id="re-count-min" type="number" min="1" max="20"></label><label>对方每轮发送消息条数上限<input id="re-count-max" type="number" min="1" max="20"></label><p class="red-envelope-help">红包也算一条消息；每轮总数会在此范围内随机决定。</p><div class="red-envelope-dialog-actions"><button type="button" data-close>取消</button><button type="button" id="re-save">保存设置</button></div></div>';
    document.body.appendChild(el);
    el.addEventListener('click', e => { if (e.target === el || e.target.closest('[data-close]')) el.classList.remove('open'); });
    el.querySelector('#re-save').addEventListener('click', () => {
      const min = money(document.getElementById('re-min').value), max = money(document.getElementById('re-max').value);
      const chance = Number(document.getElementById('re-chance').value), rmin = Number(document.getElementById('re-return-min').value), rmax = Number(document.getElementById('re-return-max').value), dmin = Number(document.getElementById('re-delay-min').value), dmax = Number(document.getElementById('re-delay-max').value), cmin = Number(document.getElementById('re-count-min').value), cmax = Number(document.getElementById('re-count-max').value);
      if (!Number.isFinite(min) || !Number.isFinite(max) || min < 0.01 || max < min || [chance,rmin,rmax].some(x => !Number.isFinite(x) || x < 0 || x > 100) || rmax < rmin || !Number.isFinite(dmin) || !Number.isFinite(dmax) || dmin < 5 || dmin > 43200 || dmax < 5 || dmax > 43200 || dmax < dmin || !Number.isInteger(cmin) || !Number.isInteger(cmax) || cmin < 1 || cmax > 20 || cmax < cmin) { if (typeof showNotification === 'function') showNotification('请检查金额、概率、等待时间和消息条数范围', 'warning'); return; }
      Object.assign(settings, {redEnvelopeMin:min,redEnvelopeMax:max,redEnvelopeChance:chance,redEnvelopeReturnChanceMin:rmin,redEnvelopeReturnChanceMax:rmax,redEnvelopeReplyDelayMin:dmin,redEnvelopeReplyDelayMax:dmax,partnerReplyCountMin:cmin,partnerReplyCountMax:cmax}); save();
      el.classList.remove('open'); if (typeof showNotification === 'function') showNotification('红包设置已保存', 'success');
    });
  }
  function openSettings() {
    ensureSettingsModal();
    [['re-min','redEnvelopeMin'],['re-max','redEnvelopeMax'],['re-chance','redEnvelopeChance'],['re-return-min','redEnvelopeReturnChanceMin'],['re-return-max','redEnvelopeReturnChanceMax'],['re-delay-min','redEnvelopeReplyDelayMin'],['re-delay-max','redEnvelopeReplyDelayMax'],['re-count-min','partnerReplyCountMin'],['re-count-max','partnerReplyCountMax']].forEach(([id,key]) => document.getElementById(id).value = setting(key, key === 'partnerReplyCountMax' ? 3 : 1));
    document.getElementById('red-envelope-settings').classList.add('open');
  }
  function installEntryPoints() {
    const openRedEnvelopeSettings = () => {
      const advanced = document.getElementById('advanced-modal');
      if (advanced) {
        if (typeof hideModal === 'function') {
          hideModal(advanced);
        } else {
          advanced.style.display = 'none';
        }
      }
      openSettings();
    };
    const entry = document.getElementById('red-envelope-settings-entry');
    if (entry && entry.dataset.bound !== 'true') {
      entry.dataset.bound = 'true';
      entry.addEventListener('click', openRedEnvelopeSettings);
      entry.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          openRedEnvelopeSettings();
        }
      });
      entry.style.cursor = 'pointer';
    }
    const old = document.getElementById('continue-btn');
    if (old && !document.getElementById('red-envelope-menu-btn')) {
      const btn = old.cloneNode(false); btn.id='red-envelope-menu-btn'; btn.title='更多'; btn.innerHTML='<i class="fas fa-ellipsis-h"></i>';
      btn.className=old.className; btn.setAttribute('aria-expanded','false'); btn.addEventListener('click', e => { e.stopPropagation(); let menu=document.getElementById('red-envelope-mini-menu'); if(menu && menu.classList.contains('open')) { menu.classList.remove('open'); btn.setAttribute('aria-expanded','false'); return; } if(!menu){menu=document.createElement('div');menu.id='red-envelope-mini-menu';menu.className='red-envelope-mini-menu';menu.innerHTML='<button type="button" id="red-envelope-menu-open">红包</button><button type="button" id="gift-menu-open">赠送礼物</button><button type="button" id="decision-menu-open">抉择</button>';document.body.appendChild(menu);menu.querySelector('#red-envelope-menu-open').addEventListener('click',()=>{menu.classList.remove('open');btn.setAttribute('aria-expanded','false');openSend();});menu.querySelector('#gift-menu-open').addEventListener('click',()=>{menu.classList.remove('open');btn.setAttribute('aria-expanded','false');if(typeof window.openGiftCenter==='function')window.openGiftCenter('library');});menu.querySelector('#decision-menu-open').addEventListener('click',()=>{menu.classList.remove('open');btn.setAttribute('aria-expanded','false');const decisionModal=document.getElementById('decision-menu-modal');if(decisionModal&&typeof showModal==='function')showModal(decisionModal);});} const r=btn.getBoundingClientRect();menu.style.position='fixed';const aboveSpace=Math.max(0,r.top-16);const belowSpace=Math.max(0,window.innerHeight-r.bottom-16);menu.style.maxHeight=Math.max(40,Math.max(aboveSpace,belowSpace)-8)+'px';menu.style.overflowY='auto';menu.classList.add('open');btn.setAttribute('aria-expanded','true');const mw=menu.offsetWidth||120;const mh=menu.offsetHeight||120;const left=Math.max(8,Math.min(window.innerWidth-mw-8,r.left+(r.width-mw)/2));const placeAbove=aboveSpace>=belowSpace;const top=placeAbove?Math.max(8,r.top-mh-8):Math.min(window.innerHeight-mh-8,r.bottom+8);menu.style.left=left+'px';menu.style.top=top+'px'; });
      old.replaceWith(btn);
    }
    const batch = document.getElementById('batch-btn'); if (batch) batch.style.display='none';
  }
  document.addEventListener('DOMContentLoaded',installEntryPoints);
  if (document.readyState !== 'loading') installEntryPoints();
})();