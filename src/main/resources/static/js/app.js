(() => {
    'use strict';

    const $ = (id) => document.getElementById(id);
    const TEXT_LIMIT_FALLBACK = 4000;

    const state = {
        ready: false,
        features: { images: false, history: false, streaming: false },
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
        moduleMenuSubjectId: null,
        photoMenuOpen: false,
        cameraModalOpen: false,
        cameraOpening: false,
        cameraStream: null,
        cameraReturnFocus: null,
        cameraSession: 0,
        historyId: null,
        attachment: null,
        attachmentBusy: false,
        historyOpen: false,
        historyBadgeSeenAt: 0,
        historyRecords: [],
        historyLoading: false,
        historySearch: '',
        historyArmedDeleteId: null,
        historyClearArmed: false,
        lightboxOpen: false,
        lightboxReturnFocus: null,
        dragDepth: 0,
        streamingActive: false,
        streamingMessage: null,
        pendingLabel: ''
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
        historyButton: $('historyButton'),
        historyCount: $('historyCount'),
        historyBackdrop: $('historyBackdrop'),
        historyDrawer: $('historyDrawer'),
        historyClose: $('historyClose'),
        historySearch: $('historySearch'),
        historyList: $('historyList'),
        historyClear: $('historyClear'),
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
        composerAttachment: $('composerAttachment'),
        attachmentImage: $('attachmentImage'),
        attachmentStatus: $('attachmentStatus'),
        attachmentRemove: $('attachmentRemove'),
        imageButton: $('imageButton'),
        imageInput: $('imageInput'),
        cameraInput: $('cameraInput'),
        photoMenu: $('photoMenu'),
        photoCameraButton: $('photoCameraButton'),
        photoUploadButton: $('photoUploadButton'),
        cameraModal: $('cameraModal'),
        cameraPreview: $('cameraPreview'),
        cameraLoading: $('cameraLoading'),
        cameraShutter: $('cameraShutter'),
        cameraCancel: $('cameraCancel'),
        cameraModalClose: $('cameraModalClose'),
        composerModule: $('composerModule'),
        composerModuleText: $('composerModuleText'),
        composerModuleMenu: $('composerModuleMenu'),
        composerModuleSubjects: $('composerModuleSubjects'),
        composerModuleOptions: $('composerModuleOptions'),
        composerModuleClose: $('composerModuleClose'),
        charCount: $('charCount'),
        sendButton: $('sendButton'),
        disclaimerText: $('disclaimerText'),
        toastRegion: $('toastRegion'),
        imageLightbox: $('imageLightbox'),
        imageLightboxImage: $('imageLightboxImage'),
        imageLightboxCaption: $('imageLightboxCaption'),
        imageLightboxClose: $('imageLightboxClose'),
        imageDropOverlay: $('imageDropOverlay'),
        teacherModal: $('teacherModal'),
        modalClose: $('modalClose'),
        modalCancel: $('modalCancel'),
        teacherLoginForm: $('teacherLoginForm'),
        teacherPassword: $('teacherPassword'),
        togglePassword: $('togglePassword'),
        teacherError: $('teacherError'),
        teacherSubmit: $('teacherSubmit')
    };

    const STREAM_RENDER_INTERVAL_MS = 55;
    let streamRenderTimer = null;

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
        els.historyButton.addEventListener('click', onHistoryButtonClick);
        els.historyClose.addEventListener('click', () => closeHistoryDrawer(true));
        els.historyBackdrop.addEventListener('click', () => closeHistoryDrawer(false));
        els.historySearch.addEventListener('input', onHistorySearchInput);
        els.historyList.addEventListener('click', onHistoryListClick);
        els.historyClear.addEventListener('click', onHistoryClearClick);
        els.imageButton.addEventListener('click', onImageButtonClick);
        els.imageInput.addEventListener('change', onImageInputChange);
        els.cameraInput.addEventListener('change', onCameraInputChange);
        els.photoMenu.addEventListener('click', onPhotoMenuClick);
        els.photoMenu.addEventListener('keydown', onPhotoMenuKeydown);
        els.photoMenu.addEventListener('focusout', onPhotoMenuFocusOut);
        els.cameraShutter.addEventListener('click', captureCameraFrame);
        els.cameraCancel.addEventListener('click', () => closeCameraCaptureModal(true));
        els.cameraModalClose.addEventListener('click', () => closeCameraCaptureModal(true));
        els.cameraModal.addEventListener('click', (event) => {
            if (event.target === els.cameraModal) {
                closeCameraCaptureModal(true);
            }
        });
        els.attachmentRemove.addEventListener('click', removeAttachmentAndFocus);
        els.imageLightboxClose.addEventListener('click', () => closeImageLightbox());
        els.imageLightbox.addEventListener('click', onImageLightboxClick);
        els.messageInput.addEventListener('paste', onComposerPaste);
        document.addEventListener('dragenter', onDocumentDragEnter);
        document.addEventListener('dragover', onDocumentDragOver);
        document.addEventListener('dragleave', onDocumentDragLeave);
        document.addEventListener('drop', onDocumentDrop);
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
        state.features = {
            images: Boolean(catalog.capabilities && catalog.capabilities.images),
            history: Boolean(catalog.capabilities && catalog.capabilities.history),
            streaming: Boolean(catalog.capabilities && catalog.capabilities.streaming)
        };
        state.ready = true;
        applyFeatureAvailability();
        if (state.features.history) {
            state.historyBadgeSeenAt = readHistoryBadgeSeenAt();
            refreshHistoryRecords({ render: false });
        }

        renderSubjectNavigation();
        renderModuleNavigation();
        updateComposerForMode();
        renderEmptyState();
        renderMessages();
        updateCharCount();
        updateSendState();
    }

    function applyFeatureAvailability() {
        const hasImages = Boolean(state.features.images);
        const hasHistory = Boolean(state.features.history);
        els.imageButton.hidden = !hasImages;
        els.historyButton.hidden = !hasHistory;
        els.disclaimerText.textContent = hasImages
            ? '支持文字、拍照或上传题目图片 · 回答由 AI 模型生成，仅供学习参考，请核对关键结论。'
            : '回答由 AI 模型生成，仅供学习参考，请核对关键结论。';
        if (!hasImages) {
            state.attachment = null;
            state.attachmentBusy = false;
            els.imageInput.value = '';
            els.cameraInput.value = '';
            renderAttachmentPreview();
        }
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
            state.historyId = null;
            state.attachmentBusy = false;
            clearAttachment();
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
        if (state.historyOpen) {
            closeHistoryDrawer(false);
        }
        state.messages = [];
        state.conversationId = null;
        state.historyId = null;
        state.attachmentBusy = false;
        state.streamingActive = false;
        state.streamingMessage = null;
        state.pendingLabel = '';
        clearStreamingRenderTimer();
        clearAttachment();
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
        if (state.photoMenuOpen) {
            closePhotoMenu(false);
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

    // ================================ 传题来源：拍照 / 相册或文件 ================================

    function photoMenuWrap() {
        return els.imageButton.closest('.composer-attach-wrap');
    }

    function onImageButtonClick(event) {
        event.stopPropagation();
        if (!state.features.images || !state.ready || state.isSending || state.attachmentBusy) {
            return;
        }
        if (state.photoMenuOpen) {
            closePhotoMenu(true);
        } else {
            openPhotoMenu();
        }
    }

    function openPhotoMenu() {
        if (!state.features.images || !state.ready || state.isSending || state.attachmentBusy) {
            return;
        }
        if (state.moduleMenuOpen) {
            closeModuleMenu(false);
        }
        state.photoMenuOpen = true;
        els.photoMenu.hidden = false;
        // Keep the upward popover inside the viewport on narrow phones even though the attach
        // button sits after the module chip rather than at the left edge.
        const wrapRect = els.imageButton.getBoundingClientRect();
        const menuWidth = els.photoMenu.offsetWidth;
        const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
        const clampedLeft = Math.max(12, Math.min(wrapRect.left, viewportWidth - menuWidth - 12));
        els.photoMenu.style.left = `${Math.round(clampedLeft - wrapRect.left)}px`;
        els.imageButton.setAttribute('aria-expanded', 'true');
        window.requestAnimationFrame(() => {
            if (state.photoMenuOpen) {
                els.photoCameraButton.focus({ preventScroll: true });
            }
        });
    }

    function closePhotoMenu(returnFocus) {
        if (!state.photoMenuOpen) {
            return;
        }
        state.photoMenuOpen = false;
        els.photoMenu.hidden = true;
        els.imageButton.setAttribute('aria-expanded', 'false');
        if (returnFocus && !els.imageButton.disabled && !els.imageButton.hidden && state.ready) {
            els.imageButton.focus({ preventScroll: true });
        }
    }

    function prefersNativeCameraCapture() {
        const ua = navigator.userAgent || '';
        if (/Android|iPhone|iPad|iPod|Mobile|HarmonyOS|Windows Phone/i.test(ua)) {
            return true;
        }
        // iPadOS may report a Macintosh UA while still being touch-first; prefer its native camera there.
        return /Macintosh/i.test(ua) && navigator.maxTouchPoints > 1 && window.matchMedia('(pointer: coarse)').matches;
    }

    function cameraCaptureSupported() {
        return typeof navigator.mediaDevices?.getUserMedia === 'function';
    }

    function choosePhotoSource(source) {
        if (!state.features.images || !state.ready || state.isSending || state.attachmentBusy) {
            closePhotoMenu(false);
            return;
        }
        if (source === 'upload') {
            // Keep the native gallery/file picker call in the same user gesture as the menu click.
            closePhotoMenu(true);
            els.imageInput.click();
            return;
        }
        if (prefersNativeCameraCapture()) {
            // Phones/tablets: native capture input can open the rear camera directly (mobile flow preserved).
            closePhotoMenu(true);
            els.cameraInput.click();
            return;
        }
        // Desktop/laptop: open an in-page webcam preview using getUserMedia instead of a file chooser.
        closePhotoMenu(false);
        if (!cameraCaptureSupported()) {
            toast('当前浏览器无法打开电脑摄像头，请从“相册或文件选择”添加图片。', 'info');
            els.imageButton.focus({ preventScroll: true });
            return;
        }
        void openCameraCaptureModal();
    }

    function stopVideoStream(stream) {
        if (!stream) {
            return;
        }
        for (const track of stream.getTracks()) {
            try {
                track.stop();
            } catch (error) {
                // A stream that has already ended can be stopped again safely.
            }
        }
    }

    function stopCameraStream() {
        if (state.cameraStream) {
            stopVideoStream(state.cameraStream);
            state.cameraStream = null;
        }
        if (els.cameraPreview) {
            try {
                els.cameraPreview.pause();
            } catch (error) {
                // Ignore pause errors for an uninitialized/ended media element.
            }
            els.cameraPreview.srcObject = null;
        }
    }

    function cameraErrorMessage(error) {
        const name = error && error.name ? error.name : '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
            return '未获得摄像头权限。请在浏览器地址栏允许本站访问摄像头后重试，或改从“相册或文件选择”。';
        }
        if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') {
            return '没有检测到可用摄像头。请连接或启用摄像头后重试，或改从“相册或文件选择”。';
        }
        if (name === 'NotReadableError' || name === 'TrackStartError') {
            return '摄像头暂时无法读取，可能被其他程序占用。请关闭占用摄像头的程序后重试。';
        }
        if (name === 'AbortError') {
            return '摄像头启动被中断，请重试或改从“相册或文件选择”。';
        }
        return '无法打开摄像头，请检查设备与浏览器权限后重试，或改从“相册或文件选择”。';
    }

    function closeCameraCaptureModal(returnFocus) {
        if (!state.cameraModalOpen) {
            stopCameraStream();
            return;
        }
        state.cameraModalOpen = false;
        state.cameraOpening = false;
        state.cameraSession += 1;
        stopCameraStream();
        els.cameraModal.hidden = true;
        els.cameraShutter.disabled = true;
        els.cameraLoading.hidden = false;
        const preferred = state.cameraReturnFocus;
        const canUsePreferred = preferred && document.contains(preferred) && !preferred.disabled && preferred.getClientRects().length > 0;
        const returnTarget = canUsePreferred ? preferred : els.imageButton;
        state.cameraReturnFocus = null;
        if (returnFocus && returnTarget && !returnTarget.hidden && !returnTarget.disabled) {
            returnTarget.focus({ preventScroll: true });
        }
    }

    async function openCameraCaptureModal() {
        if (state.cameraModalOpen || !cameraCaptureSupported()) {
            return;
        }
        if (!state.features.images || !state.ready || state.isSending || state.attachmentBusy) {
            return;
        }
        if (state.historyOpen) {
            closeHistoryDrawer(false);
        }
        if (state.moduleMenuOpen) {
            closeModuleMenu(false);
        }
        if (state.photoMenuOpen) {
            closePhotoMenu(false);
        }
        if (state.sidebarOpen) {
            setSidebarOpen(false);
        }
        state.cameraReturnFocus = els.imageButton;
        state.cameraSession += 1;
        const session = state.cameraSession;
        state.cameraModalOpen = true;
        state.cameraOpening = true;
        els.cameraLoading.hidden = false;
        els.cameraShutter.disabled = true;
        els.cameraPreview.srcObject = null;
        els.cameraModal.hidden = false;
        window.requestAnimationFrame(() => {
            if (state.cameraModalOpen) {
                els.cameraModalClose.focus({ preventScroll: true });
            }
        });
        try {
            let stream;
            try {
                stream = await navigator.mediaDevices.getUserMedia({
                    video: { width: { ideal: 1920 }, height: { ideal: 1080 } },
                    audio: false,
                });
            } catch (error) {
                if (error && (error.name === 'OverconstrainedError' || error.name === 'ConstraintNotSatisfiedError')) {
                    stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
                } else {
                    throw error;
                }
            }
            if (!state.cameraModalOpen || !state.cameraOpening || session !== state.cameraSession) {
                stopVideoStream(stream);
                return;
            }
            state.cameraStream = stream;
            els.cameraPreview.srcObject = stream;
            try {
                await els.cameraPreview.play();
            } catch (error) {
                // Muted inline playback normally succeeds; keep the stream attached for capture/close logic.
            }
            if (!state.cameraModalOpen || !state.cameraOpening || session !== state.cameraSession) {
                if (state.cameraStream === stream) {
                    stopCameraStream();
                } else {
                    stopVideoStream(stream);
                }
                return;
            }
            state.cameraOpening = false;
            els.cameraLoading.hidden = true;
            els.cameraShutter.disabled = false;
            els.cameraShutter.focus({ preventScroll: true });
        } catch (error) {
            if (!state.cameraModalOpen || session !== state.cameraSession) {
                return;
            }
            state.cameraOpening = false;
            closeCameraCaptureModal(true);
            toast(cameraErrorMessage(error), 'error');
        }
    }

    function captureCameraFrame() {
        if (!state.cameraModalOpen || state.cameraOpening || !state.cameraStream) {
            return;
        }
        const video = els.cameraPreview;
        const width = video.videoWidth;
        const height = video.videoHeight;
        if (!width || !height) {
            toast('摄像头画面还没准备好，请稍等片刻后再拍。', 'info');
            return;
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d');
        if (!context) {
            toast('当前浏览器无法截取摄像头画面，请改从“相册或文件选择”。', 'error');
            return;
        }
        context.drawImage(video, 0, 0, width, height);
        els.cameraShutter.disabled = true;
        const session = state.cameraSession;
        void (async () => {
            try {
                const blob = await canvasToBlob(canvas, 'image/jpeg', 0.92);
                if (!state.cameraModalOpen || session !== state.cameraSession) {
                    return;
                }
                if (!blob) {
                    els.cameraShutter.disabled = false;
                    toast('拍摄画面保存失败，请重试或改从“相册或文件选择”。', 'error');
                    return;
                }
                const stamp = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
                const file = new File([blob], `webcam-${stamp}.jpg`, { type: 'image/jpeg' });
                closeCameraCaptureModal(false);
                await acceptImageFile(file);
            } catch (error) {
                if (state.cameraModalOpen && session === state.cameraSession) {
                    els.cameraShutter.disabled = false;
                }
                toast('拍摄画面失败，请重试或改从“相册或文件选择”。', 'error');
            }
        })();
    }

    function onPhotoMenuClick(event) {
        if (!(event.target instanceof Element)) {
            return;
        }
        const item = event.target.closest('[data-photo-source]');
        if (!item || !els.photoMenu.contains(item)) {
            return;
        }
        event.stopPropagation();
        choosePhotoSource(item.dataset.photoSource);
    }

    function onPhotoMenuKeydown(event) {
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            closePhotoMenu(true);
            return;
        }
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'Home' && event.key !== 'End') {
            return;
        }
        const items = Array.from(els.photoMenu.querySelectorAll('[data-photo-source]'));
        if (!items.length) {
            return;
        }
        event.preventDefault();
        const current = items.indexOf(document.activeElement);
        let next;
        if (event.key === 'Home') {
            next = 0;
        } else if (event.key === 'End') {
            next = items.length - 1;
        } else if (event.key === 'ArrowUp') {
            next = (current - 1 + items.length) % items.length;
        } else {
            next = (current + 1) % items.length;
        }
        items[next].focus({ preventScroll: true });
    }

    function onPhotoMenuFocusOut(event) {
        if (!state.photoMenuOpen) {
            return;
        }
        // Ignore focus moving between items inside the menu; only close when focus left the wrapper.
        const next = event.relatedTarget;
        if (next instanceof Node && photoMenuWrap()?.contains(next)) {
            return;
        }
        window.setTimeout(() => {
            if (state.photoMenuOpen) {
                const wrap = photoMenuWrap();
                if (wrap && !wrap.contains(document.activeElement)) {
                    closePhotoMenu(false);
                }
            }
        }, 0);
    }

    function onDocumentClick(event) {
        if (state.photoMenuOpen) {
            const photoWrap = photoMenuWrap();
            const photoPath = typeof event.composedPath === 'function' ? event.composedPath() : [];
            if (!photoWrap || (!photoPath.includes(photoWrap) && !(event.target instanceof Node && photoWrap.contains(event.target)))) {
                closePhotoMenu(false);
            }
        }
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
        renderAttachmentPreview();
        updateHistoryButtonHint();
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
        if (state.isSending && !state.streamingActive) {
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

        if (message.image && typeof message.image.dataUrl === 'string') {
            const media = document.createElement('div');
            media.className = 'message-user-media';
            const imageButton = document.createElement('button');
            imageButton.type = 'button';
            imageButton.className = 'message-image';
            imageButton.setAttribute('aria-label', '查看上传的题目图片大图');
            const image = document.createElement('img');
            image.src = message.image.dataUrl;
            image.alt = `题目图片：${message.image.name || '上传的图片'}`;
            imageButton.append(image);
            imageButton.addEventListener('click', () => openImageLightbox(message.image.dataUrl, message.image.name));
            media.append(imageButton);
            if (typeof message.content === 'string' && message.content) {
                const note = document.createElement('div');
                note.className = 'user-bubble';
                note.textContent = message.content;
                media.append(note);
            }
            body.append(meta, media);
            if (message.recognized && (message.recognized.questionText || message.recognized.figureDescription)) {
                body.append(createRecognitionCard(message.recognized));
            } else if (message.pendingRecognition) {
                const pending = document.createElement('div');
                pending.className = 'recognized-pending';
                pending.setAttribute('role', 'status');
                const spinner = document.createElement('span');
                spinner.className = 'mini-spinner';
                spinner.setAttribute('aria-hidden', 'true');
                const label = document.createElement('span');
                label.textContent = '正在识别图片中的题目…';
                pending.append(spinner, label);
                body.append(pending);
            }
            article.append(body);
            return article;
        }

        const bubble = document.createElement('div');
        bubble.className = 'user-bubble';
        bubble.textContent = message.content;
        body.append(meta, bubble);
        article.append(body);
        return article;
    }

    function createRecognitionCard(recognized) {
        const card = document.createElement('div');
        card.className = 'recognized-card';
        const head = document.createElement('div');
        head.className = 'recognized-head';
        const headMain = document.createElement('span');
        headMain.className = 'recognized-head-main';
        const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        icon.setAttribute('viewBox', '0 0 24 24');
        icon.setAttribute('fill', 'none');
        icon.setAttribute('stroke', 'currentColor');
        icon.setAttribute('stroke-width', '1.8');
        icon.setAttribute('stroke-linecap', 'round');
        icon.setAttribute('stroke-linejoin', 'round');
        icon.setAttribute('aria-hidden', 'true');
        const iconPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        iconPath.setAttribute('d', 'M5 4h14v16H5zM8 8h8M8 12h8M8 16h5');
        icon.append(iconPath);
        const label = document.createElement('span');
        label.textContent = '识别出的题目';
        headMain.append(icon, label);
        head.append(headMain);
        if (recognized.subjectHint && recognized.subjectHint !== '其他') {
            const tag = document.createElement('span');
            tag.className = 'recognized-tag';
            tag.textContent = recognized.subjectHint;
            head.append(tag);
        }
        card.append(head);
        if (recognized.questionText) {
            const text = document.createElement('p');
            text.className = 'recognized-text';
            text.textContent = recognized.questionText;
            card.append(text);
        }
        if (recognized.figureDescription) {
            const figure = document.createElement('div');
            figure.className = 'recognized-figure';
            const figureLabel = document.createElement('span');
            figureLabel.className = 'recognized-figure-label';
            figureLabel.textContent = '图形说明';
            const figureText = document.createElement('span');
            figureText.textContent = recognized.figureDescription;
            figure.append(figureLabel, figureText);
            card.append(figure);
        }
        typesetMath(card);
        return card;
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
        const isStreaming = Boolean(message.streaming);
        const article = document.createElement('article');
        article.className = `message assistant${isStreaming ? ' streaming' : ''}`;
        if (isStreaming) {
            article.setAttribute('aria-busy', 'true');
        }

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
        bubble.className = `assistant-bubble markdown${isTeacherAnswer ? ' teacher-answer' : ''}${isStreaming ? ' is-streaming' : ''}`;
        renderMarkdown(bubble, message.content);
        typesetMath(bubble);

        body.append(meta, bubble);
        article.append(avatar, body);
        return article;
    }

    function createPendingMessage() {
        const pendingUser = state.messages[state.messages.length - 1];
        const pendingImage = Boolean(pendingUser && pendingUser.role === 'user' && pendingUser.image);
        const article = document.createElement('article');
        article.className = 'message assistant pending';
        article.setAttribute('aria-label', pendingImage ? '九科助教正在识别题目并生成回答' : '九科助教正在生成回答');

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
        let fallbackLabel;
        if (pendingImage) {
            fallbackLabel = state.teacherMode ? '正在识别图片并思考，请稍候…' : '正在识别题目并生成解析，请稍候…';
        } else {
            fallbackLabel = state.teacherMode ? '正在自由思考，请稍候…' : 'AI 正在思考，请稍候…';
        }
        const pendingLabel = state.pendingLabel || fallbackLabel;
        pendingText.textContent = pendingLabel;
        article.setAttribute('aria-label', state.pendingLabel || (pendingImage ? '九科助教正在识别题目并生成回答' : '九科助教正在生成回答'));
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
        const hasAttachment = Boolean(state.attachment);
        const disabled = !state.ready || state.isSending || state.attachmentBusy || (!hasText && !hasAttachment);
        els.sendButton.disabled = disabled;
        els.sendButton.classList.toggle('is-loading', state.isSending);
        els.sendButton.setAttribute('aria-busy', state.isSending ? 'true' : 'false');
        els.sendButton.setAttribute('aria-label', state.isSending
            ? '正在生成回答' : hasAttachment ? '发送图片题目' : '发送问题');
        els.sendButton.title = state.attachmentBusy
            ? '正在处理图片，请稍候' : hasAttachment ? '发送图片题目并开始解析' : '发送问题';
        const canSwitchModule = state.ready && !state.isSending && !state.teacherMode;
        els.composerModule.disabled = !canSwitchModule;
        els.historyButton.hidden = !state.features.history;
        els.imageButton.hidden = !state.features.images;
        els.imageButton.disabled = !state.features.images || !state.ready || state.isSending || state.attachmentBusy;
        els.imageButton.title = state.teacherMode ? '传题：拍照或选择图片（教师模式）' : '传题：拍照或选择图片';
        els.imageButton.setAttribute('aria-label', state.teacherMode ? '选择题目图片来源：拍照传题或上传图片，教师模式' : '选择题目图片来源：拍照传题或上传图片');
        if (!state.features.images || !state.ready || state.isSending || state.attachmentBusy) {
            closePhotoMenu(false);
            if (state.cameraModalOpen) {
                closeCameraCaptureModal(false);
            }
        }
        els.attachmentRemove.disabled = state.isSending || state.attachmentBusy;
        updateHistoryButtonHint();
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

    function clearStreamingRenderTimer() {
        if (streamRenderTimer !== null) {
            window.clearTimeout(streamRenderTimer);
            streamRenderTimer = null;
        }
    }

    function streamingBubbleElement() {
        return els.messageList.querySelector('.message.assistant.streaming .assistant-bubble');
    }

    function flushStreamingBubble() {
        const message = state.streamingMessage;
        if (!message) {
            return;
        }
        let bubble = streamingBubbleElement();
        if (!bubble) {
            renderMessages();
            bubble = streamingBubbleElement();
            if (!bubble) {
                return;
            }
        }
        // renderMarkdown appends into a fresh bubble; during streaming we reuse the same bubble,
        // so clear the previous partial render (including KaTeX nodes) before drawing the next frame.
        bubble.replaceChildren();
        // A chunk boundary can land in the middle of markdown syntax (for example a bare "##").
        // Hide such a marker-only tail until the next chunk completes or the final done frame renders.
        const displayContent = message.content.replace(/(^|\n)[ \t]*(?:#{1,6}|\*{1,3}|`{1,3}|_{1,3})[ \t]*$/, '$1');
        renderMarkdown(bubble, displayContent);
        typesetMath(bubble);
        bubble.classList.add('is-streaming');
        scrollToBottom('auto');
    }

    function scheduleStreamingRender() {
        if (streamRenderTimer !== null) {
            return;
        }
        streamRenderTimer = window.setTimeout(() => {
            streamRenderTimer = null;
            flushStreamingBubble();
        }, STREAM_RENDER_INTERVAL_MS);
    }

    function onStreamPhase(event) {
        if (!state.isSending || state.streamingActive) {
            return;
        }
        if (typeof event.label !== 'string' || !event.label) {
            return;
        }
        state.pendingLabel = event.label;
        const pendingText = els.messageList.querySelector('.message.pending .pending-text');
        const pendingArticle = els.messageList.querySelector('.message.pending');
        if (pendingText) {
            pendingText.textContent = state.pendingLabel;
        }
        if (pendingArticle) {
            pendingArticle.setAttribute('aria-label', state.pendingLabel);
        }
    }

    function onStreamRecognized(event) {
        if (!state.isSending || state.streamingActive) {
            return;
        }
        const recognized = normalizeRecognized(event.recognized);
        if (!recognized || (!recognized.questionText && !recognized.figureDescription)) {
            return;
        }
        const userMessage = [...state.messages].reverse().find((message) => message.role === 'user');
        if (!userMessage || !userMessage.image) {
            return;
        }
        userMessage.recognized = recognized;
        userMessage.pendingRecognition = false;
        renderMessages();
        scrollToBottom('auto');
    }

    function onStreamDelta(text) {
        if (!state.isSending || typeof text !== 'string' || !text) {
            return;
        }
        if (!state.streamingActive || !state.streamingMessage) {
            state.streamingActive = true;
            state.pendingLabel = '';
            // Even when OCR found no text (teacher image fallback), the image bubble must stop showing
            // its recognition spinner once the answer itself starts streaming.
            const pendingUserMessage = [...state.messages].reverse().find((message) => message.role === 'user');
            if (pendingUserMessage && pendingUserMessage.image) {
                pendingUserMessage.pendingRecognition = false;
            }
            const module = state.teacherMode ? null : activeModule();
            state.streamingMessage = {
                role: 'assistant',
                content: text,
                streaming: true,
                meta: {
                    mode: state.teacherMode ? 'teacher' : 'normal',
                    subjectName: module ? module.subjectName : '',
                    moduleName: module ? module.name : '',
                    blocked: false
                }
            };
            state.messages.push(state.streamingMessage);
            renderMessages();
            scrollToBottom('smooth');
            return;
        }
        state.streamingMessage.content += text;
        scheduleStreamingRender();
    }

    async function consumeChatStream(response, handlers) {
        if (!response.body || typeof response.body.getReader !== 'function') {
            const error = new Error('当前浏览器不支持流式读取，请更换浏览器后重试。');
            error.code = 'STREAM_UNSUPPORTED';
            throw error;
        }
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let donePayload = null;
        const handleLine = (rawLine) => {
            const line = rawLine.replace(/\r$/, '');
            if (!line.startsWith('data:')) {
                return;
            }
            const raw = line.slice(5).trim();
            if (!raw) {
                return;
            }
            let event;
            try {
                event = JSON.parse(raw);
            } catch (parseFailure) {
                const error = new Error('服务返回了无法识别的流式响应，请稍后重试。');
                error.code = 'STREAM_PROTOCOL_ERROR';
                throw error;
            }
            if (!event || typeof event !== 'object') {
                return;
            }
            if (event.type === 'phase') {
                handlers.onPhase(event);
            } else if (event.type === 'recognized') {
                handlers.onRecognized(event);
            } else if (event.type === 'delta' && typeof event.text === 'string') {
                handlers.onDelta(event.text);
            } else if (event.type === 'done') {
                donePayload = event;
            } else if (event.type === 'error') {
                const error = new Error(typeof event.message === 'string' && event.message
                    ? event.message : '服务暂时无法回答，请稍后重试。');
                error.code = typeof event.code === 'string' ? event.code : 'STREAM_ERROR';
                error.status = Number.isFinite(event.status) ? event.status : 0;
                throw error;
            }
        };
        try {
            while (true) {
                const { value, done } = await reader.read();
                if (done) {
                    break;
                }
                buffer += decoder.decode(value, { stream: true });
                let newlineIndex;
                while ((newlineIndex = buffer.indexOf('\n')) >= 0) {
                    const line = buffer.slice(0, newlineIndex);
                    buffer = buffer.slice(newlineIndex + 1);
                    handleLine(line);
                }
            }
            buffer += decoder.decode();
            if (buffer.trim()) {
                for (const line of buffer.split('\n')) {
                    handleLine(line);
                }
            }
        } finally {
            try {
                reader.releaseLock();
            } catch (releaseFailure) {
                // Stream already errored/cancelled; nothing to release.
            }
        }
        if (!donePayload) {
            const error = new Error('回答流提前结束，请稍后重试。');
            error.code = 'STREAM_INCOMPLETE';
            throw error;
        }
        return donePayload;
    }

    async function onSubmit(event) {
        event.preventDefault();
        if (!state.ready || state.isSending || state.attachmentBusy) {
            return;
        }
        const question = els.messageInput.value.trim();
        const attachment = state.attachment;
        if (attachment && !state.features.images) {
            toast('图片识题功能需要 Cloudflare 在线版支持。', 'info');
            return;
        }
        if (!question && !attachment) {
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

        const modeBeforeRequest = state.teacherMode;
        const useStream = Boolean(state.features.streaming);
        const headers = {};
        if (useStream) {
            headers.Accept = 'text/event-stream';
        }
        let requestBody;
        if (attachment) {
            const form = new FormData();
            if (state.conversationId) form.append('conversationId', state.conversationId);
            if (!state.teacherMode && module) form.append('moduleId', module.id);
            if (question) form.append('message', question);
            form.append('image', attachment.blob, attachment.name);
            requestBody = form;
        } else {
            headers['Content-Type'] = 'application/json';
            requestBody = JSON.stringify({
                conversationId: state.conversationId,
                moduleId: state.teacherMode ? null : module.id,
                message: question
            });
        }
        if (state.teacherMode && state.teacherToken) {
            headers['X-Teacher-Token'] = state.teacherToken;
        }

        const userMessage = { role: 'user', content: question };
        if (attachment) {
            userMessage.image = { dataUrl: attachment.dataUrl, name: attachment.name };
            userMessage.pendingRecognition = true;
        }
        state.messages.push(userMessage);
        state.isSending = true;
        state.streamingActive = false;
        state.streamingMessage = null;
        state.pendingLabel = attachment
            ? '正在上传并识别题目图片…'
            : (state.teacherMode ? '正在连接自由问答…' : '正在连接九科助教…');
        els.messageInput.value = '';
        state.attachment = null;
        els.imageInput.value = '';
        els.cameraInput.value = '';
        renderAttachmentPreview();
        adjustTextarea();
        updateCharCount();
        updateSendState();
        renderMessages();
        scrollToBottom('smooth');

        let data = null;
        let failure = null;
        try {
            const response = await fetch(useStream ? '/api/chat/stream' : '/api/chat', {
                method: 'POST',
                headers,
                body: requestBody
            });
            if (!response.ok) {
                const parsed = await readJson(response);
                failure = {
                    code: parsed && parsed.code ? parsed.code : 'REQUEST_FAILED',
                    message: parsed && typeof parsed.message === 'string'
                        ? parsed.message : `请求失败（HTTP ${response.status}），请稍后重试。`,
                    status: response.status
                };
            } else if (useStream && !(response.headers.get('content-type') || '').toLowerCase().includes('text/event-stream')) {
                // Defensive fallback if an intermediate proxy ever returns plain JSON for a stream request.
                const parsed = await readJson(response);
                if (parsed && typeof parsed.answer === 'string' && parsed.answer) {
                    data = parsed;
                } else {
                    failure = { code: 'INVALID_RESPONSE', message: '服务返回了无法识别的响应，请稍后重试。' };
                }
            } else if (useStream) {
                data = await consumeChatStream(response, {
                    onPhase: onStreamPhase,
                    onRecognized: onStreamRecognized,
                    onDelta: onStreamDelta
                });
            } else {
                const parsed = await readJson(response);
                if (!parsed || typeof parsed.answer !== 'string' || !parsed.answer) {
                    failure = { code: 'INVALID_RESPONSE', message: '服务返回了无法识别的响应，请稍后重试。' };
                } else {
                    data = parsed;
                }
            }
        } catch (error) {
            const hasCode = error && typeof error.code === 'string';
            failure = {
                code: hasCode ? error.code : 'NETWORK_ERROR',
                message: hasCode && typeof error.message === 'string' && error.message
                    ? error.message : '无法连接答疑服务，请检查网络后重试。',
                status: error && Number.isFinite(error.status) ? error.status : 0
            };
        }

        if (failure) {
            state.isSending = false;
            state.streamingActive = false;
            state.streamingMessage = null;
            state.pendingLabel = '';
            updateSendState();
            handleSendFailure(failure, question, modeBeforeRequest, attachment);
            return;
        }

        clearStreamingRenderTimer();
        if (attachment) {
            userMessage.recognized = normalizeRecognized(data.recognized);
            userMessage.pendingRecognition = false;
        }
        state.conversationId = typeof data.conversationId === 'string' && data.conversationId
            ? data.conversationId : state.conversationId;
        const assistantMeta = {
            mode: data.mode === 'teacher' ? 'teacher' : 'normal',
            subjectName: data.subjectName || '',
            moduleName: data.moduleName || '',
            blocked: Boolean(data.blocked)
        };
        if (state.streamingMessage) {
            state.streamingMessage.content = data.answer;
            state.streamingMessage.meta = assistantMeta;
            delete state.streamingMessage.streaming;
        } else {
            state.messages.push({ role: 'assistant', content: data.answer, meta: assistantMeta });
        }
        state.streamingActive = false;
        state.streamingMessage = null;
        state.pendingLabel = '';
        await persistCurrentConversation();
        state.isSending = false;
        updateSendState();
        renderMessages();
        scrollToBottom('smooth');
    }

    function resetComposerAfterFailedSend(originalQuestion, originalAttachment) {
        if (!els.messageInput.value.trim() && originalQuestion) {
            els.messageInput.value = originalQuestion;
        }
        if (originalAttachment && !state.attachment) {
            state.attachment = originalAttachment;
        }
        adjustTextarea();
        updateCharCount();
        renderAttachmentPreview();
        updateSendState();
    }

    function handleSendFailure(failure, originalQuestion, modeBeforeRequest, originalAttachment = null) {
        clearStreamingRenderTimer();
        state.streamingActive = false;
        state.streamingMessage = null;
        state.pendingLabel = '';
        if (failure.code === 'TEACHER_SESSION_EXPIRED') {
            leaveTeacherModeLocally();
            renderMessages();
            resetComposerAfterFailedSend(originalQuestion, originalAttachment);
            toast('教师授权已失效，已恢复九科限制，请重新输入密码。', 'error');
            return;
        }
        // Remove the in-flight user turn and any partially streamed assistant bubble together.
        for (let index = state.messages.length - 1; index >= 0; index -= 1) {
            if (state.messages[index].role === 'user') {
                state.messages.splice(index);
                break;
            }
        }
        renderMessages();
        resetComposerAfterFailedSend(originalQuestion, originalAttachment);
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
            state.historyId = null;
            state.attachment = null;
            state.attachmentBusy = false;
            els.imageInput.value = '';
            els.cameraInput.value = '';
            if (state.historyOpen) {
                closeHistoryDrawer(false);
            }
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
        state.historyId = null;
        state.messages = [];
        state.isSending = false;
        state.attachment = null;
        state.attachmentBusy = false;
        els.imageInput.value = '';
        els.cameraInput.value = '';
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

    function trapFocusIn(container, event) {
        const focusable = Array.from(container.querySelectorAll(
            'button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
        )).filter((element) => element.offsetParent !== null);
        if (focusable.length === 0) {
            return;
        }
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && (document.activeElement === first || !container.contains(document.activeElement))) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && (document.activeElement === last || !container.contains(document.activeElement))) {
            event.preventDefault();
            first.focus();
        }
    }

    function onGlobalKeydown(event) {
        if (event.key === 'Escape') {
            if (state.cameraModalOpen) {
                event.preventDefault();
                closeCameraCaptureModal(true);
                return;
            }
            if (!els.teacherModal.hidden) {
                if (!state.isLoggingIn) {
                    event.preventDefault();
                    closeTeacherModal();
                }
                return;
            }
            if (state.lightboxOpen) {
                event.preventDefault();
                closeImageLightbox();
                return;
            }
            if (state.historyOpen) {
                event.preventDefault();
                closeHistoryDrawer(true);
                return;
            }
            if (state.photoMenuOpen) {
                event.preventDefault();
                closePhotoMenu(true);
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
        if (event.key !== 'Tab') {
            return;
        }
        if (state.cameraModalOpen) {
            trapFocusIn(els.cameraModal, event);
        } else if (!els.teacherModal.hidden) {
            trapFocusIn(els.teacherModal, event);
        } else if (state.lightboxOpen) {
            trapFocusIn(els.imageLightbox, event);
        } else if (state.historyOpen) {
            trapFocusIn(els.historyDrawer, event);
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


    // ================================ 历史对话（IndexedDB）与题目图片 ================================

    const HISTORY_BADGE_SEEN_KEY = 'gaokao.historyBadgeSeenAt';
    const HISTORY_DB_NAME = 'gaokao-ai-history';
    const HISTORY_STORE_NAME = 'conversations';
    const MAX_HISTORY_RECORDS = 60;
    const MAX_IMAGE_SOURCE_BYTES = 25 * 1024 * 1024;
    const HISTORY_IMAGE_PATTERN = /^data:image\/(?:jpeg|png|webp);base64,/;
    let historyDbPromise = null;
    let historyStorageWarned = false;
    let historyArmTimer = null;
    let attachmentSequence = 0;

    function openHistoryDb() {
        if (historyDbPromise) {
            return historyDbPromise;
        }
        historyDbPromise = new Promise((resolve, reject) => {
            if (!window.indexedDB) {
                reject(new Error('IndexedDB is unavailable'));
                return;
            }
            let request;
            try {
                request = window.indexedDB.open(HISTORY_DB_NAME, 1);
            } catch (error) {
                reject(error);
                return;
            }
            request.onupgradeneeded = () => {
                const db = request.result;
                if (!db.objectStoreNames.contains(HISTORY_STORE_NAME)) {
                    const store = db.createObjectStore(HISTORY_STORE_NAME, { keyPath: 'id' });
                    store.createIndex('updatedAt', 'updatedAt', { unique: false });
                }
            };
            request.onsuccess = () => {
                const db = request.result;
                db.onversionchange = () => db.close();
                resolve(db);
            };
            request.onerror = () => reject(request.error || new Error('无法打开历史记录数据库'));
            request.onblocked = () => reject(new Error('历史记录数据库被其他页面占用'));
        });
        historyDbPromise.catch(() => {
            historyDbPromise = null;
        });
        return historyDbPromise;
    }

    function idbRequestResult(request) {
        return new Promise((resolve, reject) => {
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error || new Error('历史记录读写失败'));
        });
    }

    function idbTransactionDone(transaction) {
        return new Promise((resolve, reject) => {
            transaction.oncomplete = () => resolve();
            transaction.onerror = () => reject(transaction.error || new Error('历史记录读写失败'));
            transaction.onabort = () => reject(transaction.error || new Error('历史记录读写被中断'));
        });
    }

    function warnHistoryStorage(error) {
        console.warn('History storage unavailable:', error);
        if (!historyStorageWarned) {
            historyStorageWarned = true;
            toast('历史记录暂时无法读写此浏览器，但仍可正常对话。', 'info');
        }
    }

    async function getAllHistoryRecords() {
        const db = await openHistoryDb();
        const transaction = db.transaction(HISTORY_STORE_NAME, 'readonly');
        const records = await idbRequestResult(transaction.objectStore(HISTORY_STORE_NAME).getAll());
        return Array.isArray(records) ? records : [];
    }

    async function pruneHistoryDb(db) {
        const transaction = db.transaction(HISTORY_STORE_NAME, 'readonly');
        const all = await idbRequestResult(transaction.objectStore(HISTORY_STORE_NAME).getAll());
        if (all.length <= MAX_HISTORY_RECORDS) {
            return;
        }
        all.sort((a, b) => (a.updatedAt || 0) - (b.updatedAt || 0));
        const extras = all.slice(0, all.length - MAX_HISTORY_RECORDS);
        const cleanup = db.transaction(HISTORY_STORE_NAME, 'readwrite');
        const done = idbTransactionDone(cleanup);
        for (const item of extras) {
            if (item && item.id) {
                cleanup.objectStore(HISTORY_STORE_NAME).delete(item.id);
            }
        }
        await done;
    }

    async function historyPutRecord(record) {
        const db = await openHistoryDb();
        const transaction = db.transaction(HISTORY_STORE_NAME, 'readwrite');
        const done = idbTransactionDone(transaction);
        transaction.objectStore(HISTORY_STORE_NAME).put(record);
        await done;
        await pruneHistoryDb(db);
    }

    async function historyDeleteRecordsFromDb(ids) {
        const db = await openHistoryDb();
        const transaction = db.transaction(HISTORY_STORE_NAME, 'readwrite');
        const done = idbTransactionDone(transaction);
        for (const id of ids) {
            transaction.objectStore(HISTORY_STORE_NAME).delete(id);
        }
        await done;
    }

    async function historyClearDb() {
        const db = await openHistoryDb();
        const transaction = db.transaction(HISTORY_STORE_NAME, 'readwrite');
        const done = idbTransactionDone(transaction);
        transaction.objectStore(HISTORY_STORE_NAME).clear();
        await done;
    }

    async function refreshHistoryRecords(options = {}) {
        const shouldRender = options.render !== false;
        state.historyLoading = true;
        try {
            const records = await getAllHistoryRecords();
            state.historyRecords = records
                .filter((record) => record && typeof record.id === 'string' && Array.isArray(record.messages))
                .map((record) => normalizeHistoryRecord(record))
                .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
        } catch (error) {
            state.historyRecords = [];
            warnHistoryStorage(error);
        } finally {
            state.historyLoading = false;
            if (state.historyOpen) {
                // Records refreshed while the drawer is open are already being viewed; mark them read.
                markHistoryBadgeSeen();
            }
            updateHistoryCount();
            if (shouldRender && state.historyOpen) {
                renderHistoryList();
            }
        }
    }

    function updateHistoryButtonHint() {
        if (!els.historyButton) {
            return;
        }
        let hint;
        if (state.isSending) {
            hint = '请等待当前回答完成后再查看历史对话';
        } else if (state.attachmentBusy) {
            hint = '正在处理图片，请稍候';
        } else if (state.historyRecords.length > 0) {
            hint = state.teacherMode
                ? `查看本机历史对话（${state.historyRecords.length} 条，当前为教师模式）`
                : `查看本机历史对话（${state.historyRecords.length} 条）`;
        } else {
            hint = state.teacherMode ? '查看本机历史对话（教师模式）' : '查看本机历史对话';
        }
        els.historyButton.title = hint;
    }

    function readHistoryBadgeSeenAt() {
        const raw = safeStorageGet(HISTORY_BADGE_SEEN_KEY);
        const value = Number(raw);
        return Number.isFinite(value) && value > 0 ? value : 0;
    }

    function historyNewRecordCount() {
        return state.historyRecords.reduce((count, record) => {
            const createdAt = Number(record && record.createdAt);
            return count + (Number.isFinite(createdAt) && createdAt > state.historyBadgeSeenAt ? 1 : 0);
        }, 0);
    }

    function markHistoryBadgeSeen() {
        // A record is "seen" once the drawer has been opened after it was created. Using createdAt (not
        // updatedAt) means continuing an old conversation does not re-light the badge as a new record.
        const newestCreatedAt = state.historyRecords.reduce((max, record) => {
            const createdAt = Number(record && record.createdAt);
            return Number.isFinite(createdAt) ? Math.max(max, createdAt) : max;
        }, 0);
        if (state.historyBadgeSeenAt !== newestCreatedAt) {
            state.historyBadgeSeenAt = newestCreatedAt;
            safeStorageSet(HISTORY_BADGE_SEEN_KEY, String(newestCreatedAt));
        }
    }

    function updateHistoryCount() {
        const unseenCount = historyNewRecordCount();
        if (els.historyCount) {
            els.historyCount.textContent = unseenCount > 99 ? '99+' : String(unseenCount);
            // Opening the history drawer clears the badge permanently for existing records. Closing the
            // drawer must not restore it; only newly created records later increase unseenCount again.
            els.historyCount.hidden = unseenCount === 0 || state.historyOpen;
        }
        updateHistoryButtonHint();
    }

    function onHistoryButtonClick() {
        if (!state.features.history) {
            toast('历史对话功能需要 Cloudflare 在线版支持。', 'info');
            return;
        }
        if (!state.ready) {
            toast('学科模块尚未加载完成，请稍后重试。', 'info');
            return;
        }
        if (state.isSending) {
            toast('请等待当前回答完成后再查看历史对话。', 'info');
            return;
        }
        if (state.attachmentBusy) {
            toast('正在处理图片，请稍候。', 'info');
            return;
        }
        openHistoryDrawer();
    }

    function openHistoryDrawer() {
        if (state.historyOpen) {
            return;
        }
        closeModuleMenu(false);
        if (state.photoMenuOpen) {
            closePhotoMenu(false);
        }
        if (state.sidebarOpen) {
            setSidebarOpen(false);
        }
        clearTimeout(historyArmTimer);
        historyArmTimer = null;
        state.historyOpen = true;
        markHistoryBadgeSeen();
        updateHistoryCount();
        state.historySearch = '';
        state.historyArmedDeleteId = null;
        state.historyClearArmed = false;
        els.historySearch.value = '';
        els.historyButton.setAttribute('aria-expanded', 'true');
        els.historyBackdrop.hidden = false;
        els.historyDrawer.hidden = false;
        void els.historyDrawer.offsetWidth;
        els.historyBackdrop.classList.add('visible');
        els.historyDrawer.classList.add('open');
        renderHistoryList();
        refreshHistoryRecords({ render: true });
        window.setTimeout(() => {
            if (state.historyOpen) {
                els.historySearch.focus({ preventScroll: true });
            }
        }, 90);
    }

    function closeHistoryDrawer(returnFocus) {
        if (!state.historyOpen) {
            return;
        }
        clearTimeout(historyArmTimer);
        historyArmTimer = null;
        state.historyOpen = false;
        state.historyArmedDeleteId = null;
        state.historyClearArmed = false;
        els.historyDrawer.classList.remove('open');
        els.historyBackdrop.classList.remove('visible');
        els.historyDrawer.hidden = true;
        els.historyBackdrop.hidden = true;
        els.historyButton.setAttribute('aria-expanded', 'false');
        els.historyList.replaceChildren();
        updateHistoryCount();
        if (returnFocus && state.ready) {
            els.historyButton.focus({ preventScroll: true });
        }
    }

    function resetHistoryArming() {
        clearTimeout(historyArmTimer);
        historyArmTimer = null;
        state.historyArmedDeleteId = null;
        state.historyClearArmed = false;
    }

    function armHistoryResetTimer() {
        clearTimeout(historyArmTimer);
        historyArmTimer = window.setTimeout(() => {
            historyArmTimer = null;
            state.historyArmedDeleteId = null;
            state.historyClearArmed = false;
            if (state.historyOpen) {
                renderHistoryList();
            }
        }, 4200);
    }

    function onHistorySearchInput() {
        state.historySearch = els.historySearch.value;
        resetHistoryArming();
        renderHistoryList();
    }

    function historyGroupLabel(timestamp) {
        const date = new Date(timestamp);
        if (Number.isNaN(date.getTime())) {
            return '更早';
        }
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const yesterday = new Date(today.getTime());
        yesterday.setDate(yesterday.getDate() - 1);
        const day = new Date(date.getTime());
        day.setHours(0, 0, 0, 0);
        if (day.getTime() === today.getTime()) {
            return '今天';
        }
        if (day.getTime() === yesterday.getTime()) {
            return '昨天';
        }
        return '更早';
    }

    function formatHistoryItemTime(timestamp, groupLabel) {
        const date = new Date(timestamp);
        if (Number.isNaN(date.getTime())) {
            return '';
        }
        const hours = String(date.getHours()).padStart(2, '0');
        const minutes = String(date.getMinutes()).padStart(2, '0');
        if (groupLabel === '今天' || groupLabel === '昨天') {
            return `${hours}:${minutes}`;
        }
        return `${date.getMonth() + 1}月${date.getDate()}日`;
    }

    function historySearchText(record) {
        const pieces = [record.title || '', record.subjectName || '', record.moduleName || ''];
        for (const message of record.messages || []) {
            if (!message) {
                continue;
            }
            if (typeof message.content === 'string') {
                pieces.push(message.content);
            }
            if (message.recognized) {
                pieces.push(message.recognized.questionText || '', message.recognized.figureDescription || '');
            }
        }
        return pieces.join(' ').toLowerCase();
    }

    function conversationPreview(record) {
        const messages = Array.isArray(record.messages) ? record.messages : [];
        const lastAssistant = [...messages].reverse().find((message) => message && message.role === 'assistant');
        let raw = lastAssistant && typeof lastAssistant.content === 'string' ? lastAssistant.content : '';
        if (!raw) {
            const firstUser = messages.find((message) => message && message.role === 'user');
            if (firstUser) {
                raw = (firstUser.recognized && firstUser.recognized.questionText) || firstUser.content || '包含题目图片';
            }
        }
        raw = stripMathForSummary(raw);
        if (!raw) {
            return '包含题目图片，等待继续提问';
        }
        return raw.length > 74 ? `${raw.slice(0, 74)}…` : raw;
    }

    function stripMathForSummary(text) {
        return String(text || '')
            .replace(/```[\s\S]*?```/g, ' [公式/代码] ')
            .replace(/\\frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, '($1)/($2)')
            .replace(/\\sqrt\s*\{([^{}]*)\}/g, '√($1)')
            .replace(/\\left|\\right/g, '')
            .replace(/\\[()\[\]]/g, ' ')
            .replace(/\\[a-zA-Z]+/g, ' ')
            .replace(/\\/g, ' ')
            .replace(/[{}^_$]/g, ' ')
            .replace(/[#>*`~]/g, ' ')
            .replace(/\s+/g, ' ')
            .replace(/\s+([，。；：？！、）】])/g, '$1')
            .replace(/([（【])\s+/g, '$1')
            .trim();
    }

    function createHistoryEmptyState(query) {
        const wrapper = document.createElement('div');
        wrapper.className = 'history-empty';
        wrapper.setAttribute('role', 'status');
        const icon = document.createElement('div');
        icon.className = 'history-empty-icon';
        icon.setAttribute('aria-hidden', 'true');
        icon.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/><path d="M12 7.5V12l3 2"/></svg>';
        const title = document.createElement('p');
        title.className = 'history-empty-title';
        const desc = document.createElement('p');
        desc.className = 'history-empty-desc';
        if (query) {
            title.textContent = '没有找到相关对话';
            desc.textContent = '换个关键词试试，或清空搜索查看全部记录。';
        } else {
            title.textContent = '还没有历史对话';
            desc.textContent = '在正常或教师模式下提问、上传题目图片，回答成功后会自动保存在这里，仅保存在当前浏览器；教师模式记录需开启教师模式后查看。';
        }
        wrapper.append(icon, title, desc);
        return wrapper;
    }

    function buildHistoryItem(record, groupLabel) {
        const isTeacherRecord = record.mode === 'teacher';
        const isCompatibleMode = isTeacherRecord === Boolean(state.teacherMode);
        const maskTeacherContent = isTeacherRecord && !state.teacherMode;
        const displayTitle = maskTeacherContent ? '教师模式对话' : (record.title || '未命名对话');
        const item = document.createElement('article');
        item.className = `history-item${record.id === state.historyId ? ' is-active' : ''}${isCompatibleMode ? '' : ' is-locked'}${isTeacherRecord ? ' is-teacher-history' : ''}`;
        item.setAttribute('role', 'listitem');
        item.dataset.historyId = record.id;

        const openButton = document.createElement('button');
        openButton.type = 'button';
        openButton.className = 'history-open';
        openButton.dataset.action = 'open';
        openButton.dataset.historyId = record.id;
        openButton.setAttribute('aria-label', maskTeacherContent
            ? '教师模式对话，开启教师模式后可查看'
            : isCompatibleMode
                ? `打开历史对话：${displayTitle}`
                : `正常模式历史对话，退出教师模式后可查看：${displayTitle}`);

        const title = document.createElement('span');
        title.className = 'history-item-title';
        title.textContent = displayTitle;

        const meta = document.createElement('span');
        meta.className = 'history-item-meta';
        const tag = document.createElement('span');
        tag.className = `history-tag${isTeacherRecord ? ' is-teacher' : ''}`;
        const moduleLabel = isTeacherRecord
            ? '教师模式 · 自由问答'
            : ([record.subjectName, record.moduleName].filter(Boolean).join(' · ') || '历史对话');
        tag.textContent = moduleLabel;
        tag.title = moduleLabel;
        const questionCount = record.messages.filter((message) => message && message.role === 'user').length;
        const count = document.createElement('span');
        count.textContent = `${questionCount} 个问题`;
        meta.append(tag, count);
        if (record.messages.some((message) => message && message.image)) {
            const imageFlag = document.createElement('span');
            imageFlag.className = 'history-image-flag';
            imageFlag.textContent = '含图片';
            meta.append(imageFlag);
        }
        if (!isCompatibleMode) {
            const lockFlag = document.createElement('span');
            lockFlag.className = 'history-lock-flag';
            lockFlag.textContent = isTeacherRecord ? '需开启教师模式' : '需退出教师模式';
            meta.append(lockFlag);
        }
        const time = document.createElement('span');
        time.className = 'history-time';
        time.textContent = formatHistoryItemTime(record.updatedAt, groupLabel);
        meta.append(time);

        const preview = document.createElement('p');
        preview.className = 'history-item-preview';
        preview.textContent = maskTeacherContent ? '开启教师模式后可查看并继续此对话。' : conversationPreview(record);

        openButton.append(title, meta, preview);

        const deleteButton = document.createElement('button');
        deleteButton.type = 'button';
        deleteButton.className = 'history-delete';
        deleteButton.dataset.action = 'delete';
        deleteButton.dataset.historyId = record.id;
        const armed = state.historyArmedDeleteId === record.id;
        deleteButton.classList.toggle('is-armed', armed);
        deleteButton.textContent = armed ? '确认删除' : '删除';
        deleteButton.setAttribute('aria-label', armed ? `再次点击确认删除：${displayTitle}` : `删除历史对话：${displayTitle}`);
        item.append(openButton, deleteButton);
        return item;
    }

    function renderHistoryList() {
        if (!state.historyOpen) {
            return;
        }
        const query = state.historySearch.trim().toLowerCase();
        const records = state.historyRecords.filter((record) => {
            if (!query) {
                return true;
            }
            // Do not leak locked teacher-mode content through search matches while in normal mode.
            const searchCorpus = record.mode === 'teacher' && !state.teacherMode
                ? '教师模式对话 教师模式记录 需开启教师模式后查看'
                : historySearchText(record);
            return searchCorpus.toLowerCase().includes(query);
        });
        els.historyClear.disabled = state.historyRecords.length === 0 || state.isSending;
        els.historyClear.textContent = state.historyClearArmed ? '确认清空全部' : '清空全部';
        els.historyClear.classList.toggle('is-armed', state.historyClearArmed);
        els.historyList.replaceChildren();
        if (!records.length) {
            els.historyList.append(createHistoryEmptyState(query));
            return;
        }
        const groups = new Map();
        for (const record of records) {
            const label = historyGroupLabel(record.updatedAt);
            if (!groups.has(label)) {
                groups.set(label, []);
            }
            groups.get(label).push(record);
        }
        const fragment = document.createDocumentFragment();
        for (const [label, items] of groups) {
            const section = document.createElement('section');
            section.className = 'history-group';
            section.setAttribute('role', 'presentation');
            const heading = document.createElement('h3');
            heading.className = 'history-group-title';
            heading.textContent = label;
            section.append(heading);
            for (const record of items) {
                section.append(buildHistoryItem(record, label));
            }
            fragment.append(section);
        }
        els.historyList.append(fragment);
    }

    function onHistoryListClick(event) {
        const button = event.target instanceof Element ? event.target.closest('button[data-action]') : null;
        if (!button) {
            return;
        }
        const id = button.dataset.historyId;
        if (button.dataset.action === 'open') {
            openHistoryConversation(id);
        } else if (button.dataset.action === 'delete') {
            onHistoryDeleteRequest(id);
        }
    }

    function resetActiveConversationAfterDelete() {
        state.messages = [];
        state.conversationId = null;
        state.historyId = null;
        renderEmptyState();
        renderMessages();
        updateSendState();
    }

    async function onHistoryDeleteRequest(id) {
        if (state.isSending) {
            toast('请等待当前回答完成后再管理历史对话。', 'info');
            return;
        }
        const record = state.historyRecords.find((item) => item.id === id);
        if (!record) {
            return;
        }
        if (state.historyArmedDeleteId !== id) {
            resetHistoryArming();
            state.historyArmedDeleteId = id;
            renderHistoryList();
            armHistoryResetTimer();
            const button = Array.from(els.historyList.querySelectorAll('button[data-action="delete"]')).find((item) => item.dataset.historyId === id);
            if (button) {
                button.focus({ preventScroll: true });
            }
            return;
        }
        resetHistoryArming();
        try {
            await historyDeleteRecordsFromDb([id]);
        } catch (error) {
            warnHistoryStorage(error);
            toast('删除失败，请稍后重试。', 'error');
            return;
        }
        state.historyRecords = state.historyRecords.filter((item) => item.id !== id);
        if (state.historyId === id) {
            resetActiveConversationAfterDelete();
        }
        updateHistoryCount();
        if (state.historyOpen) {
            renderHistoryList();
            const nextButton = els.historyList.querySelector('button[data-action="open"]');
            if (nextButton) {
                nextButton.focus({ preventScroll: true });
            } else {
                els.historySearch.focus({ preventScroll: true });
            }
        }
        toast('已删除这条历史对话。', 'success');
    }

    async function onHistoryClearClick() {
        if (state.historyRecords.length === 0 || state.isSending) {
            return;
        }
        if (!state.historyClearArmed) {
            resetHistoryArming();
            state.historyClearArmed = true;
            renderHistoryList();
            armHistoryResetTimer();
            return;
        }
        resetHistoryArming();
        try {
            await historyClearDb();
        } catch (error) {
            warnHistoryStorage(error);
            toast('清空失败，请稍后重试。', 'error');
            return;
        }
        const hadActive = Boolean(state.historyId);
        state.historyRecords = [];
        markHistoryBadgeSeen();
        if (hadActive) {
            resetActiveConversationAfterDelete();
        }
        updateHistoryCount();
        if (state.historyOpen) {
            renderHistoryList();
        }
        toast('已清空本机历史对话。', 'success');
    }

    async function openHistoryConversation(id) {
        if (state.isSending) {
            toast('请等待当前回答完成后再打开历史对话。', 'info');
            return;
        }
        const record = state.historyRecords.find((item) => item.id === id);
        if (!record) {
            toast('这条历史对话已不存在。', 'info');
            refreshHistoryRecords({ render: true });
            return;
        }
        const isTeacherRecord = record.mode === 'teacher';
        if (isTeacherRecord && !state.teacherMode) {
            toast('这条记录来自教师模式，请先开启教师模式后再查看。', 'info');
            return;
        }
        if (!isTeacherRecord && state.teacherMode) {
            toast('这条记录来自正常模式，请先退出教师模式后再查看。', 'info');
            return;
        }
        const module = moduleById(record.moduleId);
        if (module) {
            state.activeModuleId = module.id;
            state.activeSubjectId = module.subjectId;
            state.lastModuleBySubject.set(module.subjectId, module.id);
            safeStorageSet('gaokao.module', module.id);
        }
        state.historyId = record.id;
        state.messages = cloneHistoryMessagesForRuntime(record.messages);
        state.conversationId = typeof record.conversationId === 'string' && record.conversationId
            ? record.conversationId : null;
        state.attachmentBusy = false;
        attachmentSequence += 1;
        els.imageInput.value = '';
        els.cameraInput.value = '';
        state.attachment = null;
        els.messageInput.value = '';
        adjustTextarea();
        renderAttachmentPreview();
        updateCharCount();
        closeHistoryDrawer(false);
        closeModuleMenu(false);
        renderSubjectNavigation();
        renderModuleNavigation();
        renderEmptyState();
        renderMessages();
        updateComposerForMode();
        updateSendState();
        scrollToBottom('auto');
        window.setTimeout(() => {
            if (!state.isSending) {
                els.messageInput.focus({ preventScroll: true });
            }
        }, 90);
    }

    function shortTitle(text, maxLength = 25) {
        const normalized = stripMathForSummary(text);
        if (!normalized) {
            return '';
        }
        return normalized.length > maxLength ? `${normalized.slice(0, maxLength)}…` : normalized;
    }

    function buildHistoryTitle(firstUser, module) {
        if (firstUser && firstUser.recognized) {
            const fromRecognized = shortTitle(firstUser.recognized.questionText || firstUser.recognized.figureDescription);
            if (fromRecognized) {
                return fromRecognized;
            }
        }
        if (firstUser && firstUser.content) {
            const fromText = shortTitle(firstUser.content);
            if (fromText) {
                return fromText;
            }
        }
        if (firstUser && firstUser.image) {
            return `图片题目 · ${(module && module.name) || (state.teacherMode ? '自由问答' : '学科提问')}`;
        }
        return '新的学习对话';
    }

    function generateHistoryId() {
        if (window.crypto && typeof window.crypto.randomUUID === 'function') {
            return window.crypto.randomUUID();
        }
        return `h-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    }

    function normalizeRecognized(raw) {
        if (!raw || typeof raw !== 'object') {
            return null;
        }
        const clip = (value, max) => (typeof value === 'string' ? value.slice(0, max) : '');
        return {
            questionText: clip(raw.questionText, 5000),
            figureDescription: clip(raw.figureDescription, 1800),
            subjectHint: clip(raw.subjectHint, 24),
        };
    }

    function normalizeImage(raw) {
        if (!raw || typeof raw !== 'object') {
            return null;
        }
        if (typeof raw.dataUrl !== 'string' || !HISTORY_IMAGE_PATTERN.test(raw.dataUrl)) {
            return null;
        }
        return {
            dataUrl: raw.dataUrl,
            name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.slice(0, 100) : '题目图片.jpg',
        };
    }

    function normalizeHistoryMessages(rawMessages) {
        if (!Array.isArray(rawMessages)) {
            return [];
        }
        const messages = [];
        for (const raw of rawMessages) {
            if (!raw || (raw.role !== 'user' && raw.role !== 'assistant') || typeof raw.content !== 'string') {
                continue;
            }
            if (raw.role === 'assistant') {
                const meta = raw.meta && typeof raw.meta === 'object' ? raw.meta : {};
                messages.push({
                    role: 'assistant',
                    content: raw.content.slice(0, 20000),
                    meta: {
                        mode: meta.mode === 'teacher' ? 'teacher' : 'normal',
                        subjectName: typeof meta.subjectName === 'string' ? meta.subjectName.slice(0, 60) : '',
                        moduleName: typeof meta.moduleName === 'string' ? meta.moduleName.slice(0, 60) : '',
                        blocked: Boolean(meta.blocked),
                    },
                });
                continue;
            }
            const image = normalizeImage(raw.image);
            const recognized = normalizeRecognized(raw.recognized);
            if (!raw.content && !image) {
                continue;
            }
            const message = { role: 'user', content: raw.content.slice(0, 5000) };
            if (image) {
                message.image = image;
            }
            if (recognized) {
                message.recognized = recognized;
            }
            messages.push(message);
        }
        return messages;
    }

    function normalizeHistoryRecord(record) {
        const messages = normalizeHistoryMessages(record.messages);
        const firstUser = messages.find((message) => message.role === 'user');
        const containsTeacherAnswer = messages.some((message) => message.role === 'assistant' && message.meta && message.meta.mode === 'teacher');
        return {
            id: String(record.id),
            mode: record.mode === 'teacher' || containsTeacherAnswer ? 'teacher' : 'normal',
            title: typeof record.title === 'string' && record.title.trim()
                ? record.title.slice(0, 80) : (shortTitle(firstUser && firstUser.content) || '历史对话'),
            createdAt: Number.isFinite(record.createdAt) ? record.createdAt : Date.now(),
            updatedAt: Number.isFinite(record.updatedAt) ? record.updatedAt : (Number.isFinite(record.createdAt) ? record.createdAt : Date.now()),
            moduleId: typeof record.moduleId === 'string' ? record.moduleId : null,
            subjectId: typeof record.subjectId === 'string' ? record.subjectId : null,
            subjectName: typeof record.subjectName === 'string' ? record.subjectName.slice(0, 60) : '',
            moduleName: typeof record.moduleName === 'string' ? record.moduleName.slice(0, 60) : '',
            conversationId: typeof record.conversationId === 'string' ? record.conversationId : null,
            messages,
        };
    }

    function cloneHistoryMessagesForRuntime(rawMessages) {
        return normalizeHistoryMessages(rawMessages);
    }

    function serializeHistoryUserMessage(message) {
        const copy = { role: 'user', content: typeof message.content === 'string' ? message.content : '' };
        if (message.image && typeof message.image.dataUrl === 'string') {
            copy.image = { dataUrl: message.image.dataUrl, name: message.image.name || '题目图片.jpg' };
        }
        if (message.recognized) {
            copy.recognized = normalizeRecognized(message.recognized);
        }
        return copy;
    }

    async function persistCurrentConversation() {
        if (state.messages.length === 0) {
            return;
        }
        const teacherMode = Boolean(state.teacherMode);
        const module = activeModule();
        if (!teacherMode && !module) {
            return;
        }
        const firstUser = state.messages.find((message) => message.role === 'user');
        if (!firstUser) {
            return;
        }
        const now = Date.now();
        const existing = state.historyId
            ? state.historyRecords.find((item) => item.id === state.historyId) : null;
        const id = state.historyId || generateHistoryId();
        const record = {
            id,
            mode: teacherMode ? 'teacher' : 'normal',
            title: existing && existing.title ? existing.title : buildHistoryTitle(firstUser, module),
            createdAt: existing ? existing.createdAt : now,
            updatedAt: now,
            moduleId: teacherMode ? null : module.id,
            subjectId: teacherMode ? null : module.subjectId,
            subjectName: teacherMode ? '' : module.subjectName,
            moduleName: teacherMode ? '' : module.name,
            conversationId: state.conversationId || null,
            messages: state.messages
                .filter((message) => message && (message.role === 'user' || message.role === 'assistant'))
                .map((message) => {
                    if (message.role === 'user') {
                        return serializeHistoryUserMessage(message);
                    }
                    const meta = message.meta || {};
                    return {
                        role: 'assistant',
                        content: message.content,
                        meta: {
                            mode: meta.mode === 'teacher' ? 'teacher' : 'normal',
                            subjectName: meta.subjectName || '',
                            moduleName: meta.moduleName || '',
                            blocked: Boolean(meta.blocked),
                        },
                    };
                }),
        };
        state.historyId = id;
        try {
            await historyPutRecord(record);
            const merged = [record, ...state.historyRecords.filter((item) => item.id !== id)]
                .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
            state.historyRecords = merged.slice(0, MAX_HISTORY_RECORDS);
            updateHistoryCount();
            if (state.historyOpen) {
                renderHistoryList();
            }
        } catch (error) {
            warnHistoryStorage(error);
        }
    }


    function renderAttachmentPreview() {
        if (!state.attachment) {
            els.composerAttachment.hidden = true;
            els.attachmentImage.removeAttribute('src');
            return;
        }
        const attachment = state.attachment;
        els.composerAttachment.hidden = false;
        els.attachmentImage.src = attachment.dataUrl;
        els.attachmentImage.alt = `待上传的题目图片预览：${attachment.name}`;
        const sizeKb = Math.max(1, Math.round((attachment.size || 0) / 1024));
        const dimensions = attachment.width && attachment.height ? `${attachment.width}×${attachment.height} · ` : '';
        const statusText = state.attachmentBusy
            ? '正在处理图片…'
            : state.teacherMode ? '将结合图片直接回答' : '将先识别题目，再给出解析';
        els.attachmentStatus.textContent = `${dimensions}${sizeKb} KB · ${statusText}`;
    }

    function clearAttachment() {
        attachmentSequence += 1;
        state.attachment = null;
        els.imageInput.value = '';
        els.cameraInput.value = '';
        renderAttachmentPreview();
    }

    function removeAttachmentAndFocus() {
        if (state.isSending || state.attachmentBusy) {
            return;
        }
        clearAttachment();
        updateSendState();
        els.messageInput.focus();
    }

    function consumeImagePickerInput(input) {
        const file = input.files && input.files[0];
        input.value = '';
        if (file) {
            acceptImageFile(file);
        }
    }

    function onImageInputChange() {
        consumeImagePickerInput(els.imageInput);
    }

    function onCameraInputChange() {
        consumeImagePickerInput(els.cameraInput);
    }

    function loadImageFromFile(file) {
        return new Promise((resolve, reject) => {
            let url;
            try {
                url = URL.createObjectURL(file);
            } catch (error) {
                reject(new Error('无法读取这张图片，请换一张图片重试。'));
                return;
            }
            const image = new Image();
            image.decoding = 'async';
            image.onload = () => resolve({ image, url });
            image.onerror = () => {
                URL.revokeObjectURL(url);
                reject(new Error('无法读取这张图片，请换一张 JPG、PNG 或 WebP 图片。'));
            };
            image.src = url;
        });
    }

    function canvasToBlob(canvas, type, quality) {
        return new Promise((resolve) => {
            try {
                canvas.toBlob((blob) => resolve(blob), type, quality);
            } catch (error) {
                resolve(null);
            }
        });
    }

    function blobToDataUrl(blob) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(new Error('图片读取失败，请重试。'));
            reader.readAsDataURL(blob);
        });
    }

    async function prepareImageAttachment(file) {
        if (file.size > MAX_IMAGE_SOURCE_BYTES) {
            throw new Error('图片超过 25MB，请选择小一点的图片或先裁剪。');
        }
        const loaded = await loadImageFromFile(file);
        try {
            const image = loaded.image;
            const width = image.naturalWidth || image.width;
            const height = image.naturalHeight || image.height;
            if (!width || !height) {
                throw new Error('图片尺寸异常，请换一张图片重试。');
            }
            const maxDimension = 1600;
            const scale = Math.min(1, maxDimension / width, maxDimension / height);
            const targetWidth = Math.max(1, Math.round(width * scale));
            const targetHeight = Math.max(1, Math.round(height * scale));
            const canvas = document.createElement('canvas');
            canvas.width = targetWidth;
            canvas.height = targetHeight;
            const context = canvas.getContext('2d');
            if (!context) {
                throw new Error('当前浏览器无法处理图片，请换一个浏览器重试。');
            }
            context.fillStyle = '#ffffff';
            context.fillRect(0, 0, targetWidth, targetHeight);
            context.imageSmoothingEnabled = true;
            context.imageSmoothingQuality = 'high';
            context.drawImage(image, 0, 0, targetWidth, targetHeight);
            let blob = await canvasToBlob(canvas, 'image/jpeg', 0.84);
            if (!blob) {
                throw new Error('图片压缩失败，请换一张图片重试。');
            }
            if (blob.size > 2.5 * 1024 * 1024) {
                blob = await canvasToBlob(canvas, 'image/jpeg', 0.7);
            }
            if (!blob || blob.size > 4 * 1024 * 1024) {
                throw new Error('图片压缩后仍然偏大，请裁剪画面后重试。');
            }
            const dataUrl = await blobToDataUrl(blob);
            const baseName = String(file.name || '题目图片').replace(/\.[^.]+$/, '').slice(0, 60) || '题目图片';
            return {
                blob,
                dataUrl,
                name: `${baseName}.jpg`,
                originalName: file.name || '',
                width: targetWidth,
                height: targetHeight,
                size: blob.size,
            };
        } finally {
            URL.revokeObjectURL(loaded.url);
        }
    }

    async function acceptImageFile(file) {
        if (!state.features.images) {
            toast('图片识题功能需要 Cloudflare 在线版支持。', 'info');
            return;
        }
        if (!state.ready) {
            toast('学科模块尚未加载完成，请稍后重试。', 'info');
            return;
        }
        if (state.isSending || state.attachmentBusy) {
            toast('请等待当前回答完成后再更换图片。', 'info');
            return;
        }
        if (!file || (file.type && !file.type.startsWith('image/'))) {
            toast('请选择图片文件（支持 JPG、PNG、WebP，或使用拍照传题）。', 'error');
            return;
        }
        const requestId = ++attachmentSequence;
        state.attachmentBusy = true;
        updateSendState();
        try {
            const prepared = await prepareImageAttachment(file);
            if (requestId !== attachmentSequence) {
                return;
            }
            state.attachmentBusy = false;
            state.attachment = prepared;
            renderAttachmentPreview();
            updateSendState();
            if (!els.messageInput.value.trim()) {
                els.messageInput.focus({ preventScroll: true });
            }
            toast(state.teacherMode ? '图片已添加，将结合图片直接回答。' : '图片已添加，将先识别题目再给出解析。', 'success');
        } catch (error) {
            if (requestId !== attachmentSequence) {
                return;
            }
            state.attachmentBusy = false;
            updateSendState();
            toast(error && error.message ? error.message : '图片处理失败，请换一张图片重试。', 'error');
        }
    }

    function onComposerPaste(event) {
        if (!state.features.images) {
            return;
        }
        const clipboard = event.clipboardData;
        if (!clipboard || !clipboard.items) {
            return;
        }
        const imageItem = Array.from(clipboard.items).find((item) => item.kind === 'file' && item.type.startsWith('image/'));
        if (!imageItem) {
            return;
        }
        if (!state.ready || state.isSending || state.attachmentBusy) {
            return;
        }
        const file = imageItem.getAsFile();
        if (!file) {
            return;
        }
        event.preventDefault();
        acceptImageFile(file);
    }

    function hasDraggedFiles(event) {
        return Boolean(event.dataTransfer && Array.from(event.dataTransfer.types || []).includes('Files'));
    }

    function onDocumentDragEnter(event) {
        if (!hasDraggedFiles(event) || !state.ready || !state.features.images) {
            return;
        }
        event.preventDefault();
        state.dragDepth += 1;
        if (!state.isSending && !state.attachmentBusy) {
            els.imageDropOverlay.hidden = false;
        }
    }

    function onDocumentDragOver(event) {
        if (!hasDraggedFiles(event) || !state.ready || !state.features.images || state.isSending) {
            return;
        }
        event.preventDefault();
        event.dataTransfer.dropEffect = state.attachmentBusy ? 'none' : 'copy';
        if (!state.attachmentBusy) {
            els.imageDropOverlay.hidden = false;
        }
    }

    function onDocumentDragLeave(event) {
        if (!hasDraggedFiles(event)) {
            return;
        }
        state.dragDepth = Math.max(0, state.dragDepth - 1);
        if (state.dragDepth === 0) {
            els.imageDropOverlay.hidden = true;
        }
    }

    function onDocumentDrop(event) {
        if (!hasDraggedFiles(event)) {
            return;
        }
        event.preventDefault();
        state.dragDepth = 0;
        els.imageDropOverlay.hidden = true;
        if (!state.features.images) {
            toast('图片识题功能需要 Cloudflare 在线版支持。', 'info');
            return;
        }
        if (!state.ready || state.isSending || state.attachmentBusy) {
            toast('请等待当前回答完成后再添加图片。', 'info');
            return;
        }
        const files = Array.from(event.dataTransfer.files || []);
        const imageFile = files.find((file) => file.type.startsWith('image/'));
        if (!imageFile) {
            toast('请拖入 JPG、PNG 或 WebP 格式的题目图片。', 'error');
            return;
        }
        acceptImageFile(imageFile);
    }

    function openImageLightbox(dataUrl, name) {
        if (typeof dataUrl !== 'string' || !HISTORY_IMAGE_PATTERN.test(dataUrl)) {
            return;
        }
        state.lightboxReturnFocus = document.activeElement && typeof document.activeElement.focus === 'function'
            ? document.activeElement : null;
        state.lightboxOpen = true;
        els.imageLightboxImage.src = dataUrl;
        els.imageLightboxImage.alt = `题目图片大图：${name || '上传的图片'}`;
        els.imageLightboxCaption.textContent = name || '题目图片';
        els.imageLightbox.hidden = false;
        els.imageLightboxClose.focus({ preventScroll: true });
    }

    function closeImageLightbox() {
        if (!state.lightboxOpen) {
            return;
        }
        state.lightboxOpen = false;
        els.imageLightbox.hidden = true;
        els.imageLightboxImage.removeAttribute('src');
        els.imageLightboxImage.alt = '';
        els.imageLightboxCaption.textContent = '';
        const target = state.lightboxReturnFocus;
        state.lightboxReturnFocus = null;
        if (target && typeof target.focus === 'function' && document.contains(target) && !target.closest('[hidden]')) {
            target.focus({ preventScroll: true });
        }
    }

    function onImageLightboxClick(event) {
        if (event.target === els.imageLightbox) {
            closeImageLightbox();
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
