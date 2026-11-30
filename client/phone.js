// PROTOTYPE: the phone's screens, drawn into any root in one of three navigation models.
//   tabs  (A, Window):  status strip, the screen, a tab bar (Messages / People / Timeline)
//   home  (B, Handset): status bar, a home screen of apps, each app full-screen, a home indicator
//   dock  (C, Dock):    status strip, a Σ segmented control, list and thread side by side when wide
// The frame around it (window, device, dock) is the caller's; this is only the screen.
import { fmtTime, DAY_NAMES, hueOf, initials } from './core/stub.js';

const APPS = [
    { id: 'messages', label: 'Messages', icon: 'fa-comment' },
    { id: 'people', label: 'People', icon: 'fa-address-book' },
    { id: 'timeline', label: 'Timeline', icon: 'fa-calendar-day' },
    { id: 'notes', label: 'Notes', icon: 'fa-note-sticky', soon: true },
    { id: 'camera', label: 'Camera', icon: 'fa-camera', soon: true },
    { id: 'social', label: 'Social', icon: 'fa-hashtag', soon: true },
    { id: 'trackers', label: 'Trackers', icon: 'fa-gauge-simple', soon: true },
];

export function createPhone(root, { mode, store, esc, onReference }) {
    const S = { screen: mode === 'home' ? 'home' : 'messages', thread: null, draft: new Map() };
    const el = document.createElement('div');
    el.className = `hs-phone hs-mode-${mode}`;
    root.innerHTML = '';
    root.appendChild(el);

    const avatar = (id, size = '') => {
        const c = store.contact(id);
        return `<span class="hs-ava ${size}" style="--hs-hue:${hueOf(id)}" aria-hidden="true">${esc(initials(c.name))}</span>`;
    };
    const convAvatar = (c) => c.group
        ? `<span class="hs-ava is-group" style="--hs-hue:${hueOf(c.id)}" aria-hidden="true"><i class="fa-solid fa-user-group"></i></span>`
        : avatar(c.members[0]);

    const statusStrip = () => {
        const { clock, weather } = store.data;
        if (mode === 'home') {
            return `<div class="hs-statusbar"><span class="hs-sb-time">${esc(clock.time.replace(' PM', '').replace(' AM', ''))}</span>
                <span class="hs-sb-icons"><i class="fa-solid fa-signal"></i><i class="fa-solid fa-wifi"></i><i class="fa-solid fa-battery-three-quarters"></i></span></div>`;
        }
        return `<div class="hs-strip" title="The story's clock and weather">
            <span class="hs-strip-time"><i class="fa-regular fa-clock"></i> ${esc(clock.day)}, ${esc(clock.time)}</span>
            <span class="hs-strip-weather"><i class="fa-solid ${esc(weather.icon)}"></i> ${esc(weather.label)} ${esc(weather.temp)}</span>
        </div>`;
    };

    // ---- screens ----
    const listScreen = () => {
        const next = store.data.events.find(e => e.state === 'upcoming');
        const rows = store.data.conversations.map(c => {
            const last = c.messages.at(-1);
            const who = last.from === 'me' ? 'You: ' : (c.group ? `${store.contact(last.from).short}: ` : '');
            const preview = last.kind === 'voice' ? `${who}Voice message (${last.len})` : last.kind === 'photo' ? `${who}Photo` : `${who}${last.text}`;
            const typing = store.typing(c.id);
            const active = S.thread === c.id ? ' is-active' : '';
            return `<button type="button" class="hs-row${c.unread ? ' is-unread' : ''}${active}" data-hs-open="${esc(c.id)}">
                ${convAvatar(c)}
                <span class="hs-row-main">
                    <span class="hs-row-top"><span class="hs-row-name">${esc(c.title)}</span><span class="hs-row-time">${esc(fmtTime(last.at))}</span></span>
                    <span class="hs-row-bottom"><span class="hs-row-preview">${typing ? `<em>${esc(store.contact(typing).short)} is typing…</em>` : esc(preview)}</span>
                    ${c.unread ? `<span class="hs-unread" aria-label="${c.unread} unread">${c.unread > 9 ? '9+' : c.unread}</span>` : ''}</span>
                </span>
            </button>`;
        }).join('');
        return `<div class="hs-screen hs-list">
            ${mode !== 'dock' ? `<div class="hs-title-row"><h3 class="hs-title">Messages</h3><button type="button" class="hs-icon-btn" title="New message" aria-label="New message"><i class="fa-solid fa-pen-to-square"></i></button></div>` : ''}
            ${next ? `<button type="button" class="hs-plan" data-hs-go="timeline"><i class="fa-solid fa-calendar-day"></i><span><b>${esc(next.at)}</b> ${esc(next.title)}</span><i class="fa-solid fa-chevron-right"></i></button>` : ''}
            <div class="hs-rows" role="list">${rows}</div>
        </div>`;
    };

    const bubble = (c, m, i) => {
        const prev = c.messages[i - 1];
        const mine = m.from === 'me';
        const sameRun = prev && prev.from === m.from && prev.at.day === m.at.day && Math.abs((prev.at.h * 60 + prev.at.m) - (m.at.h * 60 + m.at.m)) <= 3;
        const dayBreak = !prev || prev.at.day !== m.at.day;
        const sender = c.group && !mine && !sameRun ? `<span class="hs-sender" style="--hs-hue:${hueOf(m.from)}">${esc(store.contact(m.from).short)}</span>` : '';
        let body;
        if (m.kind === 'voice') {
            body = `<span class="hs-voice"><button type="button" class="hs-voice-play" aria-label="Play voice message"><i class="fa-solid fa-play"></i></button>
                <span class="hs-voice-meta"><b>Voice message</b> ${esc(m.len)}</span></span>
                <details class="hs-voice-tx"><summary>Transcript</summary>${esc(m.text)}</details>`;
        } else if (m.kind === 'photo') {
            body = `<span class="hs-photo"><span class="hs-photo-frame"><i class="fa-regular fa-image"></i></span><span class="hs-photo-cap">${esc(m.text)}</span></span>`;
        } else body = esc(m.text);
        return `${dayBreak ? `<div class="hs-day"><span>${esc(DAY_NAMES[m.at.day])} · ${esc(fmtTime(m.at))}</span></div>` : ''}
            <div class="hs-msg ${mine ? 'is-mine' : 'is-theirs'}${sameRun && !dayBreak ? ' is-run' : ''}">
                ${!mine && c.group ? (sameRun && !dayBreak ? '<span class="hs-ava-gap"></span>' : avatar(m.from, 'is-sm')) : ''}
                <div class="hs-bubble-wrap">${sender}<div class="hs-bubble${m.kind ? ` is-${m.kind}` : ''}">${body}</div></div>
            </div>`;
    };

    const threadScreen = (id) => {
        const c = store.conv(id);
        if (!c) return listScreen();
        const sub = c.group ? `${c.members.length} people` : ({ remote: 'Not in the scene', arriving: 'On the way', here: 'In the scene with you' })[store.contact(c.members[0]).presence] || '';
        const typing = store.typing(c.id);
        return `<div class="hs-screen hs-thread" data-hs-thread="${esc(c.id)}">
            <div class="hs-thread-head">
                ${mode === 'dock' && wide() ? '' : `<button type="button" class="hs-icon-btn" data-hs-back title="Back" aria-label="Back"><i class="fa-solid fa-chevron-left"></i></button>`}
                ${convAvatar(c)}
                <span class="hs-thread-names"><span class="hs-thread-name">${esc(c.title)}</span><span class="hs-thread-sub">${esc(sub)}</span></span>
                <button type="button" class="hs-icon-btn" data-hs-ref title="Reference this conversation in the roleplay" aria-label="Reference in roleplay"><i class="fa-solid fa-quote-right"></i></button>
            </div>
            ${c.plan ? `<div class="hs-handoff" role="status"><i class="fa-solid fa-person-walking-arrow-right"></i>
                <span><b>${esc(c.plan.label)}</b> ${esc(c.plan.detail)}</span>
                <button type="button" class="cl-btn cl-btn-sm" data-hs-arrive title="Hand the scene back to the roleplay">Continue to arrival</button></div>` : ''}
            <div class="hs-msgs" data-hs-scroll>${c.messages.map((m, i) => bubble(c, m, i)).join('')}
                ${typing ? `<div class="hs-msg is-theirs">${c.group ? avatar(typing, 'is-sm') : ''}<div class="hs-bubble-wrap"><div class="hs-bubble is-typing" aria-label="${esc(store.contact(typing).short)} is typing"><i></i><i></i><i></i></div></div></div>` : ''}
            </div>
            <form class="hs-compose" data-hs-compose>
                <button type="button" class="hs-icon-btn" title="Photo or sticker (later)" aria-label="Attach"><i class="fa-solid fa-plus"></i></button>
                <input class="hs-input" name="t" placeholder="Text ${esc(c.group ? c.title.split(' (')[0] : store.contact(c.members[0]).short)}" autocomplete="off" value="${esc(S.draft.get(c.id) || '')}">
                <button type="submit" class="hs-send" title="Send" aria-label="Send text"><i class="fa-solid fa-paper-plane"></i></button>
            </form>
        </div>`;
    };

    const peopleScreen = () => {
        const groups = [['here', 'Here with you'], ['arriving', 'On the way'], ['remote', 'Contacts']];
        return `<div class="hs-screen hs-people">${mode !== 'dock' ? '<div class="hs-title-row"><h3 class="hs-title">People</h3></div>' : ''}
            ${groups.map(([p, label]) => {
                const list = store.data.contacts.filter(c => c.presence === p);
                if (!list.length) return '';
                return `<div class="hs-group-label">${esc(label)}</div>${list.map(c => `<button type="button" class="hs-row" data-hs-dm="${esc(c.id)}">${avatar(c.id)}
                    <span class="hs-row-main"><span class="hs-row-top"><span class="hs-row-name">${esc(c.name)}</span><span class="hs-src">${esc(c.source)}</span></span>
                    <span class="hs-row-bottom"><span class="hs-row-preview">${esc(c.note)}</span></span></span></button>`).join('')}`;
            }).join('')}</div>`;
    };

    const timelineScreen = () => `<div class="hs-screen hs-timeline">${mode !== 'dock' ? '<div class="hs-title-row"><h3 class="hs-title">Timeline</h3></div>' : ''}
        <ol class="hs-events">${store.data.events.map(e => `<li class="hs-event is-${esc(e.state)}"><span class="hs-event-dot"></span>
            <span class="hs-event-main"><span class="hs-event-at">${esc(e.at)}${e.state === 'live' ? ' · now' : ''}</span><span class="hs-event-title">${esc(e.title)}</span><span class="hs-event-who">${esc(e.who)}</span></span></li>`).join('')}</ol></div>`;

    const soonScreen = (app) => `<div class="hs-screen hs-soon"><div class="cl-empty-state"><i class="fa-solid ${esc(app.icon)} cl-empty-state-icon"></i><p class="cl-empty-state-title">${esc(app.label)}</p><p class="cl-empty-state-hint">Comes in a later round.</p></div></div>`;

    const homeScreen = () => {
        const { clock, weather } = store.data;
        const unread = store.totalUnread();
        const icon = (a) => `<button type="button" class="hs-app${a.soon ? ' is-soon' : ''}" data-hs-app="${esc(a.id)}" title="${esc(a.label)}${a.soon ? ' (later)' : ''}">
            <span class="hs-app-icon"><i class="fa-solid ${esc(a.icon)}"></i>${a.id === 'messages' && unread ? `<span class="hs-unread">${unread > 99 ? '99+' : unread}</span>` : ''}</span>
            <span class="hs-app-label">${esc(a.label)}</span></button>`;
        return `<div class="hs-screen hs-home">
            <div class="hs-home-clock"><span class="hs-home-time">${esc(clock.time.replace(/ [AP]M$/, ''))}</span><span class="hs-home-date">${esc(clock.day)}, ${esc(clock.date)} · <i class="fa-solid ${esc(weather.icon)}"></i> ${esc(weather.temp)}</span></div>
            <div class="hs-home-grid">${APPS.slice(3).map(icon).join('')}</div>
            <div class="hs-home-dock">${APPS.slice(0, 3).map(icon).join('')}</div>
        </div>`;
    };

    // ---- layout per mode ----
    const wide = () => mode === 'dock' && el.clientWidth >= 560;
    function screenHtml() {
        if (S.screen === 'home') return homeScreen();
        if (S.screen === 'messages') {
            if (wide()) return `<div class="hs-split">${listScreen()}${S.thread ? threadScreen(S.thread) : '<div class="hs-screen hs-pick"><div class="cl-empty-state"><i class="fa-regular fa-comments cl-empty-state-icon"></i><p class="cl-empty-state-hint">Pick a conversation</p></div></div>'}</div>`;
            return S.thread ? threadScreen(S.thread) : listScreen();
        }
        if (S.screen === 'people') return peopleScreen();
        if (S.screen === 'timeline') return timelineScreen();
        return soonScreen(APPS.find(a => a.id === S.screen) || APPS[0]);
    }
    const tabBar = () => {
        const unread = store.totalUnread();
        return `<nav class="hs-tabs" aria-label="Phone">${APPS.slice(0, 3).map(a => `<button type="button" class="hs-tab${S.screen === a.id ? ' is-on' : ''}" data-hs-tab="${a.id}">
            <span class="hs-tab-icon"><i class="fa-solid ${a.icon}"></i>${a.id === 'messages' && unread ? `<span class="hs-unread">${unread > 99 ? '99+' : unread}</span>` : ''}</span><span>${a.label}</span></button>`).join('')}</nav>`;
    };
    const seg = () => `<div class="hs-seg-wrap"><div class="cl-seg hs-seg">${APPS.slice(0, 3).map(a => `<button type="button" class="cl-seg-btn${S.screen === a.id ? ' active' : ''}" data-hs-tab="${a.id}"><i class="fa-solid ${a.icon}"></i> ${a.label}</button>`).join('')}</div></div>`;

    function render() {
        const scroller = el.querySelector('[data-hs-scroll]');
        const atEnd = !scroller || scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 40;
        const focused = document.activeElement?.classList.contains('hs-input');
        el.innerHTML = `${statusStrip()}${mode === 'dock' ? seg() : ''}<div class="hs-body">${screenHtml()}</div>${mode === 'tabs' ? tabBar() : ''}${mode === 'home' ? `<button type="button" class="hs-home-ind" data-hs-home aria-label="Home"><span></span></button>` : ''}`;
        const sc = el.querySelector('[data-hs-scroll]');
        if (sc && atEnd) sc.scrollTop = sc.scrollHeight;
        if (focused) { const i = el.querySelector('.hs-input'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }
        if (S.thread && S.screen === 'messages') store.markRead(S.thread);
    }

    function openThread(id) {
        S.screen = 'messages';
        S.thread = id;
        render();
    }

    el.addEventListener('click', (e) => {
        const t = e.target.closest('button, summary');
        if (!t || !el.contains(t)) return;
        if (t.dataset.hsOpen) return openThread(t.dataset.hsOpen);
        if (t.dataset.hsDm) { const c = store.data.conversations.find(x => !x.group && x.members[0] === t.dataset.hsDm); if (c) openThread(c.id); return; }
        if (t.hasAttribute('data-hs-back')) { S.thread = null; render(); return; }
        if (t.dataset.hsTab) { S.screen = t.dataset.hsTab; if (S.screen !== 'messages' || !wide()) S.thread = null; render(); return; }
        if (t.dataset.hsGo) { S.screen = t.dataset.hsGo; S.thread = null; render(); return; }
        if (t.dataset.hsApp) { S.screen = t.dataset.hsApp; S.thread = null; render(); return; }
        if (t.hasAttribute('data-hs-home')) { if (S.thread) S.thread = null; else S.screen = 'home'; render(); return; }
        if (t.hasAttribute('data-hs-ref')) { onReference?.(S.thread, 'reference'); return; }
        if (t.hasAttribute('data-hs-arrive')) { onReference?.(S.thread, 'arrive'); return; }
    });
    el.addEventListener('input', (e) => { if (e.target.classList.contains('hs-input') && S.thread) S.draft.set(S.thread, e.target.value); });
    el.addEventListener('submit', (e) => {
        e.preventDefault();
        const input = e.target.querySelector('.hs-input');
        if (!S.thread || !input?.value.trim()) return;
        const text = input.value;
        S.draft.delete(S.thread);
        input.value = '';
        store.send(S.thread, text);
    });
    const off = store.subscribe(() => render());
    const ro = new ResizeObserver(() => { const w = wide(); if (w !== el._wide) { el._wide = w; render(); } });
    ro.observe(el);
    render();

    return {
        el,
        render,
        openThread,
        home() { S.screen = mode === 'home' ? 'home' : 'messages'; S.thread = null; render(); },
        destroy() { off(); ro.disconnect(); el.remove(); },
    };
}
