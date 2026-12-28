function applyAvatarShapeToDOM(type, shape) {
            const SHAPES = ['circle','square'];
            const avatarContainer = type === 'my' ? DOMElements.me.avatarContainer : DOMElements.partner.avatarContainer;
            if (!avatarContainer) return;
            SHAPES.forEach(s => avatarContainer.classList.remove('avatar-shape-' + s));
            if (shape && shape !== 'none') avatarContainer.classList.add('avatar-shape-' + shape);
            
            document.querySelectorAll('.message-wrapper').forEach(wrapper => {
                const isUser = wrapper.classList.contains('sent');
                if ((type === 'my' && isUser) || (type === 'partner' && !isUser)) {
                    const avatarDiv = wrapper.querySelector('.message-avatar');
                    if (avatarDiv) {
                        SHAPES.forEach(s => avatarDiv.classList.remove('shape-' + s));
                        if (shape && shape !== 'none') avatarDiv.classList.add('shape-' + shape);
                    }
                }
            });
        }
        function setupAppearancePanelFrameSettings() {
            const setupFor = (type) => {
                const suffix = '-2';
                const preview = document.getElementById(`${type}-frame-preview${suffix}`);
                const uploadBtn = document.getElementById(`${type}-frame-upload-btn${suffix}`);
                const removeBtn = document.getElementById(`${type}-frame-remove-btn${suffix}`);
                const fileInput = document.getElementById(`${type}-frame-file-input${suffix}`);
                const sizeSlider = document.getElementById(`${type}-frame-size${suffix}`);
                const sizeValue = document.getElementById(`${type}-frame-size-value${suffix}`);
                const xSlider = document.getElementById(`${type}-frame-offset-x${suffix}`);
                const xValue = document.getElementById(`${type}-frame-offset-x-value${suffix}`);
                const ySlider = document.getElementById(`${type}-frame-offset-y${suffix}`);
                const yValue = document.getElementById(`${type}-frame-offset-y-value${suffix}`);
                if (!preview || !uploadBtn) return;

                const settingsKey = type === 'my' ? 'myAvatarFrame' : 'partnerAvatarFrame';
                const avatarContainer = type === 'my' ? DOMElements.me.avatarContainer : DOMElements.partner.avatarContainer;
                const avatarElement = type === 'my' ? DOMElements.me.avatar : DOMElements.partner.avatar;

                const updatePreview2 = () => {
                    let avatarContent = avatarElement.innerHTML;
                    const tempDiv = document.createElement('div');
                    tempDiv.innerHTML = avatarContent;
                    const img = tempDiv.querySelector('img');
                    if (img) avatarContent = `<img src="${img.src}" alt="preview">`;
                    const frameSettings = settings[settingsKey];
                    let frameHtml = '';
                    if (frameSettings && frameSettings.src) {
                        const size = frameSettings.size || 100;
                        const ox = frameSettings.offsetX || 0;
                        const oy = frameSettings.offsetY || 0;
                        frameHtml = `<img src="${frameSettings.src}" class="preview-frame" style="width:${size}%;height:${size}%;transform:translate(calc(-50% + ${ox}px),calc(-50% + ${oy}px));">`;
                    }
                    preview.innerHTML = `<div class="preview-bg-layer">${avatarContent}</div>${frameHtml}`;
                };

                const updateControls2 = () => {
                    const frame = settings[settingsKey];
                    if (sizeSlider) { sizeSlider.value = frame?.size || 100; sizeValue.textContent = `${sizeSlider.value}%`; }
                    if (xSlider) { xSlider.value = frame?.offsetX || 0; xValue.textContent = `${xSlider.value}px`; }
                    if (ySlider) { ySlider.value = frame?.offsetY || 0; yValue.textContent = `${ySlider.value}px`; }
                    updatePreview2();
                };

                uploadBtn.addEventListener('click', () => fileInput && fileInput.click());
                if (fileInput) fileInput.addEventListener('change', (e) => {
                    const file = e.target.files[0]; if (!file) return;
                    if (file.size > 1024 * 1024) { showNotification('图片大小不能超过1MB', 'error'); return; }
                    const reader = new FileReader();
                    reader.onload = (ev) => {
                        if (!settings[settingsKey]) settings[settingsKey] = { size: 100, offsetX: 0, offsetY: 0 };
                        settings[settingsKey].src = ev.target.result;
                        applyAvatarFrame(avatarContainer, settings[settingsKey]);
                        updateControls2(); throttledSaveData();
                    };
                    reader.readAsDataURL(file);
                });
                if (removeBtn) removeBtn.addEventListener('click', () => {
                    settings[settingsKey] = null;
                    applyAvatarFrame(avatarContainer, null);
                    updateControls2(); throttledSaveData();
                });
                [sizeSlider, xSlider, ySlider].forEach(s => {
                    if (!s) return;
                    s.addEventListener('input', () => {
                        if (!settings[settingsKey]) return;
                        settings[settingsKey].size = parseInt(sizeSlider.value);
                        settings[settingsKey].offsetX = parseInt(xSlider.value);
                        settings[settingsKey].offsetY = parseInt(ySlider.value);
                        applyAvatarFrame(avatarContainer, settings[settingsKey]);
                        updateControls2(); renderMessages(true);
                    });
                    s.addEventListener('change', throttledSaveData);
                });
                updateControls2();
            };
            setupFor('my');
            setupFor('partner');
        }
        const themeColorMappings = {
            '--primary-bg':        '主背景（聊天底色）',
            '--secondary-bg':      '卡片 / 弹窗背景',
            '--header-bg':         '顶栏背景色',
            '--input-area-bg':     '输入框区域背景',
            '--text-primary':      '主要文字颜色',
            '--text-secondary':    '次要文字 / 说明文字',
            '--border-color':      '边框 / 分割线颜色',
            '--accent-color':      '强调色（全局图标/高亮/链接，影响广泛）',
            '--accent-color-dark': '强调色深色变体（深色模式专用）',
            '--message-sent-bg':   '【我方气泡】背景色',
            '--message-sent-text': '【我方气泡】文字 & 图标色（气泡内所有颜色）',
            '--message-received-bg':   '【对方气泡】背景色',
            '--message-received-text': '【对方气泡】文字色',
            '--toolbar-btn-bg':        '工具栏按钮背景（附件/拍照等）',
            '--toolbar-btn-color':     '工具栏图标颜色',
            '--send-btn-bg':        '发送按钮 背景色',
            '--send-btn-icon-color':'发送按钮 图标色',
            '--favorite-color':    '收藏星标颜色',
            '--timestamp-color':   '时间戳颜色',
        };

        const themeExtraMappings = {
            '--radius': { label: '圆角半径', type: 'range', min: 0, max: 32, unit: 'px', default: '16px' },
            '--message-font-weight': { label: '消息粗细', type: 'select', options: ['300','400','500','600','700'], default: '400' },
            '--message-line-height': { label: '消息行高', type: 'range', min: 1.0, max: 2.5, step: 0.05, unit: '', default: '1.5' },
        };


