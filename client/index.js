// Handset, the client half: PROTOTYPE (prototype/ui-variants), on stub data (no model is called).
// Round 1 verdict (2026-11-29, DJLegends): B, the floating handset, wins. A (a Σ chat window with a
// tab bar) and C (a dock beside the chat / a peek bar + sheet on a phone) are dropped; they live at 5bfa17d.
//   B  handset  a floating device with a home screen, opened from a draggable launcher
// It also draws a phone card inside the newest reply (message.enhance), the way texts would appear in
// the story. A floating bar (only while a conversation is on screen) fakes an incoming text.
import { createStore, hueOf } from './core/stub.js';
import { createPhone } from './phone.js';

const ID = 'handset';
const VARIANTS = [
    { id: 'handset', key: 'B', label: 'Handset' },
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
            return VARIANTS.some(x => x.id === v) ? v : 'handset';
        };
        let mounted = null; // { id, open(threadId), destroy() }

        const onReference = (threadId, what) => {
            if (what === 'arrive') CoreAPI.showToast('Prototype: handing the scene back needs a reply command Sigma does not have yet (requested from Reaper).', 'info', 5000);
            else CoreAPI.showToast('Prototype: this conversation would ride along with your next roleplay message.', 'info', 4000);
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
            const phone = createPhone(device.querySelector('.hs-device-screen'), { store, esc, onReference });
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

        // ---------------- mounting the chosen variant ----------------
        function mount() {
            mounted?.destroy?.();
            mounted = null;
            const v = variant();
            mounted = mountHandset();
            document.documentElement.dataset.hsVariant = v;
            paintSwitcher();
            placeSwitcher();
            placeInsertSoon();
        }
        const openPhone = (threadId) => mounted?.open(threadId);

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
            // on a phone the bar sits in the column above the composer, never over the transcript
            const composer = document.querySelector('#chatConvWindow .chat-conv-column > .chat-conv-composer');
            if (mobile && composer) {
                if (sw.nextElementSibling !== composer) composer.before(sw);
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
