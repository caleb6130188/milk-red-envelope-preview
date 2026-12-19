(function () {
  'use strict';
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const list = () => Array.isArray(settings.giftLibrary) ? settings.giftLibrary : (settings.giftLibrary = []);
  const cards = () => Array.isArray(settings.giftGreetingCards) ? settings.giftGreetingCards : (settings.giftGreetingCards = []);
  const save = () => { if (typeof throttledSaveData === 'function') throttledSaveData(); };
  const partnerName = () => String(settings.partnerName || '梦角');
  const rand = a => a[Math.floor(Math.random() * a.length)];
  const byId = id => messages.find(m => String(m.id) === String(id));
  const refresh = () => { if (typeof renderMessages === 'function') renderMessages(true); save(); };
  const defaults = { giftEnabled: true, giftChance: 10, giftAcceptChance: 80, giftReplyDelayMin: 5, giftReplyDelayMax: 3600 };
  function setting(key) {
    if (settings[key] == null || settings[key] === '') settings[key] = defaults[key];
    return Number(settings[key]);
  }
  function imageMarkup(gift, cls) {
    if (gift.image && /^data:image\//i.test(gift.image)) return '<img class="' + cls + '" src="' + esc(gift.image) + '" alt="">';
    if (gift.image && /^https?:\/\//i.test(gift.image)) return '<img class="' + cls + '" src="' + esc(gift.image) + '" alt="">';
    return '<span class="' + cls + ' gift-emoji">' + esc(gift.emoji || gift.image || '🎁') + '</span>';
  }
  function ensureModal(id, html) {
    let el = document.getElementById(id);
    if (!el) { el = document.createElement('div'); el.id = id; el.className = 'gift-modal'; el.innerHTML = html; document.body.appendChild(el); }
    return el;
  }
  function openModal(id) { const el = document.getElementById(id); if (el) el.classList.add('open'); }
  function closeModal(id) { const el = document.getElementById(id); if (el) el.classList.remove('open'); }
  function makeMessage(sender, gift, greeting, status) {
    return {
      id: 'gift_' + Date.now() + '_' + Math.random().toString(36).slice(2, 9),
      sender: sender,
      type: 'gift',
      text: '',
      giftId: gift.id,
      giftSnapshot: { id: gift.id, name: gift.name, description: gift.description || '', category: gift.category || '', emoji: gift.emoji || '🎁', image: gift.image || '' },
      greeting: String(greeting || ''),
      status: status || 'pending',
      timestamp: new Date(),
      favorited: false,
      replyTo: null
    };
  }
  function scheduleOutgoing(msg) {
    const min = Math.max(5, Math.min(43200, setting('giftReplyDelayMin')));
    const max = Math.max(min, Math.min(43200, setting('giftReplyDelayMax')));
    const delay = (min + Math.random() * (max - min)) * 1000;
    msg.giftResolveAt = Date.now() + delay;
    msg.giftOutcome = Math.random() * 100 < setting('giftAcceptChance') ? 'accepted' : 'returned';
    save();
    const wait = Math.max(0, msg.giftResolveAt - Date.now());
    window.setTimeout(() => {
      const current = byId(msg.id);
      if (!current || current.status !== 'pending' || current.sender !== 'user') return;
      current.status = current.giftOutcome || 'accepted';
      current.settledAt = new Date();
      if (current.status === 'accepted') appendAcceptanceNotice(current, null);
      refresh();
      if (typeof showNotification === 'function') showNotification(partnerName() + (current.status === 'accepted' ? '收下了你的礼物' : '退回了你的礼物'), 'info', 2600);
    }, wait);
  }
  function sendGift(gift, greeting) {
    const msg = makeMessage('user', gift, greeting, 'pending');
    if (typeof addMessage === 'function') addMessage(msg);
    scheduleOutgoing(msg);
    if (typeof playSound === 'function') playSound('send');
    closeModal('gift-send-modal');
    closeModal('gift-center-modal');
    if (typeof showNotification === 'function') showNotification('礼物已送出', 'success');
  }
  window.maybeSendRandomGift = function () {
    if (settings.giftEnabled === false) return;
    const pool = list().filter(g => g && g.allowPartnerSend !== false);
    const greetings = cards().map(x => String(x || '').trim()).filter(Boolean);
    if (!pool.length || !greetings.length) return;
    if (Math.random() * 100 >= Math.max(0, Math.min(100, setting('giftChance')))) return;
    const gift = rand(pool), greeting = rand(greetings);
    window.setTimeout(() => {
      const msg = makeMessage(null, gift, greeting, 'pending');
      if (typeof addMessage === 'function') addMessage(msg);
      save();
      if (typeof playSound === 'function') playSound('message');
      if (typeof showNotification === 'function') showNotification('收到一份新礼物', 'success', 2200);
    }, 500);
  };
  function resolveDueOutgoing() {
    (Array.isArray(messages) ? messages : []).forEach(msg => {
      if (msg && msg.type === 'gift' && msg.sender === 'user' && msg.status === 'pending' && msg.giftResolveAt) {
        const wait = Math.max(0, Number(msg.giftResolveAt) - Date.now());
        window.setTimeout(() => {
          const current = byId(msg.id);
          if (!current || current.status !== 'pending') return;
          current.status = current.giftOutcome || 'accepted';
          current.settledAt = new Date();
          if (current.status === 'accepted') appendAcceptanceNotice(current, null);
          refresh();
        }, wait);
      }
    });
  }
  function appendAcceptanceNotice(original, accepter) {
    if (!original || original.acceptanceNoticeId) return;
    const gift = original.giftSnapshot || {};
    const notice = {
      id: 'gift_notice_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
      sender: accepter,
      type: 'gift_notice',
      text: '',
      giftSnapshot: { id: gift.id || original.giftId || '', name: gift.name || '礼物', emoji: gift.emoji || '🎁', image: gift.image || '' },
      noticeText: accepter === 'user' ? '你收下了礼物' : (partnerName() + '收下了礼物'),
      timestamp: new Date(),
      favorited: false,
      replyTo: null
    };
    original.acceptanceNoticeId = notice.id;
    messages.push(notice);
  }
  function settleIncoming(status) {
    const msg = byId(activeGiftId);
    if (!msg || msg.sender === 'user' || msg.status !== 'pending') return;
    msg.status = status;
    msg.settledAt = new Date();
    if (status === 'accepted') appendAcceptanceNotice(msg, 'user');
    closeModal('gift-decision-modal');
    refresh();
    if (typeof showNotification === 'function') showNotification(status === 'accepted' ? '已收下礼物，加入收藏' : '已退回礼物', 'success', 2200);
  }
  let activeGiftId = null;
  function openDecision(id) {
    const msg = byId(id);
    if (!msg || msg.sender === 'user') return;
    if (msg.status !== 'pending') {
      if (typeof showNotification === 'function') showNotification(msg.status === 'returned' ? '这份礼物已退回' : '这份礼物已处理', 'info');
      return;
    }
    activeGiftId = id;
    const gift = msg.giftSnapshot || {};
    ensureModal('gift-decision-modal',
      '<div class="gift-dialog gift-decision-dialog"><div class="gift-dialog-head"><strong>收到一份礼物</strong><button type="button" data-close>×</button></div>' +
      '<div class="gift-decision-item"><span id="gift-decision-art"></span><div><strong id="gift-decision-name"></strong><small id="gift-decision-desc"></small></div></div>' +
      '<p id="gift-decision-greeting" class="gift-decision-greeting"></p><div class="gift-actions"><button type="button" data-return>退回礼物</button><button type="button" data-accept>收下礼物</button></div></div>');
    const el = document.getElementById('gift-decision-modal');
    el.querySelector('#gift-decision-art').innerHTML = imageMarkup(gift, 'gift-art');
    el.querySelector('#gift-decision-name').textContent = gift.name || '礼物';
    el.querySelector('#gift-decision-desc').textContent = gift.description || '';
    el.querySelector('#gift-decision-greeting').textContent = msg.greeting || '';
    // Bind actions directly whenever the decision dialog is opened. This also
    // works for gift messages that were already stored before the fix.
    const acceptButton = el.querySelector('[data-accept]');
    const returnButton = el.querySelector('[data-return]');
    if (acceptButton) acceptButton.onclick = function (event) {
      event.preventDefault();
      settleIncoming('accepted');
    };
    if (returnButton) returnButton.onclick = function (event) {
      event.preventDefault();
      settleIncoming('returned');
    };
    openModal('gift-decision-modal');
  }
  function renderCenter(tab) {
    const el = ensureModal('gift-center-modal',
      '<div class="gift-dialog gift-center-dialog"><div class="gift-dialog-head"><div><strong>🎁 礼物盒</strong><small>每一份心意，都值得被收藏</small></div><button type="button" data-close>×</button></div>' +
      '<div class="gift-tabs"><button data-tab="library">礼物库</button><button data-tab="received">收到的礼物</button><button data-tab="collection">我的收藏</button><button data-tab="history">赠送记录</button></div><div id="gift-center-list" class="gift-center-list"></div></div>');
    el.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    const area = el.querySelector('#gift-center-list');
    let entries = [];
    if (tab === 'library') {
      entries = list().filter(g => g && g.allowUserSend !== false).map(g => ({ gift: g, label: '赠送礼物', action: 'send' }));
    } else if (tab === 'received') {
      entries = messages.filter(m => m.type === 'gift' && m.sender !== 'user').map(m => ({ msg: m, gift: m.giftSnapshot || {}, label: m.status === 'pending' ? '待处理 · 点击查看' : (m.status === 'accepted' ? '已收下' : '已退回'), action: m.status === 'pending' ? 'decide' : '' }));
    } else if (tab === 'collection') {
      entries = messages.filter(m => m.type === 'gift' && m.sender !== 'user' && m.status === 'accepted').map(m => ({ msg: m, gift: m.giftSnapshot || {}, label: '已收藏', action: '' }));
    } else {
      entries = messages.filter(m => m.type === 'gift').slice().reverse().map(m => ({ msg: m, gift: m.giftSnapshot || {}, label: m.status === 'pending' ? '等待处理' : (m.status === 'accepted' ? (m.sender === 'user' ? '对方已收下' : '已收下') : (m.sender === 'user' ? '对方已退回' : '已退回')), action: m.sender !== 'user' && m.status === 'pending' ? 'decide' : '' }));
    }
    if (!entries.length) {
      area.innerHTML = '<div class="gift-empty"><span>🎁</span><p>' + (tab === 'library' ? '礼物库还没有可赠送的礼物' : '这里暂时还没有礼物') + '</p></div>';
      return;
    }
    area.innerHTML = entries.map(entry => {
      const g = entry.gift || entry.msg && entry.msg.giftSnapshot || {};
      const m = entry.msg;
      return '<button type="button" class="gift-list-item" data-action="' + entry.action + '" data-gift-id="' + esc(g.id || '') + '" data-message-id="' + esc(m ? m.id : '') + '">' +
        imageMarkup(g, 'gift-list-art') + '<span class="gift-list-copy"><strong>' + esc(g.name || '礼物') + '</strong><small>' + esc(m ? (m.greeting || g.description || '') : (g.description || g.category || '')) + '</small><em>' + esc(entry.label) + '</em></span>' +
        (entry.action === 'send' ? '<span class="gift-list-arrow">›</span>' : '') + '</button>';
    }).join('');
    area.querySelectorAll('[data-action="send"]').forEach(btn => btn.addEventListener('click', () => {
      const gift = list().find(g => String(g.id) === btn.dataset.giftId);
      if (gift) openSendForm(gift);
    }));
    area.querySelectorAll('[data-action="decide"]').forEach(btn => btn.addEventListener('click', () => openDecision(btn.dataset.messageId)));
  }
  function openGiftCenter(tab) {
    renderCenter(tab || 'library');
    document.getElementById('gift-center-modal').classList.add('open');
  }
  window.openGiftCenter = openGiftCenter;
  function openSendForm(gift) {
    ensureModal('gift-send-modal',
      '<div class="gift-dialog gift-send-dialog"><div class="gift-dialog-head"><strong>赠送礼物</strong><button type="button" data-close>×</button></div>' +
      '<div class="gift-send-preview"><span id="gift-send-art"></span><strong id="gift-send-name"></strong></div>' +
      '<label>赠送祝福<textarea id="gift-send-greeting" rows="3" maxlength="300" placeholder="写下你想说的话……"></textarea></label>' +
      '<div class="gift-actions"><button type="button" data-close>取消</button><button type="button" data-send>确认赠送</button></div></div>');
    const el = document.getElementById('gift-send-modal');
    el.querySelector('#gift-send-art').innerHTML = imageMarkup(gift, 'gift-art');
    el.querySelector('#gift-send-name').textContent = gift.name;
    el.querySelector('[data-send]').onclick = () => {
      const greeting = el.querySelector('#gift-send-greeting').value.trim();
      if (!greeting) { if (typeof showNotification === 'function') showNotification('请填写赠送祝福', 'warning'); return; }
      sendGift(gift, greeting);
    };
    openModal('gift-send-modal');
  }
  function renderManager(tab) {
    const el = ensureModal('gift-manager-modal',
      '<div class="gift-dialog gift-manager-dialog"><div class="gift-dialog-head"><strong>礼物管理</strong><button type="button" data-close>×</button></div>' +
      '<div class="gift-tabs"><button data-manager-tab="library">礼物库</button><button data-manager-tab="greetings">礼物祝福字卡</button></div><div id="gift-manager-content"></div></div>');
    el.querySelectorAll('[data-manager-tab]').forEach(b => b.classList.toggle('active', b.dataset.managerTab === tab));
    const area = el.querySelector('#gift-manager-content');
    if (tab === 'greetings') {
      area.innerHTML = '<div class="gift-manager-form"><label>批量添加祝福字卡<textarea id="gift-greeting-new" rows="5" placeholder="每行输入一条祝福字卡，空行会自动忽略"></textarea></label><button type="button" class="gift-primary-btn" id="gift-greeting-add">批量添加字卡</button></div><div class="gift-manager-list">' +
        (cards().length ? cards().map((c,i) => '<div class="gift-manager-row"><span>' + esc(c) + '</span><button data-edit-card="' + i + '">编辑</button><button data-delete-card="' + i + '">删除</button></div>').join('') : '<p class="gift-empty-text">还没有礼物祝福字卡</p>') + '</div>';
      area.querySelector('#gift-greeting-add').onclick = () => {
        const input = area.querySelector('#gift-greeting-new').value;
        const batch = input.split(/\r?\n/).map(v => v.trim()).filter(Boolean);
        if (!batch.length) { if (typeof showNotification === 'function') showNotification('请至少输入一条祝福字卡', 'warning'); return; }
        cards().push(...batch);
        save();
        if (typeof showNotification === 'function') showNotification('已添加 ' + batch.length + ' 条礼物祝福字卡', 'success');
        renderManager('greetings');
      };
      area.querySelectorAll('[data-edit-card]').forEach(b => b.onclick = () => { const i=Number(b.dataset.editCard), v=prompt('编辑礼物祝福字卡', cards()[i]); if(v && v.trim()){ cards()[i]=v.trim(); save(); renderManager('greetings'); } });
      area.querySelectorAll('[data-delete-card]').forEach(b => b.onclick = () => { const i=Number(b.dataset.deleteCard); if(confirm('确定删除这条祝福字卡吗？')){ cards().splice(i,1); save(); renderManager('greetings'); } });
      return;
    }
    area.innerHTML = '<form id="gift-editor" class="gift-manager-form"><input id="gift-edit-id" type="hidden"><label>礼物名称<input id="gift-edit-name" maxlength="40" placeholder="例如：玫瑰花" required></label><label>礼物描述<input id="gift-edit-description" maxlength="100" placeholder="简单介绍这份礼物"></label><label>礼物分类<input id="gift-edit-category" maxlength="24" placeholder="例如：鲜花、玩偶、甜品"></label><label>Emoji 或图片地址<input id="gift-edit-image" placeholder="🌹 或 https://..."></label><label class="gift-upload-label">上传礼物图片<input id="gift-edit-upload" type="file" accept="image/*"></label><div class="gift-checks"><label><input id="gift-edit-user" type="checkbox" checked> 允许自己赠送</label><label><input id="gift-edit-partner" type="checkbox" checked> 允许对方赠送</label></div><div class="gift-actions"><button type="reset">清空</button><button type="submit" class="gift-primary-btn">保存礼物</button></div></form><div class="gift-manager-list" id="gift-manager-list"></div>';
    const form = area.querySelector('#gift-editor');
    let draftImage = '';
    area.querySelector('#gift-edit-upload').onchange = e => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      if (file.size > 2 * 1024 * 1024) { showNotification('礼物图片不能超过2MB', 'warning'); e.target.value=''; return; }
      const reader = new FileReader(); reader.onload = () => { draftImage = String(reader.result || ''); area.querySelector('#gift-edit-image').value='[已上传图片]'; }; reader.readAsDataURL(file);
    };
    form.onsubmit = e => {
      e.preventDefault();
      const id = area.querySelector('#gift-edit-id').value;
      const existing = list().find(g => String(g.id) === id);
      const rawImage = area.querySelector('#gift-edit-image').value.trim();
      const value = { id: id || ('giftlib_' + Date.now() + '_' + Math.random().toString(36).slice(2,7)), name: area.querySelector('#gift-edit-name').value.trim(), description: area.querySelector('#gift-edit-description').value.trim(), category: area.querySelector('#gift-edit-category').value.trim(), image: draftImage || (rawImage === '[已上传图片]' ? (existing && existing.image || '') : rawImage), emoji: '🎁', allowUserSend: area.querySelector('#gift-edit-user').checked, allowPartnerSend: area.querySelector('#gift-edit-partner').checked };
      if (!value.name) return;
      if (existing) Object.assign(existing, value); else list().push(value);
      save(); renderManager('library');
      if (typeof showNotification === 'function') showNotification('礼物已保存', 'success');
    };
    const renderList = () => {
      const target = area.querySelector('#gift-manager-list');
      target.innerHTML = list().length ? list().map(g => '<div class="gift-manager-row">' + imageMarkup(g,'gift-manager-art') + '<span>' + esc(g.name) + '</span><button data-edit="' + esc(g.id) + '">编辑</button><button data-delete="' + esc(g.id) + '">删除</button></div>').join('') : '<p class="gift-empty-text">礼物库还是空的，添加第一件礼物吧。</p>';
      target.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => {
        const g=list().find(x=>String(x.id)===b.dataset.edit); if(!g)return;
        area.querySelector('#gift-edit-id').value=g.id; area.querySelector('#gift-edit-name').value=g.name||''; area.querySelector('#gift-edit-description').value=g.description||''; area.querySelector('#gift-edit-category').value=g.category||''; area.querySelector('#gift-edit-image').value=(g.image && (g.image.indexOf('data:image/')===0)) ? '[已上传图片]' : (g.image||g.emoji||''); area.querySelector('#gift-edit-user').checked=g.allowUserSend!==false; area.querySelector('#gift-edit-partner').checked=g.allowPartnerSend!==false; draftImage='';
        area.querySelector('#gift-edit-name').focus();
      });
      target.querySelectorAll('[data-delete]').forEach(b => b.onclick = () => { if(confirm('删除礼物库中的这件礼物？历史记录和已收藏礼物不会受影响。')){ const i=list().findIndex(x=>String(x.id)===b.dataset.delete); if(i>=0)list().splice(i,1); save(); renderManager('library'); } });
    };
    renderList();
  }
  window.openGiftManager = function (tab) { renderManager(tab || 'library'); openModal('gift-manager-modal'); };
  function openSettings() {
    const el = ensureModal('gift-settings-modal',
      '<div class="gift-dialog gift-settings-dialog"><div class="gift-dialog-head"><strong>礼物设置</strong><button type="button" data-close>×</button></div><div class="gift-settings-body">' +
      '<label class="gift-toggle"><input id="gift-setting-enabled" type="checkbox"> 启用礼物系统</label>' +
      '<label>对方主动送礼概率（%）<input id="gift-setting-chance" type="number" min="0" max="100"></label>' +
      '<label>对方收下礼物概率（%）<input id="gift-setting-accept" type="number" min="0" max="100"></label>' +
      '<label>对方处理最短等待时间（秒）<input id="gift-setting-delay-min" type="number" min="5" max="43200"></label>' +
      '<label>对方处理最长等待时间（秒）<input id="gift-setting-delay-max" type="number" min="5" max="43200"></label>' +
      '<div class="gift-allowed-list"><strong>允许对方赠送的礼物</strong><div id="gift-setting-allowed"></div></div></div><div class="gift-actions gift-settings-actions"><button type="button" data-close>取消</button><button type="button" id="gift-settings-save" class="gift-primary-btn">保存设置</button></div></div>');
    el.querySelector('#gift-setting-enabled').checked = settings.giftEnabled !== false;
    el.querySelector('#gift-setting-chance').value = setting('giftChance');
    el.querySelector('#gift-setting-accept').value = setting('giftAcceptChance');
    el.querySelector('#gift-setting-delay-min').value = setting('giftReplyDelayMin');
    el.querySelector('#gift-setting-delay-max').value = setting('giftReplyDelayMax');
    const allowed = el.querySelector('#gift-setting-allowed');
    allowed.innerHTML = list().length ? list().map(g => '<label><input type="checkbox" value="' + esc(g.id) + '" ' + (g.allowPartnerSend !== false ? 'checked' : '') + '> ' + esc(g.name) + '</label>').join('') : '<p class="gift-empty-text">请先在礼物管理中添加礼物。</p>';
    el.querySelector('#gift-settings-save').onclick = () => {
      const chance=Number(el.querySelector('#gift-setting-chance').value), accept=Number(el.querySelector('#gift-setting-accept').value), min=Number(el.querySelector('#gift-setting-delay-min').value), max=Number(el.querySelector('#gift-setting-delay-max').value);
      if (![chance,accept].every(v=>Number.isInteger(v)&&v>=0&&v<=100) || ![min,max].every(v=>Number.isInteger(v)&&v>=5&&v<=43200) || min>max) { showNotification('请检查概率和等待时间范围', 'warning'); return; }
      settings.giftEnabled=el.querySelector('#gift-setting-enabled').checked; settings.giftChance=chance; settings.giftAcceptChance=accept; settings.giftReplyDelayMin=min; settings.giftReplyDelayMax=max;
      const selected=new Set(Array.from(allowed.querySelectorAll('input:checked')).map(x=>x.value));
      list().forEach(g=>g.allowPartnerSend=selected.has(String(g.id)));
      save(); closeModal('gift-settings-modal'); showNotification('礼物设置已保存', 'success');
    };
    openModal('gift-settings-modal');
  }
  function install() {
    const menu = document.getElementById('red-envelope-mini-menu');
    if (menu && !menu.querySelector('#gift-menu-open')) {
      const b=document.createElement('button'); b.type='button'; b.id='gift-menu-open'; b.textContent='赠送礼物'; b.addEventListener('click',()=>{menu.classList.remove('open');openGiftCenter('library');});
      menu.appendChild(b);
    }
    const advanced = document.getElementById('advanced-modal');
    if (advanced && !document.getElementById('gift-manager-entry')) {
      const section=advanced.querySelector('.settings-item-list');
      if(section){
        const manager=document.createElement('div'); manager.className='settings-item'; manager.id='gift-manager-entry'; manager.innerHTML='<i class="fas fa-gift"></i><span>礼物管理</span>'; section.appendChild(manager);
        const setup=document.createElement('div'); setup.className='settings-item'; setup.id='gift-settings-entry'; setup.innerHTML='<i class="fas fa-sliders-h"></i><span>礼物设置</span>'; section.appendChild(setup);
        manager.addEventListener('click',()=>{if(typeof hideModal==='function')hideModal(advanced);window.openGiftManager();});
        setup.addEventListener('click',()=>{if(typeof hideModal==='function')hideModal(advanced);openSettings();});
      }
    }
    const menuButton=document.getElementById('red-envelope-menu-btn');
    if(menuButton && !menuButton.dataset.giftBound){menuButton.dataset.giftBound='true';}
  }
  document.addEventListener('click', e => {
    const close=e.target.closest && e.target.closest('[data-close]');
    if(close){ const modal=close.closest('.gift-modal'); if(modal)modal.classList.remove('open'); }
    if(e.target.classList && e.target.classList.contains('gift-modal')) e.target.classList.remove('open');
    const tab=e.target.closest && e.target.closest('.gift-tabs [data-tab]');
    if(tab) renderCenter(tab.dataset.tab);
    const managerTab=e.target.closest && e.target.closest('[data-manager-tab]');
    if(managerTab) renderManager(managerTab.dataset.managerTab);
  });
  document.addEventListener('click', e => {
    const accept = e.target.closest && e.target.closest('#gift-decision-modal [data-accept]');
    const giveBack = e.target.closest && e.target.closest('#gift-decision-modal [data-return]');
    if (accept) {
      e.preventDefault();
      settleIncoming('accepted');
    } else if (giveBack) {
      e.preventDefault();
      settleIncoming('returned');
    }
  });
  document.addEventListener('click', e => {
    const card=e.target.closest && e.target.closest('[data-gift-message-id]');
    if(card) openDecision(card.dataset.giftMessageId);
  });
  window.initializeGiftSystem = function () { resolveDueOutgoing(); install(); };
  document.addEventListener('DOMContentLoaded', install);
  if(document.readyState!=='loading') install();
})();