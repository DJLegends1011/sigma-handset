// Handset, the server half: each chat's phone in its slot, texting through the reader's own model,
// and the phone in the roleplay's prompt (a block, or {{phone}} / {{phone_rules}} where a preset writes them).
import {
    normalizeSlot, buildView, phoneSnapshot, phoneRules, parseReply, addText, markRead, storyNow, changeClock, slug, clockParts, anchorOf,
} from '../client/core/phone-core.js';

const ID = 'handset';
const STORY_TAIL = 8;        // roleplay messages a phone reply reads for context
const THREAD_TAIL = 30;      // texts of the thread a reply reads
const CARD_CHARS = 2500;     // of a card's description and personality

export function register(router, ctx) {
    const readSlot = (db, chatId) => normalizeSlot(ctx.chatSlot.get(db, chatId));
    const writeSlot = (db, chatId, slot) => ctx.chatSlot.set(db, chatId, slot);

    // the chat's visible messages as the phone reads them: shown text, real time
    function historyOf(db, chatId) {
        const read = ctx.prompt.read(db, chatId);
        if (!read) return null;
        const history = read.history.filter(h => ctx.prompt.visible(h.msg)).map(h => ({
            id: h.id, seq: h.seq, text: ctx.messages.shown(h.msg), isUser: !!h.msg.is_user, name: h.msg.name,
            realMs: ctx.stores.chats.parseStDate(h.msg.send_date) || 0, swipeId: Number.isInteger(h.msg.swipe_id) ? h.msg.swipe_id : 0,
        }));
        return { read, history };
    }
    function namesOf(db, chatId, read) {
        const row = ctx.stores.chats.getChatRow(db, chatId);
        return { charName: read.charName, userName: read.userName, charId: row?.char_id || null };
    }
    function viewOf(db, chatId) {
        const h = historyOf(db, chatId);
        if (!h) return null;
        const names = namesOf(db, chatId, h.read);
        const slot = readSlot(db, chatId);
        return { slot, names, h, view: buildView(slot, h.history, names) };
    }
    const answer = (res, built) => res.json({
        ...built.view,
        names: { charName: built.names.charName, userName: built.names.userName },
        settings: { placement: ctx.setting(built.reqDb, 'placement') },
    });

    router.get('/chats/:chatId', ctx.requireChat, (req, res) => {
        const built = viewOf(req.db, req.params.chatId);
        if (!built) return res.status(404).json({ error: 'no such chat' });
        built.reqDb = req.db;
        return answer(res, built);
    });

    // a text from the reader; the reply comes from /reply, so the phone can show the typing meanwhile
    router.post('/chats/:chatId/send', ctx.requireChat, (req, res) => {
        const { chatId } = req.params;
        const conv = String(req.body?.conv || '');
        const text = String(req.body?.text || '').trim();
        if (!conv || !text) return res.status(400).json({ error: 'conv and text are required' });
        const built = viewOf(req.db, chatId);
        if (!built) return res.status(404).json({ error: 'no such chat' });
        if (!built.view.conversations.some(c => c.id === conv) && !built.slot.conversations.some(c => c.id === conv)) {
            return res.status(404).json({ error: 'no such conversation on this phone' });
        }
        addText(built.slot, { conv, from: 'me', text, at: storyNow(built.slot.clock), after: anchorOf(built.h.history) });
        markRead(built.slot, conv);
        writeSlot(req.db, chatId, built.slot);
        const again = viewOf(req.db, chatId);
        again.reqDb = req.db;
        return answer(res, again);
    });

    // the contact's (or the group's) answer, from the reader's model
    router.post('/chats/:chatId/reply', ctx.requireChat, async (req, res) => {
        const { chatId } = req.params;
        const convId = String(req.body?.conv || '');
        const built = viewOf(req.db, chatId);
        if (!built) return res.status(404).json({ error: 'no such chat' });
        const conv = built.view.conversations.find(c => c.id === convId);
        if (!conv) return res.status(404).json({ error: 'no such conversation on this phone' });
        const members = conv.members.map(id => built.view.contacts.find(c => c.id === id)).filter(Boolean);
        if (!members.length) return res.status(400).json({ error: 'this conversation has nobody to answer' });
        const messages = replyPrompt(req.db, built, conv, members);
        let out;
        try {
            out = await ctx.llm.chat(req.db, { messages, profileSetting: 'profileId', chatId, params: { maxTokens: 400, temperature: 0.9 } });
        } catch (e) {
            const kind = e?.kind ? ` (${e.kind}${e.status ? ` ${e.status}` : ''})` : '';
            return res.status(502).json({ error: `the model did not answer${kind}: ${e?.message || e}` });
        }
        const texts = parseReply(out.content, { group: conv.group, members, fallbackFrom: members[0].id });
        if (!texts.length) return res.status(502).json({ error: 'the model answered with no text' });
        // the slot as it is now: the reader may have texted again while the model wrote
        const slot = readSlot(req.db, chatId);
        // the conversation may have gone while the model wrote (a branch, an edit of the story's texts)
        const still = slot.conversations.some(c => c.id === conv.id) || buildView(slot, historyOf(req.db, chatId)?.history || [], built.names).conversations.some(c => c.id === conv.id);
        if (!still) return res.status(409).json({ error: 'this conversation is gone from the phone' });
        const real = Date.now();
        // the answer follows the reply the texts it answers followed (a swipe meanwhile hides it with them)
        const after = anchorOf(built.h.history);
        texts.forEach((t, i) => addText(slot, { conv: conv.id, from: t.from, text: t.text, at: storyNow(slot.clock, real + i * 1000), real: real + i * 1000, after }));
        writeSlot(req.db, chatId, slot);
        const again = viewOf(req.db, chatId);
        again.reqDb = req.db;
        return answer(res, again);
    });

    // a new conversation: one person by name (a contact, the chat's character or someone new), or a group
    router.post('/chats/:chatId/conversations', ctx.requireChat, (req, res) => {
        const { chatId } = req.params;
        const names = (Array.isArray(req.body?.names) ? req.body.names : [req.body?.name]).map(n => String(n || '').trim()).filter(Boolean).slice(0, 12);
        const title = String(req.body?.title || '').trim().slice(0, 80);
        if (!names.length) return res.status(400).json({ error: 'name someone to text' });
        const built = viewOf(req.db, chatId);
        if (!built) return res.status(404).json({ error: 'no such chat' });
        const { slot, view } = built;
        const ids = names.map((name) => {
            const known = view.contacts.find(c => c.name.toLowerCase() === name.toLowerCase() || c.id === slug(name));
            if (known) {
                if (!slot.contacts.some(c => c.id === known.id)) slot.contacts.push({ id: known.id, name: known.name, brief: known.brief || '', charId: known.charId || null });
                return known.id;
            }
            const id = slug(name);
            if (!slot.contacts.some(c => c.id === id)) slot.contacts.push({ id, name: name.slice(0, 80), brief: '', charId: null });
            return id;
        });
        const group = ids.length > 1 || !!title;
        const id = group ? `gc:${slug(title || names.join(' '))}` : `dm:${ids[0]}`;
        if (!slot.conversations.some(c => c.id === id)) {
            slot.conversations.push({ id, title: String(group ? (title || names.join(', ')) : slot.contacts.find(c => c.id === ids[0])?.name || names[0]).slice(0, 80), group, members: ids });
        }
        writeSlot(req.db, chatId, slot);
        const again = viewOf(req.db, chatId);
        again.reqDb = req.db;
        return res.json({ conv: id, ...again.view });
    });

    router.post('/chats/:chatId/read', ctx.requireChat, (req, res) => {
        const { chatId } = req.params;
        const slot = readSlot(req.db, chatId);
        if (markRead(slot, String(req.body?.conv || ''))) writeSlot(req.db, chatId, slot);
        return res.json({ ok: true });
    });

    // the clock: real time, or story time running on from a moment the reader sets; timeskip either way
    router.post('/chats/:chatId/clock', ctx.requireChat, (req, res) => {
        const { chatId } = req.params;
        const slot = readSlot(req.db, chatId);
        const b = req.body || {};
        const change = {};
        if (b.mode === 'real') change.mode = 'real';
        if (b.mode === 'story') {
            const at = b.story ? Date.parse(String(b.story)) : storyNow(slot.clock);
            if (!Number.isFinite(at)) return res.status(400).json({ error: 'story time is not a date' });
            change.mode = 'story';
            change.at = at;
        }
        const skip = Number(b.skipMinutes);
        if (Number.isFinite(skip) && skip !== 0) {
            if (Math.abs(skip) > 525600) return res.status(400).json({ error: 'a timeskip is at most a year' });
            change.skipMs = Math.round(skip) * 60000;
        }
        if (!Object.keys(change).length) return res.status(400).json({ error: 'say mode, story or skipMinutes' });
        slot.clock = changeClock(slot.clock, change);
        writeSlot(req.db, chatId, slot);
        const again = viewOf(req.db, chatId);
        again.reqDb = req.db;
        return answer(res, again);
    });

    // ---------------- a phone reply's prompt ----------------
    function cardText(db, charId) {
        if (!charId) return '';
        try {
            const card = ctx.stores.characters.getCharacter(db, charId);
            const d = card?.data || card?.card?.data || {};
            return [d.description, d.personality].filter(Boolean).join('\n\n').slice(0, CARD_CHARS);
        } catch { return ''; }
    }
    function replyPrompt(db, built, conv, members) {
        const { names, h, view } = built;
        const userName = names.userName || 'User';
        const who = members.map(m => {
            const about = (m.charId ? cardText(db, m.charId) : '') || m.brief || 'Someone from the story; keep to what the story shows of them.';
            return `## ${m.name}\n${about}`;
        }).join('\n\n');
        const story = h.history.slice(-STORY_TAIL).map(m => `${m.isUser ? userName : (m.name || names.charName)}: ${m.text.replace(/<phone\b[^>]*>([\s\S]*?)<\/phone\s*>/gi, '[text: $1]')}`).join('\n\n');
        const now = clockParts(view.now);
        const nameOf = (id) => id === 'me' ? userName : (view.contacts.find(c => c.id === id)?.name || id);
        const thread = conv.texts.slice(-THREAD_TAIL).map(t => `${nameOf(t.from)}: ${t.text}`).join('\n');
        const system = [
            conv.group
                ? `You write the next text messages in the group chat "${conv.title}" of an ongoing roleplay. The members are ${members.map(m => m.name).join(', ')}, texting with ${userName}.`
                : `You write ${members[0].name}'s next text messages to ${userName} in an ongoing roleplay.`,
            `It is ${now.day}, ${now.date}, ${now.time} in the story.`,
            'Write like real texting: short messages, each person\'s own voice, slang and punctuation habits. Stay in character and true to what they know: a character knows only what they saw, were told or were texted.',
            conv.group
                ? 'Answer with one to four messages, one per line, each starting with the sender\'s name and a colon. Not everyone has to answer.'
                : 'Answer with one to three messages, one per line. No names, no quotes, no narration, no actions.',
            `\n# Who is texting\n${who}`,
            story ? `\n# The roleplay so far (context only; the people texting know just their part of it)\n${ctx.prompt.fence(story)}` : '',
        ].filter(Boolean).join('\n');
        return [
            { role: 'system', content: system },
            { role: 'user', content: `${ctx.prompt.fence(thread || '(no texts yet)')}\n\nWrite the next ${conv.group ? 'messages in the group' : `messages from ${members[0].name}`} now.` },
        ];
    }

    // ---------------- the phone in the roleplay's prompt ----------------
    const blockText = ({ db, chatId, lastSeq }) => {
        if (!chatId) return '';
        const h = historyOf(db, chatId);
        if (!h) return '';
        const history = Number.isInteger(lastSeq) ? h.history.filter(m => m.seq <= lastSeq) : h.history;
        const names = namesOf(db, chatId, h.read);
        const view = buildView(readSlot(db, chatId), history, names);
        return phoneSnapshot(view, { userName: names.userName, count: Number(ctx.setting(db, 'recent')) || 8 });
    };
    ctx.macros.add('phone', (call) => blockText(call));
    ctx.macros.add('phone_rules', ({ db, chatId }) => {
        if (!chatId) return '';
        const read = ctx.prompt.read(db, chatId);
        return phoneRules(read?.userName || '{{user}}');
    });
    ctx.prompt.addBlock({
        id: 'phone',
        text: (facts) => {
            const where = String(ctx.setting(facts.db, 'placement') || 'at_depth');
            if (where === 'none') return '';
            const snap = blockText(facts);
            if (!snap) return '';
            const read = ctx.prompt.read(facts.db, facts.chatId);
            const rules = ctx.setting(facts.db, 'rules') === false ? '' : `\n\n${phoneRules(read?.userName || '{{user}}')}`;
            const text = `<phone_state>\n${snap}${rules}\n</phone_state>`;
            return where === 'at_depth'
                ? { text, position: 'at_depth', depth: Math.max(0, Number(ctx.setting(facts.db, 'depth')) || 0), role: 'system' }
                : { text, position: where === 'post_history' ? 'post_history' : 'pre_history', role: 'system' };
        },
    });

    router.get('/status', (_req, res) => res.json({ ok: true, id: ID }));
}
