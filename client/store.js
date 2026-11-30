// The open chat's phone, on the page: reads the server half's view, sends texts, asks for replies, and
// keeps a live clock ticking. One store for the shown chat; show(chatId) switches it.
import { storyNow, clockParts, hueOf } from './core/view-helpers.js';

export function createStore({ call, onError }) {
    let chatId = null;
    let view = null;
    let loading = null;
    const typing = new Map(); // conv -> true while the model writes
    const listeners = new Set();
    const emit = (ev = {}) => { for (const fn of listeners) { try { fn(ev); } catch { /* a listener's own */ } } };
    const path = (p = '') => `/chats/${encodeURIComponent(chatId)}${p}`;

    async function load(why = 'load') {
        if (!chatId) { view = null; emit({ type: why }); return; }
        const id = chatId;
        const p = call(path()).then((v) => { if (chatId === id) { view = v; emit({ type: why }); } })
            .catch((e) => { if (chatId === id) onError?.(e); });
        loading = p;
        return p;
    }

    const now = () => (view ? storyNow(view.clock, Date.now()) : Date.now());
    const contact = (id) => view?.contacts.find(c => c.id === id) || { id, name: id === 'me' ? (view?.names?.userName || 'You') : id, origin: 'story' };

    return {
        get chatId() { return chatId; },
        get ready() { return !!view; },
        get view() { return view; },
        loading: () => loading,
        now,
        clock: () => clockParts(now()),
        contact,
        conv: (id) => view?.conversations.find(c => c.id === id) || null,
        typing: (id) => typing.has(id),
        subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
        totalUnread: () => (view?.conversations || []).reduce((n, c) => n + (c.unread || 0), 0),
        hue: hueOf,
        show(id) {
            if (id === chatId) return loading;
            chatId = id || null;
            view = null;
            typing.clear();
            return load('show');
        },
        reload: () => load('reload'),
        async markRead(conv) {
            const c = view?.conversations.find(x => x.id === conv);
            if (!c?.unread) return;
            c.unread = 0;
            emit({ type: 'read' });
            try { await call(path('/read'), 'POST', { conv }); } catch { /* the badge comes back on the next read */ }
        },
        async send(conv, text) {
            const id = chatId;
            const sent = await call(path('/send'), 'POST', { conv, text });
            if (chatId !== id) return;
            view = sent;
            typing.set(conv, true);
            emit({ type: 'sent', conv });
            try {
                const v = await call(path('/reply'), 'POST', { conv });
                if (chatId === id) view = v;
                typing.delete(conv);
                emit({ type: 'received', conv, incoming: true });
            } catch (e) {
                typing.delete(conv);
                emit({ type: 'failed', conv });
                onError?.(e);
            }
        },
        async startConversation(names, title = '') {
            const id = chatId;
            const v = await call(path('/conversations'), 'POST', { names, title });
            if (chatId !== id) return null;
            view = v;
            emit({ type: 'reload' });
            return v.conv;
        },
        async setClock(body) {
            const id = chatId;
            const v = await call(path('/clock'), 'POST', body);
            if (chatId !== id) return;
            view = v;
            emit({ type: 'clock' });
        },
    };
}
