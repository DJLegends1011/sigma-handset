// PROTOTYPE stub data and an in-memory phone store (DOM-free). No model is called: replies are canned.
// Worst-case on purpose: long names, a long unbroken word, a group of four, an unknown sender,
// a voice message, a photo with a long caption, a day separator, unread counts above 9.

const T = (day, h, m) => ({ day, h, m });

export function seed() {
    const contacts = [
        { id: 'kiri', name: 'Eijiro Kirishima', short: 'Kirishima', source: 'Card', presence: 'remote', note: 'Class 3-A · keeps every secret badly' },
        { id: 'denki', name: 'Denki Kaminari', short: 'Kaminari', source: 'NPC', presence: 'remote', note: 'Class 3-A · phone at 3%' },
        { id: 'baku', name: 'Katsuki Bakugo', short: 'Bakugo', source: 'Card', presence: 'arriving', note: 'Class 3-A · found out about the cake' },
        { id: 'mina', name: 'Mina Ashido', short: 'Mina', source: 'Card', presence: 'here', note: 'In the scene with you' },
        { id: 'izuku', name: 'Izuku Midoriya', short: 'Midoriya', source: 'NPC', presence: 'remote', note: 'Class 3-A · writes paragraphs' },
        { id: 'unk', name: '+81 90-4417-2209', short: 'Unknown', source: 'Unknown', presence: 'remote', note: 'Not in your contacts' },
    ];
    const conversations = [
        {
            id: 'gc', title: 'Class 3-A (Do NOT add Bakugo)', group: true, members: ['kiri', 'denki', 'izuku', 'mina'], unread: 12,
            messages: [
                { from: 'izuku', at: T(0, 21, 2), text: 'Okay so I made a spreadsheet for the Friday thing. Tab one is the budget, tab two is who is distracting him, tab three is contingencies if he comes back early from training, which statistically he will.' },
                { from: 'denki', at: T(0, 21, 3), text: 'a SPREADSHEET' },
                { from: 'kiri', at: T(1, 20, 31), text: 'guys' },
                { from: 'kiri', at: T(1, 20, 31), text: 'GUYS' },
                { from: 'kiri', at: T(1, 20, 32), text: 'BRO he knows' },
                { from: 'denki', at: T(1, 20, 33), text: 'who told him' },
                { from: 'kiri', at: T(1, 20, 33), text: 'not me??' },
                { from: 'denki', at: T(1, 20, 34), kind: 'photo', text: 'Screenshot of Bakugo\'s story: a kitchen counter, flour everywhere, captioned "who was in MY kitchen"' },
                { from: 'izuku', at: T(1, 20, 36), text: 'Technically the timestamps do support the theory that it was the flour, not a leak. Supercalifragilisticexpialidociouslyunbothered is not a word but I need one.' },
            ],
        },
        {
            id: 'kiri', title: 'Eijiro Kirishima', group: false, members: ['kiri'], unread: 2,
            messages: [
                { from: 'me', at: T(1, 19, 58), text: 'Did you get the candles?' },
                { from: 'kiri', at: T(1, 20, 1), text: 'got em!! the manly kind' },
                { from: 'kiri', at: T(1, 20, 40), kind: 'voice', len: '0:07', text: 'Okay don\'t panic but he just walked past me in the hall and he SMELLED the frosting. How does he smell frosting.' },
                { from: 'kiri', at: T(1, 20, 41), text: 'on my way to you, 5 min' },
            ],
            plan: { label: 'On the way', detail: 'Kirishima · about 5 min' },
        },
        {
            id: 'unk', title: '+81 90-4417-2209', group: false, members: ['unk'], unread: 1,
            messages: [{ from: 'unk', at: T(1, 20, 12), text: 'I know what you\'re planning for Friday.' }],
        },
        {
            id: 'baku', title: 'Katsuki Bakugo', group: false, members: ['baku'], unread: 0,
            messages: [{ from: 'baku', at: T(0, 18, 20), text: 'stop texting me' }, { from: 'me', at: T(0, 18, 21), text: 'you texted me first' }],
        },
    ];
    const events = [
        { at: 'Fri · 9:00 PM', title: 'Cake drop-off at the dorm kitchen', who: 'Kirishima, Mina, you', state: 'upcoming' },
        { at: 'Fri · 8:41 PM', title: 'Kirishima on the way (about 5 min)', who: 'Kirishima', state: 'live' },
        { at: 'Thu · 9:02 PM', title: 'Party planning started in Class 3-A', who: 'Class 3-A', state: 'done' },
    ];
    return { contacts, conversations, events, clock: { day: 'Fri', date: 'Apr 12', time: '8:41 PM' }, weather: { icon: 'fa-cloud-rain', label: 'Light rain', temp: '14°' } };
}

const REPLIES = {
    gc: [['denki', 'wait who is this'], ['kiri', 'LMAO'], ['izuku', 'Adding that to tab three.']],
    kiri: [['kiri', 'omw!! almost there'], ['kiri', 'is he there yet?? dont tell him']],
    unk: [['unk', 'Check the fridge.']],
    baku: [['baku', 'what']],
};

export function createStore() {
    const data = seed();
    const listeners = new Set();
    const typing = new Map(); // conversation id -> contact id typing
    let replyIdx = 0;
    const now = () => T(1, 20, 42 + Math.min(17, replyIdx));
    const emit = (what) => { for (const fn of listeners) fn(what); };
    const conv = (id) => data.conversations.find(c => c.id === id);
    const contact = (id) => data.contacts.find(c => c.id === id) || { id, name: id, short: id };

    return {
        data,
        conv,
        contact,
        typing: (id) => typing.get(id) || null,
        subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
        totalUnread: () => data.conversations.reduce((n, c) => n + (c.unread || 0), 0),
        markRead(id) { const c = conv(id); if (c && c.unread) { c.unread = 0; emit({ type: 'read', id }); } },
        send(id, text) {
            const c = conv(id);
            const t = String(text || '').trim();
            if (!c || !t) return;
            c.messages.push({ from: 'me', at: now(), text: t });
            emit({ type: 'sent', id });
            const pool = REPLIES[id] || [['kiri', 'ok']];
            const [from, reply] = pool[replyIdx++ % pool.length];
            setTimeout(() => { typing.set(id, from); emit({ type: 'typing', id }); }, 500);
            setTimeout(() => {
                typing.delete(id);
                c.messages.push({ from, at: now(), text: reply });
                emit({ type: 'received', id, from });
            }, 2100);
        },
        // a text arriving while the phone is shut: what the RP insert and the badges react to
        simulateIncoming() {
            const c = conv('gc');
            const lines = [['denki', 'he\'s in the common room. HE HAS A WHISK'], ['kiri', 'abort?? or commit'], ['izuku', 'Commit. Tab three, row four.']];
            const [from, text] = lines[replyIdx++ % lines.length];
            c.messages.push({ from, at: now(), text });
            c.unread = (c.unread || 0) + 1;
            emit({ type: 'received', id: 'gc', from, incoming: true });
        },
    };
}

export const fmtTime = ({ h, m }) => `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
export const DAY_NAMES = ['Thursday', 'Friday'];

// a contact's tint: one of six muted hues, fixed per id, so a group's senders stay apart
export function hueOf(id) {
    let h = 0;
    for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return [210, 150, 25, 330, 270, 95][h % 6];
}

export const initials = (name) => String(name || '?').replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '#';
