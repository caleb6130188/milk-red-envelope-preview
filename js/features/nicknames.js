(function () {
    'use strict';
    const DEFAULTS = {
        nicknameSelfPool: [],
        nicknameForMePool: [],
        nicknameSelfCurrent: '',
        nicknameForMeCurrent: '',
        nicknameSelfIntervalMinHours: 24,
        nicknameSelfIntervalMaxHours: 72,
        nicknameSelfChance: 50,
        nicknameForMeIntervalMinHours: 24,
        nicknameForMeIntervalMaxHours: 72,
        nicknameForMeChance: 50,
        nicknameSelfNextCheck: null,
        nicknameForMeNextCheck: null
    };
    let timer = null;
    const $ = id => document.getElementById(id);
    const cleanPool = value => Array.isArray(value) ? value.map(v => String(v || '').trim()).filter(Boolean) : [];
    const escapeHTML = value => String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
    function ensureDefaults() {
        Object.keys(DEFAULTS).forEach(key => {
            if (settings[key] === undefined || settings[key] === null) settings[key] = Array.isArray(DEFAULTS[key]) ? [] : DEFAULTS[key];
        });
        settings.nicknameSelfPool = cleanPool(settings.nicknameSelfPool);
        settings.nicknameForMePool = cleanPool(settings.nicknameForMePool);
    }
    function randomBetween(min, max) {
        min = Math.max(1, Number(min) || 1);
        max = Math.max(min, Number(max) || min);
        return min + Math.random() * (max - min);
    }
    function schedule(key, minKey, maxKey) {
        const hours = randomBetween(settings[minKey], settings[maxKey]);
        settings[key] = Date.now() + hours * 3600000;
    }
    function updateHeader() {
        const partner = $('partner-chosen-nickname');
        const mine = $('my-chosen-nickname');
        if (partner) {
            partner.textContent = settings.nicknameSelfCurrent || '';
            partner.hidden = !settings.nicknameSelfCurrent;
        }
        if (mine) {
            mine.textContent = settings.nicknameForMeCurrent || '';
            mine.hidden = !settings.nicknameForMeCurrent;
        }
    }
    window.updateNicknameHeader = updateHeader;
    function emitChange(kind, oldName, newName) {
        const label = kind === 'self' ? '梦角更换了自己的昵称' : '梦角更换了给你的称呼';
        if (typeof addMessage === 'function') {
            addMessage({
                id: Date.now() + Math.floor(Math.random() * 1000),
                sender: null,
                type: 'system',
                timestamp: new Date(),
                text: escapeHTML(label) + '：' + '「' + escapeHTML(oldName || '未设置') + '」 → 「' + escapeHTML(newName) + '」'
            });
        }
    }
    function runOne(kind) {
        const isSelf = kind === 'self';
        const poolKey = isSelf ? 'nicknameSelfPool' : 'nicknameForMePool';
        const currentKey = isSelf ? 'nicknameSelfCurrent' : 'nicknameForMeCurrent';
        const nextKey = isSelf ? 'nicknameSelfNextCheck' : 'nicknameForMeNextCheck';
        const minKey = isSelf ? 'nicknameSelfIntervalMinHours' : 'nicknameForMeIntervalMinHours';
        const maxKey = isSelf ? 'nicknameSelfIntervalMaxHours' : 'nicknameForMeIntervalMaxHours';
        const chanceKey = isSelf ? 'nicknameSelfChance' : 'nicknameForMeChance';
        const pool = cleanPool(settings[poolKey]);
        if (!pool.length) {
            settings[nextKey] = null;
            return false;
        }
        if (!settings[currentKey]) settings[currentKey] = pool[Math.floor(Math.random() * pool.length)];
        else if (Math.random() * 100 < Math.max(0, Math.min(100, Number(settings[chanceKey]) || 0))) {
            const candidates = pool.filter(name => name !== settings[currentKey]);
            if (candidates.length) {
                const previous = settings[currentKey];
                const next = candidates[Math.floor(Math.random() * candidates.length)];
                settings[currentKey] = next;
                emitChange(kind, previous, next);
            }
        }
        schedule(nextKey, minKey, maxKey);
        return true;
    }
    function checkSchedules() {
        const now = Date.now();
        let changed = false;
        if (settings.nicknameSelfPool.length && (!settings.nicknameSelfNextCheck || now >= Number(settings.nicknameSelfNextCheck))) changed = runOne('self') || changed;
        if (settings.nicknameForMePool.length && (!settings.nicknameForMeNextCheck || now >= Number(settings.nicknameForMeNextCheck))) changed = runOne('forMe') || changed;
        if (changed) {
            updateHeader();
            if (typeof throttledSaveData === 'function') throttledSaveData();
        }
    }
    function startScheduler(resetMissing) {
        ensureDefaults();
        if (resetMissing) {
            if (settings.nicknameSelfPool.length && !settings.nicknameSelfNextCheck) schedule('nicknameSelfNextCheck', 'nicknameSelfIntervalMinHours', 'nicknameSelfIntervalMaxHours');
            if (settings.nicknameForMePool.length && !settings.nicknameForMeNextCheck) schedule('nicknameForMeNextCheck', 'nicknameForMeIntervalMinHours', 'nicknameForMeIntervalMaxHours');
        }
        checkSchedules();
        if (timer) clearInterval(timer);
        timer = setInterval(checkSchedules, 60000);
    }
    function setInput(id, value) { const el = $(id); if (el) el.value = value == null ? '' : String(value); }
    function renderPool(kind) {
        const isSelf = kind === 'self';
        const key = isSelf ? 'nicknameSelfPool' : 'nicknameForMePool';
        const list = $(isSelf ? 'nickname-self-list' : 'nickname-for-me-list');
        if (!list) return;
        list.innerHTML = '';
        cleanPool(settings[key]).forEach((name, index) => {
            const item = document.createElement('div');
            item.className = 'nickname-pool-item';
            const label = document.createElement('span');
            label.className = 'nickname-pool-name';
            label.textContent = name;
            const actions = document.createElement('div');
            actions.className = 'nickname-pool-item-actions';
            const edit = document.createElement('button');
            edit.type = 'button'; edit.className = 'nickname-pool-action'; edit.textContent = '修改';
            edit.addEventListener('click', () => {
                const updated = window.prompt('修改昵称', name);
                if (updated === null) return;
                const value = updated.trim();
                if (!value) { if (typeof showNotification === 'function') showNotification('昵称不能为空', 'warning'); return; }
                const pool = cleanPool(settings[key]); pool[index] = value; settings[key] = pool;
                const currentKey = isSelf ? 'nicknameSelfCurrent' : 'nicknameForMeCurrent';
                if (settings[currentKey] === name) settings[currentKey] = value;
                renderPool(kind); renderCurrent(); updateHeader();
                if (typeof throttledSaveData === 'function') throttledSaveData();
            });
            const remove = document.createElement('button');
            remove.type = 'button'; remove.className = 'nickname-pool-action is-remove'; remove.textContent = '删除';
            remove.addEventListener('click', () => {
                const pool = cleanPool(settings[key]); pool.splice(index, 1); settings[key] = pool;
                const currentKey = isSelf ? 'nicknameSelfCurrent' : 'nicknameForMeCurrent';
                if (!pool.includes(settings[currentKey])) settings[currentKey] = pool.length ? pool[0] : '';
                renderPool(kind); renderCurrent(); updateHeader();
                if (typeof throttledSaveData === 'function') throttledSaveData();
            });
            actions.append(edit, remove); item.append(label, actions); list.appendChild(item);
        });
        if (!list.children.length) {
            const empty = document.createElement('div'); empty.className = 'nickname-pool-empty';
            empty.textContent = '还没有添加昵称'; list.appendChild(empty);
        }
    }
    function addPoolItem(kind) {
        const isSelf = kind === 'self';
        const input = $(isSelf ? 'nickname-self-new' : 'nickname-for-me-new');
        const key = isSelf ? 'nicknameSelfPool' : 'nicknameForMePool';
        const value = input ? input.value.trim() : '';
        if (!value) return;
        settings[key] = cleanPool(settings[key]).concat(value);
        if (input) input.value = '';
        renderPool(kind);
        if (typeof throttledSaveData === 'function') throttledSaveData();
    }
    function renderCurrent() {
        const a = $('nickname-self-current'), b = $('nickname-for-me-current');
        if (a) a.textContent = '当前昵称：' + (settings.nicknameSelfCurrent || '尚未选择');
        if (b) b.textContent = '当前称呼：' + (settings.nicknameForMeCurrent || '尚未选择');
    }
    function openSettings() {
        ensureDefaults();
        renderPool('self');
        renderPool('forMe');
        setInput('nickname-self-min', settings.nicknameSelfIntervalMinHours);
        setInput('nickname-self-max', settings.nicknameSelfIntervalMaxHours);
        setInput('nickname-self-chance', settings.nicknameSelfChance);
        setInput('nickname-for-me-min', settings.nicknameForMeIntervalMinHours);
        setInput('nickname-for-me-max', settings.nicknameForMeIntervalMaxHours);
        setInput('nickname-for-me-chance', settings.nicknameForMeChance);
        renderCurrent();
    }
    function numberValue(id, fallback, min, max) {
        const n = Number($(id).value);
        return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
    }
    function saveSettings() {
        const selfPool = cleanPool(settings.nicknameSelfPool);
        const forMePool = cleanPool(settings.nicknameForMePool);
        settings.nicknameSelfIntervalMinHours = numberValue('nickname-self-min', 24, 1, 8760);
        settings.nicknameSelfIntervalMaxHours = Math.max(settings.nicknameSelfIntervalMinHours, numberValue('nickname-self-max', 72, 1, 8760));
        settings.nicknameSelfChance = numberValue('nickname-self-chance', 50, 0, 100);
        settings.nicknameForMeIntervalMinHours = numberValue('nickname-for-me-min', 24, 1, 8760);
        settings.nicknameForMeIntervalMaxHours = Math.max(settings.nicknameForMeIntervalMinHours, numberValue('nickname-for-me-max', 72, 1, 8760));
        settings.nicknameForMeChance = numberValue('nickname-for-me-chance', 50, 0, 100);
        if (!selfPool.includes(settings.nicknameSelfCurrent)) settings.nicknameSelfCurrent = selfPool.length ? selfPool[Math.floor(Math.random() * selfPool.length)] : '';
        if (!forMePool.includes(settings.nicknameForMeCurrent)) settings.nicknameForMeCurrent = forMePool.length ? forMePool[Math.floor(Math.random() * forMePool.length)] : '';
        if (selfPool.length) schedule('nicknameSelfNextCheck', 'nicknameSelfIntervalMinHours', 'nicknameSelfIntervalMaxHours');
        else settings.nicknameSelfNextCheck = null;
        if (forMePool.length) schedule('nicknameForMeNextCheck', 'nicknameForMeIntervalMinHours', 'nicknameForMeIntervalMaxHours');
        else settings.nicknameForMeNextCheck = null;
        updateHeader(); renderCurrent();
        if (typeof throttledSaveData === 'function') throttledSaveData();
        if (typeof showNotification === 'function') showNotification('昵称设置已保存', 'success');
    }
    window.initNicknameSettings = function () {
        ensureDefaults();
        const save = $('nickname-settings-save');
        if (save) save.addEventListener('click', saveSettings);
        const addSelf = $('nickname-self-add'), addForMe = $('nickname-for-me-add');
        if (addSelf) addSelf.addEventListener('click', () => addPoolItem('self'));
        if (addForMe) addForMe.addEventListener('click', () => addPoolItem('forMe'));
        [['nickname-self-new','self'],['nickname-for-me-new','forMe']].forEach(([id, kind]) => {
            const input = $(id);
            if (input) input.addEventListener('keydown', event => {
                if (event.key === 'Enter') { event.preventDefault(); addPoolItem(kind); }
            });
        });
        updateHeader();
        const namesTab = document.querySelector('.cs-tab[data-panel="cs-panel-names"]');
        if (namesTab) namesTab.addEventListener('click', openSettings);
        openSettings();
    };
    window.initializeNicknameScheduler = function () { startScheduler(true); };
})();