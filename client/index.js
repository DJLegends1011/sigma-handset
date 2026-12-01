// Handset, the client half: the floating phone over the open conversation on desktop (a draggable launcher
// and a device), the Phone window under Windows on a phone, and a phone card in each reply where the story
// sent a text.
// The look was settled by prototype round 1 (B, the floating handset; see prototype/ui-variants).
import { createStore } from './store.js';
import { createPhone } from './phone.js';
import { hasTags, tagRuns, dressRendered, isUser, slug } from './core/phone-core.js';
import { hueOf, shortName } from './core/view-helpers.js';

let teardown = [];

export default {
    init(ctx) {
        const { CoreAPI } = ctx;
        const esc = (s) => CoreAPI.escapeHtml(String(s ?? ''));
        const isMobile = () => document.documentElement.classList.contains('cl-mobile');
        // a failed call names who answered and why
        const showError = (e) => {
            const status = e?.status ? ` (${e.status})` : '';
            CoreAPI.showToast(`Phone${status}: ${e?.data?.error || e?.message || e}`, 'error', 6000);
            ctx.log('error', e);
        };
        const store = createStore({ call: ctx.server.call, onError: showError });
        let mounted = null;

        // ---------------- the handset ----------------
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
            device.setAttribute('role', 'dialog');
            device.setAttribute('aria-label', 'Phone');
            device.innerHTML = `<div class="hs-device-bezel"><button type="button" class="hs-device-close" title="Put the phone away" aria-label="Put the phone away"><i class="fa-solid fa-xmark"></i></button>
                <div class="hs-device-screen"></div></div>`;
            host.append(launcher, device);
            const phone = createPhone(device.querySelector('.hs-device-screen'), {
                store, esc, onError: showError,
                onReference: () => CoreAPI.showToast('Referencing a conversation in the roleplay comes in a later version.', 'info', 4000),
            });
            const paintLauncher = () => {
                const n = store.totalUnread();
                launcher.innerHTML = `<i class="fa-solid fa-mobile-screen-button"></i>${n ? `<span class="hs-unread">${n > 99 ? '99+' : n}</span>` : ''}`;
            };
            const offStore = store.subscribe((ev) => {
                paintLauncher();
                if (ev.incoming && device.hidden) { launcher.classList.remove('is-buzz'); void launcher.offsetWidth; launcher.classList.add('is-buzz'); }
            });
            paintLauncher();
            const open = (convId) => {
                device.hidden = false;
                launcher.classList.add('is-open');
                requestAnimationFrame(() => device.classList.add('is-in'));
                if (convId) phone.openThread(convId); else phone.render();
            };
            const close = () => {
                device.classList.remove('is-in');
                launcher.classList.remove('is-open');
                setTimeout(() => { if (!device.classList.contains('is-in')) device.hidden = true; }, 220);
            };
            // drag the launcher anywhere, and the phone by its frame (desktop); a tap that never moved opens it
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
                const end = () => {
                    const s = start; start = null;
                    if (s && !s.moved) onTap?.();
                    else if (s && target === launcher) saveLauncher();
                };
                handle.addEventListener('pointerup', end);
                handle.addEventListener('pointercancel', () => { start = null; });
            };
            // where the reader left the launcher, per form factor, as fractions of the conversation
            const formKey = () => (isMobile() ? 'phone' : 'desktop');
            const saveLauncher = () => {
                const hr = host.getBoundingClientRect(); const r = launcher.getBoundingClientRect();
                if (!hr.width || !hr.height) return;
                const all = { ...(ctx.settings.get('launcher') || {}) };
                all[formKey()] = { x: +((r.left - hr.left) / hr.width).toFixed(4), y: +((r.top - hr.top) / hr.height).toFixed(4) };
                ctx.settings.set('launcher', all);
            };
            const placeLauncher = () => {
                const at = (ctx.settings.get('launcher') || {})[formKey()];
                for (const k of ['left', 'top', 'right', 'bottom']) launcher.style[k] = '';
                if (!at) return;
                const hr = host.getBoundingClientRect();
                if (!hr.width || !hr.height) return;
                launcher.style.left = `${Math.max(0, Math.min(hr.width - 52, at.x * hr.width))}px`;
                launcher.style.top = `${Math.max(0, Math.min(hr.height - 52, at.y * hr.height))}px`;
                launcher.style.right = 'auto'; launcher.style.bottom = 'auto';
            };
            const ro = new ResizeObserver(() => placeLauncher());
            ro.observe(host);
            drag(launcher, launcher, () => (device.hidden ? open() : close()));
            drag(device, device, null);
            device.querySelector('.hs-device-close').addEventListener('click', close);
            const onKey = (e) => { if (e.key === 'Escape' && !device.hidden) close(); };
            document.addEventListener('keydown', onKey);
            return { launcher, open, close, place: placeLauncher, destroy() { offStore(); ro.disconnect(); phone.destroy(); document.removeEventListener('keydown', onKey); launcher.remove(); device.remove(); } };
        }
        function ensureMounted() {
            if (mounted && mounted.launcher.isConnected) return mounted;
            mounted?.destroy?.();
            mounted = mountHandset();
            return mounted;
        }

        // ---------------- the Phone window (a phone's Windows tiles) ----------------
        // On a phone the floating launcher sat over the transcript; there the phone is a chat window like
        // Gallery or Lorebooks, its tile under Windows, its unread texts a dot on the tile and the options button.
        const WIN_BTN = 'extBtn-handset-phone'; // the host's opener id for "handset/phone"
        let winPhone = null;
        let closeWin = null; // the window's own close, from its context
        ctx.ui.addChatWindow({
            id: 'phone', label: 'Phone', icon: 'fa-mobile-screen-button',
            when: () => isMobile(),
            render(body) {
                body.innerHTML = '<div class="hs-window-screen"></div>';
                winPhone = createPhone(body.firstElementChild, {
                    store, esc, onError: showError,
                    onReference: () => CoreAPI.showToast('Referencing a conversation in the roleplay comes in a later version.', 'info', 4000),
                });
            },
            onOpen(context) { closeWin = context?.close || null; winPhone?.render(); },
        });
        const windowOpen = () => document.getElementById(WIN_BTN)?.classList.contains('is-panel-open');
        // open the phone where this form factor keeps it, at a thread or its home
        function openPhone(convId) {
            const opener = isMobile() && document.getElementById(WIN_BTN);
            if (!opener) { ensureMounted()?.open(convId); return; }
            if (!windowOpen()) opener.click(); // the header delegates an opener's click to its window (render runs then)
            if (convId) winPhone?.openThread(convId); else winPhone?.render();
        }
        // the unread dot: the core's own is-marked, on the window's opener, its phone tile, and the options
        // button that holds the tile (only while we set it there, so the core's own marks stay the core's)
        let optionsMarkedByUs = false;
        function paintDots() {
            const on = store.totalUnread() > 0;
            document.getElementById(WIN_BTN)?.classList.toggle('is-marked', on);
            document.querySelector(`[data-opt="win:${WIN_BTN}"]`)?.classList.toggle('is-marked', on);
            const opts = document.getElementById('chatConvOptions');
            if (!opts) return;
            watchOptions(opts);
            if (on && isMobile() && !opts.classList.contains('is-marked')) { opts.classList.add('is-marked'); optionsMarkedByUs = true; }
            else if ((!on || !isMobile()) && optionsMarkedByUs) { opts.classList.remove('is-marked'); optionsMarkedByUs = false; }
            // our own writes are dropped here, before the observer's (later) callback can read them as the core's
            optsWatch.takeRecords();
        }
        const offDots = store.subscribe(() => paintDots());
        // The options button alone is watched: the core repaints its marks (a reply's commit). A mark the core
        // adds is the core's from then on; a mark it clears while texts wait is painted again.
        let watchedOpts = null;
        const optsWatch = new MutationObserver((records) => {
            const opts = watchedOpts;
            const now = opts?.classList.contains('is-marked');
            const was = records.some(r => /(^|\s)is-marked(\s|$)/.test(r.oldValue || ''));
            if (now && !was) optionsMarkedByUs = false;
            else if (!now && store.totalUnread() && isMobile()) { optionsMarkedByUs = false; paintDots(); }
        });
        function watchOptions(opts) {
            if (watchedOpts === opts) return;
            optsWatch.disconnect();
            watchedOpts = opts;
            optsWatch.observe(opts, { attributes: true, attributeFilter: ['class'], attributeOldValue: true });
        }
        // the options sheet (and its tiles) is built when that button is pressed: paint its tile then
        const onOptionsClick = (e) => {
            if (!e.target.closest?.('#chatConvOptions')) return;
            requestAnimationFrame(() => requestAnimationFrame(paintDots));
        };
        document.addEventListener('click', onOptionsClick, true);

        // ---------------- following the open chat ----------------
        function follow(chatId) {
            if (!chatId) return;
            ensureMounted();
            if (store.chatId !== chatId) { mounted?.close?.(); void store.show(chatId); }
        }
        ctx.events.on('conversation.changed', ({ chatId }) => { if (chatId) follow(chatId); else mounted?.close?.(); });
        // the story wrote, swiped, edited or deleted a text: the phone reads its chat again
        const reloadSoon = (() => { let t = null; return () => { clearTimeout(t); t = setTimeout(() => void store.reload(), 300); }; })();
        ctx.events.on('generation.ended', ({ chatId }) => { if (chatId === store.chatId) reloadSoon(); });
        for (const name of ['message.updated', 'message.deleted', 'message.created']) {
            ctx.events.on(name, ({ chatId }) => { if (chatId && chatId === store.chatId) reloadSoon(); });
        }
        ctx.events.on('ui.formFactorChanged', () => { mounted?.place?.(); if (isMobile()) mounted?.close?.(); else { closeWin?.(); closeWin = null; } paintDots(); });
        ctx.events.on('chat.updated', ({ ids, origin }) => { if (origin === 'remote' && ids.includes(store.chatId)) reloadSoon(); });

        // ---------------- the phone card in a reply ----------------
        // The app renders the reply as usual (its display regex scripts, sanitizer and scope classes) and drops
        // the <phone> tags, keeping their text; the render filter takes that text out of the app's own HTML and
        // leaves a card's place where each run of texts began; message.enhance fills the cards.
        ctx.hooks.add('message.render', (html, { message }) => {
            const text = ctx.messages.shown(message);
            if (!hasTags(text)) return undefined;
            const { html: dressed, placed } = dressRendered(html, tagRuns(text));
            return placed.length ? dressed : undefined;
        });
        ctx.hooks.add('message.enhance', ({ chatId, el, message }) => {
            follow(chatId);
            const text = ctx.messages.shown(message);
            if (!hasTags(text)) return;
            const runs = tagRuns(text);
            for (const slotEl of el.querySelectorAll('.hs-insert')) {
                // the sanitizer renames a message's data-* to data-user-*
                const r = Number(slotEl.dataset.userHsRun ?? slotEl.dataset.hsRun);
                if (runs[r]) fillCard(slotEl, runs[r], message);
            }
        });
        function convIdFor(p, message) {
            const names = store.view?.names || { userName: '', charName: message?.name || '' };
            if (p.chat) return { id: `gc:${slug(p.chat)}`, title: p.chat };
            const mine = isUser(p.from, names.userName);
            const other = mine ? (p.to && !isUser(p.to, names.userName) ? p.to : names.charName) : (p.from || names.charName);
            return { id: `dm:${slug(other)}`, title: other };
        }
        function fillCard(card, texts, message) {
            const names = store.view?.names || { userName: '' };
            const head = convIdFor(texts[0], message);
            card.setAttribute('role', 'group');
            card.setAttribute('aria-label', `Texts: ${head.title}`);
            card.innerHTML = `<div class="hs-insert-head"><i class="fa-solid fa-mobile-screen-button"></i>
                <span class="hs-insert-title">${esc(head.title)}</span><span class="hs-insert-meta">${texts.length > 1 ? `${texts.length} texts` : 'text'}</span>
                <button type="button" class="hs-insert-open" data-hs-insert-open>Open<i class="fa-solid fa-arrow-up-right-from-square"></i></button></div>
                <div class="hs-insert-thread">${texts.map(t => {
                    const mine = isUser(t.from, names.userName);
                    const who = mine ? 'You' : shortName(t.from || head.title);
                    return `<div class="hs-insert-line${mine ? ' is-mine' : ''}"><span class="hs-insert-who" style="--hs-hue:${hueOf(slug(t.from || head.title))}">${esc(who)}</span><span class="hs-insert-text">${esc(t.text)}</span></div>`;
                }).join('')}</div>`;
            card.onclick = (e) => {
                if (!e.target.closest('[data-hs-insert-open], .hs-insert-thread')) return;
                openPhone(head.id);
            };
        }

        // ---------------- settings ----------------
        ctx.ui.addSettingsSection((el) => {
            const place = ctx.settings.get('placement') || 'at_depth';
            el.innerHTML = `
                <div class="settings-row">
                    <label>Connection for texting</label>
                    <select class="cl-select-fluid" data-hs-profile><option value="">The one the chat uses</option></select>
                    <span class="settings-hint cl-hidden" data-hs-profile-gone>The connection picked here was deleted, so the one the chat uses runs instead.</span>
                </div>
                <div class="settings-row">
                    <label>Where the phone goes in the roleplay's prompt</label>
                    <select class="cl-select-fluid" data-hs-place>
                        <option value="at_depth">Inside the conversation</option>
                        <option value="pre_history">Before the conversation</option>
                        <option value="post_history">After the conversation</option>
                        <option value="none">Only where a preset writes {{phone}} and {{phone_rules}}</option>
                    </select>
                    <span class="settings-hint">{{phone}} is the clock and the recent texts; {{phone_rules}} tells the model how to send a text.</span>
                </div>
                <div class="settings-row" data-hs-depth-row>
                    <label>Messages back from the newest</label>
                    <input type="number" min="0" max="20" step="1" data-hs-num="depth" value="${esc(ctx.settings.get('depth'))}">
                </div>
                <div class="settings-row">
                    <label>Recent texts the roleplay sees</label>
                    <input type="number" min="0" max="40" step="1" data-hs-num="recent" value="${esc(ctx.settings.get('recent'))}">
                </div>
                <div class="settings-row">
                    <label><input type="checkbox" class="cl-switch-input" data-hs-rules ${ctx.settings.get('rules') === false ? '' : 'checked'}><span class="cl-switch" aria-hidden="true"></span> Tell the model how to send a text</label>
                    <span class="settings-hint">Off when your preset already does.</span>
                </div>`;
            const placeSel = el.querySelector('[data-hs-place]');
            const depthRow = el.querySelector('[data-hs-depth-row]');
            placeSel.value = place;
            depthRow.hidden = place !== 'at_depth';
            placeSel.addEventListener('change', () => { ctx.settings.set('placement', placeSel.value); depthRow.hidden = placeSel.value !== 'at_depth'; });
            CoreAPI.initCustomSelect?.(placeSel);
            for (const input of el.querySelectorAll('[data-hs-num]')) {
                input.addEventListener('change', () => {
                    const v = Math.max(Number(input.min), Math.min(Number(input.max), Math.round(Number(input.value) || 0)));
                    input.value = String(v);
                    ctx.settings.set(input.dataset.hsNum, v);
                });
            }
            el.querySelector('[data-hs-rules]').addEventListener('change', (e) => ctx.settings.set('rules', e.target.checked));
            const prof = el.querySelector('[data-hs-profile]');
            void ctx.ui.connectionSelect(prof).then(({ gone }) => { el.querySelector('[data-hs-profile-gone]').classList.toggle('cl-hidden', !gone); CoreAPI.initCustomSelect?.(prof); });
        });

        teardown = [
            () => mounted?.destroy?.(),
            () => { offDots(); optsWatch.disconnect(); document.removeEventListener('click', onOptionsClick, true); winPhone?.destroy?.(); winPhone = null; },
            () => {
                document.getElementById(WIN_BTN)?.classList.remove('is-marked');
                document.querySelector(`[data-opt="win:${WIN_BTN}"]`)?.classList.remove('is-marked');
                if (optionsMarkedByUs) document.getElementById('chatConvOptions')?.classList.remove('is-marked');
            },
            () => document.querySelectorAll('.hs-insert').forEach(n => n.remove()),
        ];
    },
    dispose() {
        for (const fn of teardown) { try { fn(); } catch { /* keep going */ } }
        teardown = [];
    },
};
