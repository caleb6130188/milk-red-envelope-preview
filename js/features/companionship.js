/* 独立陪伴页面：主题/任务管理、邀请、计时、背景图库与历史记录。 */
(function () {
  'use strict';
  const STORE_KEY = 'milk_companionship_data_v1';
  const INVITE_TTL = 24 * 60 * 60 * 1000;
  const PAUSE_TTL = 30 * 60 * 1000;
  const $ = (s, root) => (root || document).querySelector(s);
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const uid = () => 'cp_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const defaults = () => ({
    version: 1,
    settings: { inviteChance: 30, deferChance: 30, minInterval: 30, maxInterval: 120, nextCheckAt: 0, appearance: {}, miniWindow: { left: null, top: null } },
    topics: [],
    backgrounds: [],
    activeBackgroundId: null,
    backgroundPosition: 'center',
    backgroundSize: 'cover',
    activeSession: null,
    history: []
  });
  let data = defaults();
  let ready = false;
  let opened = false;
  let tab = 'home';
  let tickTimer = null;
  let partnerDecisionTimer = null;
  let page = null;
  let content = null;
  let miniWindow = null;
  let miniDrag = null;
  let miniMoved = false;

  async function load() {
    try {
      let saved = null;
      if (window.localforage) saved = await localforage.getItem(STORE_KEY);
      if (!saved) {
        const raw = localStorage.getItem(STORE_KEY);
        if (raw) saved = JSON.parse(raw);
      }
      if (saved && typeof saved === 'object') {
        data = Object.assign(defaults(), saved);
        data.settings = Object.assign(defaults().settings, saved.settings || {});
        data.settings.appearance = Object.assign({}, (saved.settings && saved.settings.appearance) || {});
        if (!Array.isArray(data.topics)) data.topics = [];
        if (!Array.isArray(data.backgrounds)) data.backgrounds = [];
        if (!Array.isArray(data.history)) data.history = [];
      }
    } catch (e) { console.warn('[companionship] load failed', e); }
    ready = true;
    if (!data.settings.nextCheckAt) scheduleNextCheck();
    await save();
  }
  async function save() {
    if (!ready) return;
    try {
      if (window.localforage) await localforage.setItem(STORE_KEY, data);
      else localStorage.setItem(STORE_KEY, JSON.stringify(data));
    } catch (e) {
      try { localStorage.setItem(STORE_KEY, JSON.stringify(data)); } catch (_) {}
      console.warn('[companionship] save failed', e);
    }
  }
  function notify(msg, type) {
    if (typeof showNotification === 'function') showNotification(msg, type || 'info');
  }
  function partnerIsPresent() {
    const currentStatus = typeof settings !== 'undefined' && settings.partnerStatus;
    const s = String(currentStatus || ($('#partner-status span') || {}).textContent || '在线');
    return !/(离线|隐身|不在|离开)/.test(s);
  }
  function randomBetween(min, max) {
    min = Math.max(1, Number(min) || 1);
    max = Math.max(min, Number(max) || min);
    return min + Math.floor(Math.random() * (max - min + 1));
  }
  function scheduleNextCheck() {
    const s = data.settings;
    data.settings.nextCheckAt = Date.now() + randomBetween(s.minInterval, s.maxInterval) * 60000;
    save();
  }
  function flattenTasks() {
    const out = [];
    data.topics.forEach(t => (t.tasks || []).forEach(task => out.push({ topicId: t.id, topicName: t.name, taskId: task.id, taskName: task.name })));
    return out;
  }
  function randomPartnerActivity() {
    const all = flattenTasks();
    if (all.length) return all[Math.floor(Math.random() * all.length)];
    if (data.topics.length) {
      const t = data.topics[Math.floor(Math.random() * data.topics.length)];
      return { topicId: t.id, topicName: t.name, taskId: null, taskName: '' };
    }
    return { topicId: null, topicName: '陪伴', taskId: null, taskName: '' };
  }
  function makeParticipant(activity) {
    const now = Date.now();
    return {
      status: 'active',
      topicId: activity.topicId || null,
      topicName: activity.topicName || '陪伴',
      taskId: activity.taskId || null,
      taskName: activity.taskName || '',
      joinedAt: now,
      activeSince: now,
      accumulatedMs: 0,
      pausedAt: null,
      leaveDeadline: null,
      endedAt: null
    };
  }
  function makeSession(starter, activity) {
    const now = Date.now();
    const session = {
      id: uid(), startedAt: now, endedAt: null,
      participants: { me: null, partner: null },
      invite: null, events: []
    };
    session.participants[starter] = makeParticipant(activity);
    session.events.push({ at: now, who: starter, type: 'joined', topicName: activity.topicName, taskName: activity.taskName || '' });
    data.activeSession = session;
    return session;
  }
  function participantElapsed(p, now) {
    if (!p) return 0;
    return Math.max(0, Number(p.accumulatedMs) || 0) + (p.status === 'active' && p.activeSince ? Math.max(0, now - p.activeSince) : 0);
  }
  function fmt(ms) {
    const sec = Math.floor(Math.max(0, ms) / 1000);
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return [h,m,s].map(v => String(v).padStart(2,'0')).join(':');
  }
  function fmtDate(ms) {
    try { return new Date(ms).toLocaleString([], { month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit' }); }
    catch (_) { return new Date(ms).toLocaleString(); }
  }
  function addEvent(session, who, type, topicName, taskName) {
    session.events.push({ at: Date.now(), who, type, topicName: topicName || '', taskName: taskName || '' });
  }
  function finalizeIfDone() {
    const s = data.activeSession;
    if (!s) return;
    const meDone = !s.participants.me || s.participants.me.status === 'ended';
    const partnerDone = !s.participants.partner || s.participants.partner.status === 'ended';
    if (meDone && partnerDone) finishSession();
  }
  function finishSession() {
    const s = data.activeSession;
    if (!s) return;
    s.endedAt = Date.now();
    const item = {
      id: s.id, startedAt: s.startedAt, endedAt: s.endedAt,
      durationMs: s.endedAt - s.startedAt,
      meMs: participantElapsed(s.participants.me, s.endedAt),
      partnerMs: participantElapsed(s.participants.partner, s.endedAt),
      events: s.events.slice(),
      me: s.participants.me ? { topicName:s.participants.me.topicName, taskName:s.participants.me.taskName } : null,
      partner: s.participants.partner ? { topicName:s.participants.partner.topicName, taskName:s.participants.partner.taskName } : null
    };
    data.history.unshift(item);
    data.history = data.history.slice(0, 300);
    data.activeSession = null;
    if (partnerDecisionTimer) clearTimeout(partnerDecisionTimer);
    partnerDecisionTimer = null;
    save();
    notify('本次陪伴已结束，记录已保存', 'success');
  }
  function setParticipantState(who, next) {
    const s = data.activeSession, p = s && s.participants[who];
    if (!p || p.status === 'ended') return;
    const now = Date.now();
    if (next === 'paused' && p.status === 'active') {
      p.accumulatedMs += Math.max(0, now - p.activeSince);
      p.activeSince = null;
      p.status = 'paused';
      p.pausedAt = now;
      p.leaveDeadline = now + PAUSE_TTL;
      addEvent(s, who, 'paused', p.topicName, p.taskName);
    } else if (next === 'active' && p.status === 'paused' && now <= Number(p.leaveDeadline || 0)) {
      p.status = 'active';
      p.activeSince = now;
      p.pausedAt = null;
      p.leaveDeadline = null;
      addEvent(s, who, 'resumed', p.topicName, p.taskName);
    } else if (next === 'ended') {
      if (p.status === 'active' && p.activeSince) p.accumulatedMs += Math.max(0, now - p.activeSince);
      p.status = 'ended';
      p.activeSince = null;
      p.pausedAt = null;
      p.leaveDeadline = null;
      p.endedAt = now;
      addEvent(s, who, 'ended', p.topicName, p.taskName);
      if (s.invite && s.invite.from === 'me' && s.invite.status !== 'accepted') s.invite.status = 'cancelled';
    }
    finalizeIfDone();
    save();
    render();
  }
  function changeMyActivity(activity) {
    const s = data.activeSession, p = s && s.participants.me;
    if (!p || p.status === 'ended') return;
    const old = { topicName:p.topicName, taskName:p.taskName };
    p.topicId = activity.topicId;
    p.topicName = activity.topicName;
    p.taskId = activity.taskId;
    p.taskName = activity.taskName || '';
    addEvent(s, 'me', 'changed', p.topicName, p.taskName);
    notify('已更新自己的陪伴主题', 'success');
    save(); render();
  }
  function getSelectedActivity() {
    const topicSel = $('#cp-topic-select');
    const taskSel = $('#cp-task-select');
    const topic = data.topics.find(t => t.id === (topicSel && topicSel.value));
    if (!topic) return null;
    const task = (topic.tasks || []).find(t => t.id === (taskSel && taskSel.value));
    return { topicId: topic.id, topicName: topic.name, taskId: task ? task.id : null, taskName: task ? task.name : '' };
  }
  function startAlone() {
    const activity = getSelectedActivity();
    if (!activity) { notify('请先创建并选择一个陪伴主题', 'warning'); tab='topics'; render(); return; }
    if (data.activeSession) { notify('当前已有一段陪伴正在进行', 'warning'); return; }
    const s = makeSession('me', activity);
    addEvent(s, 'me', 'started', activity.topicName, activity.taskName);
    save(); tab='home'; render(); notify('已开始自己的陪伴', 'success');
  }
  function sendInvite() {
    let s = data.activeSession;
    if (!s) {
      const activity = getSelectedActivity();
      if (!activity) { notify('请先创建并选择一个陪伴主题', 'warning'); tab='topics'; render(); return; }
      s = makeSession('me', activity);
    }
    if (!s.participants.me || s.participants.me.status === 'ended') { notify('需要先开始自己的陪伴才能邀请对方', 'warning'); return; }
    if (s.invite && ['pending','deferred','waiting'].includes(s.invite.status)) { notify('已经有一条待处理邀请', 'info'); return; }
    s.invite = { id:uid(), from:'me', status:'pending', createdAt:Date.now(), expiresAt:Date.now()+INVITE_TTL, activity:{topicName:s.participants.me.topicName,taskName:s.participants.me.taskName} };
    addEvent(s, 'me', 'invited', s.participants.me.topicName, s.participants.me.taskName);
    if (!partnerIsPresent()) s.invite.status = 'waiting';
    else schedulePartnerResponse(s.invite.id);
    save(); tab='home'; render();
    notify(s.invite.status === 'waiting' ? '邀请已发出，等待对方在场' : '已向对方发出陪伴邀请', 'success');
  }
  function schedulePartnerResponse(inviteId) {
    if (partnerDecisionTimer) clearTimeout(partnerDecisionTimer);
    partnerDecisionTimer = setTimeout(() => partnerRespond(inviteId), randomBetween(4, 12) * 1000);
  }
  function partnerRespond(inviteId) {
    const s = data.activeSession, inv = s && s.invite;
    if (!inv || inv.id !== inviteId || inv.from !== 'me' || !['pending','waiting'].includes(inv.status)) return;
    if (Date.now() >= inv.expiresAt) { inv.status='expired'; save(); render(); return; }
    if (!partnerIsPresent()) { inv.status='waiting'; save(); render(); return; }
    if (Math.random() * 100 < Number(data.settings.deferChance)) {
      inv.status = 'deferred';
      inv.deferredAt = Date.now();
      save(); render();
      notify('对方想待会儿再决定', 'info');
      partnerDecisionTimer = setTimeout(() => {
        const current = data.activeSession && data.activeSession.invite;
        if (!current || current.id !== inviteId || current.status !== 'deferred') return;
        if (Date.now() >= current.expiresAt) { current.status='expired'; save(); render(); return; }
        if (!partnerIsPresent()) { current.status='waiting'; save(); render(); return; }
        partnerFinalDecision(inviteId);
      }, randomBetween(15, 45) * 60 * 1000);
      return;
    }
    partnerFinalDecision(inviteId);
  }
  function partnerFinalDecision(inviteId) {
    const s = data.activeSession, inv = s && s.invite;
    if (!inv || inv.id !== inviteId) return;
    if (Math.random() < 0.5) {
      const activity = randomPartnerActivity();
      s.participants.partner = makeParticipant(activity);
      inv.status = 'accepted';
      addEvent(s, 'partner', 'joined', activity.topicName, activity.taskName);
      notify('对方接受了陪伴邀请', 'success');
    } else {
      inv.status = 'rejected';
      addEvent(s, 'partner', 'declined', '', '');
      notify('对方暂时不方便陪伴', 'info');
    }
    save(); render();
  }
  function partnerInitiatesInvite() {
    if (data.activeSession) return;
    const activity = randomPartnerActivity();
    const s = makeSession('partner', activity);
    s.invite = { id:uid(), from:'partner', status:'pending', createdAt:Date.now(), expiresAt:Date.now()+INVITE_TTL, activity:activity };
    addEvent(s, 'partner', 'invited', activity.topicName, activity.taskName);
    save(); render();
    notify('对方邀请你一起陪伴', 'info');
  }
  function acceptInvite() {
    const s = data.activeSession, inv = s && s.invite;
    if (!inv || inv.from !== 'partner' || !['pending','deferred'].includes(inv.status)) return;
    const activity = getSelectedActivity() || randomPartnerActivity();
    s.participants.me = makeParticipant(activity);
    inv.status = 'accepted';
    addEvent(s, 'me', 'joined', activity.topicName, activity.taskName);
    save(); render(); notify('已加入这段陪伴', 'success');
  }
  function rejectInvite() {
    const s = data.activeSession, inv = s && s.invite;
    if (!inv || inv.from !== 'partner' || !['pending','deferred'].includes(inv.status)) return;
    inv.status = 'rejected';
    addEvent(s, 'me', 'declined', '', '');
    const partner = s.participants.partner;
    if (partner && partner.status === 'active') { partner.accumulatedMs += Math.max(0, Date.now() - partner.activeSince); partner.status='ended'; partner.activeSince=null; partner.endedAt=Date.now(); addEvent(s,'partner','ended',partner.topicName,partner.taskName); }
    finalizeIfDone();
    save(); render(); notify('已婉拒本次邀请', 'info');
  }
  function deferInvite() {
    const s = data.activeSession, inv = s && s.invite;
    if (!inv || inv.from !== 'partner' || inv.status !== 'pending') return;
    inv.status = 'deferred';
    inv.deferredAt = Date.now();
    save(); render(); notify('已暂缓决定，邀请会保留至过期', 'info');
  }
  function tick() {
    const now = Date.now();
    const s = data.activeSession;
    if (s) {
      ['me','partner'].forEach(who => {
        const p = s.participants[who];
        if (p && p.status === 'paused' && p.leaveDeadline && now >= p.leaveDeadline) {
          p.status = 'ended'; p.endedAt = p.leaveDeadline; p.pausedAt=null; p.leaveDeadline=null;
          addEvent(s, who, 'auto-ended', p.topicName, p.taskName);
          notify((who === 'me' ? '你' : '对方') + '离开超过30分钟，本次个人陪伴已结束', 'info');
        }
      });
      if (s.invite && ['pending','deferred','waiting'].includes(s.invite.status) && now >= s.invite.expiresAt) s.invite.status='expired';
      if (s.invite && s.invite.from === 'me' && s.invite.status === 'waiting' && partnerIsPresent()) { s.invite.status='pending'; schedulePartnerResponse(s.invite.id); save(); }
      finalizeIfDone();
    }
    if (!data.settings.nextCheckAt || now >= data.settings.nextCheckAt) {
      if (!data.activeSession && partnerIsPresent() && Math.random() * 100 < Number(data.settings.inviteChance)) partnerInitiatesInvite();
      scheduleNextCheck();
    }
    if (opened) renderClockOnly();
    updateMiniWindow();
  }
  function renderClockOnly() {
    const s = data.activeSession;
    const clock = $('#cp-main-clock');
    const sub = $('#cp-clock-sub');
    if (!clock || !s) return;
    clock.textContent = fmt(Date.now() - s.startedAt);
    if (sub) sub.textContent = '开始于 ' + fmtDate(s.startedAt);
    ['me','partner'].forEach(who => {
      const p=s.participants[who], el=$('#cp-time-'+who);
      if (el && p) el.textContent=fmt(participantElapsed(p,Date.now()));
    });
  }
  function activityOptions(selectedTopic, selectedTask) {
    if (!data.topics.length) return '<option value="">暂无主题，请先添加</option>';
    return data.topics.map(t => '<option value="'+esc(t.id)+'" '+(t.id===selectedTopic?'selected':'')+'>'+esc(t.name)+'</option>').join('');
  }
  function taskOptions(topicId, selectedTask) {
    const t=data.topics.find(x=>x.id===topicId);
    if (!t || !(t.tasks||[]).length) return '<option value="">不指定具体任务</option>';
    return '<option value="">选择具体任务（可选）</option>' + t.tasks.map(x=>'<option value="'+esc(x.id)+'" '+(x.id===selectedTask?'selected':'')+'>'+esc(x.name)+'</option>').join('');
  }
  function renderInvite(s) {
    const inv=s && s.invite;
    if (!inv || !['pending','deferred','waiting'].includes(inv.status)) return '';
    if (inv.from==='partner') {
      const title=inv.status==='deferred'?'你暂缓了这次邀请': '对方邀请你一起陪伴';
      const ownChooser = data.topics.length ? '<div class="cp-field"><label>选择我自己的主题</label><select id="cp-topic-select">'+activityOptions(data.topics[0].id,null)+'</select></div><div class="cp-field"><label>具体任务（可选）</label><select id="cp-task-select">'+taskOptions(data.topics[0].id,null)+'</select></div>' : '<div class="cp-muted">你也可以先接受邀请，之后再管理自己的主题。</div>';
      return '<section class="cp-glass cp-invite"><div class="cp-invite-title">'+title+'</div><div class="cp-muted">'+esc(inv.activity.topicName||'陪伴')+(inv.activity.taskName?' · '+esc(inv.activity.taskName):'')+'</div><div class="cp-muted">有效期至 '+fmtDate(inv.expiresAt)+'</div>'+ownChooser+'<div class="cp-invite-actions"><button class="cp-btn primary" data-action="accept-invite">接受</button><button class="cp-btn" data-action="defer-invite">待会儿再决定</button><button class="cp-btn danger" data-action="reject-invite">拒绝</button></div></section>';
    }
    const labels={pending:'等待对方回应',waiting:'对方暂时不在，邀请等待中',deferred:'对方想待会儿再决定'};
    return '<section class="cp-glass cp-invite"><div class="cp-invite-title">'+labels[inv.status]+'</div><div class="cp-muted">邀请有效期至 '+fmtDate(inv.expiresAt)+'</div></section>';
  }
  function renderPerson(who,p) {
    const partnerName = typeof settings !== 'undefined' && settings.partnerName;
    const label=who==='me'?'我':(partnerName||'对方');
    if (!p) return '<div class="cp-glass cp-person"><div class="cp-person-head"><span class="cp-dot"></span>'+esc(label)+'</div><div class="cp-person-activity">尚未加入</div><div class="cp-person-task">等待加入这段陪伴</div></div>';
    const state={active:'正在陪伴',paused:'暂时离开',ended:'已结束'}[p.status]||'';
    return '<div class="cp-glass cp-person"><div class="cp-person-head"><span class="cp-dot '+(p.status==='active'?'active':'')+'"></span>'+esc(label)+'</div><div class="cp-person-activity">'+esc(p.topicName)+'</div><div class="cp-person-task">'+esc(p.taskName||'')+'</div><div class="cp-person-state">'+state+' · <span id="cp-time-'+who+'">'+fmt(participantElapsed(p,Date.now()))+'</span></div></div>';
  }
  function renderHome() {
    const s=data.activeSession, me=s&&s.participants.me, partner=s&&s.participants.partner;
    const options=data.topics.length?data.topics[0].id:'';
    let html='';
    if (!s) {
      html += '<section class="cp-hero"><div class="cp-eyebrow">A LITTLE TIME TOGETHER</div><div class="cp-clock">00:00:00</div><div class="cp-subline">给彼此一点安静而专注的时间</div></section>';
      html += '<section class="cp-glass cp-section"><div class="cp-section-title">开始一段陪伴</div>';
      if (!data.topics.length) html += '<div class="cp-empty"><i class="fas fa-seedling"></i><div>先创建属于你们的陪伴主题</div><div class="cp-muted">主题和具体任务都由你自己决定。</div><button class="cp-btn primary" data-action="go-topics" style="margin-top:14px">管理陪伴主题</button></div>';
      else html += '<div class="cp-field"><label>陪伴主题</label><select id="cp-topic-select">'+activityOptions(options,null)+'</select></div><div class="cp-field"><label>具体任务（可选）</label><select id="cp-task-select">'+taskOptions(options,null)+'</select></div><div class="cp-actions"><button class="cp-btn primary" data-action="start-alone">自己开始</button><button class="cp-btn" data-action="send-invite">邀请对方</button></div>';
      html += '</section>';
    } else {
      html += '<section class="cp-hero"><div class="cp-eyebrow">'+(s.endedAt?'陪伴已结束':'正在陪伴')+'</div><div class="cp-clock" id="cp-main-clock">'+fmt(Date.now()-s.startedAt)+'</div><div class="cp-subline" id="cp-clock-sub">开始于 '+fmtDate(s.startedAt)+'</div></section>';
      html += '<div class="cp-people">'+renderPerson('me',me)+renderPerson('partner',partner)+'</div>';
      html += renderInvite(s);
      if (me && me.status==='active' && (!partner || partner.status==='ended') && (!s.invite || !['pending','deferred','waiting'].includes(s.invite.status))) html += '<div class="cp-actions"><button class="cp-btn" data-action="send-invite">邀请对方加入</button></div>';
      if (me && me.status==='paused') html += '<div class="cp-actions"><button class="cp-btn primary" data-action="resume-me">回来继续</button><button class="cp-btn danger" data-action="end-me">结束我的陪伴</button></div>';
      else if (me && me.status==='active') {
        html += '<section class="cp-glass cp-section"><div class="cp-section-title">更换自己的活动</div><div class="cp-field"><label>主题</label><select id="cp-topic-select">'+activityOptions(me.topicId,me.topicId)+'</select></div><div class="cp-field"><label>具体任务</label><select id="cp-task-select">'+taskOptions(me.topicId,me.taskId)+'</select></div><div class="cp-actions"><button class="cp-btn" data-action="change-activity">更新我的活动</button></div></section>';
        html += '<div class="cp-actions"><button class="cp-btn" data-action="pause-me">暂时离开</button><button class="cp-btn danger" data-action="end-me">结束我的陪伴</button></div>';
      } else html += '<div class="cp-glass cp-section"><div class="cp-muted">你已结束自己的参与，对方可以继续完成这段陪伴。</div></div>';
    }
    html += '<div class="cp-footnote">双方的活动和计时彼此独立。聊天不会中断陪伴。</div>';
    return html;
  }
  function renderTopics() {
    let html='<section class="cp-glass cp-section"><div class="cp-row"><div class="cp-section-title">陪伴主题</div><button class="cp-btn primary" data-action="add-topic">＋ 新增主题</button></div><div class="cp-muted">开始陪伴时从这里选择主题；双方可以选择不同主题，也只能修改自己的活动。</div></section>';
    if (!data.topics.length) html+='<section class="cp-glass cp-empty"><i class="fas fa-layer-group"></i><div>还没有陪伴主题</div><div class="cp-muted">添加主题，再为主题添加具体任务。</div></section>';
    data.topics.forEach(t=>{
      html+='<section class="cp-glass cp-topic-card"><div class="cp-row"><strong>'+esc(t.name)+'</strong><div class="cp-mini-actions"><button class="cp-mini" data-action="edit-topic" data-id="'+esc(t.id)+'" title="修改"><i class="fas fa-pen"></i></button><button class="cp-mini" data-action="delete-topic" data-id="'+esc(t.id)+'" title="删除"><i class="fas fa-trash"></i></button></div></div>';
      if (!(t.tasks||[]).length) html+='<div class="cp-muted">暂无具体任务</div>';
      (t.tasks||[]).forEach(task=>{html+='<div class="cp-task"><span>'+esc(task.name)+'</span><span class="cp-mini-actions"><button class="cp-mini" data-action="edit-task" data-topic="'+esc(t.id)+'" data-id="'+esc(task.id)+'"><i class="fas fa-pen"></i></button><button class="cp-mini" data-action="delete-task" data-topic="'+esc(t.id)+'" data-id="'+esc(task.id)+'"><i class="fas fa-trash"></i></button></span></div>';});
      html+='<div class="cp-actions" style="justify-content:flex-start;margin-bottom:0"><button class="cp-btn" data-action="add-task" data-id="'+esc(t.id)+'">＋ 添加具体任务</button></div></section>';
    });
    return html;
  }
  const appearanceItems = [
    ['button-bg','按钮背景','button','背景色'],
    ['button-text','按钮文字','button','文字色'],
    ['button-icon','按钮图标','button','图标色'],
    ['card-bg','卡片背景','card','背景色'],
    ['card-border','卡片边框','card','边框色'],
    ['page-title','页面标题','text','文字色'],
    ['section-title','卡片标题','text','文字色'],
    ['body-text','卡片正文','text','文字色'],
    ['muted-text','辅助说明文字','text','文字色'],
    ['status-text','状态文字','text','文字色'],
    ['timer','计时器数字','text','数字颜色'],
    ['time-text','时间及日期数字','text','数字颜色']
  ];
  function hexToRgba(hex, opacity) {
    const m = /^#([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return '';
    const n=parseInt(m[1],16), a=Math.max(0,Math.min(100,Number(opacity)))/100;
    return 'rgba('+((n>>16)&255)+','+((n>>8)&255)+','+(n&255)+','+a.toFixed(2)+')';
  }
  function applyAppearance() {
    if (!page) return;
    const root=page.style, a=data.settings.appearance||{};
    appearanceItems.forEach(item=>{
      const key=item[0], v=a[key]||{};
      const cssKey='--cp-custom-'+key;
      if (v.color) root.setProperty(cssKey,hexToRgba(v.color,item[2]==='text'?100:(v.opacity==null?100:v.opacity)));
      else root.removeProperty(cssKey);
      if (item[2]==='card' && key==='card-bg') {
        const opacity=v.opacity==null?58:Math.max(0,Math.min(100,Number(v.opacity)));
        root.setProperty('--cp-card-alpha',opacity+'%');
        root.setProperty('--cp-card-blur',opacity===0?'0px':'13px');
        root.setProperty('--cp-control-alpha',opacity+'%');
        root.setProperty('--cp-control-blur',opacity===0?'0px':'8px');
      }
      if (item[2]==='button' && key==='button-bg') root.setProperty('--cp-button-alpha',(v.opacity==null?65:v.opacity)+'%');
      if (item[2]==='text') root.setProperty('--cp-'+key+'-alpha',(v.opacity==null?100:v.opacity)+'%');
    });
    // 直接给实际渲染的文字节点写入颜色，避免旧主题 CSS 或高优先级规则覆盖。
    const setInlineColor=(selector,key)=>{
      const v=a[key]||{}, color=v.color?hexToRgba(v.color,100):'';
      page.querySelectorAll(selector).forEach(el=>{
        if(color) el.style.setProperty('color',color,'important');
        else el.style.removeProperty('color');
      });
    };
    setInlineColor('.cp-content, .cp-content *','body-text');
    setInlineColor('.cp-brand','page-title');
    setInlineColor('.cp-section-title, .cp-person-activity, .cp-appearance-heading','section-title');
    setInlineColor('.cp-person-head, .cp-person-state, .cp-invite-title','status-text');
    setInlineColor('.cp-person-task, .cp-topic-card strong, .cp-task, .cp-field label, .cp-row label, .cp-history-item strong, .cp-empty','body-text');
    setInlineColor('.cp-muted, .cp-footnote, .cp-subline, .cp-eyebrow','muted-text');
    setInlineColor('.cp-clock','timer');
    setInlineColor('.cp-history-time, .cp-value','time-text');
    setInlineColor('.cp-btn, .cp-tab, .cp-icon-btn, .cp-mini','button-text');
    setInlineColor('.cp-btn i, .cp-tab i, .cp-icon-btn i, .cp-mini i','button-icon');
  }
  function themeColorHex(variable, fallback) {
    if (!page) return fallback;
    const raw=getComputedStyle(page).getPropertyValue(variable).trim();
    const match=raw.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
    if (!match) return fallback;
    return '#'+[match[1],match[2],match[3]].map(n=>Number(n).toString(16).padStart(2,'0')).join('');
  }
  function appearanceFallbackColor(key) {
    const secondary=['muted-text','time-text'];
    const bg=['button-bg','card-bg'];
    const border=['card-border'];
    const variable=secondary.includes(key)?'--text-secondary':bg.includes(key)?'--secondary-bg':border.includes(key)?'--text-primary':'--text-primary';
    return themeColorHex(variable, secondary.includes(key)?'#666666':bg.includes(key)?'#ffffff':'#222222');
  }
  function renderAppearance() {
    const a=data.settings.appearance||{};
    let html='<section class="cp-glass cp-section cp-appearance"><div class="cp-section-title">颜色与透明度</div><div class="cp-muted">每项独立调整，修改会即时预览并自动保存。留空颜色时跟随当前网站主题。</div>';
    const groups=[['button','按钮'],['card','卡片'],['text','文字与数字']];
    groups.forEach(g=>{
      html+='<div class="cp-appearance-group"><div class="cp-appearance-heading">'+g[1]+'</div>';
      appearanceItems.filter(x=>x[2]===g[0]).forEach(item=>{
        const key=item[0], v=a[key]||{}, opacity=v.opacity==null?(key==='card-bg'?58:key==='button-bg'?65:100):v.opacity;
        html+='<div class="cp-appearance-item"><div class="cp-appearance-label">'+item[1]+'</div><div class="cp-appearance-controls"><label class="cp-color-control">颜色<input type="color" data-appearance-color="'+key+'" value="'+(v.color||appearanceFallbackColor(key))+'"></label><button type="button" class="cp-mini" data-action="reset-appearance" data-id="'+key+'">跟随主题</button></div><div class="cp-opacity-row"><label>透明度</label><input type="range" min="0" max="100" value="'+opacity+'" data-appearance-opacity="'+key+'"><span class="cp-value" data-opacity-value="'+key+'">'+opacity+'%</span></div></div>';
      });
      html+='</div>';
    });
    html+='<div class="cp-actions"><button class="cp-btn" data-action="reset-appearance-all">全部恢复主题默认</button></div></section>';
    return html;
  }
  function renderSettings() {
    const s=data.settings;
    return '<section class="cp-glass cp-section"><div class="cp-section-title">对方的陪伴行为</div>'+
      '<div class="cp-row"><label for="cp-invite-chance">对方主动邀请我的概率</label><span class="cp-value" id="cp-invite-val">'+s.inviteChance+'%</span></div><div class="cp-field"><input id="cp-invite-chance" type="range" min="0" max="100" value="'+s.inviteChance+'"></div>'+
      '<div class="cp-row"><label for="cp-defer-chance">对方待会儿再决定的概率</label><span class="cp-value" id="cp-defer-val">'+s.deferChance+'%</span></div><div class="cp-field"><input id="cp-defer-chance" type="range" min="0" max="100" value="'+s.deferChance+'"></div>'+
      '<div class="cp-muted">对方不暂缓时，会在接受和拒绝之间等概率决定。对方不在场时不会立即回应。</div></section>'+
      '<section class="cp-glass cp-section"><div class="cp-section-title">主动邀请判断间隔</div><div class="cp-muted">每次判断后，都会在下列范围内独立随机安排下一次判断时间。</div><div class="cp-row"><label>最短间隔（分钟）</label><input id="cp-min-interval" type="number" min="1" max="10080" value="'+s.minInterval+'" style="max-width:110px"></div><div class="cp-row"><label>最长间隔（分钟）</label><input id="cp-max-interval" type="number" min="1" max="10080" value="'+s.maxInterval+'" style="max-width:110px"></div><div class="cp-actions"><button class="cp-btn primary" data-action="save-settings">保存设置</button></div></section>'+
      '<section class="cp-glass cp-section"><div class="cp-section-title">固定规则</div><div class="cp-row"><span>邀请有效期</span><strong>24小时</strong></div><div class="cp-row"><span>暂时离开宽限期</span><strong>30分钟</strong></div><div class="cp-footnote">以上两项按已经确认的规则执行。</div></section>'+renderAppearance();
  }
  function renderBackgrounds() {
    const current=data.activeBackgroundId;
    let html='<section class="cp-glass cp-section"><div class="cp-row"><div class="cp-section-title">陪伴背景图库</div><button class="cp-btn primary" data-action="upload-background">＋ 添加图片</button></div><div class="cp-muted">背景会尽量完整展示，界面采用轻量半透明样式，减少对图片的遮挡。</div>';
    if (!data.backgrounds.length) html+='<div class="cp-empty"><i class="fas fa-image"></i><div>添加喜欢的图片作为陪伴背景</div></div>';
    else {
      html+='<div class="cp-bg-grid">';
      data.backgrounds.forEach(b=>{html+='<div class="cp-bg-item '+(b.id===current?'selected':'')+'" data-action="select-background" data-id="'+esc(b.id)+'"><img src="'+b.src+'" alt=""><span>'+esc(b.name)+'</span><button data-action="delete-background" data-id="'+esc(b.id)+'" title="删除">×</button></div>';});
      html+='</div>';
      html+='<div class="cp-field"><label>背景显示方式</label><select id="cp-bg-size"><option value="cover" '+(data.backgroundSize==='cover'?'selected':'')+'>铺满页面</option><option value="contain" '+(data.backgroundSize==='contain'?'selected':'')+'>完整显示</option></select></div><div class="cp-field"><label>背景位置</label><select id="cp-bg-position"><option value="center">居中</option><option value="top" '+(data.backgroundPosition==='top'?'selected':'')+'>顶部</option><option value="bottom" '+(data.backgroundPosition==='bottom'?'selected':'')+'>底部</option><option value="left" '+(data.backgroundPosition==='left'?'selected':'')+'>左侧</option><option value="right" '+(data.backgroundPosition==='right'?'selected':'')+'>右侧</option></select></div>';
    }
    html+='</section>';
    return html;
  }
  function renderHistory() {
    if (!data.history.length) return '<section class="cp-glass cp-empty"><i class="fas fa-clock-rotate-left"></i><div>还没有陪伴记录</div><div class="cp-muted">每次陪伴结束后，记录会保存在这里。</div></section>';
    return data.history.map(h=>'<section class="cp-glass cp-history-item"><div class="cp-row"><strong>'+fmtDate(h.startedAt)+'</strong><span class="cp-value">'+fmt(h.durationMs)+'</span></div><div class="cp-muted">我：'+(h.me?esc(h.me.topicName+(h.me.taskName?' · '+h.me.taskName:'')):'未加入')+'<br>对方：'+(h.partner?esc(h.partner.topicName+(h.partner.taskName?' · '+h.partner.taskName:'')):'未加入')+'</div><div class="cp-history-time">我的参与 '+fmt(h.meMs)+' · 对方参与 '+fmt(h.partnerMs)+'</div></section>').join('');
  }
  function render() {
    if (!content) return;
    const activeBg=data.backgrounds.find(b=>b.id===data.activeBackgroundId);
    const backdrop=$('.cp-backdrop',page);
    if (backdrop) {
      backdrop.style.backgroundImage=activeBg?'url("'+activeBg.src+'")':'none';
      backdrop.style.backgroundPosition=data.backgroundPosition||'center';
      backdrop.style.backgroundSize=data.backgroundSize||'cover';
    }
    const tabs=[['home','陪伴','fa-heart'],['topics','主题','fa-layer-group'],['settings','设置','fa-sliders'],['backgrounds','背景','fa-image'],['history','记录','fa-clock-rotate-left']];
    let body=tab==='home'?renderHome():tab==='topics'?renderTopics():tab==='settings'?renderSettings():tab==='backgrounds'?renderBackgrounds():renderHistory();
    content.innerHTML='<div class="cp-tabs">'+tabs.map(t=>'<button class="cp-tab '+(tab===t[0]?'active':'')+'" data-tab="'+t[0]+'"><i class="fas '+t[2]+'"></i> '+t[1]+'</button>').join('')+'</div><div class="cp-content"><div class="cp-content-inner">'+body+'</div></div>';
    if (backdrop) {
      backdrop.style.backgroundImage=activeBg?'url("'+activeBg.src+'")':'none';
      backdrop.style.backgroundPosition=data.backgroundPosition||'center';
      backdrop.style.backgroundSize=data.backgroundSize||'cover';
    }
    applyAppearance();
  }
  function ensureMiniWindow() {
    if (miniWindow) return;
    miniWindow=document.createElement('button');
    miniWindow.type='button';
    miniWindow.id='cp-mini-window';
    miniWindow.className='cp-mini-window';
    miniWindow.setAttribute('aria-label','返回陪伴页面');
    miniWindow.innerHTML='<span class="cp-mini-task"></span><strong class="cp-mini-time">00:00:00</strong>';
    document.body.appendChild(miniWindow);
    miniWindow.addEventListener('pointerdown',startMiniDrag);
    miniWindow.addEventListener('pointermove',moveMiniDrag);
    miniWindow.addEventListener('pointerup',endMiniDrag);
    miniWindow.addEventListener('pointercancel',endMiniDrag);
    miniWindow.addEventListener('click',()=>{
      if (miniMoved) { miniMoved=false; return; }
      openPage();
    });
  }
  function miniAppearance() {
    const a=data.settings.appearance||{}, bg=a['card-bg']||{}, textColor=a['body-text']||{}, timer=a.timer||{};
    const color=bg.color||'#ffffff', opacity=bg.opacity==null?58:bg.opacity;
    miniWindow.style.background=hexToRgba(color,opacity);
    miniWindow.style.borderColor=hexToRgba((data.settings.appearance['card-border']||{}).color||'#ffffff',(data.settings.appearance['card-border']||{}).opacity==null?30:(data.settings.appearance['card-border']||{}).opacity);
    miniWindow.style.color=textColor.color||'var(--text-primary)';
    const task=miniWindow.querySelector('.cp-mini-task'), time=miniWindow.querySelector('.cp-mini-time');
    task.style.color=textColor.color||'var(--text-primary)';
    time.style.color=(timer.color||textColor.color||'var(--text-primary)');
    task.style.opacity=(textColor.opacity==null?100:textColor.opacity)/100;
    time.style.opacity=(timer.opacity==null?100:timer.opacity)/100;
  }
  function updateMiniWindow() {
    if (!data.activeSession) { if(miniWindow) miniWindow.classList.remove('visible'); return; }
    const p=data.activeSession.participants.me;
    if (!p || !['active','paused'].includes(p.status) || opened) {
      if(miniWindow) miniWindow.classList.remove('visible');
      return;
    }
    ensureMiniWindow();
    miniWindow.querySelector('.cp-mini-task').textContent=[p.topicName,p.taskName].filter(Boolean).join(' · ')||'陪伴';
    miniWindow.querySelector('.cp-mini-time').textContent=fmt(participantElapsed(p,Date.now()));
    miniAppearance();
    miniWindow.classList.add('visible');
    const pos=data.settings.miniWindow||{};
    if (pos.left!=null && pos.top!=null && !miniDrag) {
      miniWindow.style.left=Math.max(0,Math.min(window.innerWidth-miniWindow.offsetWidth,Number(pos.left)))+'px';
      miniWindow.style.top=Math.max(0,Math.min(window.innerHeight-miniWindow.offsetHeight,Number(pos.top)))+'px';
      miniWindow.style.right='auto'; miniWindow.style.bottom='auto';
    } else if (!miniWindow.dataset.positioned) {
      miniWindow.style.left=Math.max(8,window.innerWidth-miniWindow.offsetWidth-16)+'px';
      miniWindow.style.top=Math.max(8,window.innerHeight-miniWindow.offsetHeight-100)+'px';
      miniWindow.style.right='auto'; miniWindow.style.bottom='auto';
      miniWindow.dataset.positioned='1';
    }
  }
  function startMiniDrag(e) {
    if (!miniWindow) return;
    miniMoved=false;
    const rect=miniWindow.getBoundingClientRect();
    miniDrag={pointerId:e.pointerId,startX:e.clientX,startY:e.clientY,left:rect.left,top:rect.top};
    miniWindow.setPointerCapture(e.pointerId);
  }
  function moveMiniDrag(e) {
    if (!miniDrag || e.pointerId!==miniDrag.pointerId) return;
    const dx=e.clientX-miniDrag.startX, dy=e.clientY-miniDrag.startY;
    if (Math.abs(dx)+Math.abs(dy)>4) miniMoved=true;
    const left=Math.max(0,Math.min(window.innerWidth-miniWindow.offsetWidth,miniDrag.left+dx));
    const top=Math.max(0,Math.min(window.innerHeight-miniWindow.offsetHeight,miniDrag.top+dy));
    miniWindow.style.left=left+'px'; miniWindow.style.top=top+'px';
    miniWindow.style.right='auto'; miniWindow.style.bottom='auto';
  }
  function endMiniDrag(e) {
    if (!miniDrag || e.pointerId!==miniDrag.pointerId) return;
    const rect=miniWindow.getBoundingClientRect();
    data.settings.miniWindow={left:rect.left,top:rect.top};
    miniDrag=null; save();
  }
  function createPage() {
    if (page) return;
    page=document.createElement('div');
    page.id='companionship-overlay';
    page.innerHTML='<div class="cp-backdrop"></div><div class="cp-shade"></div><div class="cp-shell"><header class="cp-top"><div class="cp-brand">陪伴</div><div class="cp-top-actions"><button class="cp-icon-btn" data-action="immersive" title="沉浸模式"><i class="fas fa-expand"></i></button><button class="cp-icon-btn" data-action="close" title="关闭"><i class="fas fa-xmark"></i></button></div></header><div id="cp-content"></div><input type="file" id="cp-bg-input" accept="image/*" multiple hidden></div>';
    document.body.appendChild(page);
    content=$('#cp-content',page);
    page.addEventListener('click',handleClick);
    page.addEventListener('change',handleChange);
    page.addEventListener('input',handleInput);
    $('#cp-bg-input',page).addEventListener('change',handleBackgroundUpload);
  }
  function openPage() {
    if (!ready) { load().then(openPage); return; }
    createPage();
    opened=true;
    page.classList.add('open');
    if(miniWindow) miniWindow.classList.remove('visible');
    document.body.style.overflow='hidden';
    tab='home';
    render();
    tick();
  }
  function closePage() {
    opened=false;
    if (page) page.classList.remove('open','is-immersive');
    updateMiniWindow();
    document.body.style.overflow='';
    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(()=>{});
  }
  function toggleImmersive() {
    if (!page) return;
    page.classList.toggle('is-immersive');
    if (page.classList.contains('is-immersive') && page.requestFullscreen) page.requestFullscreen().catch(()=>{});
    else if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(()=>{});
  }
  function handleClick(e) {
    const tabBtn=e.target.closest('[data-tab]');
    if (tabBtn) { tab=tabBtn.dataset.tab; render(); return; }
    const btn=e.target.closest('[data-action]');
    if (!btn) return;
    const action=btn.dataset.action, id=btn.dataset.id;
    if (action==='close') closePage();
    else if (action==='immersive') toggleImmersive();
    else if (action==='go-topics') { tab='topics'; render(); }
    else if (action==='start-alone') startAlone();
    else if (action==='send-invite') sendInvite();
    else if (action==='pause-me') setParticipantState('me','paused');
    else if (action==='resume-me') setParticipantState('me','active');
    else if (action==='end-me') { if (confirm('确定结束自己的本次陪伴吗？')) setParticipantState('me','ended'); }
    else if (action==='accept-invite') acceptInvite();
    else if (action==='reject-invite') rejectInvite();
    else if (action==='defer-invite') deferInvite();
    else if (action==='change-activity') { const a=getSelectedActivity(); if(a) changeMyActivity(a); else notify('请选择主题', 'warning'); }
    else if (action==='add-topic') {
      const name=prompt('请输入陪伴主题名称'); if(name&&name.trim()){data.topics.push({id:uid(),name:name.trim(),tasks:[]});save();render();}
    } else if (action==='edit-topic') {
      const t=data.topics.find(x=>x.id===id); if(!t)return; const name=prompt('修改主题名称',t.name); if(name&&name.trim()){t.name=name.trim();save();render();}
    } else if (action==='delete-topic') {
      const t=data.topics.find(x=>x.id===id); if(t&&confirm('删除主题「'+t.name+'」及其具体任务？历史记录不会被删除。')){data.topics=data.topics.filter(x=>x.id!==id);save();render();}
    } else if (action==='add-task') {
      const t=data.topics.find(x=>x.id===id); if(!t)return; const name=prompt('请输入具体任务名称'); if(name&&name.trim()){t.tasks=t.tasks||[];t.tasks.push({id:uid(),name:name.trim()});save();render();}
    } else if (action==='edit-task') {
      const t=data.topics.find(x=>x.id===btn.dataset.topic), task=t&&(t.tasks||[]).find(x=>x.id===id); if(!task)return; const name=prompt('修改具体任务',task.name); if(name&&name.trim()){task.name=name.trim();save();render();}
    } else if (action==='delete-task') {
      const t=data.topics.find(x=>x.id===btn.dataset.topic); if(t){t.tasks=(t.tasks||[]).filter(x=>x.id!==id);save();render();}
    } else if (action==='upload-background') $('#cp-bg-input',page).click();
    else if (action==='select-background') { if(e.target.closest('button[data-action="delete-background"]'))return;data.activeBackgroundId=id;save();render(); }
    else if (action==='delete-background') { e.stopPropagation(); if(confirm('删除这张背景图片？')){data.backgrounds=data.backgrounds.filter(x=>x.id!==id);if(data.activeBackgroundId===id)data.activeBackgroundId=data.backgrounds[0]?data.backgrounds[0].id:null;save();render();} }
    else if (action==='reset-appearance') {
      data.settings.appearance=data.settings.appearance||{}; delete data.settings.appearance[id]; applyAppearance(); save(); render();
    } else if (action==='reset-appearance-all') {
      data.settings.appearance={}; applyAppearance(); save(); render(); notify('颜色与透明度已恢复主题默认','success');
    } else if (action==='save-settings') {
      const min=Math.max(1,Number($('#cp-min-interval',page).value)||1), max=Math.max(1,Number($('#cp-max-interval',page).value)||1);
      if(max<min){notify('最长间隔不能小于最短间隔','warning');return;}
      data.settings.minInterval=min;data.settings.maxInterval=max;scheduleNextCheck();save();notify('陪伴设置已保存','success');render();
    }
  }
  function handleChange(e) {
    if (e.target.dataset.appearanceColor) {
      const key=e.target.dataset.appearanceColor; data.settings.appearance=data.settings.appearance||{};
      const value=Object.assign({},data.settings.appearance[key]||{}); value.color=e.target.value;
      data.settings.appearance[key]=value; applyAppearance(); save(); return;
    }
    if (e.target.id==='cp-topic-select') {
      const task=$('#cp-task-select',page); if(task) task.innerHTML=taskOptions(e.target.value,null);
    } else if (e.target.id==='cp-bg-size') {data.backgroundSize=e.target.value;save();render();}
    else if (e.target.id==='cp-bg-position') {data.backgroundPosition=e.target.value;save();render();}
  }
  function handleInput(e) {
    if (e.target.id==='cp-invite-chance') {data.settings.inviteChance=Number(e.target.value);$('#cp-invite-val',page).textContent=e.target.value+'%';save();}
    if (e.target.id==='cp-defer-chance') {data.settings.deferChance=Number(e.target.value);$('#cp-defer-val',page).textContent=e.target.value+'%';save();}
    const colorKey=e.target.dataset.appearanceColor, opacityKey=e.target.dataset.appearanceOpacity;
    if (colorKey || opacityKey) {
      const key=colorKey||opacityKey; data.settings.appearance=data.settings.appearance||{};
      const value=Object.assign({},data.settings.appearance[key]||{});
      if(colorKey) value.color=e.target.value;
      if(opacityKey) value.opacity=Number(e.target.value);
      data.settings.appearance[key]=value; applyAppearance();
      const label=$('[data-opacity-value="'+key+'"]',page); if(label && opacityKey) label.textContent=e.target.value+'%';
      save();
    }
  }
  async function optimizeBackground(file) {
    return new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=ev=>{
        const img=new Image();
        img.onload=()=>{
          const scale=Math.min(1,1800/Math.max(img.width,img.height));
          const canvas=document.createElement('canvas');canvas.width=Math.round(img.width*scale);canvas.height=Math.round(img.height*scale);
          const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0,canvas.width,canvas.height);
          resolve(canvas.toDataURL('image/jpeg',.84));
        };
        img.onerror=reject;img.src=ev.target.result;
      };
      reader.onerror=reject;reader.readAsDataURL(file);
    });
  }
  async function handleBackgroundUpload(e) {
    const files=Array.from(e.target.files||[]);
    for(const file of files){
      if(!file.type.startsWith('image/'))continue;
      if(file.size>12*1024*1024){notify(file.name+' 超过12MB，已跳过','warning');continue;}
      try{
        const src=await optimizeBackground(file);
        const item={id:uid(),name:file.name.replace(/\.[^.]+$/,'').slice(0,40)||'陪伴背景',src};
        data.backgrounds.push(item);
        if(!data.activeBackgroundId)data.activeBackgroundId=item.id;
      }catch(err){console.warn(err);notify('有一张图片处理失败','error');}
    }
    e.target.value='';await save();render();notify('背景图片已添加','success');
  }
  function initEntry() {
    const list=$('#advanced-modal .settings-item-list');
    if(list&&!$('#companionship-function')){
      const entry=document.createElement('div');
      entry.className='settings-item';entry.id='companionship-function';
      entry.innerHTML='<i class="fas fa-heart"></i><span>陪伴</span>';
      entry.addEventListener('click',()=>{const m=$('#advanced-modal');if(typeof hideModal==='function'&&m)hideModal(m);openPage();});
      list.appendChild(entry);
    }
  }
  document.addEventListener('DOMContentLoaded', async function(){
    await load();
    initEntry();
    if (tickTimer) clearInterval(tickTimer);
    tickTimer=setInterval(tick,1000);
    tick();
    const observer=new MutationObserver(()=>{if(!$('#companionship-function'))initEntry();});
    const list=$('#advanced-modal .settings-item-list');
    if(list)observer.observe(list,{childList:true});
    window.openCompanionship=openPage;
  });
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&opened)tick();});
  document.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement&&page&&page.classList.contains('is-immersive'))page.classList.remove('is-immersive');});
})();