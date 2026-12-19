(function () {
  'use strict';
  const DEFAULTS = { drawingEnabled: true, drawingChance: 8, drawingActiveMinDays: 1, drawingActiveMaxDays: 7 };
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const rand = (min, max) => min + Math.random() * (max - min);
  const clamp = (v, min, max) => Math.max(min, Math.min(max, Number(v)));
  function setting(key) {
    if (settings[key] == null || settings[key] === '') settings[key] = DEFAULTS[key];
    return Number(settings[key]);
  }
  function save() { if (typeof throttledSaveData === 'function') throttledSaveData(); }
  function addDrawingMessage(dataUrl) {
    const msg = {
      id: 'drawing_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
      sender: settings.partnerName || '对方',
      text: '',
      image: dataUrl,
      timestamp: new Date(),
      status: 'received',
      favorited: false,
      note: null,
      replyTo: null,
      type: 'normal'
    };
    if (typeof addMessage === 'function') addMessage(msg);
    save();
    if (typeof playSound === 'function') playSound('message');
  }
  function createCanvas() {
    const canvas = document.createElement('canvas');
    canvas.width = 720; canvas.height = 480;
    return canvas;
  }
  function randomArtwork(ctx, canvas) {
    const palette = ['#F28B82','#F6BD60','#84A9FF','#A78BFA','#73C6A6','#E78AC3','#6F625E','#E7A45B','#7D9D9C','#C2A5E8','#F3A6A6'];
    // 每幅画只抽取少量颜色；具体用哪几种仍完全随机。
    const colorCount = Math.floor(rand(2, 5));
    const colors = [];
    while (colors.length < colorCount) {
      const color = pick(palette);
      if (!colors.includes(color)) colors.push(color);
    }
    // 少量短线条：随机分散落点，避免长线横穿画布和密集交叠。
    const count = Math.floor(rand(4, 13));
    const paths = [];
    const zones = [];
    const columns = 4, rows = 3;
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) zones.push({ row, column });
    }
    // 打乱区域顺序；每条线优先落在不同区域，但位置仍有随机偏移。
    for (let i = zones.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [zones[i], zones[j]] = [zones[j], zones[i]];
    }
    for (let i = 0; i < count; i++) {
      const type = pick(['line', 'curve', 'wave', 'circle', 'scribble']);
      const zone = zones[i];
      const cellW = canvas.width / columns, cellH = canvas.height / rows;
      const x = clamp((zone.column + 0.5) * cellW + rand(-cellW * 0.28, cellW * 0.28), 35, canvas.width - 35);
      const y = clamp((zone.row + 0.5) * cellH + rand(-cellH * 0.28, cellH * 0.28), 35, canvas.height - 35);
      const points = [];
      const pointCount = Math.floor(rand(2, 5));
      let px = x, py = y;
      points.push({x: px, y: py});
      for (let j = 1; j < pointCount; j++) {
        px = clamp(px + rand(-48, 48), 18, canvas.width - 18);
        py = clamp(py + rand(-38, 38), 18, canvas.height - 18);
        points.push({x: px, y: py});
      }
      paths.push({
        type, points, x, y, radius: rand(9, 34),
        length: rand(28, 92), amplitude: rand(4, 19),
        frequency: rand(0.8, 2.8), phase: rand(0, Math.PI * 2),
        color: pick(colors), width: rand(2, 8), alpha: rand(0.5, 0.9)
      });
    }
    return paths;
  }
  function drawPath(ctx, path) {
    const pts = path.points;
    ctx.beginPath();
    if (path.type === 'circle') {
      const startAngle = rand(0, Math.PI * 2);
      const endAngle = startAngle + rand(Math.PI * 0.7, Math.PI * 2);
      ctx.arc(path.x, path.y, path.radius, startAngle, endAngle);
    } else if (path.type === 'wave') {
      const direction = rand(-Math.PI, Math.PI);
      const dx = Math.cos(direction), dy = Math.sin(direction);
      const nx = -dy, ny = dx;
      const segments = 24;
      for (let i = 0; i <= segments; i++) {
        const t = i / segments;
        const offset = Math.sin(t * Math.PI * 2 * path.frequency + path.phase) * path.amplitude;
        const x = path.x + dx * (t - 0.5) * path.length + nx * offset;
        const y = path.y + dy * (t - 0.5) * path.length + ny * offset;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
    } else {
      ctx.moveTo(pts[0].x, pts[0].y);
      if (path.type === 'curve' && pts.length > 2) {
        for (let i = 1; i < pts.length - 1; i++) {
          const p = pts[i], next = pts[i + 1];
          ctx.quadraticCurveTo(p.x, p.y, (p.x + next.x) / 2, (p.y + next.y) / 2);
        }
        ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
      } else {
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      }
    }
    ctx.strokeStyle = path.color; ctx.lineWidth = path.width;
    ctx.globalAlpha = path.alpha; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.stroke(); ctx.globalAlpha = 1;
  }
  function ensureDrawingModal() {
    let modal = document.getElementById('partner-drawing-modal');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'partner-drawing-modal'; modal.className = 'partner-drawing-modal';
    modal.innerHTML = '<div class="partner-drawing-panel"><div class="partner-drawing-heading"><span>🎨 <strong id="partner-drawing-title">正在画画…</strong></span><span class="partner-drawing-dots">✦</span></div><canvas id="partner-drawing-canvas" width="720" height="480"></canvas><div class="partner-drawing-caption" id="partner-drawing-caption">想给你画点什么……</div></div>';
    document.body.appendChild(modal);
    return modal;
  }
  let drawingBusy = false;
  function drawAndSend() {
    if (drawingBusy) return;
    drawingBusy = true;
    const modal = ensureDrawingModal();
    const canvas = modal.querySelector('canvas');
    const caption = modal.querySelector('#partner-drawing-caption');
    const title = modal.querySelector('#partner-drawing-title');
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.globalAlpha = 1;
    const paths = randomArtwork(ctx, canvas);
    modal.classList.add('open');
    title.textContent = (settings.partnerName || '对方') + '正在画画…';
    caption.textContent = pick(['突然想给你画点什么……','今天也想送你一幅小画。','灵感来了，等我一下！','随手画点东西送给你～']);
    let index = 0;
    const step = () => {
      if (index < paths.length) {
        drawPath(ctx, paths[index++]);
        window.setTimeout(step, rand(75, 210));
      } else {
        title.textContent = '画好啦！';
        caption.textContent = pick(['画得怎么样？送给你～','刚刚想到的，就画给你啦。','每一笔都是随机的小心意。','希望你会喜欢！']);
        const image = canvas.toDataURL('image/jpeg', 0.84);
        window.setTimeout(() => {
          modal.classList.remove('open');
          addDrawingMessage(image);
          drawingBusy = false;
        }, 650);
      }
    };
    window.setTimeout(step, 350);
  }
  window.maybeSendRandomDrawing = function () {
    if (settings.drawingEnabled === false || drawingBusy) return;
    const chance = clamp(setting('drawingChance'), 0, 100);
    if (Math.random() * 100 >= chance) return;
    window.setTimeout(drawAndSend, rand(700, 1900));
  };
  function scheduleNextActiveDrawing() {
    const minDays = clamp(setting('drawingActiveMinDays'), 1, 30);
    const maxDays = clamp(setting('drawingActiveMaxDays'), minDays, 30);
    const due = Date.now() + rand(minDays, maxDays) * 86400000;
    localStorage.setItem('partnerDrawingNextAt', String(due));
    return due;
  }
  function checkActiveDrawing() {
    if (settings.drawingEnabled === false || document.visibilityState === 'hidden' || drawingBusy) return;
    let due = Number(localStorage.getItem('partnerDrawingNextAt') || 0);
    if (!due) due = scheduleNextActiveDrawing();
    if (Date.now() >= due) {
      scheduleNextActiveDrawing();
      if (Math.random() < 0.82) drawAndSend();
    }
  }
  function ensureSettingsModal() {
    let el = document.getElementById('partner-drawing-settings');
    if (el) return el;
    el = document.createElement('div'); el.id = 'partner-drawing-settings'; el.className = 'partner-drawing-modal';
    el.innerHTML = '<div class="partner-drawing-settings-panel"><div class="partner-drawing-settings-head"><strong>画画设置</strong><button type="button" data-close>×</button></div><label class="partner-drawing-toggle"><input id="drawing-enabled" type="checkbox"> 启用对方随机画画</label><label>发送普通消息后触发画画的概率（%）<input id="drawing-chance" type="number" min="0" max="100"></label><label>主动送画最短间隔（天）<input id="drawing-active-min" type="number" min="1" max="30"></label><label>主动送画最长间隔（天）<input id="drawing-active-max" type="number" min="1" max="30"></label><p>线条、颜色、笔触、位置、方向、绘制顺序和速度均随机生成；主动送画到期后还会进行一次随机判定。</p><div class="partner-drawing-settings-actions"><button type="button" id="drawing-test">立即测试一幅</button><button type="button" id="drawing-save">保存设置</button></div></div>';
    document.body.appendChild(el);
    el.addEventListener('click', e => { if (e.target === el || e.target.closest('[data-close]')) el.classList.remove('open'); });
    el.querySelector('#drawing-test').addEventListener('click', () => { el.classList.remove('open'); drawAndSend(); });
    el.querySelector('#drawing-save').addEventListener('click', () => {
      const enabled = document.getElementById('drawing-enabled').checked;
      const chance = Number(document.getElementById('drawing-chance').value);
      const min = Number(document.getElementById('drawing-active-min').value);
      const max = Number(document.getElementById('drawing-active-max').value);
      if (!Number.isFinite(chance) || chance < 0 || chance > 100 || !Number.isInteger(min) || !Number.isInteger(max) || min < 1 || max > 30 || max < min) {
        if (typeof showNotification === 'function') showNotification('请检查概率和主动送画间隔', 'warning');
        return;
      }
      Object.assign(settings, { drawingEnabled: enabled, drawingChance: chance, drawingActiveMinDays: min, drawingActiveMaxDays: max });
      scheduleNextActiveDrawing(); save(); el.classList.remove('open');
      if (typeof showNotification === 'function') showNotification('画画设置已保存', 'success');
    });
    return el;
  }
  function openSettings() {
    const el = ensureSettingsModal();
    document.getElementById('drawing-enabled').checked = settings.drawingEnabled !== false;
    document.getElementById('drawing-chance').value = setting('drawingChance');
    document.getElementById('drawing-active-min').value = setting('drawingActiveMinDays');
    document.getElementById('drawing-active-max').value = setting('drawingActiveMaxDays');
    el.classList.add('open');
  }
  window.initializeDrawingFeature = async function () {
    Object.keys(DEFAULTS).forEach(k => { if (settings[k] == null) settings[k] = DEFAULTS[k]; });
    const advanced = document.getElementById('advanced-modal');
    const section = advanced && advanced.querySelector('.settings-item-list');
    if (section && !document.getElementById('partner-drawing-settings-entry')) {
      const entry = document.createElement('div'); entry.className = 'settings-item'; entry.id = 'partner-drawing-settings-entry';
      entry.innerHTML = '<i class="fas fa-palette"></i><span>对方画画设置</span>';
      entry.addEventListener('click', () => { if (typeof hideModal === 'function') hideModal(advanced); openSettings(); });
      section.appendChild(entry);
    }
    if (!localStorage.getItem('partnerDrawingNextAt')) scheduleNextActiveDrawing();
    if (!window.partnerDrawingActiveTimer) window.partnerDrawingActiveTimer = window.setInterval(checkActiveDrawing, 60000);
  };
})();