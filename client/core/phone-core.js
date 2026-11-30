// Handset's core, DOM-free: shared by the server half (prompt, routes) and the page (the reply's phone card).
//
// Where texts come from:
//  - typed on the phone (and the contacts' answers): stored in the chat's slot, `slot.texts`;
//  - written by the story: <phone> tags inside the roleplay's own replies, read from the chat's
//    history every time, so a swipe, edit, delete or branch never leaves a stale text behind.
//
// A tag:  <phone from="Kirishima" to="{{user}}">on my way, 5 min</phone>
//         <phone from="Kaminari" chat="Class 3-A">who told him</phone>     (a group chat)
//         <phone from="{{user}}" to="Kirishima">hurry</phone>              (the user's character texting)

export const SLOT_VERSION = 1;
const TAG = /<phone\b([^>]*)>([\s\S]*?)<\/phone\s*>/gi;
const ATTR = /([a-z][a-z0-9_-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
const MAX_TEXT = 2000;

/** A stable id for a name: lowercase letters and digits joined by dashes. */
export function slug(name) {
    return String(name || '').normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'x';
}

/** The text's pieces in order: prose, and each <phone> tag with its attributes and text. */
export function splitTags(text) {
    const s = String(text ?? '');
    const parts = [];
    let last = 0;
    for (const m of s.matchAll(TAG)) {
        if (m.index > last) parts.push({ type: 'text', text: s.slice(last, m.index) });
        const attrs = {};
        for (const a of m[1].matchAll(ATTR)) attrs[a[1].toLowerCase()] = (a[2] ?? a[3] ?? '').trim();
        const body = m[2].replace(/^\s+|\s+$/g, '').slice(0, MAX_TEXT);
        if (body) parts.push({ type: 'phone', from: attrs.from || '', to: attrs.to || '', chat: attrs.chat || attrs.group || '', kind: attrs.kind || '', text: body });
        last = m.index + m[0].length;
    }
    if (last < s.length) parts.push({ type: 'text', text: s.slice(last) });
    return parts;
}

export const hasTags = (text) => /<phone\b/i.test(String(text ?? ''));

/** The tags of a text as runs: texts with no prose between them make one run (one card). */
export function tagRuns(text) {
    const runs = [];
    let cur = null;
    for (const p of splitTags(text)) {
        if (p.type === 'phone') { if (!cur) { cur = []; runs.push(cur); } cur.push(p); } else if (p.text.trim()) cur = null;
    }
    return runs;
}

const htmlEsc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const htmlEscQ = (s) => htmlEsc(s).replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/**
 * The app's own rendering of a reply (display regex scripts, sanitizer and scope classes already applied)
 * with each tag's text taken out and a card's place left where its run began. The app drops the <phone>
 * tags themselves and keeps their text, so the text is found again in the HTML's text, in order. A text
 * the display scripts changed beyond recognition is left where it is, never guessed at.
 * @returns {{ html: string, placed: number[] }} placed: the runs that got a card's place
 */
export function dressRendered(html, runs) {
    const parts = String(html ?? '').split(/(<[^>]*>)/);
    let at = { part: 0, idx: 0 };
    const placed = [];
    const findFrom = (needle) => {
        for (let i = at.part; i < parts.length; i++) {
            if (i % 2) continue; // a tag
            const from = i === at.part ? at.idx : 0;
            for (const form of [htmlEsc(needle), htmlEscQ(needle), needle]) {
                const k = parts[i].indexOf(form, from);
                if (k >= 0) return { part: i, idx: k, len: form.length };
            }
        }
        return null;
    };
    runs.forEach((run, r) => {
        let first = true;
        for (const t of run) {
            const hit = findFrom(t.text.trim());
            if (!hit) continue;
            const s = parts[hit.part];
            const mark = first ? `<span class="hs-insert" data-hs-run="${r}"></span>` : '';
            parts[hit.part] = s.slice(0, hit.idx) + mark + s.slice(hit.idx + hit.len);
            if (first) placed.push(r);
            first = false;
            at = { part: hit.part, idx: hit.idx + mark.length };
        }
    });
    // a paragraph the texts emptied goes, unless it holds a card
    // and line breaks left beside a card (the card is a block of its own)
    const out = parts.join('')
        .replace(/(?:<br\s*\/?>\s*)+(<span class="hs-insert"[^>]*><\/span>)/gi, '$1')
        .replace(/(<span class="hs-insert"[^>]*><\/span>)(?:\s*<br\s*\/?>)+/gi, '$1')
        .replace(/<p\b[^>]*>(?:\s|<br\s*\/?>)*<\/p>/gi, '');
    return { html: out, placed };
}

// ---------------- the clock ----------------
// real:  the device's own clock (plus any timeskip)
// story: the story's time, set by the reader, running on in real time from when it was set (plus timeskips)
// Every change starts a new segment (`since`, a real moment), and a moment is read with the segment that
// held then, so changing the clock never moves texts that were already sent.
export function defaultClock() {
    return { mode: 'real', story: null, setAt: null, skipMs: 0, since: 0 };
}

const segmentAt = (clock, realMs) => {
    const segs = Array.isArray(clock?.segments) && clock.segments.length ? clock.segments : [clock || defaultClock()];
    let pick = segs[0];
    for (const seg of segs) if ((Number(seg.since) || 0) <= realMs) pick = seg;
    return pick;
};

/** The story's "now" in ms since the epoch, for a real moment. */
export function storyNow(clock, realMs = Date.now()) {
    const c = segmentAt(clock, realMs) || defaultClock();
    const skip = Number(c.skipMs) || 0;
    if (c.mode === 'story' && c.story && Number.isFinite(Date.parse(c.story)) && Number.isFinite(c.setAt)) {
        return Date.parse(c.story) + Math.max(0, realMs - c.setAt) + skip;
    }
    return realMs + skip;
}

/** Segments capped at 50, always keeping the first story one (old messages are timed from it). */
export function capSegments(segs) {
    if (segs.length <= 50) return segs;
    const first = segs.find(x => x && x.mode === 'story');
    const tail = segs.slice(-49);
    return first && !tail.includes(first) ? [first, ...tail] : segs.slice(-50);
}

/** The clock with a change from now on: a new segment; capped by capSegments. */
export function changeClock(clock, change, realMs = Date.now()) {
    const cur = segmentAt(clock, realMs) || defaultClock();
    const segs = Array.isArray(clock?.segments) ? clock.segments.slice() : [{ ...defaultClock(), ...(clock || {}), segments: undefined, since: 0 }];
    let next = { ...cur, since: realMs };
    if (change.mode === 'real') next = { ...next, mode: 'real' };
    if (change.mode === 'story') next = { mode: 'story', story: new Date(change.at ?? storyNow(clock, realMs)).toISOString(), setAt: realMs, skipMs: 0, since: realMs };
    if (Number.isFinite(change.skipMs) && change.skipMs) next = { ...next, skipMs: (Number(next.skipMs) || 0) + change.skipMs };
    for (const seg of segs) delete seg.segments;
    const kept = segs.filter(seg => (Number(seg.since) || 0) < realMs);
    kept.push(next);
    const out = { ...next, segments: capSegments(kept) };
    return out;
}

/** Wall-clock pieces of a story moment, in the reader's own time zone (the page) or the server's. */
export function clockParts(ms) {
    const d = new Date(ms);
    const h = d.getHours();
    const m = d.getMinutes();
    return {
        h, m,
        time: `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`,
        short: `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')}`,
        day: d.toLocaleDateString('en-US', { weekday: 'long' }),
        dayShort: d.toLocaleDateString('en-US', { weekday: 'short' }),
        date: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        dayKey: `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`,
    };
}

// ---------------- the slot ----------------
export function emptySlot() {
    return { v: SLOT_VERSION, contacts: [], conversations: [], texts: [], reads: {}, clock: defaultClock(), seq: 0 };
}

/** A slot read from storage made whole: unknown shapes become empty, arrays bounded. */
export function normalizeSlot(raw) {
    const s = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const out = emptySlot();
    out.contacts = (Array.isArray(s.contacts) ? s.contacts : []).filter(c => c && c.name).slice(0, 300)
        .map(c => ({ id: String(c.id || slug(c.name)), name: String(c.name).slice(0, 80), brief: String(c.brief || '').slice(0, 1500), charId: c.charId ? String(c.charId) : null }));
    out.conversations = (Array.isArray(s.conversations) ? s.conversations : []).filter(c => c && c.id).slice(0, 200)
        .map(c => ({ id: String(c.id), title: String(c.title || '').slice(0, 80), group: !!c.group, members: (Array.isArray(c.members) ? c.members : []).map(String).slice(0, 30) }));
    out.texts = (Array.isArray(s.texts) ? s.texts : []).filter(t => t && t.conv && t.text).slice(-2000)
        .map(t => ({ id: String(t.id), n: Number(t.n) || 0, conv: String(t.conv), from: String(t.from || 'me'), text: String(t.text).slice(0, MAX_TEXT), at: Number(t.at) || 0, real: Number(t.real) || Number(t.at) || 0, after: t.after ? String(t.after).slice(0, 80) : null }));
    out.reads = s.reads && typeof s.reads === 'object' ? { ...s.reads } : {};
    out.clock = { ...defaultClock(), ...(s.clock && typeof s.clock === 'object' ? s.clock : {}) };
    if (Array.isArray(out.clock.segments)) out.clock.segments = capSegments(out.clock.segments.filter(x => x && typeof x === 'object'));
    out.seq = Math.max(Number(s.seq) || 0, ...out.texts.map(t => t.n));
    return out;
}

/** Whether a name means the reader's own character. */
export function isUser(name, userName) {
    const n = String(name || '').trim().toLowerCase();
    if (!n) return false;
    return n === '{{user}}' || n === 'you' || n === 'me' || n === String(userName || '').trim().toLowerCase();
}

// ---------------- what a phone text followed ----------------
// A text typed on the phone (and its answer) follows the reply shown when it was sent: the message at that
// place, on that swipe, written at that moment. Swipe that reply away, delete it or branch before it, and the
// texts go with it; swipe back and they return, as the story's own texts do. Branches keep places, swipes
// and dates, so the texts travel with a branch. Texts from before this existed follow nothing (always shown).
// Deleting an earlier message renumbers the ones after it, so a key that misses by place is matched again
// by swipe and moment alone (a regenerate rewrites the moment: the reply they answered is gone, as on a swipe).
export const anchorKey = (m) => `${Number(m.seq) || 0}:${Number(m.swipeId) || 0}:${Number(m.realMs) || 0}`;
const looseOf = (key) => { const [, sw, ms] = String(key).split(':'); return Number(ms) ? `${sw}:${ms}` : null; };
/** The anchor for a text sent now: the newest message the reader sees. */
export function anchorOf(history) {
    const m = Array.isArray(history) ? history.at(-1) : null;
    return m ? anchorKey(m) : null;
}

// ---------------- the view ----------------
/**
 * Everything the phone shows, built from the slot and the chat's history.
 * @param {object} slot normalized slot
 * @param {Array<{ id: number, seq: number, text: string, realMs: number }>} history the chat's visible messages (shown text)
 * @param {{ charName: string, userName: string, charId?: string|null, nowMs?: number }} names
 */
export function buildView(slot, history, names) {
    const nowMs = names.nowMs ?? Date.now();
    const contacts = new Map();
    const addContact = (name, extra = {}) => {
        const id = slug(name);
        if (!contacts.has(id)) contacts.set(id, { id, name: String(name).trim(), brief: '', charId: null, origin: 'story', ...extra });
        return contacts.get(id);
    };
    // the chat's own character is always a contact
    if (names.charName) addContact(names.charName, { charId: names.charId || null, origin: 'card' });
    for (const c of slot.contacts) contacts.set(c.id, { ...c, origin: c.charId ? 'card' : 'saved' });

    const convs = new Map();
    const dmId = (contactId) => `dm:${contactId}`;
    const ensureConv = (id, title, group, members) => {
        if (!convs.has(id)) convs.set(id, { id, title, group, members: [...members], texts: [] });
        const c = convs.get(id);
        for (const m of members) if (!c.members.includes(m)) c.members.push(m);
        return c;
    };
    for (const c of slot.conversations) ensureConv(c.id, c.title, c.group, c.members);

    // Messages from before the story clock was first set (a fork keeps its parent's dates) count as
    // happening at the clock as it stood when the phone was first used after that (the reader may set the
    // time, then skip ahead a few times), unless the phone already held texts from before: no fake gap.
    const segs = Array.isArray(slot.clock?.segments) && slot.clock.segments.length ? slot.clock.segments : [slot.clock || {}];
    const firstStory = segs.find(x => x && x.mode === 'story');
    const storySince = Number(firstStory?.since) || 0;
    let floor = 0;
    if (firstStory && !slot.texts.some(t => t.real < storySince)) {
        const uses = [...slot.texts.map(t => t.real), ...history.filter(m => hasTags(m.text)).map(m => Number(m.realMs) || 0)].filter(r => r >= storySince);
        const firstUse = uses.reduce((a, b) => Math.min(a, b), Infinity);
        for (const seg of segs) if ((Number(seg?.since) || 0) >= storySince && (Number(seg?.since) || 0) <= firstUse) floor = Number(seg.since) || 0;
    }
    const shownAnchors = new Set(history.map(anchorKey));
    const shownLoose = new Set(history.map(m => looseOf(anchorKey(m))).filter(Boolean));
    const anchorShown = (key) => shownAnchors.has(key) || (looseOf(key) !== null && shownLoose.has(looseOf(key)));

    // texts the story wrote, in history order
    for (const msg of history) {
        if (!hasTags(msg.text)) continue;
        let n = 0;
        for (const p of splitTags(msg.text)) {
            if (p.type !== 'phone') continue;
            n++;
            const fromUser = isUser(p.from, names.userName);
            const sender = fromUser ? null : addContact(p.from || names.charName || 'Unknown');
            let conv;
            if (p.chat) {
                conv = ensureConv(`gc:${slug(p.chat)}`, p.chat, true, sender ? [sender.id] : []);
            } else {
                const other = fromUser ? (p.to && !isUser(p.to, names.userName) ? addContact(p.to) : addContact(names.charName || 'Unknown')) : sender;
                conv = ensureConv(dmId(other.id), other.name, false, [other.id]);
            }
            const real = (msg.realMs || nowMs) + n; // keeps a reply's texts in their written order
            conv.texts.push({ id: `rp:${msg.id}:${n}`, from: fromUser ? 'me' : sender.id, text: p.text, at: storyNow(slot.clock, Math.max(real, floor)), real, origin: 'story', seq: msg.seq });
        }
    }
    // texts typed on the phone, and their answers
    for (const t of slot.texts) {
        const c = convs.get(t.conv);
        if (!c || (t.after && !anchorShown(t.after))) continue;
        c.texts.push({ id: t.id, n: t.n, from: t.from, text: t.text, at: t.at, real: t.real, origin: 'phone' });
    }
    const list = [...convs.values()].map(c => {
        // texts hidden with a swiped-away reply never count as unread
        // in the order they were sent, which a clock set back in time never changes
        c.texts.sort((a, b) => a.real - b.real);
        // a story text was read in the story itself; only an answer that arrived on the phone waits
        const seen = Number(slot.reads[c.id]) || 0;
        const unread = c.texts.filter(t => t.origin === 'phone' && t.from !== 'me' && t.n > seen).length;
        return { ...c, unread, last: c.texts.at(-1) || null };
    }).filter(c => c.texts.length || slot.conversations.some(x => x.id === c.id))
        .sort((a, b) => (b.last?.real || 0) - (a.last?.real || 0));
    return { contacts: [...contacts.values()], conversations: list, now: storyNow(slot.clock, nowMs), clock: slot.clock };
}

/** The slot with a conversation read up to its newest text. */
export function markRead(slot, convId) {
    const top = Math.max(0, ...slot.texts.filter(t => t.conv === convId).map(t => t.n));
    if ((Number(slot.reads[convId]) || 0) >= top) return false;
    slot.reads[convId] = top;
    return true;
}

/** Adds a text to the slot; answers it. at = story ms. */
export function addText(slot, { conv, from, text, at, real = Date.now(), after = null }) {
    slot.seq = (Number(slot.seq) || 0) + 1;
    const t = { id: `t${slot.seq}`, n: slot.seq, conv: String(conv), from: String(from), text: String(text).slice(0, MAX_TEXT), at: Number(at) || 0, real: Number(real) || 0, after: after ? String(after) : null };
    slot.texts.push(t);
    if (slot.texts.length > 2000) slot.texts.splice(0, slot.texts.length - 2000);
    return t;
}

/** The newest texts across every conversation, oldest first, for the roleplay's prompt. */
export function recentTexts(view, count = 8) {
    const all = [];
    for (const c of view.conversations) for (const t of c.texts) all.push({ conv: c, t });
    all.sort((a, b) => a.t.real - b.t.real);
    return all.slice(-Math.max(0, count));
}

/** The roleplay's view of the phone: the clock and the recent texts, as plain lines. */
export function phoneSnapshot(view, { userName = 'You', count = 8 } = {}) {
    const name = (id) => id === 'me' ? userName : (view.contacts.find(c => c.id === id)?.name || id);
    const now = clockParts(view.now);
    const lines = [`Phone clock: ${now.day}, ${now.date}, ${now.time}.`];
    const recent = recentTexts(view, count);
    if (recent.length) {
        lines.push('Recent texts on the phone, oldest first:');
        for (const { conv, t } of recent) {
            const when = clockParts(t.at);
            const where = conv.group ? ` in ${conv.title}` : (t.from === 'me' ? ` to ${conv.title}` : '');
            lines.push(`- [${when.dayShort} ${when.time}] ${name(t.from)}${where}: ${t.text.replace(/\s+/g, ' ')}`);
        }
    }
    return lines.join('\n');
}

/** How the roleplay writes a text, for its prompt. */
export function phoneRules(userName = '{{user}}') {
    return [
        'Phones exist in this story. When a character sends a text message, write it as its own tag in the reply, where it arrives in the scene:',
        `<phone from="Name" to="${userName}">the text</phone>`,
        'For a group chat use chat="Group name" instead of to. For a text the user\'s character sends, use from="' + userName + '".',
        'Keep texts short and in each sender\'s own texting voice. Characters only know a text if they sent it, received it, or were shown it. Never repeat a text\'s words in the prose around it.',
    ].join('\n');
}

/** A model's answer for a conversation, as one or more texts: plain lines for a direct chat, "Name: text" lines for a group. */
export function parseReply(raw, { group = false, members = [], fallbackFrom }) {
    const s = String(raw ?? '').replace(/^```[a-z]*\n?|```$/gi, '').trim();
    if (!s) return [];
    const byName = new Map(members.map(m => [String(m.name).toLowerCase(), m.id]));
    const firstNames = new Map(members.map(m => [String(m.name).split(/\s+/)[0].toLowerCase(), m.id]));
    const out = [];
    for (const lineRaw of s.split(/\n+/)) {
        const line = lineRaw.replace(/^[-*•]\s*/, '').trim();
        if (!line) continue;
        const m = /^([^:\n]{1,40}):\s+(.+)$/.exec(line);
        if (m) {
            const who = m[1].replace(/[*_[\]]/g, '').trim().toLowerCase();
            const id = byName.get(who) || firstNames.get(who) || firstNames.get(who.split(/\s+/)[0]);
            if (id) { out.push({ from: id, text: m[2].trim() }); continue; }
            if (!group) { out.push({ from: fallbackFrom, text: m[2].trim() }); continue; }
        }
        if (group && out.length) out.push({ from: out.at(-1).from, text: line });
        else out.push({ from: fallbackFrom, text: line });
    }
    return out.slice(0, 6).map(t => ({ ...t, text: t.text.replace(/^["“](.*)["”]$/s, '$1').slice(0, MAX_TEXT) }));
}