function initThemeEditor() {
    initTextColorCustomizer();
    const openEditorBtn = document.getElementById('open-theme-editor');
    
    if (openEditorBtn) {
        const newBtn = openEditorBtn.cloneNode(true);
        openEditorBtn.parentNode.replaceChild(newBtn, openEditorBtn);

        newBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            console.log("自定义主题编辑器按钮被点击！");
            
            const appearanceModal = document.getElementById('appearance-modal');
            const editorModal = document.getElementById('theme-editor-modal');

            if (appearanceModal) hideModal(appearanceModal);
            
            populateThemeEditor();
            populateThemeSelector();
            
            if (editorModal) showModal(editorModal);
        });
    }

    const closeBtn = document.getElementById('close-theme-editor');
    if (closeBtn) {
        closeBtn.onclick = () => {
            updateUI();
            hideModal(document.getElementById('theme-editor-modal'));
        };
    }

    const resetThemeBtn = document.getElementById('reset-theme-editor');
    if (resetThemeBtn) {
        resetThemeBtn.onclick = () => {
            if (!confirm('重置将清除当前编辑器中的自定义颜色，恢复当前主题方案的默认色彩。\n\n已保存的自定义主题方案不受影响，确定重置吗？')) return;
            settings.customThemeColors = {};
            const root = document.documentElement;
            const allVars = Object.keys(Object.assign({}, themeColorMappings || {}, themeExtraMappings || {}));
            allVars.forEach(v => root.style.removeProperty(v));
            updateUI();
            populateThemeEditor();
            showNotification('已重置为当前主题默认色彩', 'success');
        };
    }
    
    const applyCloseBtn = document.getElementById('apply-close-theme-editor');
    if (applyCloseBtn) {
        applyCloseBtn.onclick = () => {
            const root = document.documentElement;
            const customColors = {};
            for (const variable of Object.keys(themeColorMappings)) {
                const val = root.style.getPropertyValue(variable);
                if (val) customColors[variable] = val.trim();
            }
            for (const variable of Object.keys(themeExtraMappings)) {
                const val = root.style.getPropertyValue(variable);
                if (val) customColors[variable] = val.trim();
            }
            if (customColors['--accent-color']) {
                const hex = customColors['--accent-color'].replace('#','');
                if (/^[0-9a-fA-F]{6}$/.test(hex)) {
                    customColors['--accent-color-rgb'] =
                        `${parseInt(hex.slice(0,2),16)},${parseInt(hex.slice(2,4),16)},${parseInt(hex.slice(4,6),16)}`;
                }
            }
            settings.customThemeColors = customColors;
            throttledSaveData && throttledSaveData();
            updateUI();
            if (settings.customBubbleCss) {
                try { applyCustomBubbleCss(settings.customBubbleCss); } catch(e) {}
            }
            hideModal(document.getElementById('theme-editor-modal'));
            showNotification('主题已应用 ✓', 'success');
        };
    }
    
    const saveBtn = document.getElementById('save-theme-preset-btn');
    if(saveBtn) saveBtn.onclick = saveCurrentThemeAsPreset;

    const overwriteBtn = document.getElementById('overwrite-theme-preset-btn');
    if(overwriteBtn) overwriteBtn.onclick = function() {
        const selector = document.getElementById('theme-preset-selector');
        const selectedId = selector && selector.value;
        if (!selectedId || !selectedId.startsWith('custom-')) {
            showNotification('请先选择一个自定义方案再覆盖', 'warning');
            return;
        }
        const theme = customThemes.find(t => t.id === selectedId);
        if (!theme) return;
        if (!confirm(`确定要用当前编辑内容覆盖「${theme.name}」吗？`)) return;
        const root = document.documentElement;
        theme.colors = {};
        for (const variable of Object.keys(themeColorMappings)) {
            const val = root.style.getPropertyValue(variable) || getComputedStyle(root).getPropertyValue(variable).trim();
            if (val) theme.colors[variable] = val.trim();
        }
        for (const variable of Object.keys(themeExtraMappings)) {
            const val = root.style.getPropertyValue(variable) || getComputedStyle(root).getPropertyValue(variable).trim();
            if (val) theme.colors[variable] = val.trim();
        }
        saveCustomThemes();
        showNotification(`已覆盖「${theme.name}」`, 'success');
    };
    
    const renameBtn = document.getElementById('rename-theme-preset-btn');
    if(renameBtn) renameBtn.onclick = () => {
        const selector = document.getElementById('theme-preset-selector');
        const selectedId = selector && selector.value;
        if (!selectedId || !selectedId.startsWith('custom-')) {
            showNotification('请先选择一个自定义方案再重命名', 'warning');
            return;
        }
        const theme = customThemes.find(t => t.id === selectedId);
        if (!theme) return;
        const newName = prompt('输入新名称：', theme.name);
        if (!newName || !newName.trim()) return;
        theme.name = newName.trim();
        saveCustomThemes();
        populateThemeSelector();
        showNotification(`已重命名为「${newName}」`, 'success');
    };

    const delBtn = document.getElementById('delete-theme-preset-btn');
    if(delBtn) delBtn.onclick = deleteCurrentPreset;

    const selector = document.getElementById('theme-preset-selector');
    if(selector) {
        selector.onchange = (e) => {
            const selectedValue = e.target.value;
            const owBtn = document.getElementById('overwrite-theme-preset-btn');
            if (owBtn) owBtn.style.display = selectedValue.startsWith('custom-') ? '' : 'none';
            if (selectedValue === "current-editing") return;
            
            if (selectedValue.startsWith('custom-')) {
                const theme = customThemes.find(t => t.id === selectedValue);
                if (theme) {
                    settings.colorTheme = theme.id;
                    applyTheme(theme.colors);
                    populateThemeEditor(theme.colors);
                    throttledSaveData();
                }
            }
        };
    }
}
        
        function resolveColorVar(rawVal, rootStyle) {
            if (!rawVal) return '';
            let val = rawVal.trim();
            if (val.startsWith('var(')) {
                const inner = val.match(/^var\(\s*(--[\w-]+)/);
                if (inner) {
                    const resolved = rootStyle.getPropertyValue(inner[1]).trim();
                    if (resolved && !resolved.startsWith('var(')) val = resolved;
                    else return '';
                }
            }
            if (val.startsWith('rgb')) {
                const m = val.match(/\d+/g);
                if (m && m.length >= 3) {
                    return '#' + m.slice(0, 3).map(n => parseInt(n).toString(16).padStart(2, '0')).join('');
                }
            }
            if (/^#[0-9a-fA-F]{3,8}$/.test(val)) return val;
            return '';
        }

        function populateThemeEditor(currentColors = null) {
            const grid = document.getElementById('theme-editor-grid');
            grid.innerHTML = '';
            const rootStyle = getComputedStyle(document.documentElement);

            const groups = [
                { label: '🖼 背景颜色',  vars: ['--primary-bg','--secondary-bg','--header-bg','--input-area-bg'] },
                { label: '✏️ 文字 & 线条', vars: ['--text-primary','--text-secondary','--timestamp-color','--border-color'] },
                { label: '✨ 强调色（影响全局）', vars: ['--accent-color','--accent-color-dark'] },
                { label: '💬 我方气泡',  vars: ['--message-sent-bg','--message-sent-text'] },
                { label: '💬 对方气泡',  vars: ['--message-received-bg','--message-received-text'] },
                { label: '🔧 工具栏按钮', vars: ['--toolbar-btn-bg','--toolbar-btn-color'] },
                { label: '📤 发送按钮',  vars: ['--send-btn-bg','--send-btn-icon-color'] },
                { label: '⭐ 其他',       vars: ['--favorite-color'] },
            ];

            groups.forEach(group => {
                const heading = document.createElement('div');
                heading.style.cssText = 'grid-column:1/-1;font-size:11px;font-weight:700;color:var(--text-secondary);letter-spacing:1.5px;text-transform:uppercase;padding:8px 0 4px;border-bottom:1px solid var(--border-color);margin-top:6px;';
                heading.textContent = group.label;
                grid.appendChild(heading);

                group.vars.forEach(variable => {
                    const label = themeColorMappings[variable];
                    if (!label) return;

                    const rawVal = currentColors
                        ? (currentColors[variable] || rootStyle.getPropertyValue(variable).trim())
                        : rootStyle.getPropertyValue(variable).trim();
                    const colorValue = resolveColorVar(rawVal, rootStyle) || '#888888';

                    const item = document.createElement('div');
                    item.style.cssText = 'grid-column:1/-1;display:flex;align-items:center;gap:10px;background:var(--primary-bg);padding:8px 10px;border-radius:10px;border:1px solid var(--border-color);';
                    item.innerHTML = `
                        <input type="color" data-variable="${variable}" value="${colorValue}"
                            style="width:38px;height:38px;border-radius:8px;border:2px solid var(--border-color);padding:2px;cursor:pointer;background:none;flex-shrink:0;">
                        <div style="flex:1;min-width:0;">
                            <div style="font-size:13px;font-weight:600;color:var(--text-primary);">${label}</div>
                            <div style="font-size:10px;color:var(--text-secondary);font-family:monospace;margin-top:1px;">${variable}</div>
                        </div>
                        <div class="te-swatch" style="width:22px;height:22px;border-radius:5px;border:1px solid var(--border-color);background:${colorValue};flex-shrink:0;"></div>`;

                    const input = item.querySelector('input[type="color"]');
                    const swatch = item.querySelector('.te-swatch');

                    input.addEventListener('input', (e) => {
                        const v = e.target.dataset.variable;
                        const val = e.target.value;
                        const root = document.documentElement;
                        root.style.setProperty(v, val);
                        swatch.style.background = val;
                        if (!settings.customThemeColors || typeof settings.customThemeColors !== 'object') settings.customThemeColors = {};
                        settings.customThemeColors[v] = val;
                        if (v === '--accent-color') {
                            const h = val.replace('#','');
                            const rgb = `${parseInt(h.slice(0,2),16)},${parseInt(h.slice(2,4),16)},${parseInt(h.slice(4,6),16)}`;
                            root.style.setProperty('--accent-color-rgb', rgb);
                            settings.customThemeColors['--accent-color-rgb'] = rgb;
                        }
                        if (typeof throttledSaveData === 'function') throttledSaveData();
                    });

                    grid.appendChild(item);
                });
            });

            const extraHeading = document.createElement('div');
            extraHeading.style.cssText = 'grid-column:1/-1;font-size:11px;font-weight:700;color:var(--text-secondary);letter-spacing:1.5px;text-transform:uppercase;padding:8px 0 4px;border-bottom:1px solid var(--border-color);margin-top:6px;';
            extraHeading.textContent = '⚙️ 数值 & 字重';
            grid.appendChild(extraHeading);

            for (const [variable, cfg] of Object.entries(themeExtraMappings)) {
                const rawVal = rootStyle.getPropertyValue(variable).trim() || cfg.default;
                const numVal = parseFloat(rawVal);
                const item = document.createElement('div');
                item.style.cssText = 'grid-column:1/-1;display:flex;align-items:center;gap:10px;background:var(--primary-bg);padding:8px 10px;border-radius:10px;border:1px solid var(--border-color);';
                if (cfg.type === 'range') {
                    item.innerHTML = `
                        <label style="font-size:13px;flex:1;">${cfg.label}</label>
                        <input type="range" min="${cfg.min}" max="${cfg.max}" step="${cfg.step||1}" value="${numVal||parseFloat(cfg.default)}"
                            data-variable="${variable}" data-unit="${cfg.unit}"
                            style="flex:2;max-width:140px;accent-color:var(--accent-color);">
                        <span style="width:44px;text-align:right;font-size:12px;color:var(--text-secondary);">${numVal||parseFloat(cfg.default)}${cfg.unit}</span>`;
                    const rangeInput = item.querySelector('input[type="range"]');
                    const valLabel = item.querySelector('span');
                    rangeInput.addEventListener('input', () => {
                        const v = rangeInput.value + cfg.unit;
                        document.documentElement.style.setProperty(variable, v);
                        valLabel.textContent = rangeInput.value + cfg.unit;
                        if (variable === '--radius') { settings.borderRadius = rangeInput.value; throttledSaveData && throttledSaveData(); }
                        if (variable === '--message-line-height') { settings.messageLineHeight = parseFloat(rangeInput.value); throttledSaveData && throttledSaveData(); }
                    });
                } else if (cfg.type === 'select') {
                    const opts = cfg.options.map(o => `<option value="${o}" ${String(numVal||cfg.default)===o?'selected':''}>${o}</option>`).join('');
                    item.innerHTML = `<label style="font-size:13px;flex:1;">${cfg.label}</label><select data-variable="${variable}" style="padding:5px 10px;border-radius:8px;border:1px solid var(--border-color);background:var(--secondary-bg);color:var(--text-primary);font-size:13px;cursor:pointer;">${opts}</select>`;
                    item.querySelector('select').addEventListener('change', (e) => {
                        const newVal = e.target.value;
                        document.documentElement.style.setProperty(variable, newVal);
                        if (variable === '--message-font-weight') { settings.messageFontWeight = newVal; throttledSaveData && throttledSaveData(); }
                        if (variable === '--message-line-height') { settings.messageLineHeight = parseFloat(newVal); throttledSaveData && throttledSaveData(); }
                    });
                }
                grid.appendChild(item);
            }

            const previewHeading = document.createElement('div');
            previewHeading.style.cssText = 'grid-column:1/-1;font-size:11px;font-weight:700;color:var(--text-secondary);letter-spacing:1.5px;text-transform:uppercase;padding:8px 0 4px;border-bottom:1px solid var(--border-color);margin-top:6px;';
            previewHeading.textContent = '👁 实时预览';
            grid.appendChild(previewHeading);

            const previewBox = document.createElement('div');
            previewBox.style.cssText = 'grid-column:1/-1;background:var(--chat-bg,var(--primary-bg));border-radius:14px;padding:14px 12px;border:1px solid var(--border-color);';
            previewBox.innerHTML = `
                <div style="display:flex;align-items:flex-end;gap:8px;margin-bottom:10px;">
                    <div style="width:32px;height:32px;border-radius:50%;background:var(--accent-color);flex-shrink:0;display:flex;align-items:center;justify-content:center;">
                        <i class="fas fa-user" style="font-size:12px;color:#fff;"></i>
                    </div>
                    <div class="message message-received" style="max-width:180px;">你是我朝夕相伴触手可及的虚拟</div>
                </div>
                <div style="display:flex;align-items:flex-end;gap:8px;justify-content:flex-end;">
                    <div class="message message-sent" style="max-width:180px;">你是我未曾拥有无法捕捉的亲昵</div>
                    <div style="width:32px;height:32px;border-radius:50%;background:var(--send-btn-bg,var(--accent-color));flex-shrink:0;display:flex;align-items:center;justify-content:center;">
                        <i class="fas fa-paper-plane" style="font-size:11px;color:var(--send-btn-icon-color,#fff);"></i>
                    </div>
                </div>`;
            grid.appendChild(previewBox);
        }


        function applyTheme(colors, isReset = false) {
            if (isReset) {
                for (const variable of Object.keys(themeColorMappings)) {
                    document.documentElement.style.removeProperty(variable);
                }
                return;
            }
            if (!colors) return;
            for (const [variable, color] of Object.entries(colors)) {
                document.documentElement.style.setProperty(variable, color);
            }
        }
        
        function saveCurrentThemeAsPreset() {
            const presetName = prompt("请输入新主题方案的名称：");
            if (!presetName || !presetName.trim()) return;

            const newTheme = {
                id: `custom-${Date.now()}`,
                name: presetName.trim(),
                colors: {}
            };
            const root = document.documentElement;
            for (const variable of Object.keys(themeColorMappings)) {
                const val = root.style.getPropertyValue(variable) || getComputedStyle(root).getPropertyValue(variable).trim();
                if (val) newTheme.colors[variable] = val.trim();
            }
            for (const variable of Object.keys(themeExtraMappings)) {
                const val = root.style.getPropertyValue(variable) || getComputedStyle(root).getPropertyValue(variable).trim();
                if (val) newTheme.colors[variable] = val.trim();
            }
            customThemes.push(newTheme);
            settings.colorTheme = newTheme.id;
            saveCustomThemes();
            populateThemeSelector();
            showNotification(`主题 "${presetName}" 已保存`, "success");
        }

        function deleteCurrentPreset() {
            const selector = document.getElementById('theme-preset-selector');
            const selectedId = selector.value;
            if (!selectedId.startsWith('custom-')) {
                showNotification('无法删除预设主题', 'warning');
                return;
            }
            if (confirm(`确定要删除主题 "${selector.options[selector.selectedIndex].text}" 吗？`)) {
                customThemes = customThemes.filter(t => t.id !== selectedId);
                settings.colorTheme = 'gold'; 
                saveCustomThemes();
                updateUI();
                populateThemeSelector();
                populateThemeEditor(); 
                showNotification('主题已删除', 'success');
            }
        }

function populateThemeSelector() {
    const selector = document.getElementById('theme-preset-selector');
    selector.innerHTML = '';

    const defaultOption = document.createElement('option');
    defaultOption.value = "current-editing";
    defaultOption.textContent = "当前编辑中...";
    selector.appendChild(defaultOption);

    if (customThemes.length > 0) {
        const customGroup = document.createElement('optgroup');
        customGroup.label = "我的自定义主题";
        customThemes.forEach(theme => {
            const option = document.createElement('option');
            option.value = theme.id;
            option.textContent = theme.name;
            customGroup.appendChild(option);
        });
        selector.appendChild(customGroup);
    }

    if (settings.colorTheme.startsWith('custom-')) {
        selector.value = settings.colorTheme;
    } else {
        selector.value = "current-editing";
    }
    const overwriteBtn = document.getElementById('overwrite-theme-preset-btn');
    if (overwriteBtn) overwriteBtn.style.display = selector.value.startsWith('custom-') ? '' : 'none';
}
        
        function saveCustomThemes() {
             safeSetItem(`${APP_PREFIX}customThemes`, JSON.stringify(customThemes));
        }

        const THEME_COLOR_NAMES = {
            'gold': '金色', 'blue': '蓝色', 'purple': '紫色', 'green': '绿色',
            'pink': '粉色', 'black-white': '黑白', 'pastel': '柔蓝', 
            'sunset': '夕阳', 'forest': '森林', 'ocean': '深蓝'
        };
        const BUBBLE_STYLE_NAMES_SCM = { standard: '标准', rounded: '圆角', 'rounded-large': '大圆角', square: '方形' };

        async function captureCurrentSchemeAsync() {
            const root = document.documentElement;
            let chatBg = '';
            try {
                chatBg = await localforage.getItem(getStorageKey('chatBackground')) || '';
            } catch(e) {
                chatBg = safeGetItem(getStorageKey('chatBackground')) || '';
            }
            return {
                colorTheme: settings.colorTheme,
                isDarkMode: settings.isDarkMode,
                bubbleStyle: settings.bubbleStyle,
                fontSize: settings.fontSize,
                messageFontFamily: settings.messageFontFamily,
                messageFontWeight: settings.messageFontWeight,
                messageLineHeight: settings.messageLineHeight,
                customFontUrl: settings.customFontUrl || '',
                customBubbleCss: settings.customBubbleCss || '',
                inChatAvatarEnabled: settings.inChatAvatarEnabled,
                inChatAvatarSize: settings.inChatAvatarSize,
                chatBackground: chatBg,
                customColors: (() => {
                    const colors = {};
                    const mapped = Object.keys(themeColorMappings || {});
                    mapped.forEach(v => {
                        const val = root.style.getPropertyValue(v);
                        if (val) colors[v] = val.trim();
                    });
                    return colors;
                })()
            };
        }

        function captureCurrentScheme() {
            const root = document.documentElement;
            const chatBg = safeGetItem(getStorageKey('chatBackground')) || '';
            
            return {
                colorTheme: settings.colorTheme,
                isDarkMode: settings.isDarkMode,
                bubbleStyle: settings.bubbleStyle,
                fontSize: settings.fontSize,
                messageFontFamily: settings.messageFontFamily,
                messageFontWeight: settings.messageFontWeight,
                messageLineHeight: settings.messageLineHeight,
                customFontUrl: settings.customFontUrl || '',
                customBubbleCss: settings.customBubbleCss || '',
                inChatAvatarEnabled: settings.inChatAvatarEnabled,
                inChatAvatarSize: settings.inChatAvatarSize,
                chatBackground: chatBg,
                customColors: (() => {
                    const colors = {};
                    const mapped = Object.keys(themeColorMappings || {});
                    mapped.forEach(v => {
                        const val = root.style.getPropertyValue(v);
                        if (val) colors[v] = val.trim();
                    });
                    return colors;
                })()
            };
        }

        function applyScheme(scheme) {
            settings.colorTheme = scheme.colorTheme;
            settings.isDarkMode = scheme.isDarkMode;
            settings.bubbleStyle = scheme.bubbleStyle;
            settings.fontSize = scheme.fontSize;
            settings.messageFontFamily = scheme.messageFontFamily;
            settings.messageFontWeight = scheme.messageFontWeight;
            settings.messageLineHeight = scheme.messageLineHeight;
            settings.customFontUrl = scheme.customFontUrl || '';
            settings.customBubbleCss = scheme.customBubbleCss || '';
            settings.inChatAvatarEnabled = scheme.inChatAvatarEnabled;
            settings.inChatAvatarSize = scheme.inChatAvatarSize;

            settings.customThemeColors = (scheme.customColors && Object.keys(scheme.customColors).length > 0)
                ? Object.assign({}, scheme.customColors)
                : {};
            
            const root = document.documentElement;
            if (scheme.customColors && Object.keys(scheme.customColors).length > 0) {
                Object.entries(scheme.customColors).forEach(([v, c]) => {
                    root.style.setProperty(v, c);
                });
            } else {
                if (themeColorMappings) {
                    Object.keys(themeColorMappings).forEach(v => root.style.removeProperty(v));
                }
            }
            
            if (scheme.customFontUrl) {
                try { applyCustomFont(scheme.customFontUrl); } catch(e) {}
            } else {
                document.documentElement.style.setProperty('--message-font-family', scheme.messageFontFamily || "'Noto Serif SC', serif");
                document.documentElement.style.setProperty('--font-family', scheme.messageFontFamily || "'Noto Serif SC', serif");
            }
            
            if (scheme.customBubbleCss) {
                try { applyCustomBubbleCss(scheme.customBubbleCss); } catch(e) {}
            }
            
            if (scheme.chatBackground) {
                applyBackground(scheme.chatBackground);
                safeSetItem(getStorageKey('chatBackground'), scheme.chatBackground);
            }

            updateUI();
            throttledSaveData();
            renderThemeSchemesList();
        }

        function getSchemePreviewColors(scheme) {
            const colorMap = {
                gold: ['#c5a47e', '#f5f5f5', '#333333'],
                blue: ['#7FA6CD', '#e8f0f8', '#333333'],
                purple: ['#BB9EC7', '#f3eef7', '#333333'],
                green: ['#7BC8A4', '#edf8f3', '#333333'],
                pink: ['#F4A6B3', '#fef0f3', '#333333'],
                'black-white': ['#333333', '#f9f9f9', '#666666'],
                pastel: ['#A8D8EA', '#edf7fc', '#333333'],
                sunset: ['#FF9A8B', '#fff0ee', '#333333'],
                forest: ['#7BA05B', '#eef5e8', '#333333'],
                ocean: ['#4A90E2', '#e8f1fc', '#333333'],
            };
            const theme = scheme.colorTheme;
            if (theme && theme.startsWith('custom-')) {
                const c = scheme.customColors && scheme.customColors['--accent-color'];
                return [c || '#aaa', scheme.isDarkMode ? '#222' : '#f5f5f5', '#888'];
            }
            return colorMap[theme] || ['#aaa', '#f5f5f5', '#888'];
        }

        function renderThemeSchemesList() {
            const list = document.getElementById('theme-schemes-list');
            const empty = document.getElementById('theme-schemes-empty');
            if (!list) return;
            
            list.querySelectorAll('.theme-scheme-item').forEach(el => el.remove());
            
            if (themeSchemes.length === 0) {
                if (empty) empty.style.display = 'flex';
                return;
            }
            if (empty) empty.style.display = 'none';
            
            themeSchemes.forEach(scheme => {
                const dots = getSchemePreviewColors(scheme);
                const bubbleName = BUBBLE_STYLE_NAMES_SCM[scheme.bubbleStyle] || '标准';
                const darkLabel = scheme.isDarkMode ? '夜' : '昼';
                const themeName = THEME_COLOR_NAMES[scheme.colorTheme] || scheme.colorTheme;
                const meta = `${darkLabel} · ${themeName} · ${bubbleName} · ${scheme.fontSize}px`;
                
                const item = document.createElement('div');
                item.className = 'theme-scheme-item';
                item.dataset.schemeId = scheme.id;
                item.innerHTML = `
                    <div class="scheme-preview-dots">
                        ${dots.map(c => `<div class="scheme-dot" style="background:${c};"></div>`).join('')}
                    </div>
                    <div class="scheme-info">
                        <div class="scheme-name">${scheme.name}</div>
                        <div class="scheme-meta">${meta}</div>
                    </div>
                    <div class="scheme-actions">
                        <button class="scheme-action-btn" title="应用方案" onclick="applyThemeScheme('${scheme.id}')">
                            <i class="fas fa-check"></i>
                        </button>
                        <button class="scheme-action-btn" title="在编辑器中编辑" onclick="editThemeScheme('${scheme.id}', event)" style="color:var(--accent-color);">
                            <i class="fas fa-edit"></i>
                        </button>
                        <button class="scheme-action-btn delete" title="删除方案" onclick="deleteThemeScheme('${scheme.id}', event)">
                            <i class="fas fa-times"></i>
                        </button>
                    </div>
                `;
                list.appendChild(item);
            });
        }

        window.applyThemeScheme = function(id) {
            const scheme = themeSchemes.find(s => s.id === id);
            if (!scheme) return;
            applyScheme(scheme);
            showNotification(`✨ 已应用方案「${scheme.name}」`, 'success');
        };

        window.deleteThemeScheme = function(id, event) {
            if (event) event.stopPropagation();
            const scheme = themeSchemes.find(s => s.id === id);
            if (!scheme) return;
            if (confirm(`确定要删除方案「${scheme.name}」吗？`)) {
                themeSchemes = themeSchemes.filter(s => s.id !== id);
                localforage.setItem(`${APP_PREFIX}themeSchemes`, themeSchemes);
                renderThemeSchemesList();
                showNotification('方案已删除', 'success');
            }
        };

        window.editThemeScheme = function(id, event) {
            if (event) event.stopPropagation();
            const scheme = themeSchemes.find(s => s.id === id);
            if (!scheme) return;
            applyScheme(scheme);
            const appearanceModal = document.getElementById('appearance-modal');
            const editorModal = document.getElementById('theme-editor-modal');
            if (appearanceModal) hideModal(appearanceModal);
            populateThemeEditor(scheme.customColors && Object.keys(scheme.customColors).length > 0 ? scheme.customColors : null);
            populateThemeSelector();
            if (editorModal) showModal(editorModal);
            const selector = document.getElementById('theme-preset-selector');
            if (selector && scheme.id.startsWith('custom-')) selector.value = scheme.id;
            showNotification(`正在编辑方案「${scheme.name}」，修改后点击💾保存`, 'info');
        };

        function initThemeSchemes() {
            const saveBtn = document.getElementById('save-theme-scheme-btn');
            if (saveBtn) {
                saveBtn.onclick = async () => {
                    const name = prompt('请为当前主题方案命名：', `方案 ${themeSchemes.length + 1}`);
                    if (!name || !name.trim()) return;
                    const scheme = await captureCurrentSchemeAsync();
                    scheme.id = `scheme-${Date.now()}`;
                    scheme.name = name.trim();
                    scheme.savedAt = Date.now();
                    themeSchemes.push(scheme);
                    localforage.setItem(`${APP_PREFIX}themeSchemes`, themeSchemes);
                    renderThemeSchemesList();
                    showNotification(`✨ 方案「${name}」已保存（含背景图）！`, 'success');
                };
            }
            renderThemeSchemesList();
        }



/* 独立文字颜色自定义：每个文字类型拥有独立变量，并按浅色/深色主题分别保存。 */
const TEXT_COLOR_ITEMS = [
 {id:'my-message',name:'我发送的普通消息文字',sample:'今天过得怎么样？',selector:'.message.message-sent:not(.message-red-envelope):not(.message-gift):not(.message-gift-notice):not(.message-choice-card):not(.message-image-bubble-none)',descendants:false},
 {id:'partner-message',name:'对方发送的普通消息文字',sample:'今天还不错，你呢？',selector:'.message.message-received:not(.message-red-envelope):not(.message-gift):not(.message-gift-notice):not(.message-choice-card):not(.message-image-bubble-none)',descendants:false},
 {id:'my-quote',name:'我发送的引用回复文字',sample:'回复：你刚刚说什么？',selector:'.message-sent .reply-quote, .message-sent .quoted-message, .message-sent .reply-preview'},
 {id:'partner-quote',name:'对方发送的引用回复文字',sample:'回复：我马上就到',selector:'.message-received .reply-quote, .message-received .quoted-message, .message-received .reply-preview'},
 {id:'my-word-card',name:'我发送的拼字卡文字',sample:'今　天　开　心',selector:'.message-sent .word-card-bubble-text'},
 {id:'partner-word-card',name:'对方发送的拼字卡文字',sample:'记得按时吃饭',selector:'.message-received .word-card-bubble-text'},
 {id:'my-special',name:'我发送的特殊消息文字',sample:'你撤回了一条消息',selector:'.message-sent .message-recalled-placeholder, .message-sent .special-message, .message-sent .system-message'},
 {id:'partner-special',name:'对方发送的特殊消息文字',sample:'撤回了一条消息',selector:'.message-received .message-recalled-placeholder, .message-received .special-message, .message-received .system-message'},
 {id:'edited',name:'消息「已编辑」标记',sample:'已编辑',selector:'.edited-label, .message-edited-label'},
 {id:'links',name:'聊天消息中的链接文字',sample:'https://example.com',selector:'.message a'},
 {id:'message-time',name:'聊天消息时间',sample:'19:33:36',selector:'.message-meta .timestamp, .message-meta time'},
 {id:'read',name:'已读状态文字',sample:'已读',selector:'.message-meta .read-receipt.read'},
 {id:'unread',name:'未读状态文字',sample:'未读',selector:'.message-meta .read-receipt:not(.read)'},
 {id:'sending',name:'消息发送中状态',sample:'发送中',selector:'.message-sending, .sending-status, .message-meta .sending'},
 {id:'send-failed',name:'消息发送失败状态',sample:'发送失败',selector:'.message-failed, .send-failed, .message-meta .failed'},
 {id:'date-divider',name:'聊天日期分隔文字',sample:'今天',selector:'.date-divider, .chat-date-divider, .message-date-divider'},
 {id:'my-name',name:'我的昵称',sample:'我的昵称',selector:'.my-name, #my-name, #my-chosen-nickname, .me-name'},
 {id:'partner-name',name:'对方昵称',sample:'对方昵称',selector:'.partner-name, #partner-name, #partner-chosen-nickname'},
 {id:'chat-title',name:'聊天对象名称',sample:'聊天对象',selector:'.chat-title, #chat-title'},
 {id:'my-note',name:'我的备注名称',sample:'我的备注',selector:'.my-remark, .me-remark'},
 {id:'partner-note',name:'对方备注名称',sample:'对方备注',selector:'.partner-remark, .contact-remark'},
 {id:'partner-status-text',name:'对方状态文字',sample:'在线',selector:'#partner-status span'},
 {id:'my-status-text',name:'我的状态文字',selector:'#my-status-text',sample:'在线'},
 {id:'group-sender-name',name:'群聊发送者名称',sample:'群友A',selector:'.group-sender-name'},
 {id:'typing',name:'正在输入提示文字',sample:'对方正在输入…',selector:'#typing-indicator-label.is-typing'},
 {id:'choosing',name:'正在挑选字卡提示文字',sample:'对方正在挑选字卡…',selector:'#typing-indicator-label.is-choosing'},
 {id:'system',name:'系统通知文字',sample:'你们已经成为好友',selector:'.system-notice, .system-message:not(.message)'},
 {id:'poke',name:'拍一拍提示文字',sample:'你拍了拍对方',selector:'.message.system-message, .poke-notice, .poke-message'},
 {id:'red-envelope',name:'红包相关文字',sample:'祝你好运，天天开心',selector:'.message-red-envelope .red-envelope-card, .message-red-envelope .red-envelope-result-title, .message-red-envelope .red-envelope-result-greeting, .message-red-envelope .red-envelope-result-amount'},
 {id:'gift',name:'礼物相关文字',sample:'送给你一份小礼物',selector:'.message-gift .gift-chat-sender, .message-gift .gift-chat-card-copy, .message-gift .gift-chat-card-greeting, .message-gift-notice .gift-chat-sender, .message-gift-notice .gift-chat-card-copy'},
 {id:'choice',name:'抉择结果文字',sample:'我选择了第一个选项',selector:'.message-choice-card .choice-result-question, .message-choice-card .choice-result-option, .message-choice-card .choice-result-option em'},
 {id:'fortune',name:'运势结果文字',sample:'今日运势：大吉',selector:'.fortune-result-area, .fortune-result-area * , .fortune-desc, .fortune-tip'},
 {id:'anniversary',name:'重要日提醒文字',sample:'距离重要日还有3天',selector:'#anniversary-animation-title, #anniversary-animation-days, #anniversary-animation-message, #anniversary-modal-days, #anniversary-date-show'},
 {id:'mood',name:'心情手帐文字',sample:'今天心情不错',selector:'.mood-note-input, .mood-label, .mood-text-span, .mood-kaomoji-span, .dg-mood-name, .dg-mood-sub, .mood-detail-card, .mood-stat-title, .mood-circle-label, .mood-circle-text, .dominant-mood-tag'},
 {id:'menu',name:'消息操作菜单文字',sample:'编辑消息　撤回消息',selector:'.message-more-menu, .message-more-item'},
 {id:'modal-title',name:'弹窗标题文字',sample:'聊天设置',selector:'.modal-title'},
 {id:'modal-body',name:'弹窗正文文字',sample:'是否确认保存当前设置？',selector:'.modal-content, .modal-body'},
 {id:'modal-button',name:'弹窗按钮文字',sample:'确认　取消',selector:'.modal-btn'},
 {id:'setting-label',name:'设置项目名称',sample:'消息通知',selector:'.settings-section-title, .setting-pill-label, .settings-card > span'},
 {id:'setting-desc',name:'设置项目说明文字',sample:'开启后将收到消息提醒',selector:'.setting-description, .settings-desc, .setting-hint'},
 {id:'input-placeholder',name:'输入框提示文字',sample:'请输入消息',selector:'#message-input::placeholder, textarea::placeholder, input::placeholder'},
 {id:'search-placeholder',name:'搜索框提示文字',sample:'搜索聊天记录',selector:'#text-color-search::placeholder, .search-input::placeholder'},
 {id:'slider-value',name:'滑块数值文字',sample:'80%',selector:'.range-value, .slider-value'},
 {id:'tag',name:'状态标签文字',sample:'已开启　已关闭',selector:'.status-tag, .setting-tag'},
 {id:'toast',name:'操作通知提示文字',sample:'保存成功',selector:'.notification span, .notification-toast, .toast'},
 {id:'error',name:'错误提示文字',sample:'操作失败，请重试',selector:'.error-message, .validation-error'},
 {id:'empty',name:'空白页面提示文字',sample:'这里暂时还没有内容',selector:'.empty-state p, .empty-placeholder'},
 {id:'loading',name:'加载中提示文字',sample:'正在加载…',selector:'.loading-text, .loading-indicator'},
 {id:'file',name:'文件上传与下载提示文字',sample:'文件上传成功',selector:'.file-message, .upload-status, .download-status'},
 {id:'welcome',name:'开屏与欢迎页面文字',sample:'欢迎回来',selector:'.welcome-title, .welcome-subtitle, #private-splash-enter'}
];
function getTextColorMode() { return settings && settings.isDarkMode ? 'dark' : 'light'; }
function textColorToHex(color) {
 const value=String(color||'').trim();
 if(/^#[0-9a-f]{6}$/i.test(value)) return value;
 const match=value.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
 if(match) return '#'+match.slice(1,4).map(v=>Math.max(0,Math.min(255,Number(v))).toString(16).padStart(2,'0')).join('');
 return '#000000';
}
function getOriginalTextColor(item) {
 for(const selector of String(item.selector||'').split(',')) {
  const s=selector.trim();
  if(!s || s.includes('::')) continue;
  try {
   const target=document.querySelector(s);
   if(target) {
    const color=getComputedStyle(target).color;
    if(color) return textColorToHex(color);
   }
  } catch(e) {}
 }
 const rootColor=getComputedStyle(document.documentElement).getPropertyValue('--text-primary').trim();
 if(rootColor) {
  const probe=document.createElement('span');
  probe.style.color=rootColor;
  probe.style.position='absolute';
  probe.style.visibility='hidden';
  document.body.appendChild(probe);
  const color=getComputedStyle(probe).color;
  probe.remove();
  if(color) return textColorToHex(color);
 }
 return settings && settings.isDarkMode ? '#f2f2f2' : '#333333';
}
function applyTextColorOverrides() {
 const root=document.documentElement, mode=getTextColorMode();
 const values=(settings.textColorOverrides && settings.textColorOverrides[mode]) || {};
 let style=document.getElementById('user-text-color-overrides');
 if(!style){style=document.createElement('style');style.id='user-text-color-overrides';document.head.appendChild(style);}
 style.textContent=TEXT_COLOR_ITEMS.map(item=>values[item.id] ? item.selector.split(',').map(sel=>{const s=sel.trim();return s+'{color:'+values[item.id]+' !important;}'+(s.includes('::')||item.descendants===false?'':s+' *{color:'+values[item.id]+' !important;}');}).join('\n') : '').join('\n');
}
function renderTextColorControls(filter='') {
 const host=document.getElementById('text-color-controls'); if(!host)return;
 const mode=getTextColorMode(), values=(settings.textColorOverrides && settings.textColorOverrides[mode]) || {};
 const q=String(filter).trim().toLowerCase();
 const items=TEXT_COLOR_ITEMS.filter(item=>(item.name+' '+item.sample).toLowerCase().includes(q));
 host.innerHTML=items.map(item=>{
  const originalColor=getOriginalTextColor(item);
  const color=values[item.id] || '';
  const shownColor=color || originalColor;
  return '<div class="text-color-item" data-text-color-id="'+item.id+'" style="border:1px solid var(--border-color);border-radius:12px;padding:11px;background:var(--secondary-bg,var(--primary-bg));">'
   +'<div style="font-size:12px;font-weight:650;color:var(--text-primary);margin-bottom:8px;">正在调整：'+item.name+'</div>'
   +'<div style="padding:12px;border-radius:9px;background:var(--primary-bg);border:1px solid var(--border-color);margin-bottom:9px;">'
   +'<div style="font-size:15px;font-weight:600;color:'+shownColor+';">'+item.sample+'</div>'
   +'<div style="font-size:10px;color:var(--text-secondary);margin-top:4px;">文字效果预览 · '+item.name+'</div></div>'
   +'<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">'
   +'<label style="font-size:11px;color:var(--text-secondary);">选择此项文字颜色</label>'
   +'<input type="color" aria-label="'+item.name+'颜色" data-text-color-picker="'+item.id+'" value="'+shownColor+'" style="width:46px;height:34px;border:1px solid var(--border-color);border-radius:8px;background:transparent;padding:2px;">'
   +'</div><div style="display:flex;justify-content:flex-end;margin-top:7px;"><button type="button" data-text-color-reset="'+item.id+'" style="border:0;background:none;color:var(--text-secondary);font-size:11px;padding:4px 0;">恢复此项默认颜色</button></div></div>';
 }).join('') || '<div style="padding:18px;text-align:center;color:var(--text-secondary);font-size:12px;">没有找到匹配的文字项目</div>';
 host.querySelectorAll('[data-text-color-picker]').forEach(input=>input.addEventListener('input',()=>{
  const id=input.dataset.textColorPicker;
  if(!settings.textColorOverrides)settings.textColorOverrides={light:{},dark:{}};
  const m=getTextColorMode(); if(!settings.textColorOverrides[m])settings.textColorOverrides[m]={};
  settings.textColorOverrides[m][id]=input.value;
  applyTextColorOverrides();
  const card=input.closest('.text-color-item'); const sample=card&&card.querySelector('div[style*="font-size:15px"]'); if(sample)sample.style.color=input.value;
  const label=card&&card.querySelector('.text-color-preview-hex'); if(label)label.textContent=input.value;
  throttledSaveData();
 }));
 host.querySelectorAll('[data-text-color-reset]').forEach(btn=>btn.addEventListener('click',()=>{
  const m=getTextColorMode(); if(settings.textColorOverrides&&settings.textColorOverrides[m])delete settings.textColorOverrides[m][btn.dataset.textColorReset];
  applyTextColorOverrides(); renderTextColorControls(document.getElementById('text-color-search')?.value||''); throttledSaveData();
 }));
}
window.showTextColorPanel=function(){
 const nav=document.getElementById('appearance-nav-grid'), panel=document.getElementById('appearance-panel-container');
 if(nav)nav.style.display='none'; if(panel)panel.style.display='block';
 document.querySelectorAll('#appearance-panel-container .appearance-sub-panel').forEach(el=>el.style.display='none');
 const target=document.getElementById('appearance-panel-text-colors'); if(target)target.style.display='block';
 const title=document.getElementById('appearance-panel-title'); if(title)title.textContent='文字颜色（逐项自定义）';
 const back=document.querySelector('#appearance-panel-container > div:first-child'); if(back)back.style.display='flex';
 const mode=document.getElementById('text-color-mode-label'); if(mode)mode.textContent='当前编辑：'+(getTextColorMode()==='dark'?'深色主题':'浅色主题')+' · 两种主题分别保存';
 renderTextColorControls(document.getElementById('text-color-search')?.value||'');
};
window.setTextColorPreset=function(color){
 if(!settings.textColorOverrides)settings.textColorOverrides={light:{},dark:{}};
 const m=getTextColorMode(); if(!settings.textColorOverrides[m])settings.textColorOverrides[m]={};
 TEXT_COLOR_ITEMS.forEach(item=>settings.textColorOverrides[m][item.id]=color);
 applyTextColorOverrides(); renderTextColorControls(document.getElementById('text-color-search')?.value||''); throttledSaveData();
};
window.resetAllTextColors=function(){
 if(!confirm('确定恢复当前主题下所有文字颜色的默认值吗？'))return;
 const m=getTextColorMode(); if(settings.textColorOverrides)settings.textColorOverrides[m]={};
 applyTextColorOverrides(); renderTextColorControls(document.getElementById('text-color-search')?.value||''); throttledSaveData();
};
window.applyTextColorOverrides = applyTextColorOverrides;
function initTextColorCustomizer(){
 if(!settings.textColorOverrides)settings.textColorOverrides={light:{},dark:{}};
 applyTextColorOverrides();
 const search=document.getElementById('text-color-search');
 if(search)search.addEventListener('input',()=>renderTextColorControls(search.value));
}
