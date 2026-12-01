// The phone's screens: a status bar with the live clock, a home screen of apps, each app full screen,
// and a home indicator. The device frame around it is the caller's; this is only the screen.
import { clockParts, hueOf, initials, shortName } from './core/view-helpers.js';

const APPS = [
    { id: 'messages', label: 'Messages', icon: 'fa-comment' },
    { id: 'people', label: 'People', icon: 'fa-address-book' },
    { id: 'clock', label: 'Clock', icon: 'fa-clock' },
    { id: 'notes', label: 'Notes', icon: 'fa-note-sticky', soon: true },
    { id: 'camera', label: 'Camera', icon: 'fa-camera', soon: true },
    { id: 'social', label: 'Social', icon: 'fa-hashtag', soon: true },
    { id: 'trackers', label: 'Trackers', icon: 'fa-gauge-simple', soon: true },
];
const ORIGIN = { card: 'Card', saved: 'Saved', story: 'Story' };

export function createPhone(root, { store, esc, onReference, onError }) {
    const S = { screen: 'home', thread: null, draft: new Map() };
    const el = document.createElement('div');
    el.className = 'hs-phone hs-mode-home';
    root.innerHTML = '';
    root.appendChild(el);

    const avatar = (id, size = '') => {
        const c = store.contact(id);
        return `<span class="hs-ava ${size}" style="--hs-hue:${hueOf(id)}" aria-hidden="true">${esc(initials(c.name))}</span>`;
    };
    const convAvatar = (c) => c.group
        ? `<span class="hs-ava is-group" style="--hs-hue:${hueOf(c.id)}" aria-hidden="true"><i class="fa-solid fa-user-group"></i></span>`
        : avatar(c.members[0]);
    const who = (id) => id === 'me' ? 'You' : shortName(store.contact(id).name);

    const statusBar = () => `<div class="hs-statusbar"><span data-hs-live="short">${esc(store.clock().short)}</span>
        <span class="hs-sb-icons"><i class="fa-solid fa-signal"></i><i class="fa-solid fa-wifi"></i><i class="fa-solid fa-battery-three-quarters"></i></span></div>`;

    // ---- screens ----
    const listScreen = () => {
        const convs = store.view?.conversations || [];
        const rows = convs.map(c => {
            const last = c.last;
            const prefix = !last ? '' : last.from === 'me' ? 'You: ' : (c.group ? `${who(last.from)}: ` : '');
            const typing = store.typing(c.id);
            return `<button type="button" class="hs-row${c.unread ? ' is-unread' : ''}" data-hs-open="${esc(c.id)}">
                ${convAvatar(c)}
                <span class="hs-row-main">
                    <span class="hs-row-top"><span class="hs-row-name">${esc(c.title)}</span><span class="hs-row-time">${last ? esc(clockParts(last.at).time) : ''}</span></span>
                    <span class="hs-row-bottom"><span class="hs-row-preview">${typing ? '<em>typing…</em>' : esc(last ? prefix + last.text : 'No texts yet')}</span>
                    ${c.unread ? `<span class="hs-unread" aria-label="${c.unread} unread">${c.unread > 9 ? '9+' : c.unread}</span>` : ''}</span>
                </span>
            </button>`;
        }).join('');
        return `<div class="hs-screen hs-list">
            <div class="hs-title-row"><h3 class="hs-title">Messages</h3><button type="button" class="hs-icon-btn" data-hs-new title="New message" aria-label="New message"><i class="fa-solid fa-pen-to-square"></i></button></div>
            ${rows ? `<div class="hs-rows" role="list">${rows}</div>` : `<div class="cl-empty-state hs-empty"><i class="fa-regular fa-comments cl-empty-state-icon"></i><p class="cl-empty-state-title">No texts yet</p>
                <p class="cl-empty-state-hint">Text someone with the pen above, or let the story send one: characters text you when the scene calls for it.</p></div>`}
        </div>`;
    };

    const bubble = (c, m, i) => {
        const prev = c.texts[i - 1];
        const mine = m.from === 'me';
        const at = clockParts(m.at);
        const prevAt = prev && clockParts(prev.at);
        const dayBreak = !prev || prevAt.dayKey !== at.dayKey || m.at - prev.at > 3 * 3600e3;
        const sameRun = !dayBreak && prev && prev.from === m.from && m.at - prev.at <= 5 * 60e3;
        const sender = c.group && !mine && !sameRun ? `<span class="hs-sender" style="--hs-hue:${hueOf(m.from)}">${esc(who(m.from))}</span>` : '';
        return `${dayBreak ? `<div class="hs-day"><span>${esc(at.day)} · ${esc(at.time)}</span></div>` : ''}
            <div class="hs-msg ${mine ? 'is-mine' : 'is-theirs'}${sameRun ? ' is-run' : ''}" title="${esc(at.time)}${m.origin === 'story' ? ' · sent in the story' : ''}">
                ${!mine && c.group ? (sameRun ? '<span class="hs-ava-gap"></span>' : avatar(m.from, 'is-sm')) : ''}
                <div class="hs-bubble-wrap">${sender}<div class="hs-bubble">${esc(m.text)}</div></div>
            </div>`;
    };

    const threadScreen = (id) => {
        const c = store.conv(id);
        if (!c) { S.thread = null; return listScreen(); }
        const sub = c.group ? `${c.members.length} people` : (store.contact(c.members[0]).origin === 'card' ? 'In your chat' : 'From the story');
        return `<div class="hs-screen hs-thread" data-hs-thread="${esc(c.id)}">
            <div class="hs-thread-head">
                <button type="button" class="hs-icon-btn" data-hs-back title="Back" aria-label="Back"><i class="fa-solid fa-chevron-left"></i></button>
                ${convAvatar(c)}
                <span class="hs-thread-names"><span class="hs-thread-name">${esc(c.title)}</span><span class="hs-thread-sub">${esc(sub)}</span></span>
                <button type="button" class="hs-icon-btn" data-hs-ref title="Reference this conversation in the roleplay (soon)" aria-label="Reference in roleplay"><i class="fa-solid fa-quote-right"></i></button>
            </div>
            <div class="hs-msgs" data-hs-scroll>${c.texts.length ? c.texts.map((m, i) => bubble(c, m, i)).join('') : '<div class="hs-day"><span>Say hi</span></div>'}
                ${store.typing(c.id) ? `<div class="hs-msg is-theirs">${c.group ? '<span class="hs-ava-gap"></span>' : ''}<div class="hs-bubble-wrap"><div class="hs-bubble is-typing" aria-label="Typing"><i></i><i></i><i></i></div></div></div>` : ''}
            </div>
            <form class="hs-compose" data-hs-compose>
                <input class="hs-input" name="t" placeholder="Text ${esc(c.group ? c.title : shortName(store.contact(c.members[0]).name))}" autocomplete="off" value="${esc(S.draft.get(c.id) || '')}">
                <button type="submit" class="hs-send" title="Send" aria-label="Send text"><i class="fa-solid fa-paper-plane"></i></button>
            </form>
        </div>`;
    };

    const peopleScreen = () => {
        const contacts = store.view?.contacts || [];
        const groups = [['card', 'In this chat'], ['saved', 'Contacts'], ['story', 'From the story']];
        return `<div class="hs-screen hs-people"><div class="hs-title-row"><h3 class="hs-title">People</h3><button type="button" class="hs-icon-btn" data-hs-new title="Text someone new" aria-label="Text someone new"><i class="fa-solid fa-user-plus"></i></button></div>
            ${groups.map(([o, label]) => {
                const list = contacts.filter(c => c.origin === o);
                if (!list.length) return '';
                return `<div class="hs-group-label">${esc(label)}</div>${list.map(c => `<button type="button" class="hs-row" data-hs-dm="${esc(c.name)}">${avatar(c.id)}
                    <span class="hs-row-main"><span class="hs-row-top"><span class="hs-row-name">${esc(c.name)}</span><span class="hs-src">${esc(ORIGIN[c.origin] || '')}</span></span>
                    ${c.brief ? `<span class="hs-row-bottom"><span class="hs-row-preview">${esc(c.brief)}</span></span>` : ''}</span></button>`).join('')}`;
            }).join('')}</div>`;
    };

    const clockScreen = () => {
        const clock = store.view?.clock || { mode: 'real' };
        const now = store.clock();
        const story = clock.mode === 'story';
        const local = new Date(store.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
        return `<div class="hs-screen hs-clock"><div class="hs-title-row"><h3 class="hs-title">Clock</h3></div>
            <div class="hs-clock-face"><span class="hs-clock-time" data-hs-live="time">${esc(now.time)}</span><span class="hs-clock-date" data-hs-live="date">${esc(now.day)}, ${esc(now.date)}</span></div>
            <div class="hs-clock-body">
                <div class="cl-seg hs-clock-seg" role="radiogroup" aria-label="Which time the phone keeps">
                    <button type="button" class="cl-seg-btn${story ? '' : ' active'}" data-hs-clock="real" role="radio" aria-checked="${!story}">Real time</button>
                    <button type="button" class="cl-seg-btn${story ? ' active' : ''}" data-hs-clock="story" role="radio" aria-checked="${story}">Story time</button>
                </div>
                <p class="hs-clock-hint">${story ? 'The story\'s own time, running on live from where you set it.' : 'Your device\'s clock, live. Switch to story time to set where the story is.'}</p>
                ${story ? `<form class="hs-clock-form" data-hs-clock-set><input type="datetime-local" class="hs-input hs-input-date" name="at" value="${esc(local)}" aria-label="Story date and time"><button type="submit" class="cl-btn cl-btn-sm">Set</button></form>` : ''}
                <div class="hs-group-label">Timeskip</div>
                <div class="hs-skips">${[['30', '+30 min'], ['60', '+1 hour'], ['240', '+4 hours'], ['1440', '+1 day']].map(([m, l]) => `<button type="button" class="cl-btn cl-btn-sm" data-hs-skip="${m}">${l}</button>`).join('')}</div>
            </div></div>`;
    };

    const newScreen = () => {
        const contacts = store.view?.contacts || [];
        return `<div class="hs-screen hs-new"><div class="hs-thread-head">
                <button type="button" class="hs-icon-btn" data-hs-app="messages" title="Back" aria-label="Back"><i class="fa-solid fa-chevron-left"></i></button>
                <span class="hs-thread-names"><span class="hs-thread-name">New message</span></span></div>
            <form class="hs-new-form" data-hs-new-form>
                <label class="hs-field"><span>To</span><input class="hs-input hs-input-plain" name="to" list="hs-people" placeholder="A name, or several for a group" autocomplete="off" required></label>
                <datalist id="hs-people">${contacts.map(c => `<option value="${esc(c.name)}"></option>`).join('')}</datalist>
                <label class="hs-field"><span>Group name</span><input class="hs-input hs-input-plain" name="title" placeholder="Only for a group" autocomplete="off"></label>
                <p class="hs-clock-hint">Separate several names with commas to start a group chat. Someone new joins your contacts.</p>
                <button type="submit" class="cl-btn cl-btn-primary">Start texting</button>
            </form>
            ${contacts.length ? `<div class="hs-group-label">People</div>${contacts.map(c => `<button type="button" class="hs-row" data-hs-dm="${esc(c.name)}">${avatar(c.id)}<span class="hs-row-main"><span class="hs-row-top"><span class="hs-row-name">${esc(c.name)}</span><span class="hs-src">${esc(ORIGIN[c.origin] || '')}</span></span></span></button>`).join('')}` : ''}
        </div>`;
    };

    const soonScreen = (app) => `<div class="hs-screen hs-soon"><div class="cl-empty-state"><i class="fa-solid ${esc(app.icon)} cl-empty-state-icon"></i><p class="cl-empty-state-title">${esc(app.label)}</p><p class="cl-empty-state-hint">Coming in a later version.</p></div></div>`;

    const homeScreen = () => {
        const now = store.clock();
        const unread = store.totalUnread();
        const icon = (a) => `<button type="button" class="hs-app${a.soon ? ' is-soon' : ''}" data-hs-app="${esc(a.id)}" title="${esc(a.label)}${a.soon ? ' (later)' : ''}">
            <span class="hs-app-icon"><i class="fa-solid ${esc(a.icon)}"></i>${a.id === 'messages' && unread ? `<span class="hs-unread">${unread > 99 ? '99+' : unread}</span>` : ''}</span>
            <span class="hs-app-label">${esc(a.label)}</span></button>`;
        return `<div class="hs-screen hs-home">
            <button type="button" class="hs-home-clock" data-hs-app="clock" title="Clock"><span class="hs-home-time" data-hs-live="short">${esc(now.short)}</span><span class="hs-home-date" data-hs-live="date">${esc(now.day)}, ${esc(now.date)}</span></button>
            <div class="hs-home-grid">${APPS.slice(3).map(icon).join('')}</div>
            <div class="hs-home-dock">${APPS.slice(0, 3).map(icon).join('')}</div>
        </div>`;
    };

    function screenHtml() {
        if (!store.ready) return '<div class="hs-screen hs-soon"><div class="cl-loading"></div></div>';
        if (S.screen === 'home') return homeScreen();
        if (S.screen === 'messages') return S.thread ? threadScreen(S.thread) : listScreen();
        if (S.screen === 'people') return peopleScreen();
        if (S.screen === 'clock') return clockScreen();
        if (S.screen === 'new') return newScreen();
        return soonScreen(APPS.find(a => a.id === S.screen) || APPS[0]);
    }

    function render() {
        const scroller = el.querySelector('[data-hs-scroll]');
        const atEnd = !scroller || scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 40;
        const focused = document.activeElement?.classList.contains('hs-input') && !document.activeElement.classList.contains('hs-input-date');
        el.innerHTML = `${statusBar()}<div class="hs-body">${screenHtml()}</div><button type="button" class="hs-home-ind" data-hs-home aria-label="Home"><span></span></button>`;
        const sc = el.querySelector('[data-hs-scroll]');
        if (sc && atEnd) sc.scrollTop = sc.scrollHeight;
        if (focused) { const i = el.querySelector('.hs-input'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }
        // read only by a phone the reader can see: a shut window or a put-away handset leaves the texts unread
        if (S.thread && S.screen === 'messages' && store.conv(S.thread)?.unread && shown()) void store.markRead(S.thread);
    }
    const shown = () => (typeof el.checkVisibility === 'function'
        ? el.checkVisibility({ visibilityProperty: true }) : !!el.offsetParent) && !el.closest('[hidden], [aria-hidden="true"]');

    // the live clock: only the clock's own text moves, once a second
    function tick() {
        if (!store.ready || !el.isConnected) return;
        const now = store.clock();
        for (const n of el.querySelectorAll('[data-hs-live]')) {
            const v = n.dataset.hsLive === 'date' ? `${now.day}, ${now.date}` : now[n.dataset.hsLive];
            if (n.textContent !== v) n.textContent = v;
        }
    }
    const timer = setInterval(tick, 1000);

    function openThread(id) {
        S.screen = 'messages';
        S.thread = id;
        render();
    }

    const fail = (e) => onError?.(e);
    el.addEventListener('click', (e) => {
        const t = e.target.closest('button, summary');
        if (!t || !el.contains(t)) return;
        if (t.dataset.hsOpen) return openThread(t.dataset.hsOpen);
        if (t.dataset.hsDm) {
            const c = (store.view?.conversations || []).find(x => !x.group && store.contact(x.members[0]).name === t.dataset.hsDm);
            if (c) return openThread(c.id);
            store.startConversation([t.dataset.hsDm]).then(openThread, fail);
            return;
        }
        if (t.hasAttribute('data-hs-new')) { S.screen = 'new'; S.thread = null; render(); el.querySelector('[name="to"]')?.focus(); return; }
        if (t.hasAttribute('data-hs-back')) { S.thread = null; render(); return; }
        if (t.dataset.hsApp) { S.screen = t.dataset.hsApp; S.thread = null; render(); return; }
        if (t.hasAttribute('data-hs-home')) { if (S.thread) S.thread = null; else S.screen = 'home'; render(); return; }
        if (t.hasAttribute('data-hs-ref')) { onReference?.(S.thread); return; }
        if (t.dataset.hsClock) { store.setClock({ mode: t.dataset.hsClock }).catch(fail); return; }
        if (t.dataset.hsSkip) { store.setClock({ skipMinutes: Number(t.dataset.hsSkip) }).catch(fail); return; }
    });
    el.addEventListener('input', (e) => { if (e.target.classList.contains('hs-input') && S.thread) S.draft.set(S.thread, e.target.value); });
    el.addEventListener('submit', (e) => {
        e.preventDefault();
        if (e.target.hasAttribute('data-hs-new-form')) {
            const names = e.target.querySelector('[name="to"]').value.split(',').map(s => s.trim()).filter(Boolean);
            const title = e.target.querySelector('[name="title"]').value.trim();
            if (names.length) store.startConversation(names, title).then(openThread, fail);
            return;
        }
        if (e.target.hasAttribute('data-hs-clock-set')) {
            const v = e.target.querySelector('[name="at"]').value;
            if (v) store.setClock({ mode: 'story', story: new Date(v).toISOString() }).catch(fail);
            return;
        }
        const input = e.target.querySelector('.hs-input');
        const conv = S.thread;
        if (!conv || !input?.value.trim() || store.typing(conv)) return;
        const text = input.value;
        S.draft.delete(conv);
        input.value = '';
        store.send(conv, text).catch((err) => { S.draft.set(conv, text); render(); fail(err); });
    });
    const off = store.subscribe(() => render());
    render();

    return {
        el,
        render,
        openThread,
        home() { S.screen = 'home'; S.thread = null; render(); },
        destroy() { off(); clearInterval(timer); el.remove(); },
    };
}
