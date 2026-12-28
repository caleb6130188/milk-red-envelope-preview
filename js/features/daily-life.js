/* Daily Life: independent partner timeline with merged mood/status and separate weather libraries. */
(function () {
  'use strict';
  const TYPES = [
    { key: 'mood', label: '心情与状态' },
    { key: 'weather', label: '天气' }
  ];
  const STORAGE_CARDS = 'partnerDailyLifeCardsV1';
  const STORAGE_EVENTS = 'partnerDailyLifeEventsV1';
  const STORAGE_SCHEDULE = 'partnerDailyLifeScheduleV1';
  const STORAGE_SETTINGS = 'partnerDailyLifeSettingsV1';
  const FESTIVALS = {
    '1-1': '元旦',
    '1-5': '小寒',
    '1-20': '大寒',
    '2-4': '立春',
    '2-14': '情人节',
    '2-16': '除夕',
    '2-17': '春节',
    '2-18': '雨水',
    '3-3': '元宵节',
    '3-5': '惊蛰',
    '3-8': '妇女节',
    '3-12': '植树节',
    '3-20': '春分',
    '4-1': '愚人节',
    '4-5': '清明节',
    '4-20': '谷雨',
    '5-1': '劳动节',
    '5-4': '青年节',
    '5-5': '立夏',
    '5-20': '520',
    '5-21': '小满',
    '6-1': '儿童节',
    '6-5': '芒种',
    '6-19': '端午节',
    '6-21': '夏至',
    '7-6': '小暑',
    '7-23': '大暑',
    '8-7': '立秋',
    '8-19': '七夕节',
    '8-23': '处暑',
    '9-7': '白露',
    '9-10': '教师节',
    '9-23': '秋分',
    '9-25': '中秋节',
    '10-1': '国庆节',
    '10-8': '寒露',
    '10-23': '霜降',
    '10-31': '万圣夜',
    '11-7': '立冬',
    '11-11': '光棍节',
    '11-22': '小雪',
    '11-26': '感恩节',
    '12-7': '大雪',
    '12-22': '冬至',
    '12-24': '平安夜',
    '12-25': '圣诞节',
    '12-31': '跨年夜'
  };
  let cards = { mood: [], weather: [] };
  let events = [];
  let activeType = 'mood';
  const DEFAULT_AUTO_SETTINGS = { minHours: 2, maxHours: 8, minProbability: 65, maxProbability: 65 };
  let autoSettings = { mood: { ...DEFAULT_AUTO_SETTINGS }, weather: { ...DEFAULT_AUTO_SETTINGS } };
  let initialized = false;
  let timer = null;

  function beijingDate(ms) {
    const d = new Date(ms + 8 * 60 * 60 * 1000);
    return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, day: d.getUTCDate(), h: d.getUTCHours(), min: d.getUTCMinutes() };
  }
  function dateKey(ms) {
    const p = beijingDate(ms);
    return p.y + '-' + String(p.m).padStart(2, '0') + '-' + String(p.day).padStart(2, '0');
  }
  // A timestamp in an overlap belongs to the most recently opened record date.
  function recordDate(ms) {
    const p = beijingDate(ms);
    const base = Date.UTC(p.y, p.m - 1, p.day);
    const day = p.h >= 18 ? new Date(base + 86400000) : new Date(base);
    return day.getUTCFullYear() + '-' + String(day.getUTCMonth() + 1).padStart(2, '0') + '-' + String(day.getUTCDate()).padStart(2, '0');
  }
  function cycleBounds(key) {
    const [y, m, d] = key.split('-').map(Number);
    const start = Date.UTC(y, m - 1, d) - 14 * 3600000; // D-1 18:00 Beijing
    return { start, end: start + 36 * 3600000 };
  }
  function fmtTime(ms) {
    const p = beijingDate(ms);
    return String(p.m).padStart(2, '0') + '-' + String(p.day).padStart(2, '0') + ' ' +
      String(p.h).padStart(2, '0') + ':' + String(p.min).padStart(2, '0');
  }
  function scopedKey(key) {
    if (typeof getStorageKey !== 'function') throw new Error('会话存储尚未初始化');
    return getStorageKey(key);
  }
  async function read(key, fallback) {
    try {
      const scoped = scopedKey(key);
      let value = await localforage.getItem(scoped);
      if (value == null) {
        // Migrate data created by the first preview build from its unscoped keys.
        value = await localforage.getItem(key);
        if (value != null) {
          await localforage.setItem(scoped, value);
          await localforage.removeItem(key);
        }
      }
      return value == null ? fallback : value;
    } catch (_) { return fallback; }
  }
  async function write(key, value) {
    try { await localforage.setItem(scopedKey(key), value); }
    catch (e) { console.warn('[DailyLife] save failed', e); }
  }
  function notify(msg, kind) { if (typeof showNotification === 'function') showNotification(msg, kind || 'success'); }

  function openDailyCardAddModal() {
    const type = activeType;
    const label = TYPES.find(t => t.key === type).label;
    const overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:10020;background:rgba(0,0,0,.48);display:flex;align-items:center;justify-content:center;padding:18px;backdrop-filter:blur(5px);';
    const panel = document.createElement('div');
    panel.style.cssText = 'width:min(520px,100%);max-height:82vh;display:flex;flex-direction:column;background:var(--secondary-bg);border:1px solid var(--border-color);border-radius:20px;padding:18px;box-shadow:0 18px 55px rgba(0,0,0,.24);';
    panel.innerHTML = '<div style="font-size:16px;font-weight:700;margin-bottom:6px;">新增' + label + '字卡</div>' +
      '<div style="font-size:12px;color:var(--text-secondary);margin-bottom:14px;">每行一条，支持一次添加多条</div>' +
      '<textarea id="daily-card-add-input" rows="10" placeholder="在此输入内容，每行一条…" style="width:100%;box-sizing:border-box;padding:12px 14px;border:1.5px solid var(--border-color);border-radius:13px;background:var(--primary-bg);color:var(--text-primary);font-size:13px;line-height:1.6;resize:vertical;"></textarea>' +
      '<div id="daily-card-add-count" style="font-size:11px;color:var(--text-secondary);margin-top:6px;">0 条</div>' +
      '<div style="padding-top:14px;display:flex;gap:10px;"><button id="daily-card-add-cancel" style="flex:1;padding:12px;border:1.5px solid var(--border-color);border-radius:13px;background:none;color:var(--text-secondary);">取消</button><button id="daily-card-add-confirm" style="flex:2;padding:12px;border:0;border-radius:13px;background:var(--accent-color);color:#fff;font-weight:700;">添加</button></div>';
    overlay.appendChild(panel); document.body.appendChild(overlay);
    const input = panel.querySelector('#daily-card-add-input');
    const count = panel.querySelector('#daily-card-add-count');
    input.addEventListener('input', () => { count.textContent = input.value.split(String.fromCharCode(10)).filter(x => x.trim()).length + ' 条'; });
    const close = () => overlay.remove();
    panel.querySelector('#daily-card-add-cancel').onclick = close;
    overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
    panel.querySelector('#daily-card-add-confirm').onclick = async () => {
      const lines = input.value.split(String.fromCharCode(10)).map(x => x.trim()).filter(Boolean);
      if (!lines.length) { notify('请输入字卡内容', 'warning'); return; }
      cards[type] = cards[type] || [];
      lines.forEach(text => cards[type].push({ id:'card-' + Date.now() + '-' + Math.random().toString(36).slice(2,8), text, enabled:true }));
      await persistCards(); close(); renderCardList(); notify('已添加 ' + lines.length + ' 条字卡');
    };
  }
  function renderCardList() {
    const list = document.getElementById('daily-card-list');
    if (!list) return;
    list.innerHTML = '';
    const rows = cards[activeType] || [];
    if (!rows.length) { list.innerHTML = '<div style="padding:18px;text-align:center;color:var(--text-secondary);font-size:13px;">还没有字卡</div>'; return; }
    rows.forEach((item, index) => {
      const row = document.createElement('div');
      row.className = 'rl-card';
      row.innerHTML = `<div class="daily-card-text" style="flex:1;min-width:0;\${item.enabled ? '' : 'opacity:0.4;text-decoration:line-through;'}"></div>
        <div class="rl-card-actions">
          <button class="rl-act-btn \${item.enabled ? '' : 'active'}" data-action="toggle" title="\${item.enabled ? '停用' : '启用'}">\${item.enabled ? '<i class="fas fa-eye-slash"></i>' : '<i class="fas fa-eye"></i>'}</button>
          <button class="rl-act-btn" data-action="edit" title="编辑"><i class="fas fa-pen"></i></button>
          <button class="rl-act-btn danger" data-action="delete" title="删除"><i class="fas fa-trash"></i></button>
        </div>`;
      row.querySelector('.daily-card-text').textContent = item.text;
      row.querySelector('[data-action="toggle"]').onclick = async () => { item.enabled = !item.enabled; await persistCards(); renderCardList(); };
      row.querySelector('[data-action="edit"]').onclick = async () => {
        const value = prompt('编辑字卡内容', item.text);
        if (value === null) return;
        if (!value.trim()) { notify('字卡内容不能为空', 'warning'); return; }
        item.text = value.trim(); await persistCards(); renderCardList();
      };
      row.querySelector('[data-action="delete"]').onclick = async () => {
        if (!confirm('确定删除这条字卡吗？')) return;
        cards[activeType].splice(index, 1); await persistCards(); renderCardList();
      };
      list.appendChild(row);
    });
  }
  async function persistCards() { await write(STORAGE_CARDS, cards); }
  function showCardsPanel() {
    const panel = document.getElementById('daily-cards-panel');
    const list = document.getElementById('custom-replies-list');
    const tabs = document.getElementById('cr-sub-tabs');
    const toolbar = document.getElementById('cr-toolbar');
    const add = document.getElementById('add-custom-reply');
    const title = document.getElementById('cr-modal-title');
    if (panel) panel.style.display = 'block';
    if (list) list.style.display = 'none';
    if (tabs) tabs.style.display = 'none';
    if (toolbar) toolbar.style.display = 'none';
    if (add) add.style.display = '';
    if (title) title.textContent = '日常字卡';
    const bulk = document.getElementById('daily-card-bulk-input');
    if (bulk) bulk.value = '';
    renderCardList();
  }
  window.openDailyCardsPanel = function () {
    showCardsPanel();
  };
  function renderTimeline() {
    const root = document.getElementById('partner-daily-life-timeline');
    if (!root) return;
    root.innerHTML = '';
    const sorted = [...events].sort((a, b) => b.at - a.at);
    if (!sorted.length) {
      root.innerHTML = '<div style="padding:24px 8px;text-align:center;color:var(--text-secondary);font-size:13px;">暂时还没有日常记录</div>';
      return;
    }
    let lastDate = '';
    sorted.forEach(ev => {
      if (ev.recordDate !== lastDate) {
        lastDate = ev.recordDate;
        const heading = document.createElement('div');
        heading.textContent = lastDate;
        heading.style.cssText = 'font-size:12px;font-weight:700;color:var(--text-secondary);padding:12px 0 7px;';
        root.appendChild(heading);
      }
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;gap:10px;padding:10px 0;border-bottom:1px solid var(--border-color);';
      const time = document.createElement('div');
      time.textContent = fmtTime(ev.at);
      time.style.cssText = 'width:76px;flex-shrink:0;font-size:11px;color:var(--text-secondary);';
      const body = document.createElement('div');
      body.style.cssText = 'font-size:13px;color:var(--text-primary);';
      body.textContent = ev.kind === 'festival' ? ev.text : (TYPES.find(t => t.key === ev.type)?.label || '') + ' · ' + ev.text + (ev.period ? '  /  ' + ev.period : '');
      row.append(time, body); root.appendChild(row);
    });
  }
  window.openPartnerDailyLife = function () {
    const modal = document.getElementById('partner-daily-life-modal');
    if (!modal) return;
    renderTimeline();
    modal.classList.remove('hidden');
    modal.style.display = 'flex';
    document.body.classList.add('partner-daily-life-open');
  };
  window.closePartnerDailyLife = function () {
    const modal = document.getElementById('partner-daily-life-modal');
    if (modal) {
      modal.classList.add('hidden');
      modal.style.display = 'none';
    }
    document.body.classList.remove('partner-daily-life-open');
  };

  function addFestivalIfNeeded(now) {
    const p = beijingDate(now), name = FESTIVALS[p.m + '-' + p.day];
    if (!name) return;
    const key = dateKey(now);
    if (events.some(e => e.kind === 'festival' && e.recordDate === key && e.text === name)) return;
    events.push({ id: 'festival-' + key + '-' + name, kind: 'festival', text: name, at: now, recordDate: key });
    write(STORAGE_EVENTS, events);
    const chat = document.getElementById('chat-messages') || document.getElementById('messages-container');
    if (chat) {
      let hint = document.getElementById('daily-life-festival-hint');
      if (!hint) {
        hint = document.createElement('div');
        hint.id = 'daily-life-festival-hint';
        hint.style.cssText = 'text-align:center;font-size:11px;color:var(--text-secondary);padding:6px 10px;';
      }
      hint.textContent = '今天是' + name;
      if (hint.parentElement !== chat) chat.prepend(hint);
    }
  }
  function nextRandom(min, max) { return min + Math.floor(Math.random() * (max - min + 1)); }
  function nextIntervalMs(typeKey) { const s = autoSettings[typeKey === 'status' ? 'mood' : typeKey] || DEFAULT_AUTO_SETTINGS; return nextRandom(s.minHours, s.maxHours) * 3600000; }
  function currentRecordProbability(typeKey) { const s = autoSettings[typeKey] || DEFAULT_AUTO_SETTINGS; return nextRandom(s.minProbability, s.maxProbability) / 100; }
  function renderAutoSettings() {
    const s = autoSettings[activeType] || DEFAULT_AUTO_SETTINGS;
    [['daily-min-hours','minHours'],['daily-max-hours','maxHours'],['daily-min-probability','minProbability'],['daily-max-probability','maxProbability']].forEach(([id,key]) => { const el=document.getElementById(id); if(el) el.value=s[key]; });
    const title=document.getElementById('daily-auto-settings-title'); if(title) title.textContent=TYPES.find(t=>t.key===activeType).label+'自动记录设置';
  }
  function choosePeriod() { return ['凌晨', '上午', '中午', '下午', '晚上'][Math.floor(Math.random() * 5)]; }
  async function runDueSchedule(now) {
    const schedule = await read(STORAGE_SCHEDULE, {});
    let changed = false;
    for (const type of TYPES) {
      if (!schedule[type.key]) schedule[type.key] = now + nextIntervalMs(type.key);
      if (now < schedule[type.key]) continue;
      const enabled = (cards[type.key] || []).filter(c => c.enabled && c.text.trim());
      if (enabled.length && Math.random() < currentRecordProbability(type.key)) {
        const selected = enabled[Math.floor(Math.random() * enabled.length)];
        const date = recordDate(now), bounds = cycleBounds(date);
        if (now >= bounds.start && now < bounds.end) {
          events.push({ id: type.key + '-' + now + '-' + Math.random().toString(36).slice(2, 8), kind: 'entry', type: type.key, text: selected.text, at: now, recordDate: date, period: choosePeriod() });
          changed = true;
        }
      }
      schedule[type.key] = now + nextIntervalMs(type.key);
    }
    await write(STORAGE_SCHEDULE, schedule);
    if (changed) await write(STORAGE_EVENTS, events);
  }
  async function tick() {
    const now = Date.now();
    addFestivalIfNeeded(now);
    await runDueSchedule(now);
  }
  async function init() {
    if (initialized) return;
    initialized = true;
    const savedCards = await read(STORAGE_CARDS, { mood: [], status: [], weather: [] });
    // Migrate both former libraries into one shared mood/status library.
    const mergedMoodCards = [...(savedCards.mood || []), ...(savedCards.status || [])];
    const seenCardIds = new Set();
    cards = {
      mood: mergedMoodCards.filter(card => {
        const id = card.id || card.text;
        if (seenCardIds.has(id)) return false;
        seenCardIds.add(id);
        return true;
      }),
      weather: savedCards.weather || []
    };
    await write(STORAGE_CARDS, { mood: cards.mood, status: [], weather: cards.weather });
    events = await read(STORAGE_EVENTS, []);
    events.forEach(event => { if (event.type === 'status') event.type = 'mood'; });
    await write(STORAGE_EVENTS, events);
    const savedSettings = await read(STORAGE_SETTINGS, null);
    if (savedSettings) {
      if (savedSettings.minHours !== undefined) {
        autoSettings = { mood: { ...DEFAULT_AUTO_SETTINGS, ...savedSettings }, weather: { ...DEFAULT_AUTO_SETTINGS, ...savedSettings } };
      } else {
        autoSettings = {
          mood: { ...DEFAULT_AUTO_SETTINGS, ...(savedSettings.mood || savedSettings.status || {}) },
          weather: { ...DEFAULT_AUTO_SETTINGS, ...(savedSettings.weather || {}) }
        };
      }
      await write(STORAGE_SETTINGS, autoSettings);
    }
    const savedSchedule = await read(STORAGE_SCHEDULE, {});
    if (savedSchedule.status) {
      savedSchedule.mood = savedSchedule.mood ? Math.min(savedSchedule.mood, savedSchedule.status) : savedSchedule.status;
      delete savedSchedule.status;
      await write(STORAGE_SCHEDULE, savedSchedule);
    }
    renderCardList();
    renderAutoSettings();
    await tick();
    timer = setInterval(tick, 60000);
    document.querySelectorAll('[data-daily-card-type]').forEach(btn => btn.addEventListener('click', () => {
      activeType = btn.dataset.dailyCardType;
      document.querySelectorAll('[data-daily-card-type]').forEach(x => x.classList.toggle('active', x === btn));
      renderCardList();
      renderAutoSettings();
    }));
    const settingsSave = document.getElementById('daily-settings-save');
    if (settingsSave) settingsSave.addEventListener('click', async () => {
      const val = id => Number(document.getElementById(id)?.value);
      const next = { minHours: val('daily-min-hours'), maxHours: val('daily-max-hours'), minProbability: val('daily-min-probability'), maxProbability: val('daily-max-probability') };
      if (![next.minHours, next.maxHours, next.minProbability, next.maxProbability].every(Number.isFinite) || next.minHours < 1 || next.maxHours > 168 || next.minHours > next.maxHours || next.minProbability < 0 || next.maxProbability > 100 || next.minProbability > next.maxProbability) {
        notify('请检查设置范围：间隔为 1–168 小时，概率为 0–100%，且最小值不能大于最大值。', 'warning');
        return;
      }
      autoSettings[activeType] = next;
      await write(STORAGE_SETTINGS, autoSettings);
      const schedule = await read(STORAGE_SCHEDULE, {});
      schedule[activeType] = Date.now() + nextIntervalMs(activeType);
      await write(STORAGE_SCHEDULE, schedule);
      notify(TYPES.find(t => t.key === activeType).label + '自动记录设置已保存');
    });
  }
  window.openDailyCardAddModal = openDailyCardAddModal;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true }); else init();
})();
