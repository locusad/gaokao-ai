(() => {
    'use strict';

    const $ = (id) => document.getElementById(id);
    const TEXT_LIMIT_FALLBACK = 4000;

    const state = {
        ready: false,
        catalog: null,
        subjects: [],
        modulesById: new Map(),
        lastModuleBySubject: new Map(),
        activeSubjectId: null,
        activeModuleId: null,
        maxLength: TEXT_LIMIT_FALLBACK,
        teacherMode: false,
        teacherToken: null,
        conversationId: null,
        messages: [],
        isSending: false,
        isLoggingIn: false,
        isComposing: false,
        sidebarOpen: false,
        modalReturnFocus: null,
        modalHideTimer: null,
        modelAvailable: null,
        moduleMenuOpen: false,
        moduleMenuSubjectId: null
    };

    const els = {
        subjectGrid: $('subjectGrid'),
        moduleList: $('moduleList'),
        moduleCount: $('moduleCount'),
        teacherCard: $('teacherCard'),
        teacherSwitch: $('teacherSwitch'),
        teacherStateText: $('teacherStateText'),
        teacherFootnote: $('teacherFootnote'),
        sidebar: $('sidebar'),
        sidebarBackdrop: $('sidebarBackdrop'),
        menuButton: $('menuButton'),
        crumbSubject: $('crumbSubject'),
        crumbModule: $('crumbModule'),
        modelDot: $('modelDot'),
        modelStatus: $('modelStatus'),
        modePill: $('modePill'),
        modePillText: $('modePillText'),
        newChatButton: $('newChatButton'),
        chatScroll: $('chatScroll'),
        emptyState: $('emptyState'),
        heroSealChar: $('heroSealChar'),
        emptyEyebrow: $('emptyEyebrow'),
        emptyTitle: $('emptyTitle'),
        emptyDesc: $('emptyDesc'),
        suggestionGrid: $('suggestionGrid'),
        scopeNote: $('scopeNote'),
        scopeNoteText: $('scopeNoteText'),
        messageList: $('messageList'),
        chatForm: $('chatForm'),
        messageInput: $('messageInput'),
        composerModule: $('composerModule'),
        composerModuleText: $('composerModuleText'),
        composerModuleMenu: $('composerModuleMenu'),
        composerModuleSubjects: $('composerModuleSubjects'),
        composerModuleOptions: $('composerModuleOptions'),
        composerModuleClose: $('composerModuleClose'),
        charCount: $('charCount'),
        sendButton: $('sendButton'),
        toastRegion: $('toastRegion'),
        teacherModal: $('teacherModal'),
        modalClose: $('modalClose'),
        modalCancel: $('modalCancel'),
        teacherLoginForm: $('teacherLoginForm'),
        teacherPassword: $('teacherPassword'),
        togglePassword: $('togglePassword'),
        teacherError: $('teacherError'),
        teacherSubmit: $('teacherSubmit')
    };

    const TEACHER_SUGGESTIONS = [
        '用三个生活化的例子解释什么是通货膨胀。',
        '帮我写一首关于秋天的小诗。',
        '用 Python 写一个二分查找的示例程序。'
    ];

    // ================================ 初始化与数据加载 ================================

    async function init() {
        bindEvents();
        updateSendState();
        try {
            const response = await fetch('/api/catalog', { cache: 'no-store' });
            const catalog = await readJson(response);
            if (!response.ok) {
                throw new Error(catalog && catalog.message ? catalog.message : `HTTP ${response.status}`);
            }
            applyCatalog(catalog);
            checkHealth();
        } catch (error) {
            showFatalState();
        }
    }

    function bindEvents() {
        els.teacherSwitch.addEventListener('click', onTeacherSwitchClick);
        els.chatForm.addEventListener('submit', onSubmit);
        els.messageInput.addEventListener('input', onInput);
        els.messageInput.addEventListener('keydown', onInputKeydown);
        els.messageInput.addEventListener('compositionstart', () => {
            state.isComposing = true;
        });
        els.messageInput.addEventListener('compositionend', () => {
            state.isComposing = false;
            onInput();
        });
        els.newChatButton.addEventListener('click', startNewChat);
        els.menuButton.addEventListener('click', () => setSidebarOpen(!state.sidebarOpen));
        els.sidebarBackdrop.addEventListener('click', () => setSidebarOpen(false));
        els.teacherModal.addEventListener('click', (event) => {
            if (event.target === els.teacherModal) {
                closeTeacherModal();
            }
        });
        els.modalClose.addEventListener('click', () => closeTeacherModal());
        els.modalCancel.addEventListener('click', () => closeTeacherModal());
        els.teacherLoginForm.addEventListener('submit', onTeacherLoginSubmit);
        els.togglePassword.addEventListener('click', togglePasswordVisibility);
        els.composerModule.addEventListener('click', onComposerModuleClick);
        els.composerModuleClose.addEventListener('click', () => closeModuleMenu(true));
        els.composerModuleMenu.addEventListener('keydown', onModuleMenuKeydown);
        els.composerModuleMenu.addEventListener('focusout', onModuleMenuFocusOut);
        document.addEventListener('click', onDocumentClick);
        els.teacherPassword.addEventListener('input', () => {
            if (els.teacherError.textContent) {
                clearLoginError();
            }
        });
        document.addEventListener('keydown', onGlobalKeydown);
    }

    function applyCatalog(catalog) {
        if (!catalog || !Array.isArray(catalog.subjects) || catalog.subjects.length === 0) {
            throw new Error('学科目录为空');
        }
        const modules = new Map();
        for (const subject of catalog.subjects) {
            if (!subject || !Array.isArray(subject.modules)) {
                continue;
            }
            for (const module of subject.modules) {
                modules.set(module.id, {
                    ...module,
                    subjectId: module.subjectId || subject.id,
                    subjectName: module.subjectName || subject.name
                });
            }
        }
        if (modules.size === 0) {
            throw new Error('没有可用的学习模块');
        }

        state.catalog = catalog;
        state.subjects = catalog.subjects;
        state.modulesById = modules;
        state.lastModuleBySubject = new Map();
        state.maxLength = Number.isFinite(catalog.maxMessageLength) && catalog.maxMessageLength > 0
            ? catalog.maxMessageLength : TEXT_LIMIT_FALLBACK;
        els.messageInput.maxLength = state.maxLength;

        let initial = modules.get(safeStorageGet('gaokao.module')) || modules.get('math-homework');
        if (!initial) {
            initial = modules.values().next().value;
        }
        state.activeModuleId = initial.id;
        state.activeSubjectId = initial.subjectId;
        state.lastModuleBySubject.set(initial.subjectId, initial.id);
        state.ready = true;

        renderSubjectNavigation();
        renderModuleNavigation();
        updateComposerForMode();
        renderEmptyState();
        renderMessages();
        updateCharCount();
        updateSendState();
    }

    // ================================ 侧边栏与学科模块 ================================

    function moduleById(moduleId) {
        return state.modulesById.get(moduleId) || null;
    }

    function activeModule() {
        return moduleById(state.activeModuleId);
    }

    function renderSubjectNavigation() {
        els.subjectGrid.replaceChildren();
        for (const subject of state.subjects) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'subject-tile';
            button.dataset.subjectId = subject.id;
            button.style.setProperty('--subject-color', subject.color || '#3C70A4');
            button.setAttribute('aria-pressed', String(subject.id === state.activeSubjectId));
            button.disabled = state.teacherMode;
            button.title = subject.tagline ? `${subject.name} · ${subject.tagline}` : subject.name;

            const icon = document.createElement('span');
            icon.className = 'subject-icon';
            icon.setAttribute('aria-hidden', 'true');
            icon.textContent = subject.icon || subject.name.slice(0, 1);

            const name = document.createElement('span');
            name.className = 'subject-name';
            name.textContent = subject.name;

            button.append(icon, name);
            button.addEventListener('click', () => {
                selectSubject(subject.id);
            });
            els.subjectGrid.append(button);
        }
    }

    function renderModuleNavigation() {
        els.moduleList.replaceChildren();
        const subject = state.subjects.find((item) => item.id === state.activeSubjectId);
        const modules = subject && Array.isArray(subject.modules) ? subject.modules : [];
        els.moduleCount.textContent = `${modules.length} 个模块`;

        for (const module of modules) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'module-item';
            button.dataset.moduleId = module.id;
            button.setAttribute('aria-current', module.id === state.activeModuleId ? 'true' : 'false');
            button.disabled = state.teacherMode;
            button.title = module.description || module.name;

            const indicator = document.createElement('span');
            indicator.className = 'module-indicator';
            indicator.setAttribute('aria-hidden', 'true');

            const text = document.createElement('span');
            text.className = 'module-text';
            const name = document.createElement('span');
            name.className = 'module-name';
            name.textContent = module.name;
            const desc = document.createElement('span');
            desc.className = 'module-description';
            desc.textContent = module.description || '';
            text.append(name, desc);

            const chevron = document.createElement('span');
            chevron.className = 'module-chevron';
            chevron.setAttribute('aria-hidden', 'true');
            chevron.textContent = '›';

            button.append(indicator, text, chevron);
            button.addEventListener('click', () => {
                selectModule(module.id);
                setSidebarOpen(false);
            });
            els.moduleList.append(button);
        }
    }

    function selectSubject(subjectId) {
        if (state.teacherMode) {
            return;
        }
        if (state.isSending) {
            toast('请等待当前回答完成后再切换学科。', 'info');
            return;
        }
        const subject = state.subjects.find((item) => item.id === subjectId);
        if (!subject || !subject.modules || subject.modules.length === 0) {
            return;
        }
        const preferredId = state.lastModuleBySubject.get(subjectId);
        const module = subject.modules.find((item) => item.id === preferredId) || subject.modules[0];
        state.activeSubjectId = subjectId;
        state.lastModuleBySubject.set(subjectId, module.id);
        selectModule(module.id);
    }

    function selectModule(moduleId) {
        if (state.teacherMode) {
            return;
        }
        if (state.isSending) {
            toast('请等待当前回答完成后再切换模块。', 'info');
            return;
        }
        const module = moduleById(moduleId);
        if (!module) {
            return;
        }
        closeModuleMenu(false);
        const changed = state.activeModuleId !== moduleId || state.activeSubjectId !== module.subjectId;
        state.activeModuleId = module.id;
        state.activeSubjectId = module.subjectId;
        state.lastModuleBySubject.set(module.subjectId, module.id);
        if (changed) {
            state.messages = [];
            state.conversationId = null;
        }
        safeStorageSet('gaokao.module', module.id);

        renderSubjectNavigation();
        renderModuleNavigation();
        renderEmptyState();
        renderMessages();
        updateComposerForMode();
        updateSendState();
    }

    function startNewChat() {
        if (state.isSending) {
            toast('请等待当前回答完成后再开始新对话。', 'info');
            return;
        }
        closeModuleMenu(false);
        state.messages = [];
        state.conversationId = null;
        els.messageInput.value = '';
        adjustTextarea();
        renderEmptyState();
        renderMessages();
        updateCharCount();
        updateSendState();
        els.messageInput.focus();
    }

    // ================================ 输入区模块快捷切换 ================================

    function moduleMenuWrap() {
        return els.composerModule.closest('.composer-module-wrap');
    }

    function onComposerModuleClick(event) {
        event.stopPropagation();
        if (!state.ready || state.teacherMode) {
            return;
        }
        if (state.isSending) {
            toast('请等待当前回答完成后再切换模块。', 'info');
            return;
        }
        if (state.moduleMenuOpen) {
            closeModuleMenu(true);
        } else {
            openModuleMenu();
        }
    }

    function openModuleMenu() {
        if (!state.ready || state.teacherMode || state.isSending) {
            return;
        }
        state.moduleMenuOpen = true;
        state.moduleMenuSubjectId = state.activeSubjectId;
        els.composerModuleMenu.hidden = false;
        els.composerModule.setAttribute('aria-expanded', 'true');
        renderComposerModuleMenu();
        window.requestAnimationFrame(() => {
            if (!state.moduleMenuOpen) {
                return;
            }
            const target = els.composerModuleOptions.querySelector('.composer-module-option[aria-current="true"]')
                || els.composerModuleOptions.querySelector('.composer-module-option')
                || els.composerModuleSubjects.querySelector('.composer-subject-option[aria-pressed="true"]')
                || els.composerModuleClose;
            if (target) {
                target.focus({ preventScroll: true });
            }
        });
    }

    function closeModuleMenu(returnFocus) {
        if (!state.moduleMenuOpen) {
            return;
        }
        state.moduleMenuOpen = false;
        state.moduleMenuSubjectId = null;
        els.composerModuleMenu.hidden = true;
        els.composerModule.setAttribute('aria-expanded', 'false');
        if (returnFocus && !els.composerModule.disabled && state.ready && !state.teacherMode) {
            els.composerModule.focus({ preventScroll: true });
        }
    }

    function onDocumentClick(event) {
        if (!state.moduleMenuOpen) {
            return;
        }
        const wrap = moduleMenuWrap();
        if (wrap) {
            // Subject buttons are re-rendered on click; their original target is detached by the
            // time the event bubbles here, so also consult the dispatch path captured by the event.
            const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
            if (path.includes(wrap) || (event.target instanceof Node && wrap.contains(event.target))) {
                return;
            }
        }
        closeModuleMenu(false);
    }

    function onModuleMenuFocusOut() {
        if (!state.moduleMenuOpen) {
            return;
        }
        // Rerendering the subject/module buttons replaces the focused node; wait a tick
        // so the newly focused replacement does not look like focus leaving the popover.
        window.setTimeout(() => {
            if (!state.moduleMenuOpen) {
                return;
            }
            const wrap = moduleMenuWrap();
            if (wrap && !wrap.contains(document.activeElement)) {
                closeModuleMenu(false);
            }
        }, 0);
    }

    function onModuleMenuKeydown(event) {
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') {
            return;
        }
        const focusable = Array.from(els.composerModuleMenu.querySelectorAll('button:not(:disabled)'))
            .filter((element) => element.offsetParent !== null);
        if (focusable.length === 0) {
            return;
        }
        const currentIndex = focusable.indexOf(document.activeElement);
        if (currentIndex < 0) {
            return;
        }
        event.preventDefault();
        const direction = event.key === 'ArrowDown' ? 1 : -1;
        const next = focusable[(currentIndex + direction + focusable.length) % focusable.length];
        next.focus();
        next.scrollIntoView({ block: 'nearest' });
    }

    function renderComposerModuleMenu() {
        const activeSubjectId = state.moduleMenuSubjectId || state.activeSubjectId;
        const subject = state.subjects.find((item) => item.id === activeSubjectId)
            || state.subjects.find((item) => item.id === state.activeSubjectId)
            || state.subjects[0];
        els.composerModuleSubjects.replaceChildren();
        els.composerModuleOptions.replaceChildren();
        if (!subject) {
            return;
        }

        for (const item of state.subjects) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'composer-subject-option';
            button.dataset.subjectId = item.id;
            button.style.setProperty('--subject-color', item.color || '#3C70A4');
            button.setAttribute('aria-pressed', String(item.id === subject.id));
            button.title = `${item.name} · ${item.modules.length} 个学习模块`;

            const badge = document.createElement('span');
            badge.className = 'composer-subject-badge';
            badge.setAttribute('aria-hidden', 'true');
            badge.textContent = item.icon || item.name.slice(0, 1);
            const name = document.createElement('span');
            name.className = 'composer-subject-name';
            name.textContent = item.name;
            button.append(badge, name);
            button.addEventListener('click', () => {
                if (!state.moduleMenuOpen) {
                    return;
                }
                state.moduleMenuSubjectId = item.id;
                renderComposerModuleMenu();
                const replacement = Array.from(els.composerModuleSubjects.querySelectorAll('.composer-subject-option'))
                    .find((element) => element.dataset.subjectId === item.id);
                if (replacement) {
                    replacement.focus({ preventScroll: true });
                    replacement.scrollIntoView({ block: 'nearest' });
                }
            });
            els.composerModuleSubjects.append(button);
        }

        const heading = document.createElement('p');
        heading.className = 'composer-options-heading';
        heading.textContent = `${subject.name} · 选择学习模块`;
        els.composerModuleOptions.append(heading);

        for (const module of subject.modules || []) {
            const isCurrent = module.id === state.activeModuleId && subject.id === state.activeSubjectId;
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'composer-module-option';
            button.dataset.moduleId = module.id;
            button.setAttribute('aria-current', String(isCurrent));
            button.title = module.description || module.name;
            button.setAttribute('aria-label', `${isCurrent ? '当前模块，' : ''}${subject.name}${module.name}${module.description ? `：${module.description}` : ''}`);

            const name = document.createElement('span');
            name.className = 'composer-option-name';
            name.textContent = module.name;
            const description = document.createElement('span');
            description.className = 'composer-option-desc';
            description.textContent = module.description || '';
            const check = document.createElement('span');
            check.className = 'composer-option-check';
            check.setAttribute('aria-hidden', 'true');
            check.textContent = isCurrent ? '✓' : '';
            button.append(name, description, check);
            button.addEventListener('click', () => {
                if (!state.moduleMenuOpen) {
                    return;
                }
                closeModuleMenu(false);
                selectModule(module.id);
                els.messageInput.focus();
            });
            els.composerModuleOptions.append(button);
        }
    }

    // ================================ 空状态与模式 UI ================================

    function updateComposerForMode() {
        if (state.teacherMode) {
            closeModuleMenu(false);
            els.crumbSubject.textContent = '教师模式';
            els.crumbModule.textContent = '自由问答';
            els.composerModuleText.textContent = '教师模式 · 自由提问';
            els.composerModule.disabled = true;
            els.composerModule.title = '教师模式下不限制提问范围';
            els.composerModule.setAttribute('aria-label', '教师模式 · 自由提问');
            els.messageInput.placeholder = '教师模式已开启，输入任何你想问的问题…';
            return;
        }
        const module = activeModule();
        if (!module) {
            els.composerModule.disabled = true;
            return;
        }
        els.crumbSubject.textContent = module.subjectName;
        els.crumbModule.textContent = module.name;
        els.composerModuleText.textContent = `${module.subjectName} · ${module.name}`;
        els.composerModule.disabled = !state.ready;
        els.composerModule.title = `当前模块：${module.subjectName} · ${module.name}。点击切换学习模块`;
        els.composerModule.setAttribute('aria-label', `切换学习模块，当前为${module.subjectName}${module.name}`);
        els.messageInput.placeholder = module.placeholder || '输入你的问题…';
        if (state.moduleMenuOpen) {
            state.moduleMenuSubjectId = state.activeSubjectId;
            renderComposerModuleMenu();
        }
    }

    function applyModeUI() {
        const teacher = state.teacherMode;
        els.modePill.classList.toggle('teacher', teacher);
        els.modePillText.textContent = teacher ? '教师模式 · 自由问答' : '仅限高中九科';
        els.teacherSwitch.setAttribute('aria-checked', String(teacher));
        els.teacherSwitch.setAttribute('aria-label', teacher ? '关闭教师模式' : '开启教师模式');
        els.teacherCard.classList.toggle('is-active', teacher);
        els.teacherStateText.textContent = teacher ? '已授权 · 可提问任意内容' : '输入密码后可提问任意内容';
        els.teacherFootnote.textContent = teacher
            ? '教师授权中，关闭开关即退出自由问答。'
            : '仅限授权教师使用，开启后不限制提问范围。';
        els.chatForm.classList.toggle('teacher-mode', teacher);

        renderSubjectNavigation();
        renderModuleNavigation();
        renderEmptyState();
        updateComposerForMode();
        updateSendState();
    }

    function renderEmptyState() {
        const teacher = state.teacherMode;
        els.emptyState.classList.toggle('is-teacher', teacher);
        els.scopeNote.classList.toggle('is-teacher', teacher);
        els.heroSealChar.textContent = teacher ? '∞' : '九';

        let eyebrow;
        let title;
        let description;
        let suggestions;
        let note;
        if (teacher) {
            eyebrow = '教师模式 · 自由问答';
            title = '现在，什么都可以问。';
            description = '教师授权已开启，九科以外的知识、创作与日常问题都可以提问。回答仍由 AI 模型生成，请自行核对重要信息。';
            suggestions = TEACHER_SUGGESTIONS;
            note = '教师模式已开启：提问不受九科范围限制，关闭后立即恢复限制。';
        } else {
            const module = activeModule();
            if (!module) {
                return;
            }
            eyebrow = `${module.subjectName} · ${module.name}`;
            title = '今天想弄懂哪一道题？';
            description = module.description || '输入你的问题，九科助教会一步一步讲清楚。';
            suggestions = Array.isArray(module.suggestions) ? module.suggestions : [];
            note = '当前仅回答高中九科学习问题，其他请求会收到统一提示。';
        }
        els.emptyEyebrow.textContent = eyebrow;
        els.emptyTitle.textContent = title;
        els.emptyDesc.textContent = description;
        els.scopeNoteText.textContent = note;
        renderSuggestions(suggestions);
    }

    function renderSuggestions(suggestions) {
        els.suggestionGrid.replaceChildren();
        suggestions.slice(0, 3).forEach((suggestion, index) => {
            const text = String(suggestion || '');
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'suggestion-button';
            button.disabled = !state.ready || state.isSending;
            button.title = '点击填入问题，可继续编辑';
            button.setAttribute('aria-label', `填入示例问题：${text.replace(/\s+/g, ' ')}`);

            const top = document.createElement('span');
            top.className = 'suggestion-top';
            const number = document.createElement('span');
            number.className = 'suggestion-number';
            number.setAttribute('aria-hidden', 'true');
            number.textContent = String(index + 1).padStart(2, '0');
            const arrow = document.createElement('span');
            arrow.className = 'suggestion-arrow';
            arrow.setAttribute('aria-hidden', 'true');
            arrow.textContent = '↗';
            top.append(number, arrow);

            const body = document.createElement('span');
            body.className = 'suggestion-text';
            body.textContent = text;
            button.append(top, body);
            button.addEventListener('click', () => {
                if (!state.ready || state.isSending) {
                    return;
                }
                els.messageInput.value = text;
                adjustTextarea();
                updateCharCount();
                updateSendState();
                els.messageInput.focus();
            });
            els.suggestionGrid.append(button);
        });
    }

    // ================================ 消息渲染 ================================

    function renderMessages() {
        const hasMessages = state.messages.length > 0;
        if (!hasMessages && !state.isSending) {
            els.emptyState.hidden = false;
            els.messageList.hidden = true;
            els.messageList.replaceChildren();
            return;
        }
        els.emptyState.hidden = true;
        els.messageList.hidden = false;
        const fragment = document.createDocumentFragment();
        for (const message of state.messages) {
            if (message.role === 'user') {
                fragment.append(createUserMessage(message));
            } else {
                fragment.append(createAssistantMessage(message));
            }
        }
        if (state.isSending) {
            fragment.append(createPendingMessage());
        }
        els.messageList.replaceChildren(fragment);
    }

    function createUserMessage(message) {
        const article = document.createElement('article');
        article.className = 'message user';
        const body = document.createElement('div');
        body.className = 'message-body';
        const meta = document.createElement('div');
        meta.className = 'message-meta';
        const author = document.createElement('span');
        author.className = 'message-author';
        author.textContent = '你';
        meta.append(author);
        const bubble = document.createElement('div');
        bubble.className = 'user-bubble';
        bubble.textContent = message.content;
        body.append(meta, bubble);
        article.append(body);
        return article;
    }

    function assistantTag(meta) {
        if (meta && meta.mode === 'teacher') {
            return `教师模式 · ${meta.subjectName || '自由问答'}`;
        }
        if (state.teacherMode) {
            return '教师模式 · 自由问答';
        }
        if (meta && (meta.subjectName || meta.moduleName)) {
            return [meta.subjectName, meta.moduleName].filter(Boolean).join(' · ');
        }
        const module = activeModule();
        return module ? `${module.subjectName} · ${module.name}` : '九科助教';
    }

    function createAssistantMessage(message) {
        const isTeacherAnswer = message.meta && message.meta.mode === 'teacher';
        const article = document.createElement('article');
        article.className = 'message assistant';

        const avatar = document.createElement('div');
        avatar.className = 'message-avatar';
        avatar.setAttribute('aria-hidden', 'true');
        avatar.textContent = '九';

        const body = document.createElement('div');
        body.className = 'message-body';
        const meta = document.createElement('div');
        meta.className = 'message-meta';
        const author = document.createElement('span');
        author.className = 'message-author';
        author.textContent = '九科助教';
        const tag = document.createElement('span');
        tag.className = `message-tag${isTeacherAnswer ? ' is-teacher' : ''}`;
        tag.textContent = assistantTag(message.meta);
        meta.append(author, tag);

        const bubble = document.createElement('div');
        bubble.className = `assistant-bubble markdown${isTeacherAnswer ? ' teacher-answer' : ''}`;
        renderMarkdown(bubble, message.content);
        typesetMath(bubble);

        body.append(meta, bubble);
        article.append(avatar, body);
        return article;
    }

    function createPendingMessage() {
        const article = document.createElement('article');
        article.className = 'message assistant pending';
        article.setAttribute('aria-label', '九科助教正在生成回答');

        const avatar = document.createElement('div');
        avatar.className = 'message-avatar';
        avatar.setAttribute('aria-hidden', 'true');
        avatar.textContent = '九';

        const body = document.createElement('div');
        body.className = 'message-body';
        const meta = document.createElement('div');
        meta.className = 'message-meta';
        const author = document.createElement('span');
        author.className = 'message-author';
        author.textContent = '九科助教';
        const tag = document.createElement('span');
        tag.className = `message-tag${state.teacherMode ? ' is-teacher' : ''}`;
        tag.textContent = state.teacherMode ? '教师模式 · 自由问答' : assistantTag(null);
        meta.append(author, tag);

        const bubble = document.createElement('div');
        bubble.className = 'assistant-bubble';
        const dots = document.createElement('span');
        dots.className = 'typing-dots';
        dots.setAttribute('aria-hidden', 'true');
        for (let i = 0; i < 3; i += 1) {
            dots.append(document.createElement('span'));
        }
        const pendingText = document.createElement('span');
        pendingText.className = 'pending-text';
        pendingText.textContent = state.teacherMode ? '正在自由思考，请稍候…' : 'AI 正在思考，请稍候…';
        bubble.append(dots, pendingText);

        body.append(meta, bubble);
        article.append(avatar, body);
        return article;
    }

    function typesetMath(element) {
        if (typeof window.renderMathInElement !== 'function') {
            return;
        }
        try {
            window.renderMathInElement(element, {
                delimiters: [
                    { left: '\\[', right: '\\]', display: true },
                    { left: '\\(', right: '\\)', display: false },
                    { left: '$$', right: '$$', display: true },
                    // GLM/Llama 常用 $...$ 表示行内公式；必须放在 $$ 之后，避免误匹配块级分隔符。
                    { left: '$', right: '$', display: false }
                ],
                ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code', 'option'],
                throwOnError: false,
                strict: 'ignore',
                errorColor: '#a63f35'
            });
        } catch (error) {
            // 数学公式渲染失败时保留原始文本，不影响阅读。
        }
    }

    // ================================ 安全 Markdown 渲染 ================================

    function renderMarkdown(container, markdown) {
        const lines = String(markdown == null ? '' : markdown).replace(/\r\n?/g, '\n').split('\n');
        let i = 0;
        while (i < lines.length) {
            const line = lines[i];
            if (!line.trim()) {
                i += 1;
                continue;
            }

            const fence = line.match(/^\s*```(.*)$/);
            if (fence) {
                const language = fence[1].trim();
                i += 1;
                const codeLines = [];
                while (i < lines.length && !/^\s*```/.test(lines[i])) {
                    codeLines.push(lines[i]);
                    i += 1;
                }
                if (i < lines.length) {
                    i += 1;
                }
                const pre = document.createElement('pre');
                const code = document.createElement('code');
                code.textContent = codeLines.join('\n');
                if (language) {
                    code.dataset.lang = language;
                }
                pre.append(code);
                container.append(pre);
                continue;
            }

            const mathBlock = matchMultilineMath(lines, i);
            if (mathBlock) {
                const block = document.createElement('div');
                block.className = 'math-block';
                block.textContent = mathBlock.text;
                container.append(block);
                i = mathBlock.next;
                continue;
            }

            const heading = line.match(/^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/);
            if (heading) {
                const depth = heading[1].length;
                const tag = depth === 1 ? 'h2' : depth === 2 ? 'h3' : depth === 3 ? 'h4' : 'h5';
                const element = document.createElement(tag);
                appendInline(element, heading[2]);
                container.append(element);
                i += 1;
                continue;
            }

            if (/^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/.test(line)) {
                container.append(document.createElement('hr'));
                i += 1;
                continue;
            }

            if (isTableStart(lines, i)) {
                const result = consumeTable(lines, i);
                container.append(result.node);
                i = result.next;
                continue;
            }

            if (/^\s{0,3}>\s?/.test(line)) {
                const quoteLines = [];
                while (i < lines.length && /^\s{0,3}>\s?/.test(lines[i])) {
                    quoteLines.push(lines[i].replace(/^\s{0,3}>\s?/, ''));
                    i += 1;
                }
                const quote = document.createElement('blockquote');
                renderMarkdown(quote, quoteLines.join('\n'));
                container.append(quote);
                continue;
            }

            const unordered = /^\s{0,3}[-*+]\s+/.test(line);
            const ordered = /^\s{0,3}\d+[.)]\s+/.test(line);
            if (unordered || ordered) {
                const result = consumeList(lines, i, ordered);
                container.append(result.node);
                i = result.next;
                continue;
            }

            const paragraphLines = [];
            while (i < lines.length) {
                const current = lines[i];
                if (!current.trim()) {
                    break;
                }
                if (paragraphLines.length > 0 && isBlockStart(lines, i)) {
                    break;
                }
                paragraphLines.push(current.trim());
                i += 1;
            }
            if (paragraphLines.length > 0) {
                const paragraph = document.createElement('p');
                appendInline(paragraph, paragraphLines.join('\n'));
                container.append(paragraph);
            }
        }
    }

    function matchMultilineMath(lines, start) {
        const trimmed = lines[start].trim();
        let closing;
        if (trimmed === '$$') {
            closing = '$$';
        } else if (trimmed === '\\[') {
            closing = '\\]';
        } else {
            return null;
        }
        let end = start + 1;
        while (end < lines.length && lines[end].trim() !== closing) {
            end += 1;
        }
        if (end >= lines.length) {
            return null;
        }
        return {
            text: [trimmed, ...lines.slice(start + 1, end), closing].join('\n'),
            next: end + 1
        };
    }

    function isBlockStart(lines, index) {
        const text = lines[index].trim();
        if (!text) {
            return true;
        }
        if (/^```/.test(text) || /^#{1,6}\s+/.test(text) || /^>\s?/.test(text)) {
            return true;
        }
        if (/^([-*_])(\s*\1){2,}\s*$/.test(text)) {
            return true;
        }
        if (/^[-*+]\s+/.test(text) || /^\d+[.)]\s+/.test(text)) {
            return true;
        }
        if (text === '$$' || text === '\\[') {
            return true;
        }
        return isTableStart(lines, index);
    }

    function consumeList(lines, start, ordered) {
        const list = document.createElement(ordered ? 'ol' : 'ul');
        const itemPattern = ordered ? /^\s{0,3}\d+[.)]\s+(.*)$/ : /^\s{0,3}[-*+]\s+(.*)$/;
        if (ordered) {
            const startNumber = Number.parseInt(lines[start].trim(), 10);
            if (Number.isFinite(startNumber) && startNumber > 1) {
                list.start = startNumber;
            }
        }
        let i = start;
        while (i < lines.length) {
            const match = lines[i].match(itemPattern);
            if (!match) {
                break;
            }
            const item = document.createElement('li');
            appendInline(item, match[1]);
            i += 1;
            while (i < lines.length && lines[i].trim() && !itemPattern.test(lines[i])
                    && !isBlockStart(lines, i) && !isTableStart(lines, i)) {
                item.append(document.createElement('br'));
                appendInline(item, lines[i].trim());
                i += 1;
            }
            list.append(item);
            if (i < lines.length && !lines[i].trim()) {
                let next = i;
                while (next < lines.length && !lines[next].trim()) {
                    next += 1;
                }
                if (next < lines.length && itemPattern.test(lines[next])) {
                    i = next;
                    continue;
                }
                break;
            }
        }
        return { node: list, next: i };
    }

    function parseTableRow(line) {
        let text = String(line).trim();
        if (text.startsWith('|')) {
            text = text.slice(1);
        }
        if (text.endsWith('|')) {
            text = text.slice(0, -1);
        }
        return text.split('|').map((cell) => cell.trim());
    }

    function isTableStart(lines, index) {
        if (index + 1 >= lines.length || !lines[index] || !lines[index].includes('|')) {
            return false;
        }
        if (!lines[index + 1] || !lines[index + 1].includes('|')) {
            return false;
        }
        const separator = parseTableRow(lines[index + 1]);
        return separator.length > 0 && separator.every((cell) => /^:?-{3,}:?$/.test(cell));
    }

    function consumeTable(lines, start) {
        const headers = parseTableRow(lines[start]);
        const wrapper = document.createElement('div');
        wrapper.className = 'table-wrap';
        const table = document.createElement('table');
        const thead = document.createElement('thead');
        const headRow = document.createElement('tr');
        for (const header of headers) {
            const th = document.createElement('th');
            appendInline(th, header);
            headRow.append(th);
        }
        thead.append(headRow);
        const tbody = document.createElement('tbody');
        let i = start + 2;
        while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
            const cells = parseTableRow(lines[i]);
            const row = document.createElement('tr');
            for (let c = 0; c < headers.length; c += 1) {
                const td = document.createElement('td');
                appendInline(td, cells[c] || '');
                row.append(td);
            }
            tbody.append(row);
            i += 1;
        }
        table.append(thead, tbody);
        wrapper.append(table);
        return { node: wrapper, next: i };
    }

    function appendInline(parent, text) {
        const parts = String(text == null ? '' : text).split('\n');
        parts.forEach((part, index) => {
            if (index > 0) {
                parent.append(document.createElement('br'));
            }
            appendInlineSegment(parent, part);
        });
    }

    function appendInlineSegment(parent, text) {
        const tokenPattern = /(`[^`\n]+`|\*\*[^*\n]+?\*\*|__[^_\n]+?__|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\))/g;
        let lastIndex = 0;
        let match;
        while ((match = tokenPattern.exec(text)) !== null) {
            if (match.index > lastIndex) {
                parent.append(document.createTextNode(text.slice(lastIndex, match.index)));
            }
            const token = match[0];
            if (token.startsWith('`')) {
                const code = document.createElement('code');
                code.textContent = token.slice(1, -1);
                parent.append(code);
            } else if (token.startsWith('**') || token.startsWith('__')) {
                const strong = document.createElement('strong');
                appendInlineSegment(strong, token.slice(2, -2));
                parent.append(strong);
            } else {
                const linkMatch = token.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
                if (linkMatch) {
                    const anchor = document.createElement('a');
                    anchor.textContent = linkMatch[1];
                    anchor.href = linkMatch[2];
                    anchor.target = '_blank';
                    anchor.rel = 'noopener noreferrer nofollow';
                    parent.append(anchor);
                } else {
                    parent.append(document.createTextNode(token));
                }
            }
            lastIndex = tokenPattern.lastIndex;
        }
        if (lastIndex < text.length) {
            parent.append(document.createTextNode(text.slice(lastIndex)));
        }
    }

    // ================================ 提问、回答与错误处理 ================================

    function onInput() {
        adjustTextarea();
        updateCharCount();
        updateSendState();
    }

    function adjustTextarea() {
        els.messageInput.style.height = 'auto';
        const fullHeight = els.messageInput.scrollHeight;
        const nextHeight = Math.min(fullHeight, 168);
        els.messageInput.style.height = `${Math.max(nextHeight, 27)}px`;
        els.messageInput.style.overflowY = fullHeight > 168 ? 'auto' : 'hidden';
    }

    function updateCharCount() {
        const count = els.messageInput.value.length;
        els.charCount.textContent = `${count}/${state.maxLength}`;
        els.charCount.classList.toggle('near-limit', state.maxLength > 0 && count >= state.maxLength * 0.9);
    }

    function updateSendState() {
        const hasText = els.messageInput.value.trim().length > 0;
        const disabled = !state.ready || state.isSending || !hasText;
        els.sendButton.disabled = disabled;
        els.sendButton.classList.toggle('is-loading', state.isSending);
        els.sendButton.setAttribute('aria-busy', state.isSending ? 'true' : 'false');
        els.sendButton.setAttribute('aria-label', state.isSending ? '正在生成回答' : '发送问题');
        const canSwitchModule = state.ready && !state.isSending && !state.teacherMode;
        els.composerModule.disabled = !canSwitchModule;
        if (!canSwitchModule && state.moduleMenuOpen) {
            closeModuleMenu(false);
        }
        if (state.teacherMode) {
            els.composerModule.title = '教师模式下不限制提问范围';
        } else if (state.isSending) {
            els.composerModule.title = '请等待当前回答完成后再切换模块';
        } else if (canSwitchModule) {
            const module = activeModule();
            els.composerModule.title = module ? `当前模块：${module.subjectName} · ${module.name}。点击切换学习模块` : '切换学习模块';
        }
    }

    function setSending(sending) {
        state.isSending = sending;
        updateSendState();
    }

    function clearInput() {
        els.messageInput.value = '';
        adjustTextarea();
        updateCharCount();
        updateSendState();
    }

    function onInputKeydown(event) {
        if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && !state.isComposing) {
            event.preventDefault();
            if (!els.sendButton.disabled) {
                els.chatForm.requestSubmit();
            }
        }
    }

    async function onSubmit(event) {
        event.preventDefault();
        if (!state.ready || state.isSending) {
            return;
        }
        const question = els.messageInput.value.trim();
        if (!question) {
            return;
        }
        if (question.length > state.maxLength) {
            toast(`问题过长，请控制在 ${state.maxLength} 个字符以内。`, 'error');
            return;
        }
        const module = activeModule();
        if (!state.teacherMode && !module) {
            toast('请先选择一个学科学习模块。', 'error');
            return;
        }

        const payload = {
            conversationId: state.conversationId,
            moduleId: state.teacherMode ? null : module.id,
            message: question
        };
        const headers = { 'Content-Type': 'application/json' };
        if (state.teacherMode && state.teacherToken) {
            headers['X-Teacher-Token'] = state.teacherToken;
        }
        const modeBeforeRequest = state.teacherMode;
        state.messages.push({ role: 'user', content: question });
        state.isSending = true;
        els.messageInput.value = '';
        adjustTextarea();
        updateCharCount();
        updateSendState();
        renderMessages();
        scrollToBottom('smooth');

        let data = null;
        let failure = null;
        try {
            const response = await fetch('/api/chat', {
                method: 'POST',
                headers,
                body: JSON.stringify(payload)
            });
            const parsed = await readJson(response);
            if (!response.ok) {
                failure = {
                    code: parsed && parsed.code ? parsed.code : 'REQUEST_FAILED',
                    message: parsed && typeof parsed.message === 'string'
                        ? parsed.message : `请求失败（HTTP ${response.status}），请稍后重试。`,
                    status: response.status
                };
            } else if (!parsed || typeof parsed.answer !== 'string' || !parsed.answer) {
                failure = { code: 'INVALID_RESPONSE', message: '服务返回了无法识别的响应，请稍后重试。' };
            } else {
                data = parsed;
            }
        } catch (error) {
            failure = { code: 'NETWORK_ERROR', message: '无法连接答疑服务，请检查网络后重试。' };
        }

        if (failure) {
            state.isSending = false;
            updateSendState();
            handleSendFailure(failure, question, modeBeforeRequest);
            return;
        }

        state.conversationId = typeof data.conversationId === 'string' && data.conversationId
            ? data.conversationId : state.conversationId;
        state.messages.push({
            role: 'assistant',
            content: data.answer,
            meta: {
                mode: data.mode === 'teacher' ? 'teacher' : 'normal',
                subjectName: data.subjectName || '',
                moduleName: data.moduleName || '',
                blocked: Boolean(data.blocked)
            }
        });
        state.isSending = false;
        updateSendState();
        renderMessages();
        scrollToBottom('smooth');
    }

    function handleSendFailure(failure, originalQuestion, modeBeforeRequest) {
        if (failure.code === 'TEACHER_SESSION_EXPIRED') {
            leaveTeacherModeLocally();
            renderMessages();
            updateCharCount();
            updateSendState();
            toast('教师授权已失效，已恢复九科限制，请重新输入密码。', 'error');
            return;
        }
        const last = state.messages[state.messages.length - 1];
        if (last && last.role === 'user') {
            state.messages.pop();
        }
        renderMessages();
        if (!els.messageInput.value.trim()) {
            els.messageInput.value = originalQuestion;
            adjustTextarea();
            updateCharCount();
            updateSendState();
        } else {
            updateSendState();
        }
        toast(failure.message || '请求失败，请稍后重试。', 'error');
        if (failure.status === 503) {
            checkHealth();
        }
    }

    function scrollToBottom(behavior) {
        const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const scroll = () => els.chatScroll.scrollTo({
            top: els.chatScroll.scrollHeight,
            behavior: reduceMotion ? 'auto' : behavior
        });
        scroll();
        window.requestAnimationFrame(scroll);
    }

    async function readJson(response) {
        const text = await response.text();
        if (!text) {
            return {};
        }
        try {
            return JSON.parse(text);
        } catch (error) {
            return {};
        }
    }

    // ================================ 教师模式鉴权 ================================

    function onTeacherSwitchClick() {
        if (state.isLoggingIn) {
            return;
        }
        if (state.isSending) {
            toast('请等待当前回答完成后再切换模式。', 'info');
            return;
        }
        if (state.teacherMode) {
            exitTeacherMode();
        } else {
            openTeacherModal();
        }
    }

    function openTeacherModal() {
        if (!state.ready) {
            toast('学科模块尚未加载完成，请稍后重试。', 'info');
            return;
        }
        if (state.modalHideTimer) {
            clearTimeout(state.modalHideTimer);
            state.modalHideTimer = null;
        }
        state.modalReturnFocus = document.activeElement && typeof document.activeElement.focus === 'function'
            ? document.activeElement : els.teacherSwitch;
        els.teacherPassword.value = '';
        els.teacherPassword.type = 'password';
        els.togglePassword.textContent = '显示';
        els.togglePassword.setAttribute('aria-label', '显示密码');
        clearLoginError();
        els.teacherModal.hidden = false;
        void els.teacherModal.offsetWidth;
        els.teacherModal.classList.add('open');
        window.setTimeout(() => {
            if (!els.teacherModal.hidden && !state.isLoggingIn) {
                els.teacherPassword.focus();
            }
        }, 90);
    }

    function closeTeacherModal(force) {
        if (state.isLoggingIn && !force) {
            return;
        }
        if (els.teacherModal.hidden) {
            return;
        }
        els.teacherModal.classList.remove('open');
        if (state.modalHideTimer) {
            clearTimeout(state.modalHideTimer);
        }
        const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        state.modalHideTimer = window.setTimeout(() => {
            els.teacherModal.hidden = true;
            state.modalHideTimer = null;
            const target = state.modalReturnFocus;
            state.modalReturnFocus = null;
            if (!state.teacherMode && target && document.contains(target) && typeof target.focus === 'function') {
                try {
                    target.focus();
                } catch (error) {
                    // 忽略已失效元素的聚焦。
                }
            }
        }, reduceMotion ? 0 : 180);
        if (!state.teacherMode) {
            els.teacherSwitch.focus();
        }
    }

    function togglePasswordVisibility() {
        const show = els.teacherPassword.type === 'password';
        els.teacherPassword.type = show ? 'text' : 'password';
        els.togglePassword.textContent = show ? '隐藏' : '显示';
        els.togglePassword.setAttribute('aria-label', show ? '隐藏密码' : '显示密码');
        els.teacherPassword.focus();
    }

    function clearLoginError() {
        els.teacherError.textContent = '';
        const wrapper = els.teacherPassword.closest('.password-field');
        if (wrapper) {
            wrapper.classList.remove('has-error', 'shake');
        }
    }

    function showLoginError(message) {
        els.teacherError.textContent = message;
        const wrapper = els.teacherPassword.closest('.password-field');
        if (wrapper) {
            wrapper.classList.add('has-error');
            wrapper.classList.remove('shake');
            void wrapper.offsetWidth;
            wrapper.classList.add('shake');
        }
        els.teacherPassword.focus();
        els.teacherPassword.select();
    }

    function setLoginBusy(busy) {
        els.teacherSubmit.disabled = busy;
        els.modalClose.disabled = busy;
        els.modalCancel.disabled = busy;
        els.teacherPassword.disabled = busy;
        els.togglePassword.disabled = busy;
        els.teacherSubmit.textContent = busy ? '正在验证…' : '验证并开启';
    }

    function teacherErrorMessage(status, data) {
        if (data && typeof data.message === 'string' && data.message.trim()) {
            return data.message;
        }
        if (status === 401) {
            return '密码错误，请重试。';
        }
        if (status === 429) {
            return '尝试次数过多，请稍后再试。';
        }
        return `验证失败（HTTP ${status}），请稍后重试。`;
    }

    async function onTeacherLoginSubmit(event) {
        event.preventDefault();
        if (state.isLoggingIn) {
            return;
        }
        const password = els.teacherPassword.value;
        clearLoginError();
        if (!password) {
            showLoginError('请输入教师密码。');
            return;
        }
        state.isLoggingIn = true;
        setLoginBusy(true);
        try {
            const response = await fetch('/api/teacher/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ password })
            });
            const data = await readJson(response);
            if (!response.ok) {
                state.isLoggingIn = false;
                setLoginBusy(false);
                showLoginError(teacherErrorMessage(response.status, data));
                return;
            }
            if (!data || typeof data.token !== 'string' || !data.token) {
                state.isLoggingIn = false;
                setLoginBusy(false);
                showLoginError('服务返回了无法识别的授权信息，请重试。');
                return;
            }
            state.teacherToken = data.token;
            state.teacherMode = true;
            state.messages = [];
            state.conversationId = null;
            els.teacherPassword.value = '';
            state.isLoggingIn = false;
            setLoginBusy(false);
            closeTeacherModal(true);
            applyModeUI();
            renderMessages();
            updateCharCount();
            updateSendState();
            toast('教师模式已开启，现在可以自由提问。', 'success');
            els.messageInput.focus();
        } catch (error) {
            state.isLoggingIn = false;
            setLoginBusy(false);
            showLoginError('无法连接答疑服务，请稍后重试。');
        }
    }

    function leaveTeacherModeLocally() {
        const oldToken = state.teacherToken;
        state.teacherMode = false;
        state.teacherToken = null;
        state.conversationId = null;
        state.messages = [];
        state.isSending = false;
        els.messageInput.value = '';
        adjustTextarea();
        applyModeUI();
        updateCharCount();
        updateSendState();
        return oldToken;
    }

    async function exitTeacherMode() {
        const oldToken = leaveTeacherModeLocally();
        renderMessages();
        if (oldToken) {
            try {
                await fetch('/api/teacher/logout', {
                    method: 'POST',
                    headers: { 'X-Teacher-Token': oldToken }
                });
            } catch (error) {
                // 服务端令牌会按 TTL 自动过期；退出失败不阻塞本地恢复九科限制。
            }
        }
        toast('已退出教师模式，恢复高中九科限制。', 'success');
        if (state.ready) {
            els.messageInput.focus();
        }
    }

    // ================================ 导航、健康状态、Toast ================================

    function setSidebarOpen(open, returnFocus) {
        if (open) {
            closeModuleMenu(false);
        }
        state.sidebarOpen = Boolean(open);
        els.sidebar.classList.toggle('open', state.sidebarOpen);
        els.sidebarBackdrop.classList.toggle('visible', state.sidebarOpen);
        els.menuButton.setAttribute('aria-expanded', String(state.sidebarOpen));
        els.menuButton.setAttribute('aria-label', state.sidebarOpen ? '关闭学科导航' : '打开学科导航');
        if (state.sidebarOpen) {
            window.setTimeout(() => {
                if (!state.sidebarOpen) {
                    return;
                }
                const firstModule = els.moduleList.querySelector('button:not(:disabled)');
                const firstSubject = els.subjectGrid.querySelector('button:not(:disabled)');
                const target = firstModule || firstSubject || els.teacherSwitch;
                if (target) {
                    target.focus({ preventScroll: true });
                }
            }, 80);
        } else if (returnFocus) {
            els.menuButton.focus();
        }
    }

    function onGlobalKeydown(event) {
        if (event.key === 'Escape') {
            if (!els.teacherModal.hidden) {
                if (!state.isLoggingIn) {
                    event.preventDefault();
                    closeTeacherModal();
                }
                return;
            }
            if (state.moduleMenuOpen) {
                event.preventDefault();
                closeModuleMenu(true);
                return;
            }
            if (state.sidebarOpen) {
                event.preventDefault();
                setSidebarOpen(false, true);
            }
            return;
        }
        if (event.key === 'Tab' && !els.teacherModal.hidden) {
            const focusable = Array.from(els.teacherModal.querySelectorAll(
                'button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
            )).filter((element) => element.offsetParent !== null);
            if (focusable.length === 0) {
                return;
            }
            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first.focus();
            } else if (!els.teacherModal.contains(document.activeElement)) {
                event.preventDefault();
                first.focus();
            }
        }
    }

    async function checkHealth() {
        setModelStatus('checking', '正在检查模型…');
        try {
            const response = await fetch('/api/health', { cache: 'no-store' });
            const data = await readJson(response);
            if (!response.ok || !data || typeof data !== 'object') {
                throw new Error('health check failed');
            }
            if (data.modelAvailable === true) {
                state.modelAvailable = true;
                setModelStatus('online', `云端模型已就绪 · ${data.model || 'AI 模型'}`);
            } else {
                state.modelAvailable = false;
                setModelStatus('offline', `云端模型未就绪${data.model ? ` · ${data.model}` : ''}`);
            }
        } catch (error) {
            state.modelAvailable = false;
            setModelStatus('offline', '无法获取模型状态');
        }
    }

    function setModelStatus(kind, text) {
        els.modelDot.classList.remove('checking', 'online', 'offline');
        els.modelDot.classList.add(kind);
        els.modelStatus.textContent = text;
    }

    function showFatalState() {
        closeModuleMenu(false);
        state.ready = false;
        els.emptyState.hidden = false;
        els.messageList.hidden = true;
        els.emptyState.classList.remove('is-teacher');
        els.heroSealChar.textContent = '…';
        els.emptyEyebrow.textContent = '连接暂时中断';
        els.emptyTitle.textContent = '无法连接到答疑服务';
        els.emptyDesc.textContent = '请检查网络连接，然后刷新页面重试。';
        els.suggestionGrid.replaceChildren();
        els.scopeNote.classList.remove('is-teacher');
        els.scopeNoteText.textContent = '服务恢复后，正常模式下的所有回答仍会经过九科范围审核。';
        els.crumbSubject.textContent = '服务未连接';
        els.crumbModule.textContent = '请稍后重试';
        els.composerModuleText.textContent = '服务未连接';
        els.composerModule.title = '服务未连接';
        els.composerModule.setAttribute('aria-label', '学习模块不可用');
        els.messageInput.disabled = true;
        els.messageInput.placeholder = '服务尚未就绪';
        els.teacherSwitch.disabled = true;
        els.subjectGrid.replaceChildren();
        els.moduleList.replaceChildren();
        els.moduleCount.textContent = '';
        setModelStatus('offline', '无法连接答疑服务');
        updateSendState();
        toast('加载学科模块失败，请检查网络后重试。', 'error');
    }

    function toast(message, kind) {
        const type = kind || 'info';
        while (els.toastRegion.children.length >= 3) {
            els.toastRegion.firstElementChild.remove();
        }
        const element = document.createElement('div');
        element.className = `toast ${type}`;
        element.setAttribute('role', type === 'error' ? 'alert' : 'status');
        const icon = document.createElement('span');
        icon.className = 'toast-icon';
        icon.setAttribute('aria-hidden', 'true');
        icon.textContent = type === 'error' ? '!' : type === 'success' ? '✓' : 'i';
        const text = document.createElement('span');
        text.textContent = String(message);
        element.append(icon, text);
        els.toastRegion.append(element);
        window.setTimeout(() => {
            element.classList.add('is-leaving');
            window.setTimeout(() => element.remove(), 220);
        }, 4600);
    }

    function safeStorageGet(key) {
        try {
            return window.localStorage.getItem(key);
        } catch (error) {
            return null;
        }
    }

    function safeStorageSet(key, value) {
        try {
            window.localStorage.setItem(key, value);
        } catch (error) {
            // 隐私模式或存储被禁用时忽略偏好保存。
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
