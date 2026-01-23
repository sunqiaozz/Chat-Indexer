(() => {
    // ==========================================
    // 1. 策略适配层 (Site Adapters)
    // ==========================================
    const SiteAdapters = {
        'gemini.google.com': {
            name: 'Gemini',
            selectors: ['div.query-content', 'h2[data-test-id="user-query"]', '.user-query-message-text'],
            getText: (el) => el.innerText.replace(/\n/g, ' ').trim()
        },
        'chatgpt.com': {
            name: 'ChatGPT',
            selectors: ['div[data-message-author-role="user"]', '.group.w-full:has(.text-right)'],
            getText: (el) => el.innerText.replace(/\n/g, ' ').trim()
        },
        'www.doubao.com': {
            name: 'Doubao',
            selectors: ['div[class*="justify-end"] div[data-testid="message_text_content"]', 'div[class*="flex-row-reverse"] div[data-testid="message_text_content"]', '.user-message'],
            getText: (el) => el.innerText.trim()
        },
        'chat.deepseek.com': {
            name: 'DeepSeek',
            selectors: ['div[class*="justify-end"] div.markdown', 'div[class*="flex-row-reverse"] div.markdown', 'div.fbb737a4', '.ds-user-message'],
            getText: (el) => el.innerText.trim()
        },
        'www.qianwen.com': {
            name: 'QianWen',
            selectors: ['div[class*="bubble-"]', 'div[class*="right"] div[class*="bubble"]', 'div[class*="user-msg"]'],
            getText: (el) => el.innerText.replace(/\n+/g, ' ').trim()
        },
        'grok.com': {
            name: 'Grok',
            selectors: ['div[class*="items-end"] div.prose', 'div[class*="items-end"] div[class*="rounded"]:not(div[class*="prose"])'],
            getText: (el) => {
                let text = el.innerText.trim().replace(/\s+/g, ' ');
                const suffixes = ['Edit', 'Save', 'Cancel', 'Regenerate', 'Copy', 'Copied'];
                for (const suffix of suffixes) {
                    if (text.endsWith(suffix)) text = text.substring(0, text.lastIndexOf(suffix)).trim();
                }
                const braceCount = (text.match(/{/g) || []).length + (text.match(/\(/g) || []).length;
                if (text.length > 500 && braceCount > 20) return ''; 
                return text;
            }
        }
    };

    const hostname = window.location.hostname;
    const currentAdapter = SiteAdapters[hostname] || null;

    if (!currentAdapter) {
        console.log('[Chat Indexer] 当前站点未适配。');
        return;
    }

    // ==========================================
    // 2. 全局状态与工具函数
    // ==========================================
    let LIVE_PROMPT_NODES = []; 
    let lastActiveIndex = -1;
    let lastPromptSignature = ''; 
    const THEME_KEY = 'uci-theme-preference';

    // 🕵️‍♂️ 核心修复：容器嗅探算法 (寻找真正的滚动区域)
    function findScrollContainer() {
        // 1. 向上查找拥有滚动条的父容器
        if (LIVE_PROMPT_NODES.length > 0) {
            let parent = LIVE_PROMPT_NODES[0].parentElement;
            while (parent) {
                const style = window.getComputedStyle(parent);
                if ((style.overflowY === 'auto' || style.overflowY === 'scroll') && parent.scrollHeight > parent.clientHeight) {
                    return parent;
                }
                parent = parent.parentElement;
            }
        }
        // 2. 尝试常见 SPA 容器选择器
        const commonSelectors = ['main', '.infinite-scroll-component', '#__next > div', 'div[class*="scroll"]', 'div[class*="Scroll"]'];
        for (const sel of commonSelectors) {
            const el = document.querySelector(sel);
            if (el && el.scrollHeight > el.clientHeight) return el;
        }
        // 3. 兜底
        return window;
    }

    // 🎨 核心算法：检测当前网页亮度 (Context Aware)
    function detectPageBrightness() {
        // A. 优先检测 class (Tailwind/Bootstrap)
        if (document.documentElement.classList.contains('dark') || document.body.classList.contains('dark')) {
            return 'dark';
        }

        // B. 计算背景色亮度
        let bgColor = window.getComputedStyle(document.body).backgroundColor;
        
        // 如果 body 透明，尝试找 html 或主容器
        if (bgColor === 'rgba(0, 0, 0, 0)' || bgColor === 'transparent') {
             bgColor = window.getComputedStyle(document.documentElement).backgroundColor;
             if (bgColor === 'rgba(0, 0, 0, 0)' || bgColor === 'transparent') {
                 const main = document.querySelector('main') || document.querySelector('#__next');
                 if (main) bgColor = window.getComputedStyle(main).backgroundColor;
             }
        }

        // 解析 RGB 计算亮度
        const rgb = bgColor ? bgColor.match(/\d+/g) : null;
        if (rgb && rgb.length >= 3) {
            const r = parseInt(rgb[0]);
            const g = parseInt(rgb[1]);
            const b = parseInt(rgb[2]);
            // 亮度公式 (Rec. 601)
            const brightness = (r * 299 + g * 587 + b * 114) / 1000;
            return brightness < 128 ? 'dark' : 'light';
        }

        // C. 系统偏好兜底
        return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }

    // 🧠 智能图标分析
    function getSmartIcon(text) {
        const iconCode = `<svg class="uci-type-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="16 18 22 12 16 6"></polyline><polyline points="8 6 2 12 8 18"></polyline></svg>`;
        const iconAsk = `<svg class="uci-type-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>`;
        const iconText = `<svg class="uci-type-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>`;

        if (text.includes('```') || text.includes('function') || text.includes('class ') || (text.includes('{') && text.includes('}'))) return { svg: iconCode, type: 'code' };
        if (text.includes('?') || text.includes('？') || /^(what|how|why|who|when)/i.test(text)) return { svg: iconAsk, type: 'ask' };
        return { svg: iconText, type: 'text' };
    }

    // ==========================================
    // 3. 主题逻辑初始化
    // ==========================================
    function initTheme(container, btnIconSun, btnIconMoon) {
        const themeBtn = container.querySelector('#uci-theme-btn');

        const applyTheme = (theme) => {
            container.classList.remove('light-mode', 'dark-mode');
            container.classList.add(theme === 'dark' ? 'dark-mode' : 'light-mode');
            themeBtn.innerHTML = theme === 'dark' ? btnIconSun : btnIconMoon;
        };

        // 1. 优先读取用户手动设置
        const savedTheme = localStorage.getItem(THEME_KEY);
        if (savedTheme) {
            applyTheme(savedTheme);
        } else {
            // 2. 否则智能检测页面亮度
            applyTheme(detectPageBrightness());
        }

        // 3. 实时监听页面变化 (变色龙模式)
        // 当用户没锁定主题时，如果页面 class 变了，插件跟着变
        const themeObserver = new MutationObserver(() => {
            if (!localStorage.getItem(THEME_KEY)) {
                const newSmartTheme = detectPageBrightness();
                const currentIsDark = container.classList.contains('dark-mode');
                // 防抖切换
                if ((newSmartTheme === 'dark' && !currentIsDark) || (newSmartTheme === 'light' && currentIsDark)) {
                    applyTheme(newSmartTheme);
                }
            }
        });
        themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });
        themeObserver.observe(document.body, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });

        // 4. 手动切换
        themeBtn.onclick = (e) => {
            e.stopPropagation();
            const current = container.classList.contains('dark-mode') ? 'dark' : 'light';
            const newTheme = current === 'light' ? 'dark' : 'light';
            applyTheme(newTheme);
            localStorage.setItem(THEME_KEY, newTheme); // 记住选择
        };
    }

    // ==========================================
    // 4. 核心逻辑：DOM 扫描与渲染
    // ==========================================
    function findUserPrompts() {
        const foundItems = [];
        const selectorList = Array.isArray(currentAdapter.selectors) ? currentAdapter.selectors : [currentAdapter.selector];

        selectorList.forEach(sel => {
            if (!sel) return;
            document.querySelectorAll(sel).forEach(el => foundItems.push(el));
        });

        foundItems.sort((a, b) => {
            return (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) ? -1 : 1;
        });

        LIVE_PROMPT_NODES = foundItems;

        return foundItems.map((el, index) => {
            const rawText = currentAdapter.getText(el);
            if (!rawText) return null;

            el.setAttribute('data-uci-index', index);
            let anchorId = el.getAttribute('id');
            if (!anchorId || !anchorId.startsWith('uci-anchor-')) {
                anchorId = `uci-anchor-${Date.now()}-${index}`; 
                el.setAttribute('id', anchorId);
            }
            
            return {
                index: index, 
                id: anchorId,
                text: rawText.length > 20 ? rawText.substring(0, 20) + '...' : rawText,
                fullText: rawText,
                element: el
            };
        }).filter(item => item !== null);
    }

    function createOrUpdateSidebar(prompts) {
        let container = document.getElementById('uci-sidebar');
        
        // Icons
        const iconMenu = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line><line x1="3" y1="6" x2="3.01" y2="6"></line><line x1="3" y1="12" x2="3.01" y2="12"></line><line x1="3" y1="18" x2="3.01" y2="18"></line></svg>`;
        const iconClose = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>`;
        const iconRefresh = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 4v6h-6"></path><path d="M1 20v-6h6"></path><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path></svg>`;
        const iconSun = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>`;
        const iconMoon = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>`;
        const iconUp = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="18 15 12 9 6 15"></polyline></svg>`;
        const iconDown = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>`;

        if (!container) {
            container = document.createElement('div');
            container.id = 'uci-sidebar';
            container.classList.add('collapsed'); 
            
            container.innerHTML = `
                <div id="uci-toggle" title="Toggle Sidebar (Alt+I)">${iconMenu}</div>
                <div id="uci-tooltip"></div>
                <div class="uci-content">
                    <div class="uci-header">
                        <div class="uci-title-row">
                            <span id="uci-title">Index</span>
                            <div class="uci-actions">
                                <button id="uci-theme-btn" title="Toggle Theme">${iconMoon}</button>
                                <button id="uci-refresh-btn" title="Force Refresh">${iconRefresh}</button>
                                <span class="uci-badge">0</span>
                            </div>
                        </div>
                        <input type="text" id="uci-search" placeholder="Search (Alt+S)..." autocomplete="off">
                    </div>
                    <ul class="uci-list"></ul>
                    <div class="uci-footer">
                        <button id="uci-go-top" title="Top">${iconUp} Top</button>
                        <div class="uci-sep"></div>
                        <button id="uci-go-bottom" title="Bottom">Bot ${iconDown}</button>
                    </div>
                </div>
            `;
            
            // 初始化智能主题
            initTheme(container, iconSun, iconMoon);

            // Toggle
            const toggleBtn = container.querySelector('#uci-toggle');
            toggleBtn.onclick = () => {
                container.classList.toggle('collapsed');
                toggleBtn.innerHTML = container.classList.contains('collapsed') ? iconMenu : iconClose;
            };

            // Manual Refresh
            const refreshBtn = container.querySelector('#uci-refresh-btn');
            refreshBtn.onclick = (e) => {
                e.stopPropagation();
                refreshBtn.classList.add('spinning');
                container.classList.add('flash-active');
                setTimeout(() => container.classList.remove('flash-active'), 600);
                lastPromptSignature = ''; 
                main(); 
                setTimeout(() => refreshBtn.classList.remove('spinning'), 500);
            };

            // Search
            const searchInput = container.querySelector('#uci-search');
            searchInput.oninput = (e) => {
                const keyword = e.target.value.toLowerCase();
                const items = container.querySelectorAll('.uci-list li');
                items.forEach(li => {
                    const text = li.getAttribute('data-full-text').toLowerCase();
                    li.style.display = text.includes(keyword) ? 'flex' : 'none';
                });
            };

            // 🔥 Quick Nav (使用嗅探到的容器)
            container.querySelector('#uci-go-top').onclick = () => {
                const scrollContainer = findScrollContainer();
                if (scrollContainer === window) {
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                } else {
                    scrollContainer.scrollTo({ top: 0, behavior: 'smooth' });
                }
            };
            container.querySelector('#uci-go-bottom').onclick = () => {
                const scrollContainer = findScrollContainer();
                if (scrollContainer === window) {
                    window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
                } else {
                    scrollContainer.scrollTo({ top: scrollContainer.scrollHeight, behavior: 'smooth' });
                }
            };

            document.body.appendChild(container);

            document.addEventListener('keydown', (e) => {
                if (e.altKey && e.code === 'KeyI') { 
                    e.preventDefault();
                    toggleBtn.click();
                }
                if (e.altKey && e.code === 'KeyS') { 
                    e.preventDefault();
                    if (container.classList.contains('collapsed')) toggleBtn.click();
                    setTimeout(() => searchInput.focus(), 100);
                }
            });
        }

        // --- Diffing Lock (防止闪烁) ---
        const currentSignature = prompts.length + (prompts.length > 0 ? prompts[prompts.length-1].id : '');
        
        // 更新 Badge
        const badge = container.querySelector('.uci-badge');
        if (badge) {
            badge.innerText = prompts.length;
            if (prompts.length > 50) { badge.style.backgroundColor = 'rgba(239, 68, 68, 0.2)'; badge.style.color = '#ef4444'; }
            else if (prompts.length > 20) { badge.style.backgroundColor = 'rgba(245, 158, 11, 0.2)'; badge.style.color = '#f59e0b'; }
            else { badge.style.backgroundColor = 'rgba(16, 185, 129, 0.2)'; badge.style.color = '#10b981'; }
        }
        
        const titleText = container.querySelector('#uci-title');
        if (titleText) titleText.innerText = currentAdapter.name;

        // 核心：指纹没变则跳过 DOM 渲染
        if (currentSignature === lastPromptSignature) return; 
        lastPromptSignature = currentSignature;

        const ul = container.querySelector('.uci-list');
        const tooltip = document.getElementById('uci-tooltip');
        
        ul.innerHTML = ''; 
        
        const fragment = document.createDocumentFragment();
        prompts.forEach((item, index) => {
            const li = document.createElement('li');
            li.setAttribute('data-index', item.index);
            li.setAttribute('data-full-text', item.fullText);
            
            const iconData = getSmartIcon(item.fullText);
            const indexNum = (index + 1).toString().padStart(2, '0');
            
            li.innerHTML = `
                <span class="uci-num">${indexNum}</span>
                ${iconData.svg}
                <span class="uci-text">${item.text}</span>
            `;
            
            if (iconData.type === 'code') li.classList.add('type-code');
            if (iconData.type === 'ask') li.classList.add('type-ask');
            
            li.onclick = () => {
                const target = document.getElementById(item.id);
                if (target) {
                    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    target.style.transition = 'box-shadow 0.4s ease-out';
                    target.style.boxShadow = '0 0 0 6px rgba(59, 130, 246, 0.4)';
                    setTimeout(() => { target.style.boxShadow = 'none'; }, 800);
                }
            };
            
            li.onmouseenter = () => {
                tooltip.innerText = item.fullText;
                tooltip.classList.add('show');
                const rect = li.getBoundingClientRect();
                const containerRect = container.getBoundingClientRect();
                tooltip.style.top = (rect.top - containerRect.top) + 'px'; 
            };
            li.onmouseleave = () => {
                tooltip.classList.remove('show');
            };

            fragment.appendChild(li);
        });
        ul.appendChild(fragment);
        
        const searchInput = container.querySelector('#uci-search');
        if (searchInput && searchInput.value) searchInput.dispatchEvent(new Event('input'));
    }

    // ==========================================
    // 5. Scroll Spy (滚动监听 - 稳定版)
    // ==========================================
    function handleScroll() {
        if (!LIVE_PROMPT_NODES.length) return;
        
        let newActiveIndex = -1;
        const READ_LINE = 150; 

        for (let i = 0; i < LIVE_PROMPT_NODES.length; i++) {
            const node = LIVE_PROMPT_NODES[i];
            if (!document.body.contains(node)) continue;

            const rect = node.getBoundingClientRect();
            if (rect.top > window.innerHeight) break; 
            if (rect.top < READ_LINE) {
                newActiveIndex = i; 
            }
        }

        if (newActiveIndex === lastActiveIndex) return;
        lastActiveIndex = newActiveIndex;

        const currentActive = document.querySelector('.uci-list li.active');
        if (currentActive) currentActive.classList.remove('active');

        if (newActiveIndex !== -1) {
            const activeLi = document.querySelector(`.uci-list li[data-index="${newActiveIndex}"]`);
            if (activeLi) {
                activeLi.classList.add('active');
                
                const liRect = activeLi.getBoundingClientRect();
                const container = document.querySelector('.uci-list');
                const containerRect = container.getBoundingClientRect();

                if (liRect.top < containerRect.top || liRect.bottom > containerRect.bottom) {
                    activeLi.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
                }
            }
        }
    }

    // ==========================================
    // 6. 启动与监听
    // ==========================================
    let debounceTimer = null;
    
    function main() {
        const prompts = findUserPrompts();
        if (prompts.length > 0 || document.querySelectorAll(currentAdapter.selectors[0]).length === 0) {
            lastActiveIndex = -1; 
            createOrUpdateSidebar(prompts);
            handleScroll();
        }
    }

    setTimeout(main, 2000);

    const observer = new MutationObserver((mutations) => {
        if (mutations.some(m => m.type === 'childList')) {
            clearTimeout(debounceTimer);
            debounceTimer = setTimeout(main, 800);
        }
    });
    observer.observe(document.body, { childList: true, subtree: true });

    let scrollTimeout;
    document.addEventListener('scroll', (e) => {
        // 防止插件自身滚动触发逻辑
        if (e.target && (e.target.id === 'uci-sidebar' || e.target.closest && e.target.closest('#uci-sidebar'))) return;

        if (!scrollTimeout) {
            scrollTimeout = setTimeout(() => {
                handleScroll();
                scrollTimeout = null;
            }, 100); 
        }
    }, true); 

})();