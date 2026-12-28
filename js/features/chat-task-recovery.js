/* 刷新后恢复聊天任务：持久化等待、已生成回复计划与后续消息队列。 */
(function () {
  'use strict';
  const KEY = 'durableChatTaskState';
  let state = { version: 1, active: null, queue: [], autonomyDueAt: null, autonomyPending: null, completedActions: [] };
  let ready = false;
  let timer = null;
  let pumping = false;

  const makeId = () => 'task_' + Date.now() + '_' + Math.random().toString(36).slice(2, 9);
  const storageKey = () => getStorageKey(KEY);
  const save = async () => {
    if (!ready || typeof localforage === 'undefined') return;
    await localforage.setItem(storageKey(), state);
  };
  const showTyping = () => {
    if (settings.typingIndicatorEnabled === false) return;
    const wrap = document.getElementById('typing-indicator-wrapper');
    const label = document.getElementById('typing-indicator-label');
    const avatar = document.getElementById('typing-indicator-avatar');
    if (label) label.textContent = (settings.partnerName || '对方') + ' 正在输入';
    if (wrap) { if (typeof positionTypingIndicator === 'function') positionTypingIndicator(); wrap.style.display = 'block'; }
    if (avatar && DOMElements && DOMElements.partner && DOMElements.partner.avatar) {
      const img = DOMElements.partner.avatar.querySelector('img');
      avatar.innerHTML = img ? '<img src="' + img.src + '">' : '<i class="fas fa-user"></i>';
    }
    if (DOMElements && DOMElements.chatContainer) DOMElements.chatContainer.scrollTop = DOMElements.chatContainer.scrollHeight;
  };
  const hideTyping = () => {
    const wrap = document.getElementById('typing-indicator-wrapper');
    if (wrap) wrap.style.display = 'none';
  };
  const markRead = () => {
    let changed = false;
    (messages || []).forEach(m => {
      if (m.sender === 'user' && m.status !== 'read') { m.status = 'read'; changed = true; }
    });
    if (changed) {
      if (typeof _updateReadReceiptsDOM === 'function') _updateReadReceiptsDOM();
      if (typeof throttledSaveData === 'function') throttledSaveData();
    }
  };
  const safeAdd = async (task) => {
    if (task.kind === 'action') {
      if (task.action === 'read') { markRead(); state.completedActions.push(task.id); state.completedActions = state.completedActions.slice(-200); await save(); return; }
      if (state.completedActions.includes(task.id)) return;
      state.completedActions.push(task.id);
      state.completedActions = state.completedActions.slice(-200);
      await save();
      if (task.action === 'envelope') {
        if (typeof window.addPartnerRedEnvelope === 'function') window.addPartnerRedEnvelope(task.amount, task.greeting);
      } else if (task.action === 'gift') {
        if (typeof window.addPartnerGift === 'function') window.addPartnerGift(task.gift, task.greeting);
      } else if (task.action === 'poke') {
        if (typeof window._triggerPartnerPoke === 'function') window._triggerPartnerPoke();
      }
      return;
    }
    const exists = (messages || []).some(m => String(m.id) === String(task.message.id));
    if (!exists) {
      // Timestamp messages when they are actually delivered, not when the reply plan is generated.
      // This keeps later partner messages after any user messages sent mid-reply.
      addMessage({ ...task.message, timestamp: new Date() });
      if (task.notify && typeof window._sendPartnerNotification === 'function') window._sendPartnerNotification(settings.partnerName || '对方', task.notify);
      if (task.sound !== false && typeof playSound === 'function') playSound('message');
    }
  };
  const finishActive = async () => {
    state.active = null;
    hideTyping();
    await save();
    pump();
  };

  function makePlan(job) {
    const plan = [];
    if (job.kind === 'user') plan.push({ id: makeId(), kind: 'action', action: 'read', dueAt: Date.now() + 1500 + Math.random() * 2500 });
    let elapsed = 0;
    const delayNext = () => {
      const min = Math.max(0, Number(settings.replyDelayMin) || 0);
      const max = Math.max(min, Number(settings.replyDelayMax) || min);
      elapsed += min + Math.random() * (max - min);
      return Date.now() + elapsed;
    };
    const addMessageTask = (message, notify, sound) => {
      plan.push({ id: makeId(), kind: 'message', dueAt: delayNext(), message, notify: notify || '', sound: sound !== false });
    };

    if (job.decision && Date.now() - Number(job.decision.createdAt || 0) < 120000) {
      const d = job.decision;
      const chosen = d.options.slice();
      for (let i = chosen.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [chosen[i], chosen[j]] = [chosen[j], chosen[i]];
      }
      const selected = d.mode === 'multiple' ? chosen.slice(0, 1 + Math.floor(Math.random() * chosen.length)) : chosen.slice(0, 1);
      const text = d.question + '\n' + (d.mode === 'multiple' ? '我选了：' : '我的选择是：') + selected.join('、');
      addMessageTask({
        id: makeId(), sender: settings.partnerName || '对方', text, timestamp: new Date(),
        status: 'received', favorited: false, note: null, replyTo: null, type: 'choice_result',
        choiceData: { question: d.question, options: d.options, selected, mode: d.mode }
      }, text);
      if (Math.random() < 0.5) {
        const pool = getReplyPool();
        if (pool.length) {
          const text2 = pool[Math.floor(Math.random() * pool.length)];
          addMessageTask({ id: makeId(), sender: settings.partnerName || '对方', text: text2, timestamp: new Date(), status: 'received', favorited: false, note: null, replyTo: null, type: 'normal' }, text2);
        }
      }
      return plan;
    }

    try {
      if (typeof partnerPersonas !== 'undefined' && partnerPersonas.length && Math.random() < 0.3) {
        const persona = partnerPersonas[Math.floor(Math.random() * partnerPersonas.length)];
        settings.partnerName = persona.name;
        if (DOMElements && DOMElements.partner && DOMElements.partner.name) DOMElements.partner.name.textContent = persona.name;
        if (persona.avatar) {
          updateAvatar(DOMElements.partner.avatar, persona.avatar);
          localforage.setItem(getStorageKey('partnerAvatar'), persona.avatar);
        }
        if (typeof throttledSaveData === 'function') throttledSaveData();
      }
    } catch (e) {}

    if (Math.random() < 0.03) {
      plan.push({ id: makeId(), kind: 'action', action: 'poke', dueAt: delayNext() });
      return plan;
    }

    const countMin = Math.max(1, Math.min(20, Number(settings.partnerReplyCountMin) || 1));
    const countMax = Math.max(countMin, Math.min(20, Number(settings.partnerReplyCountMax) || 3));
    const count = countMin + Math.floor(Math.random() * (countMax - countMin + 1));
    const slots = Array(count).fill('normal');
    const specials = [];
    if (job.envelope) specials.push('envelope');
    if (job.gift) specials.push('gift');
    for (let i = specials.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [specials[i], specials[j]] = [specials[j], specials[i]];
    }
    specials.slice(0, count).forEach(kind => {
      const available = slots.map((v, i) => v === 'normal' ? i : -1).filter(i => i >= 0);
      if (available.length) slots[available[Math.floor(Math.random() * available.length)]] = kind;
    });

    const pool = getReplyPool();
    const recent = settings.replyEnabled ? (messages || []).filter(m => m.sender === 'user' && m.text).slice(-10) : [];
    for (let i = 0; i < slots.length; i++) {
      if (slots[i] === 'envelope') {
        plan.push({ id: makeId(), kind: 'action', action: 'envelope', amount: job.envelope.amount, greeting: job.envelope.greeting, dueAt: delayNext() });
        continue;
      }
      if (slots[i] === 'gift') {
        plan.push({ id: makeId(), kind: 'action', action: 'gift', gift: job.gift.gift, greeting: job.gift.greeting, dueAt: delayNext() });
        continue;
      }
      if (!pool.length) continue;
      const chance = Math.max(0, Math.min(100, Number(settings.wordCardChance ?? 20))) / 100;
      if (settings.wordCardEnabled !== false && typeof window.createPartnerWordCardData === 'function' && Math.random() < chance) {
        const data = window.createPartnerWordCardData();
        if (data && Array.isArray(data.lines) && data.lines.length) {
          const text = data.lines.map(line => line.join(' ')).join('\n');
          addMessageTask({ id: makeId(), sender: settings.partnerName || '对方', text, timestamp: new Date(), status: 'received', favorited: false, note: null, type: 'word_cards', wordCardLines: data.lines, wordCardMode: data.mode }, text);
          continue;
        }
      }
      const reply = pool[Math.floor(Math.random() * pool.length)];
      let finalText = reply;
      let separateEmoji = null;
      if (Array.isArray(customEmojis) && customEmojis.length && Math.random() < 0.2) {
        const emoji = customEmojis[Math.floor(Math.random() * customEmojis.length)];
        if (settings.emojiMixEnabled !== false) finalText = Math.random() < 0.5 ? emoji + ' ' + reply : reply + ' ' + emoji;
        else separateEmoji = emoji;
      }
      const replyTo = i === 0 && recent.length && Math.random() < 0.3
        ? (() => { const m = recent[Math.floor(Math.random() * recent.length)]; return { id: m.id, text: m.text, sender: m.sender }; })()
        : null;
      addMessageTask({ id: makeId(), sender: settings.partnerName || '对方', text: finalText, timestamp: new Date(), status: 'received', favorited: false, note: null, replyTo, type: 'normal' }, finalText);
      let disabledStickers = new Set();
      try { disabledStickers = new Set(JSON.parse(localStorage.getItem('disabledStickerItems') || '[]')); } catch (e) {}
      const stickerPool = (stickerLibrary || []).filter(s => !disabledStickers.has(s));
      if (stickerPool.length && Math.random() < 0.2) {
        const sticker = stickerPool[Math.floor(Math.random() * stickerPool.length)];
        plan.push({ id: makeId(), kind: 'message', dueAt: Date.now() + elapsed + 400 + Math.random() * 600, message: { id: makeId(), sender: settings.partnerName || '对方', text: '', timestamp: new Date(), image: sticker, status: 'received', favorited: false, note: null, type: 'normal' }, notify: '[表情]', sound: true });
      }
      if (separateEmoji) {
        plan.push({ id: makeId(), kind: 'message', dueAt: Date.now() + elapsed + 300 + Math.random() * 400, message: { id: makeId(), sender: settings.partnerName || '对方', text: separateEmoji, timestamp: new Date(), status: 'received', favorited: false, note: null, type: 'normal' }, notify: separateEmoji, sound: true });
      }
    }
    return plan.sort((a, b) => a.dueAt - b.dueAt);
  }

  function getReplyPool() {
    const source = Array.isArray(customReplies) ? customReplies : [];
    let disabled = new Set();
    try { disabled = new Set(JSON.parse(localStorage.getItem('disabledReplyItems') || '[]')); } catch (e) {}
    const disabledGroups = new Set();
    (window.customReplyGroups || []).forEach(g => { if (g && g.disabled && Array.isArray(g.items)) g.items.forEach(x => disabledGroups.add(x)); });
    return source.filter(x => !disabled.has(x) && !disabledGroups.has(x)).map(x => String(x || '').trim()).filter(Boolean);
  }

  async function runActive() {
    if (!state.active || pumping) return;
    pumping = true;
    try {
      const job = state.active;
      if (job.phase === 'waiting') {
        showTyping();
        const wait = Math.max(0, Number(job.dueAt) - Date.now());
        await save();
        timer = setTimeout(async () => {
          timer = null;
          job.phase = 'planned';
          job.plan = makePlan(job);
          job.index = 0;
          await save();
          pumping = false;
          runActive();
        }, wait);
        return;
      }
      if (job.phase === 'planned') {
        if (!Array.isArray(job.plan) || job.index >= job.plan.length) {
          pumping = false;
          await finishActive();
          return;
        }
        const step = job.plan[job.index];
        showTyping();
        const wait = Math.max(0, Number(step.dueAt) - Date.now());
        await save();
        timer = setTimeout(async () => {
          timer = null;
          try {
            await safeAdd(step);
            job.index += 1;
            await save();
          } catch (e) { console.error('[chat-task-recovery] step failed', e); }
          pumping = false;
          runActive();
        }, wait);
        return;
      }
      pumping = false;
      await finishActive();
    } catch (e) {
      pumping = false;
      console.error('[chat-task-recovery] resume failed', e);
    }
  }

  async function pump() {
    if (!ready || state.active || !state.queue.length) return;
    const item = state.queue.shift();
    const job = { ...item, id: item.id || makeId(), phase: item.kind === 'preplanned' ? 'planned' : 'waiting', dueAt: Date.now(), plan: item.plan || null, index: 0 };
    if (job.kind === 'user') {
      if (job.isChoice) {
        job.envelope = null; job.gift = null;
        job.decision = job.decision || null;
      } else {
        if (typeof window.maybeSendRandomRedEnvelope === 'function') window.maybeSendRandomRedEnvelope();
        if (typeof window.maybeSendRandomGift === 'function') window.maybeSendRandomGift();
        job.envelope = window._pendingPartnerRedEnvelope || null;
        job.gift = window._pendingPartnerGift || null;
        window._pendingPartnerRedEnvelope = null;
        window._pendingPartnerGift = null;
        const unreadChance = Math.max(0, Math.min(0.5, Number(settings.partnerUnreadChance ?? 0.1)));
        if (Math.random() < unreadChance) {
          await save();
          state.active = null;
          await save();
          pump();
          return;
        }
        const noReplyChance = Math.max(0, Math.min(1, Number(settings.readNoReplyChance) || 0));
        if (settings.allowReadNoReply && Math.random() < noReplyChance) {
          job.phase = 'planned';
          job.plan = [{ id: makeId(), kind: 'action', action: 'read', dueAt: Date.now() + 1500 + Math.random() * 2500 }];
          state.active = job;
          await save();
          runActive();
          return;
        }
      }
      const min = Math.max(0, Number(settings.replyDelayMin) || 0);
      const max = Math.max(min, Number(settings.replyDelayMax) || min);
      job.dueAt = Date.now() + min + Math.random() * (max - min);
    }
    state.active = job;
    await save();
    runActive();
  }


  let autonomyTimer = null;
  async function runAutonomyCheck() {
    if (!state.autonomyPending) {
      const chance = Math.max(0, Math.min(100, Number(settings.wordCardAutonomousChance ?? 35))) / 100;
      state.autonomyPending = { passed: settings.wordCardEnabled !== false && settings.wordCardAutonomousEnabled !== false && Math.random() < chance };
      await save();
    }
    if (state.autonomyPending.passed && typeof window.createPartnerWordCardData === 'function') {
      const data = window.createPartnerWordCardData();
      if (data && Array.isArray(data.lines) && data.lines.length) {
        const text = data.lines.map(line => line.join(' ')).join('\n');
        const wait = Math.max(1200, Math.min(8000, Number(settings.replyDelayMin) || 3000));
        state.queue.push({ id: makeId(), kind: 'preplanned', plan: [{ id: makeId(), kind: 'message', dueAt: Date.now() + wait, message: { id: makeId(), sender: settings.partnerName || '对方', text, timestamp: new Date(), status: 'received', favorited: false, note: null, type: 'word_cards', wordCardLines: data.lines, wordCardMode: data.mode }, notify: text, sound: true }] });
      }
    }
    state.autonomyPending = null;
    const min = Math.max(1, Math.min(168, Number(settings.wordCardAutonomousIntervalMin) || 6));
    const max = Math.max(min, Math.min(168, Number(settings.wordCardAutonomousIntervalMax) || 18));
    state.autonomyDueAt = Date.now() + (min + Math.random() * (max - min)) * 3600000;
    await save();
    pump();
    scheduleAutonomy();
  }
  function scheduleAutonomy() {
    if (autonomyTimer) clearTimeout(autonomyTimer);
    if (settings.wordCardEnabled === false || settings.wordCardAutonomousEnabled === false) return;
    if (!state.autonomyDueAt) {
      const min = Math.max(1, Math.min(168, Number(settings.wordCardAutonomousIntervalMin) || 6));
      const max = Math.max(min, Math.min(168, Number(settings.wordCardAutonomousIntervalMax) || 18));
      state.autonomyDueAt = Date.now() + (min + Math.random() * (max - min)) * 3600000;
      save();
    }
    if (state.autonomyPending) { runAutonomyCheck(); return; }
    autonomyTimer = setTimeout(runAutonomyCheck, Math.max(0, state.autonomyDueAt - Date.now()));
  }
  window.scheduleWordCardAutonomy = function() { scheduleAutonomy(); };

  window._schedulePartnerResponseForUserMessage = function (options = {}) {
    const decision = options.isChoice && window._pendingDecisionChoice
      ? { ...window._pendingDecisionChoice, options: [...window._pendingDecisionChoice.options] }
      : null;
    if (decision) window._pendingDecisionChoice = null;
    state.queue.push({ id: makeId(), kind: 'user', isChoice: options.isChoice === true, decision });
    if (ready) { save().then(pump); }
  };
  window.simulateReply = function () {
    state.queue.push({ id: makeId(), kind: 'autonomous' });
    if (ready) { save().then(pump); }
  };
  window.resumeDurableChatTasks = async function () {
    try {
      const queuedBeforeRestore = state.queue.slice();
      const saved = await localforage.getItem(storageKey());
      if (saved && saved.version === 1) {
        const restoredQueue = Array.isArray(saved.queue) ? saved.queue : [];
        const known = new Set(restoredQueue.map(item => item.id));
        queuedBeforeRestore.forEach(item => { if (!known.has(item.id)) restoredQueue.push(item); });
        state = { version: 1, active: saved.active || null, queue: restoredQueue, autonomyDueAt: saved.autonomyDueAt || null, autonomyPending: saved.autonomyPending || null, completedActions: Array.isArray(saved.completedActions) ? saved.completedActions : [] };
      } else if (queuedBeforeRestore.length) state.queue = queuedBeforeRestore;
      ready = true;
      if (state.active) showTyping();
      await save();
      if (state.active) runActive(); else pump();
    } catch (e) {
      ready = true;
      console.error('[chat-task-recovery] restore failed', e);
    }
  };
})();