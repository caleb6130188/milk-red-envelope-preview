/* Daily Life: independent partner timeline and three independent card libraries. */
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
  const STORAGE_SETTINGS_STABLE = 'milk_partnerDailyLifeSettingsV2';
  const STORAGE_CARDS_STABLE = 'milk_partnerDailyLifeCardsV2';
  const STORAGE_EVENTS_STABLE = 'milk_partnerDailyLifeEventsV2';
  const STORAGE_SCHEDULE_STABLE = 'milk_partnerDailyLifeScheduleV2';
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
    try {
      await localforage.setItem(scopedKey(key), value);
      return true;
    } catch (e) {
      console.warn('[DailyLife] save failed', e);
      return false;
    }
  }
  // Persistent daily-life data must not depend on the active chat/session key.
  async function readStableData(stableKey, legacyKey, fallback) {
    try {
      let value = await localforage.getItem(stableKey);
      if (value != null) return value;

      // Older builds stored daily-life data under a session-specific key.
      // Search all matching legacy keys so a changed chat/session key does
      // not strand cards that were saved in an earlier visit.
      let legacyValues = [];
      try {
        const keys = await localforage.keys();
        const matches = keys.filter(k => k === legacyKey || k.endsWith(legacyKey) || k.includes(legacyKey));
        for (const key of matches) {
          const item = await localforage.getItem(key);
          if (item != null) legacyValues.push(item);
        }
      } catch (_) {}
      if (!legacyValues.length) {
        const item = await read(legacyKey, null);
        if (item != null) legacyValues.push(item);
      }

      if (!legacyValues.length) return fallback;
      if (legacyKey === STORAGE_CARDS) {
        value = { mood: [], status: [], weather: [] };
        for (const item of legacyValues) for (const type of ['mood','status','weather']) {
          const existing = new Set(value[type].map(x => x.id || x.text));
          (item[type] || []).forEach(card => {
            const identity = card.id || card.text;
            if (!existing.has(identity)) { value[type].push(card); existing.add(identity); }
          });
        }
      } else if (legacyKey === STORAGE_EVENTS) {
        const merged = new Map();
        legacyValues.flat().forEach(event => { if (event && event.id) merged.set(event.id, event); });
        value = Array.from(merged.values());
      } else if (legacyKey === STORAGE_SCHEDULE) {
        value = Object.assign({}, ...legacyValues);
      } else {
        value = legacyValues[legacyValues.length - 1];
      }
      await localforage.setItem(stableKey, value);
      return value;
    } catch (e) {
      console.warn('[DailyLife] stable data read failed', stableKey, e);
      return fallback;
    }
  }
  async function writeStableData(stableKey, value) {
    try {
      await localforage.setItem(stableKey, value);
      return true;
    } catch (e) {
      console.warn('[DailyLife] stable data save failed', stableKey, e);
      return false;
    }
  }
  // Auto-record settings must survive chat/session key changes and page reloads.
  async function readStableSettings() {
    try {
      let value = await localforage.getItem(STORAGE_SETTINGS_STABLE);
      if (value == null) {
        value = await read(STORAGE_SETTINGS, null);
        if (value != null) await localforage.setItem(STORAGE_SETTINGS_STABLE, value);
      }
      return value;
    } catch (e) {
      console.warn('[DailyLife] stable settings read failed', e);
      return null;
    }
  }
  async function writeStableSettings(value) {
    try {
      await localforage.setItem(STORAGE_SETTINGS_STABLE, value);
      return true;
    } catch (e) {
      console.warn('[DailyLife] stable settings save failed', e);
      return false;
    }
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
      row.innerHTML = `<div class="daily-card-text" style="flex:1;min-width:0;${item.enabled ? '' : 'opacity:0.4;text-decoration:line-through;'}"></div>
        <div class="rl-card-actions">
          <button class="rl-act-btn ${item.enabled ? '' : 'active'}" data-action="toggle" title="${item.enabled ? '停用' : '启用'}">${item.enabled ? '<i class="fas fa-eye-slash"></i>' : '<i class="fas fa-eye"></i>'}</button>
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
  window.deduplicateDailyLifeCardsAgainst = async function () {
    const normalize = value => typeof normalizeStringStrict === 'function'
      ? normalizeStringStrict(String(value || ''))
      : String(value || '').trim().toLowerCase().replace(/\\s+/g, ' ');
    let removedCount = 0;
    // 每个日常字卡库使用独立 Set：心情与状态、天气互不比较。
    TYPES.forEach(type => {
      const seen = new Set();
      const kept = [];
      (cards[type.key] || []).forEach(card => {
        const normalized = normalize(card && card.text);
        if (!normalized) {
          kept.push(card);
          return;
        }
        if (seen.has(normalized)) {
          removedCount++;
          return;
        }
        seen.add(normalized);
        kept.push(card);
      });
      cards[type.key] = kept;
    });
    if (removedCount > 0) {
      const saved = await persistCards();
      if (!saved) throw new Error('日常字卡查重结果保存失败');
      renderCardList();
    }
    return { removedCount };
  };

  async function persistCards() {
    const ok = await writeStableData(STORAGE_CARDS_STABLE, cards);
    if (!ok) notify('字卡保存失败，请检查浏览器存储空间或隐私设置后重试。', 'error');
    return ok;
  }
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
  function formatLocalTime(ms) {
    try {
      return new Intl.DateTimeFormat('zh-CN', {
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
      }).format(new Date(ms));
    } catch (_) { return fmtTime(ms); }
  }
  // Each partner entry gets one independent, uniformly random minute of the day.
  // Store the result on the event so rerenders and history views never change it.
  function randomPartnerTimeMinutes() { return Math.floor(Math.random() * 1440); }
  function formatPartnerTime(minutes) {
    const value = Number.isInteger(minutes) && minutes >= 0 && minutes < 1440
      ? minutes : 0;
    return String(Math.floor(value / 60)).padStart(2, '0') + ':' +
      String(value % 60).padStart(2, '0');
  }
  function renderTimeline() {
    const root = document.getElementById('partner-daily-life-timeline');
    if (!root) return;
    root.innerHTML = '';
    const sorted = [...events].sort((a, b) => a.at - b.at);
    if (!sorted.length) {
      root.innerHTML = '<div style="padding:24px 8px;text-align:center;color:var(--text-secondary);font-size:13px;">暂时还没有日常记录</div>';
      return;
    }
    const periodOrder = ['凌晨', '上午', '中午', '下午', '晚上'];
    const dates = [...new Set(sorted.map(ev => ev.recordDate || recordDate(ev.at)))].sort();
    dates.reverse().forEach(date => {
      const dateEvents = sorted.filter(ev => (ev.recordDate || recordDate(ev.at)) === date);
      const heading = document.createElement('div');
      heading.textContent = date;
      heading.style.cssText = 'font-size:12px;font-weight:700;color:var(--text-secondary);padding:12px 0 9px;';
      root.appendChild(heading);
      const columnsHeading = document.createElement('div');
      columnsHeading.style.cssText = 'display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px;margin-bottom:2px;';
      ['心情与状态', '天气'].forEach(label => {
        const cell = document.createElement('div');
        cell.textContent = label;
        cell.style.cssText = 'text-align:center;font-size:11px;font-weight:700;color:var(--text-secondary);padding:6px 3px;border-bottom:1px solid var(--border-color);';
        columnsHeading.appendChild(cell);
      });
      root.appendChild(columnsHeading);

      dateEvents.filter(ev => ev.kind === 'festival').forEach(ev => {
        const festival = document.createElement('div');
        festival.textContent = ev.text;
        festival.style.cssText = 'text-align:center;font-size:12px;color:var(--text-secondary);padding:7px 0;';
        root.appendChild(festival);
      });

      periodOrder.forEach(period => {
        const moodItems = dateEvents.filter(ev => ev.kind === 'entry' && ev.type === 'mood' && (ev.period || '晚上') === period).sort((a,b) => a.at-b.at);
        const weatherItems = dateEvents.filter(ev => ev.kind === 'entry' && ev.type === 'weather' && (ev.period || '晚上') === period).sort((a,b) => a.at-b.at);
        if (!moodItems.length && !weatherItems.length) return;

        const periodHeading = document.createElement('div');
        periodHeading.textContent = period;
        periodHeading.style.cssText = 'display:flex;align-items:center;gap:8px;padding:9px 0 6px;font-size:11px;font-weight:700;color:var(--text-secondary);';
        const line = document.createElement('span');
        line.style.cssText = 'height:1px;background:var(--border-color);flex:1;';
        periodHeading.appendChild(line);
        root.appendChild(periodHeading);

        const grid = document.createElement('div');
        grid.style.cssText = 'display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px;align-items:stretch;';
        const makeColumn = (items, emptyLabel) => {
          const column = document.createElement('div');
          column.style.cssText = 'min-width:0;display:flex;flex-direction:column;gap:7px;';
          if (!items.length) {
            const empty = document.createElement('div');
            empty.textContent = '—';
            empty.style.cssText = 'min-height:52px;display:flex;align-items:center;justify-content:center;border:1px dashed var(--border-color);border-radius:10px;color:var(--text-secondary);font-size:12px;opacity:.55;';
            column.appendChild(empty);
          }
          items.forEach(ev => {
            const card = document.createElement('div');
            card.style.cssText = 'min-width:0;min-height:52px;padding:9px 8px;border:1px solid var(--border-color);border-radius:10px;background:var(--secondary-bg);box-sizing:border-box;';
            const text = document.createElement('div');
            text.textContent = ev.text;
            text.style.cssText = 'font-size:12px;line-height:1.5;color:var(--text-primary);overflow-wrap:anywhere;';
            const times = document.createElement('div');
            times.style.cssText = 'display:flex;flex-direction:column;gap:3px;margin-top:7px;font-size:10px;line-height:1.35;color:var(--text-secondary);';
            const local = document.createElement('div');
            local.textContent = '我 ' + formatLocalTime(ev.at);
            const partner = document.createElement('div');
            partner.textContent = '对方 ' + formatPartnerTime(ev.partnerTimeMinutes);
            times.append(local, partner);
            card.append(text, times);
            column.appendChild(card);
          });
          return column;
        };
        grid.append(makeColumn(moodItems, '心情与状态'), makeColumn(weatherItems, '天气'));
        root.appendChild(grid);
      });
    });
  }
  window.openPartnerDailyLife = function () {
    const modal = document.getElementById('partner-daily-life-modal');
    if (!modal) return;
    renderTimeline();
    // Do not rely on the shared modal animation: mobile browsers may leave
    // the backdrop visible after the animated content returns to opacity:0.
    modal.classList.remove('hidden');
    modal.style.setProperty('display', 'flex', 'important');
    modal.style.setProperty('visibility', 'visible', 'important');
    modal.style.setProperty('opacity', '1', 'important');
    modal.style.setProperty('z-index', '10050', 'important');
    modal.style.setProperty('backdrop-filter', 'none', 'important');
    modal.style.setProperty('-webkit-backdrop-filter', 'none', 'important');
    const panel = modal.querySelector('.modal-content');
    if (panel) {
      panel.style.setProperty('display', 'flex', 'important');
      panel.style.setProperty('visibility', 'visible', 'important');
      panel.style.setProperty('opacity', '1', 'important');
      panel.style.setProperty('transform', 'none', 'important');
      panel.style.setProperty('animation', 'none', 'important');
      panel.style.setProperty('filter', 'none', 'important');
    }
    document.body.classList.add('partner-daily-life-open');
  };
  window.closePartnerDailyLife = function () {
    const modal = document.getElementById('partner-daily-life-modal');
    if (modal) {
      modal.classList.add('hidden');
      modal.style.setProperty('display', 'none', 'important');
      modal.style.removeProperty('visibility');
      modal.style.removeProperty('opacity');
      modal.style.removeProperty('z-index');
      modal.style.removeProperty('backdrop-filter');
      modal.style.removeProperty('-webkit-backdrop-filter');
      const panel = modal.querySelector('.modal-content');
      if (panel) {
        ['display','visibility','opacity','transform','animation','filter'].forEach(p => panel.style.removeProperty(p));
      }
    }
    document.body.classList.remove('partner-daily-life-open');
  };

  function addFestivalIfNeeded(now) {
    const p = beijingDate(now), name = FESTIVALS[p.m + '-' + p.day];
    if (!name) return;
    const key = dateKey(now);
    if (events.some(e => e.kind === 'festival' && e.recordDate === key && e.text === name)) return;
    events.push({ id: 'festival-' + key + '-' + name, kind: 'festival', text: name, at: now, recordDate: key });
    writeStableData(STORAGE_EVENTS_STABLE, events);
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
  function nextIntervalMs(typeKey) { const s = autoSettings[typeKey] || DEFAULT_AUTO_SETTINGS; return nextRandom(s.minHours, s.maxHours) * 3600000; }
  function currentRecordProbability(typeKey) { const s = autoSettings[typeKey === 'status' ? 'mood' : typeKey] || DEFAULT_AUTO_SETTINGS; return nextRandom(s.minProbability, s.maxProbability) / 100; }
  function renderAutoSettings() {
    const s = autoSettings[activeType] || DEFAULT_AUTO_SETTINGS;
    [['daily-min-hours','minHours'],['daily-max-hours','maxHours'],['daily-min-probability','minProbability'],['daily-max-probability','maxProbability']].forEach(([id,key]) => { const el=document.getElementById(id); if(el) el.value=s[key]; });
    const title=document.getElementById('daily-auto-settings-title'); if(title) title.textContent=TYPES.find(t=>t.key===activeType).label+'自动记录设置';
  }
  function choosePeriod() { return ['凌晨', '上午', '中午', '下午', '晚上'][Math.floor(Math.random() * 5)]; }
  async function runDueSchedule(now) {
    const schedule = await readStableData(STORAGE_SCHEDULE_STABLE, STORAGE_SCHEDULE, {});
    let changed = false;
    const existingIds = new Set(events.map(event => event && event.id).filter(Boolean));
    for (const type of TYPES) {
      if (!schedule[type.key]) schedule[type.key] = now + nextIntervalMs(type.key);
      let dueAt = Number(schedule[type.key]);
      let processed = 0;
      // Replay each missed scheduled moment independently instead of collapsing
      // the whole offline interval into one record at the time the page reopens.
      while (Number.isFinite(dueAt) && dueAt <= now && processed < 10000) {
        const enabled = (cards[type.key] || []).filter(c => c.enabled && c.text && c.text.trim());
        const date = recordDate(dueAt);
        const bounds = cycleBounds(date);
        const eventId = type.key + '-' + dueAt;
        if (enabled.length && dueAt >= bounds.start && dueAt < bounds.end &&
            !existingIds.has(eventId) && Math.random() < currentRecordProbability(type.key)) {
          const selected = enabled[Math.floor(Math.random() * enabled.length)];
          events.push({
            id: eventId, kind: 'entry', type: type.key, text: selected.text,
            at: dueAt, recordDate: date, period: choosePeriod(),
            partnerTimeMinutes: randomPartnerTimeMinutes()
          });
          existingIds.add(eventId);
          changed = true;
        }
        dueAt += nextIntervalMs(type.key);
        processed++;
      }
      schedule[type.key] = dueAt;
    }
    await writeStableData(STORAGE_SCHEDULE_STABLE, schedule);
    if (changed) await writeStableData(STORAGE_EVENTS_STABLE, events);
  }
  async function tick() {
    const now = Date.now();
    addFestivalIfNeeded(now);
    await runDueSchedule(now);
  }
  async function init() {
    if (initialized) return;
    initialized = true;
    const savedCards = await readStableData(STORAGE_CARDS_STABLE, STORAGE_CARDS, { mood: [], status: [], weather: [] });
    // Merge the former mood and status libraries into one shared library.
    const mergedMoodCards = [...(savedCards.mood || []), ...(savedCards.status || [])];
    const seenCardIds = new Set();
    cards = {
      mood: mergedMoodCards.filter(card => {
        const identity = card.id || card.text;
        if (seenCardIds.has(identity)) return false;
        seenCardIds.add(identity);
        return true;
      }),
      weather: savedCards.weather || []
    };
    await writeStableData(STORAGE_CARDS_STABLE, { mood: cards.mood, weather: cards.weather });
    events = await readStableData(STORAGE_EVENTS_STABLE, STORAGE_EVENTS, []);
    let migratedEvents = false;
    events.forEach(event => {
      if (event.type === 'status') { event.type = 'mood'; migratedEvents = true; }
      // Assign legacy entries once, then persist the generated minute permanently.
      if (event.kind === 'entry' &&
          (!Number.isInteger(event.partnerTimeMinutes) ||
           event.partnerTimeMinutes < 0 || event.partnerTimeMinutes >= 1440)) {
        event.partnerTimeMinutes = randomPartnerTimeMinutes();
        migratedEvents = true;
      }
    });
    if (migratedEvents) await writeStableData(STORAGE_EVENTS_STABLE, events);
    const savedSettings = await readStableSettings();
    if (savedSettings) {
      if (savedSettings.minHours !== undefined) {
        autoSettings = { mood: { ...DEFAULT_AUTO_SETTINGS, ...savedSettings }, weather: { ...DEFAULT_AUTO_SETTINGS, ...savedSettings } };
      } else {
        autoSettings = {
          mood: { ...DEFAULT_AUTO_SETTINGS, ...(savedSettings.mood || savedSettings.status || {}) },
          weather: { ...DEFAULT_AUTO_SETTINGS, ...(savedSettings.weather || {}) }
        };
      }
      await writeStableSettings(autoSettings);
    }
    const savedSchedule = await readStableData(STORAGE_SCHEDULE_STABLE, STORAGE_SCHEDULE, {});
    if (savedSchedule.status) {
      savedSchedule.mood = savedSchedule.mood ? Math.min(savedSchedule.mood, savedSchedule.status) : savedSchedule.status;
      delete savedSchedule.status;
      await writeStableData(STORAGE_SCHEDULE_STABLE, savedSchedule);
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
    let autoSettingsSaveTimer = null;
    const readAutoSettingsInputs = () => {
      const val = id => {
        const el = document.getElementById(id);
        return el && el.value.trim() !== '' ? Number(el.value) : NaN;
      };
      return { minHours: val('daily-min-hours'), maxHours: val('daily-max-hours'), minProbability: val('daily-min-probability'), maxProbability: val('daily-max-probability') };
    };
    const persistActiveAutoSettings = async (showNotice) => {
      const next = readAutoSettingsInputs();
      if (![next.minHours, next.maxHours, next.minProbability, next.maxProbability].every(Number.isFinite) || next.minHours < 1 || next.maxHours > 168 || next.minHours > next.maxHours || next.minProbability < 0 || next.maxProbability > 100 || next.minProbability > next.maxProbability) {
        if (showNotice) notify('请检查设置范围：间隔为 1–168 小时，概率为 0–100%，且最小值不能大于最大值。', 'warning');
        return false;
      }
      autoSettings[activeType] = next;
      const saved = await writeStableSettings(autoSettings);
      if (!saved) {
        if (showNotice) notify('设置保存失败，请检查浏览器存储空间或隐私设置后重试。', 'error');
        return false;
      }
      const schedule = await readStableData(STORAGE_SCHEDULE_STABLE, STORAGE_SCHEDULE, {});
      schedule[activeType] = Date.now() + nextIntervalMs(activeType);
      const scheduleSaved = await writeStableData(STORAGE_SCHEDULE_STABLE, schedule);
      if (!scheduleSaved) {
        if (showNotice) notify('设置已保存，但自动记录时间表保存失败。', 'warning');
        return false;
      }
      if (showNotice) notify(TYPES.find(t => t.key === activeType).label + '自动记录设置已保存');
      return true;
    };
    const autoSettingInputs = ['daily-min-hours','daily-max-hours','daily-min-probability','daily-max-probability']
      .map(id => document.getElementById(id)).filter(Boolean);
    autoSettingInputs.forEach(input => {
      input.addEventListener('input', () => {
        clearTimeout(autoSettingsSaveTimer);
        autoSettingsSaveTimer = setTimeout(() => persistActiveAutoSettings(false), 450);
      });
      input.addEventListener('change', () => {
        clearTimeout(autoSettingsSaveTimer);
        persistActiveAutoSettings(false);
      });
    });
    const settingsSave = document.getElementById('daily-settings-save');
    if (settingsSave) settingsSave.addEventListener('click', async () => {
      clearTimeout(autoSettingsSaveTimer);
      await persistActiveAutoSettings(true);
    });
    window.addEventListener('pagehide', () => {
      clearTimeout(autoSettingsSaveTimer);
      // Best-effort final save in case the page is refreshed immediately after editing.
      persistActiveAutoSettings(false);
    });
  }
  window.openDailyCardAddModal = openDailyCardAddModal;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true }); else init();
})();
