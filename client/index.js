// Handset, the client half: PROTOTYPE round 1 (prototype/ui-variants). Where the in-world phone lives
// in a Sigma conversation, three ways, on stub data (no model is called):
//   A  window   a Σ chat window (ctx.ui.addChatWindow) holding a messenger with a tab bar
//   B  handset  a floating device with a home screen, opened from a draggable launcher
//   C  dock     a pane beside the conversation; on a phone a peek bar above the composer that opens a sheet
// Every variant also draws a phone card inside the newest reply (message.enhance), the way texts
// would appear in the story. A floating switcher (only while a conversation is on screen) picks the
// variant and fakes an incoming text.
import { createStore, hueOf } from './core/stub.js';
import { createPhone } from './phone.js';

const ID = 'handset';
const VARIANTS = [
    { id: 'window', key: 'A', label: 'Window' },
    { id: 'handset', key: 'B', label: 'Handset' },
    { id: 'dock', key: 'C', label: 'Dock' },
];
// read at module load: Sigma's boot rewrites the URL before a view renders
const URL_VARIANT = (() => { try { return new URLSearchParams(location.search).get(`${ID}-variant`); } catch { return null; } })();

let teardown = [];

export default {
    init(ctx) {
        const { CoreAPI } = ctx;
        const esc = (s) => CoreAPI.escapeHtml(String(s ?? ''));
        const store = createStore();
        const isMobile = () => document.documentElement.classList.contains('cl-mobile');
        const variant = () => {
            const v = URL_VARIANT || ctx.settings.get('protoVariant');
            return VARIANTS.some(x => x.id === v) ? v : 'window';
        };
        let mounted = null; // { id, open(threadId), destroy() }

        const onReference = (threadId, what) => {
            if (what === 'arrive') CoreAPI.showToast('Prototype: handing the scene back needs a reply command Sigma does not have yet (requested from Reaper).', 'info', 5000);
            else CoreAPI.showToast('Prototype: this conversation would ride along with your next roleplay message.', 'info', 4000);
        };

        // ---------------- A: a Σ chat window ----------------
        let phoneA = null;
        ctx.ui.addChatWindow({
            id: 'phone',
            label: 'Handset',
            icon: 'fa-mobile-screen-button',
            min: { w: 20, h: 45 },
            size: { w: 26, h: 78 },
            when: () => variant() === 'window',
            render(body) {
                const root = document.createElement('div');
                root.className = 'hs-host hs-host-window';
                body.innerHTML = '';
                body.appendChild(root);
                phoneA = createPhone(root, { mode: 'tabs', store, esc, onReference });
            },
            onOpen() { phoneA?.render(); },
        });
        // STOPGAP (prototype only): addChatWindow has no programmatic open, so the phone card presses
        // the window's header opener (#extBtn-<key>, app/modules/chats/extension-windows.js buttonIdFor).
        const openWindowA = (threadId) => {
            const panel = document.getElementById('extWin-handset-phone');
            const isOpen = panel && panel.getAttribute('aria-hidden') === 'false';
            if (!isOpen) document.getElementById('extBtn-handset-phone')?.click();
            requestAnimationFrame(() => { if (threadId) phoneA?.openThread(threadId); });
        };

        // ---------------- B: floating handset ----------------
        function mountHandset() {
            const host = document.getElementById('chatsConversation');
            if (!host) return null;
            const launcher = document.createElement('button');
            launcher.type = 'button';
            launcher.className = 'hs-launcher';
            launcher.title = 'Phone';
            launcher.setAttribute('aria-label', 'Open the phone');
            const device = document.createElement('div');
            device.className = 'hs-device';
            device.hidden = true;
            device.innerHTML = `<div class="hs-device-bezel"><button type="button" class="hs-device-close" title="Put the phone away" aria-label="Put the phone away"><i class="fa-solid fa-xmark"></i></button>
                <div class="hs-device-screen"></div></div>`;
            host.append(launcher, device);
            const phone = createPhone(device.querySelector('.hs-device-screen'), { mode: 'home', store, esc, onReference });
            const paintLauncher = () => {
                const n = store.totalUnread();
                launcher.innerHTML = `<i class="fa-solid fa-mobile-screen-button"></i>${n ? `<span class="hs-unread">${n > 99 ? '99+' : n}</span>` : ''}`;
            };
            const offStore = store.subscribe((ev) => {
                paintLauncher();
                if (ev.incoming) { launcher.classList.remove('is-buzz'); void launcher.offsetWidth; launcher.classList.add('is-buzz'); }
            });
            paintLauncher();
            const open = (threadId) => {
                device.hidden = false;
                launcher.classList.add('is-open');
                requestAnimationFrame(() => device.classList.add('is-in'));
                if (threadId) phone.openThread(threadId); else phone.render();
            };
            const close = () => { device.classList.remove('is-in'); launcher.classList.remove('is-open'); setTimeout(() => { if (!device.classList.contains('is-in')) device.hidden = true; }, 220); };
            // drag the launcher (and the phone by its bezel) on desktop; a tap that never moved opens it
            const drag = (handle, target, onTap) => {
                let start = null;
                handle.addEventListener('pointerdown', (e) => {
                    if (isMobile() && target === device) return;
                    if (e.target.closest('.hs-device-screen, .hs-device-close')) return;
                    const r = target.getBoundingClientRect();
                    const hr = host.getBoundingClientRect();
                    start = { x: e.clientX, y: e.clientY, l: r.left - hr.left, t: r.top - hr.top, moved: false };
                    handle.setPointerCapture(e.pointerId);
                });
                handle.addEventListener('pointermove', (e) => {
                    if (!start) return;
                    const dx = e.clientX - start.x; const dy = e.clientY - start.y;
                    if (!start.moved && Math.hypot(dx, dy) < 5) return;
                    start.moved = true;
                    const hr = host.getBoundingClientRect();
                    const r = target.getBoundingClientRect();
                    target.style.left = `${Math.max(0, Math.min(hr.width - r.width, start.l + dx))}px`;
                    target.style.top = `${Math.max(0, Math.min(hr.height - r.height, start.t + dy))}px`;
                    target.style.right = 'auto'; target.style.bottom = 'auto';
                });
                handle.addEventListener('pointerup', () => { const s = start; start = null; if (s && !s.moved) onTap?.(); });
            };
            drag(launcher, launcher, () => (device.hidden ? open() : close()));
            drag(device, device, null);
            device.querySelector('.hs-device-close').addEventListener('click', close);
            const onKey = (e) => { if (e.key === 'Escape' && !device.hidden) close(); };
            document.addEventListener('keydown', onKey);
            return { id: 'handset', open, destroy() { offStore(); phone.destroy(); document.removeEventListener('keydown', onKey); launcher.remove(); device.remove(); } };
        }

        // ---------------- C: dock ----------------
        function mountDock() {
            const host = document.getElementById('chatsConversation');
            const column = document.querySelector('#chatConvWindow .chat-conv-column');
            const composer = column?.querySelector('.chat-conv-composer');
            if (!host || !column || !composer) return null;
            if (!isMobile()) {
                const pane = document.createElement('aside');
                pane.className = 'hs-dock';
                pane.setAttribute('aria-label', 'Phone');
                pane.innerHTML = `<div class="hs-dock-head"><span class="hs-dock-title"><i class="fa-solid fa-mobile-screen-button"></i> Phone</span>
                    <button type="button" class="cl-cwin-btn" data-hs-collapse title="Collapse" aria-label="Collapse the phone"><i class="fa-solid fa-angles-right"></i></button></div>
                    <div class="hs-dock-body"></div>
                    <button type="button" class="hs-dock-rail" data-hs-expand title="Phone" aria-label="Show the phone"><i class="fa-solid fa-mobile-screen-button"></i><span class="hs-rail-badge"></span></button>`;
                host.appendChild(pane);
                host.classList.add('hs-docked');
                const phone = createPhone(pane.querySelector('.hs-dock-body'), { mode: 'dock', store, esc, onReference });
                const paintRail = () => { const n = store.totalUnread(); pane.querySelector('.hs-rail-badge').textContent = n ? (n > 99 ? '99+' : n) : ''; };
                const offStore = store.subscribe(paintRail);
                paintRail();
                const setCollapsed = (v) => { pane.classList.toggle('is-collapsed', v); host.classList.toggle('hs-docked-rail', v); };
                pane.addEventListener('click', (e) => {
                    if (e.target.closest('[data-hs-collapse]')) setCollapsed(true);
                    if (e.target.closest('[data-hs-expand]')) setCollapsed(false);
                });
                return { id: 'dock', open(threadId) { setCollapsed(false); if (threadId) phone.openThread(threadId); },
                    destroy() { offStore(); phone.destroy(); pane.remove(); host.classList.remove('hs-docked', 'hs-docked-rail'); } };
            }
            // phone: a peek bar above the composer, opening a bottom sheet
            const peek = document.createElement('button');
            peek.type = 'button';
            peek.className = 'hs-peek';
            const sheet = document.createElement('div');
            sheet.className = 'hs-sheet';
            sheet.hidden = true;
            sheet.innerHTML = `<div class="hs-sheet-scrim" data-hs-dismiss></div><div class="hs-sheet-panel" role="dialog" aria-label="Phone">
                <button type="button" class="hs-sheet-grab" data-hs-dismiss aria-label="Close the phone"><span></span></button><div class="hs-sheet-body"></div></div>`;
            composer.before(peek);
            document.body.appendChild(sheet);
            const phone = createPhone(sheet.querySelector('.hs-sheet-body'), { mode: 'dock', store, esc, onReference });
            const paintPeek = () => {
                const withUnread = store.data.conversations.filter(c => c.unread);
                const c = withUnread[0] || store.data.conversations[0];
                const last = c.messages.at(-1);
                const who = last.from === 'me' ? 'You' : store.contact(last.from).short;
                const n = store.totalUnread();
                peek.innerHTML = `<i class="fa-solid fa-mobile-screen-button"></i><span class="hs-peek-text"><b>${esc(c.group ? c.title.split(' (')[0] : who)}</b> ${esc(c.group ? `${who}: ` : '')}${esc(last.kind === 'voice' ? 'Voice message' : last.kind === 'photo' ? 'Photo' : last.text)}</span>${n ? `<span class="hs-unread">${n > 99 ? '99+' : n}</span>` : ''}<i class="fa-solid fa-chevron-up"></i>`;
                peek.dataset.thread = c.id;
            };
            const offStore = store.subscribe(paintPeek);
            paintPeek();
            const open = (threadId) => { sheet.hidden = false; requestAnimationFrame(() => sheet.classList.add('is-in')); if (threadId) phone.openThread(threadId); else phone.render(); };
            const close = () => { sheet.classList.remove('is-in'); setTimeout(() => { if (!sheet.classList.contains('is-in')) sheet.hidden = true; }, 240); };
            peek.addEventListener('click', () => open(peek.dataset.thread));
            sheet.addEventListener('click', (e) => { if (e.target.closest('[data-hs-dismiss]')) close(); });
            return { id: 'dock', open, destroy() { offStore(); phone.destroy(); peek.remove(); sheet.remove(); } };
        }

        // ---------------- mounting the chosen variant ----------------
        function mount() {
            mounted?.destroy?.();
            mounted = null;
            const v = variant();
            if (v === 'handset') mounted = mountHandset();
            else if (v === 'dock') mounted = mountDock();
            else mounted = { id: 'window', open: openWindowA, destroy() {} };
            document.documentElement.dataset.hsVariant = v;
            paintSwitcher();
            placeSwitcher();
            placeInsertSoon();
        }
        const openPhone = (threadId) => (mounted || { open: openWindowA }).open(threadId);

        // ---------------- the phone card inside the newest reply ----------------
        let insertQueued = false;
        function placeInsertSoon() {
            if (insertQueued) return;
            insertQueued = true;
            requestAnimationFrame(() => { insertQueued = false; placeInsert(); });
        }
        function insertHtml() {
            const c = store.conv('gc');
            const tail = c.messages.slice(-3);
            return `<div class="hs-insert-head"><i class="fa-solid fa-mobile-screen-button"></i>
                <span class="hs-insert-title">${esc(c.title.split(' (')[0])}</span>
                <span class="hs-insert-meta">${c.unread ? `${c.unread} new` : 'read'}</span>
                <button type="button" class="hs-insert-open" data-hs-insert-open>Open<i class="fa-solid fa-arrow-up-right-from-square"></i></button></div>
                <div class="hs-insert-thread">${tail.map(m => `<div class="hs-insert-line"><span class="hs-insert-who" style="--hs-hue:${hueOf(m.from)}">${esc(m.from === 'me' ? 'You' : store.contact(m.from).short)}</span>
                    <span class="hs-insert-text">${esc(m.kind === 'photo' ? 'Photo' : m.kind === 'voice' ? 'Voice message' : m.text)}</span></div>`).join('')}</div>`;
        }
        function placeInsert() {
            const list = document.querySelectorAll('#chatConvMessages .chat-conv-msg.assistant:not(.streaming)');
            const target = list[list.length - 1];
            document.querySelectorAll('.hs-insert').forEach(n => { if (n.closest('.chat-conv-msg') !== target) n.remove(); });
            if (!target) return;
            let card = target.querySelector('.hs-insert');
            if (!card) {
                card = document.createElement('div');
                card.className = 'hs-insert';
                card.setAttribute('role', 'group');
                card.setAttribute('aria-label', 'Texts on the phone');
                const text = target.querySelector('.chat-conv-msg-text');
                (text || target).after(card);
                card.addEventListener('click', (e) => { if (e.target.closest('[data-hs-insert-open], .hs-insert-thread')) openPhone('gc'); });
            }
            card.innerHTML = insertHtml();
        }
        ctx.hooks.add('message.enhance', () => { placeInsertSoon(); });
        store.subscribe(() => placeInsertSoon());

        // ---------------- the prototype switcher ----------------
        const sw = document.createElement('div');
        sw.className = 'hs-proto';
        sw.hidden = true;
        document.body.appendChild(sw);
        function paintSwitcher() {
            const v = variant();
            sw.innerHTML = `<span class="hs-proto-tag">Handset prototype</span>
                <div class="cl-seg">${VARIANTS.map(x => `<button type="button" class="cl-seg-btn${x.id === v ? ' active' : ''}" data-hs-variant="${x.id}" title="${x.key}: ${x.label}">${x.key} · ${x.label}</button>`).join('')}</div>
                <button type="button" class="glass-btn hs-proto-sim" data-hs-sim title="Fake an incoming text"><i class="fa-solid fa-bell"></i> Text</button>`;
        }
        sw.addEventListener('click', (e) => {
            const b = e.target.closest('[data-hs-variant]');
            if (b) { ctx.settings.set('protoVariant', b.dataset.hsVariant); mount(); return; }
            if (e.target.closest('[data-hs-sim]')) {
                store.simulateIncoming();
                const c = store.conv('gc'); const last = c.messages.at(-1);
                if (variant() === 'window' && document.getElementById('extWin-handset-phone')?.getAttribute('aria-hidden') !== 'false') {
                    CoreAPI.showToast(`${store.contact(last.from).short} in Class 3-A: ${last.text}`, 'info', 3500);
                }
            }
        });
        // the switcher shows only while a conversation is on screen; on a phone it sits above the composer
        let io = null;
        function placeSwitcher() {
            const win = document.getElementById('chatConvWindow');
            const conv = document.getElementById('chatsConversation');
            const visible = !!win && !!conv && !conv.classList.contains('hidden') && win.getBoundingClientRect().height > 0;
            sw.hidden = !visible;
            const mobile = isMobile();
            sw.classList.toggle('is-mobile', mobile);
            // on a phone the switcher sits in the column above the composer (and the dock's peek bar), never over the transcript
            const composer = document.querySelector('#chatConvWindow .chat-conv-column > .chat-conv-composer');
            if (mobile && composer) {
                const anchor = composer.previousElementSibling?.classList.contains('hs-peek') ? composer.previousElementSibling : composer;
                if (sw.nextElementSibling !== anchor) anchor.before(sw);
            } else if (!mobile && sw.parentElement !== document.body) document.body.appendChild(sw);
            if (visible && !mounted) mount();
        }
        function watch() {
            const win = document.getElementById('chatConvWindow');
            if (win && !io) { io = new IntersectionObserver(placeSwitcher); io.observe(win); }
            placeSwitcher();
        }
        const onKey = (e) => {
            if (sw.hidden || e.target.closest?.('input, textarea, [contenteditable="true"]')) return;
            if (!e.altKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
            const i = VARIANTS.findIndex(x => x.id === variant());
            const next = VARIANTS[(i + (e.key === 'ArrowRight' ? 1 : VARIANTS.length - 1)) % VARIANTS.length];
            ctx.settings.set('protoVariant', next.id);
            mount();
        };
        document.addEventListener('keydown', onKey);
        ctx.events.on('conversation.changed', () => { watch(); placeInsertSoon(); });
        ctx.events.on('ui.formFactorChanged', () => { if (mounted) mount(); placeSwitcher(); });
        ctx.events.on('extensions.ready', watch);
        watch();
        paintSwitcher();

        teardown = [
            () => mounted?.destroy?.(),
            () => sw.remove(),
            () => io?.disconnect(),
            () => document.removeEventListener('keydown', onKey),
            () => document.querySelectorAll('.hs-insert').forEach(n => n.remove()),
            () => { delete document.documentElement.dataset.hsVariant; },
        ];
    },
    dispose() {
        for (const fn of teardown) { try { fn(); } catch { /* keep going */ } }
        teardown = [];
    },
};
