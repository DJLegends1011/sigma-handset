import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
    splitTags, buildView, normalizeSlot, parseReply, storyNow, phoneSnapshot, addText, markRead, slug, isUser, anchorOf,
} from '../client/core/phone-core.js';

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SIGMA_DIR = process.env.SIGMA_DIR || 'D:/ProjectSigma-main';

// ---------------- the core, DOM-free ----------------
test('lintExtension finds nothing', async () => {
    const { lintExtension } = await import(pathToFileURL(path.join(SIGMA_DIR, 'tools/extension-kit/lint.mjs')).href);
    assert.deepEqual(lintExtension(DIR), []);
});

test('splitTags: prose and texts in order, attributes either quote, empty texts dropped', () => {
    const parts = splitTags('She looks down. <phone from="Kirishima" to=\'{{user}}\'>on my way</phone> Then <PHONE chat="Class 3-A" from="Kaminari">who told him</PHONE><phone from="x"> </phone>');
    assert.deepEqual(parts.map(p => p.type), ['text', 'phone', 'text', 'phone']);
    assert.equal(parts[1].from, 'Kirishima');
    assert.equal(parts[1].to, '{{user}}');
    assert.equal(parts[3].chat, 'Class 3-A');
    assert.equal(parts[3].text, 'who told him');
});

test('buildView: story texts come from the history, so a swipe or delete leaves nothing behind', () => {
    const slot = normalizeSlot({});
    const names = { charName: 'Mina Ashido', userName: 'Izzy', charId: 'c1', nowMs: Date.UTC(2026, 3, 12, 20, 0) };
    const history = [
        { id: 1, seq: 0, text: 'hi', realMs: names.nowMs - 60000 },
        { id: 2, seq: 1, text: '<phone from="Kirishima" to="Izzy">omw</phone><phone from="Izzy" to="Kirishima">hurry</phone><phone chat="Class 3-A" from="Kaminari">BRO</phone>', realMs: names.nowMs },
    ];
    const v = buildView(slot, history, names);
    const dm = v.conversations.find(c => c.id === 'dm:kirishima');
    assert.deepEqual(dm.texts.map(t => [t.from, t.text]), [['kirishima', 'omw'], ['me', 'hurry']]);
    assert.ok(v.conversations.some(c => c.id === 'gc:class-3-a' && c.group));
    assert.ok(v.contacts.some(c => c.name === 'Mina Ashido' && c.origin === 'card'));
    assert.ok(v.contacts.some(c => c.name === 'Kaminari' && c.origin === 'story'));
    assert.equal(dm.unread, 0, 'a text the story showed is already read');
    // the reply swiped away: its texts go with it
    const v2 = buildView(slot, history.slice(0, 1), names);
    assert.equal(v2.conversations.length, 0);
});

test('phone texts: unread until read, the snapshot lists them oldest first', () => {
    const slot = normalizeSlot({ conversations: [{ id: 'dm:kirishima', title: 'Kirishima', members: ['kirishima'] }], contacts: [{ name: 'Kirishima' }] });
    addText(slot, { conv: 'dm:kirishima', from: 'me', text: 'where are you', at: 1000 });
    addText(slot, { conv: 'dm:kirishima', from: 'kirishima', text: 'stairs', at: 2000 });
    const names = { charName: 'Mina', userName: 'Izzy', nowMs: 5000 };
    let v = buildView(slot, [], names);
    assert.equal(v.conversations[0].unread, 1);
    assert.equal(markRead(slot, 'dm:kirishima'), true);
    v = buildView(slot, [], names);
    assert.equal(v.conversations[0].unread, 0);
    const snap = phoneSnapshot(v, { userName: 'Izzy' });
    assert.match(snap, /Izzy to Kirishima: where are you\n- \[.*\] Kirishima: stairs/);
});

test('the clock: real time plus skips, story time running live from where it was set', () => {
    assert.equal(storyNow({ mode: 'real', skipMs: 60000 }, 1000), 61000);
    const set = Date.parse('2026-04-12T20:00:00Z');
    const c = { mode: 'story', story: new Date(set).toISOString(), setAt: 10_000, skipMs: 0 };
    assert.equal(storyNow(c, 70_000), set + 60_000);
    assert.equal(storyNow({ ...c, skipMs: 3600e3 }, 10_000), set + 3600e3);
});

test('changing the clock never moves texts already sent, and a thread keeps its written order', async () => {
    const { changeClock } = await import('../client/core/phone-core.js');
    const slot = normalizeSlot({});
    const names = { charName: 'Mina', userName: 'Izzy', nowMs: 2_000_000 };
    const history = [{ id: 1, seq: 0, text: '<phone from="Kirishima">first</phone>', realMs: 1_000_000 }];
    // a text typed on the phone before the clock changes: the phone held texts then, so nothing moves
    addText(slot, { conv: 'dm:kirishima', from: 'me', text: 'zero', at: storyNow(slot.clock, 1_200_000), real: 1_200_000 });
    const before = buildView(slot, history, names).conversations[0].texts[0].at;
    // the story set back to an April evening, then an hour skipped, after that text
    slot.clock = changeClock(slot.clock, { mode: 'story', at: Date.parse('2026-04-12T20:00:00Z') }, 1_500_000);
    slot.clock = changeClock(slot.clock, { skipMs: 3600e3 }, 1_600_000);
    addText(slot, { conv: 'dm:kirishima', from: 'me', text: 'second', at: storyNow(slot.clock, 1_700_000), real: 1_700_000 });
    const v = buildView(slot, history, names);
    const texts = v.conversations[0].texts;
    assert.equal(texts[0].at, before, 'the old text kept its time');
    assert.deepEqual(texts.map(t => t.text), ['first', 'zero', 'second'], 'written order, though the story clock went back');
    assert.equal(storyNow(slot.clock, 1_700_000), Date.parse('2026-04-12T20:00:00Z') + 200_000 + 3600e3);
});

test('a fork: messages from before the story clock was first set sit at that moment, not days earlier', async () => {
    const { changeClock } = await import('../client/core/phone-core.js');
    const slot = normalizeSlot({});
    const setReal = Date.parse('2026-11-30T06:10:00Z');
    const storyAt = Date.parse('2026-11-30T23:13:00Z');
    const names = { charName: 'Juri Han', userName: 'Demetri', nowMs: setReal + 300_000 };
    const history = [
        { id: 1, seq: 1, text: '<phone from="Demetri" to="Juri Han">huh</phone>', realMs: Date.parse('2026-11-21T20:17:00Z') }, // the parent's date
        { id: 2, seq: 2, text: '<phone from="Juri Han">stfu geek</phone>', realMs: setReal + 120_000 },
    ];
    slot.clock = changeClock(slot.clock, { mode: 'story', at: storyAt - 2 * 3600e3 }, setReal - 2000);
    // set two hours early, then skipped ahead twice before the phone was used
    slot.clock = changeClock(slot.clock, { skipMs: 3600e3 }, setReal - 1000);
    slot.clock = changeClock(slot.clock, { skipMs: 3600e3 }, setReal);
    const texts = buildView(slot, history, names).conversations[0].texts;
    assert.deepEqual(texts.map(t => t.text), ['huh', 'stfu geek']);
    assert.equal(texts[0].at, storyAt + 2000, '(the clock ran 2 s live while skipping) the inherited message sits at the clock as it stood when the phone was first used');
    assert.equal(texts[1].at, storyAt + 2000 + 120_000 + 1, '(+1 ms: its first text, which keeps a reply\'s texts in written order)');
});

test('the clock floor: a story clock set but the phone never used yet, and the cap keeps the first story segment', async () => {
    const { changeClock, capSegments } = await import('../client/core/phone-core.js');
    const slot = normalizeSlot({});
    const storyAt = Date.parse('2026-11-30T23:00:00Z');
    slot.clock = changeClock(slot.clock, { mode: 'story', at: storyAt }, 1_000_000);
    const history = [{ id: 1, seq: 0, text: '<phone from="Juri Han">old</phone>', realMs: 10 }];
    const t = buildView(slot, history, { charName: 'Juri Han', userName: 'D', nowMs: 2_000_000 }).conversations[0].texts[0];
    assert.ok(Number.isFinite(t.at) && t.at >= storyAt, 'no phone use yet: the newest segment, never NaN');
    for (let i = 0; i < 80; i++) slot.clock = changeClock(slot.clock, { skipMs: 60e3 }, 1_100_000 + i);
    assert.equal(slot.clock.segments.length, 50);
    assert.equal(slot.clock.segments[0].since, 1_000_000, 'the first story segment survives the cap');
    assert.equal(capSegments([1, 2]).length, 2);
});

test('phone texts follow the reply they were sent after: swiped away they hide, swiped back they return', () => {
    const slot = normalizeSlot({ conversations: [{ id: 'dm:juri-han', title: 'Juri Han', members: ['juri-han'] }] });
    const names = { charName: 'Juri Han', userName: 'Demetri', nowMs: 10_000_000 };
    const swipe0 = [{ id: 1, seq: 0, text: 'hi', realMs: 1000 }, { id: 2, seq: 1, text: 'swipe zero', realMs: 2000, swipeId: 0 }];
    addText(slot, { conv: 'dm:juri-han', from: 'me', text: '6 sharp', at: 3000, real: 3000, after: anchorOf(swipe0) });
    addText(slot, { conv: 'dm:juri-han', from: 'juri-han', text: 'door is open', at: 4000, real: 4000, after: anchorOf(swipe0) });
    addText(slot, { conv: 'dm:juri-han', from: 'me', text: 'old text, from before anchors', at: 500, real: 500 });
    const shown = (h) => buildView(slot, h, names).conversations[0]?.texts.map(t => t.text) || [];
    assert.deepEqual(shown(swipe0), ['old text, from before anchors', '6 sharp', 'door is open']);
    const swipe1 = [swipe0[0], { ...swipe0[1], text: 'swipe one', swipeId: 1, realMs: 5000 }];
    assert.deepEqual(shown(swipe1), ['old text, from before anchors'], 'swiped away: the texts that answered it hide');
    assert.equal(buildView(slot, swipe1, names).conversations[0].unread, 0, 'a hidden answer is never unread');
    assert.deepEqual(shown(swipe0), ['old text, from before anchors', '6 sharp', 'door is open'], 'swiped back: they return');
    assert.deepEqual(shown(swipe0.slice(0, 1)), ['old text, from before anchors'], 'the reply deleted: they go');
    // an earlier message deleted: the reply moves up a place, its texts stay
    assert.deepEqual(shown([{ ...swipe0[1], seq: 0 }]), ['old text, from before anchors', '6 sharp', 'door is open'], 'renumbered by a delete');
    // regenerated in place (a new moment on the same swipe): the reply they answered is gone, so are they
    assert.deepEqual(shown([swipe0[0], { ...swipe0[1], text: 'regenerated', realMs: 7000 }]), ['old text, from before anchors'], 'regenerate hides them');
    // a reply the RP added after the texts keeps them
    assert.deepEqual(shown([...swipe0, { id: 3, seq: 2, text: 'later', realMs: 9000 }]).length, 3);
    // stored and read back
    assert.equal(normalizeSlot(JSON.parse(JSON.stringify(slot))).texts[0].after, anchorOf(swipe0));
});

test('dressRendered: takes the texts out of the app\'s own HTML, keeps its classes and what the scripts changed', async () => {
    const { dressRendered, tagRuns } = await import('../client/core/phone-core.js');
    const raw = '*Three phones buzz.*\n\n<phone from="Kirishima">BRO he knows</phone>\n<phone from="Kirishima">who told him?? it\'s "bad"</phone>\n\n*Plan B.*\n\n<phone chat="Class 3-A" from="Denki">HE HAS A WHISK</phone><phone from="X">changed by a script</phone>';
    // what the app renders: tags gone, their text kept, a scope class on the top-level elements, a display script's change
    const html = '<p class="cl-msg-scope-a1"><em>Three phones buzz.</em></p><p class="cl-msg-scope-a1">BRO he knows<br>who told him?? it&#39;s &quot;bad&quot;</p><p class="cl-msg-scope-a1"><em>PLAN B (script)</em></p><p class="cl-msg-scope-a1">HE HAS A WHISK CHANGED</p>';
    const { html: out, placed } = dressRendered(html, tagRuns(raw));
    assert.deepEqual(placed, [0, 1]);
    assert.doesNotMatch(out, /BRO he knows|who told him/);
    assert.match(out, /<p class="cl-msg-scope-a1"><span class="hs-insert" data-hs-run="0"><\/span><\/p>/, 'the card keeps its paragraph, its line break gone');
    assert.match(out, /PLAN B \(script\)/, 'the display script\'s change stays');
    assert.match(out, /<span class="hs-insert" data-hs-run="1"><\/span> CHANGED/, 'a text the script changed is left in place');
    assert.equal((out.match(/cl-msg-scope-a1/g) || []).length, 4, 'every scope class kept');
    // nothing found: the HTML is handed back as it was
    assert.deepEqual(dressRendered('<p>other</p>', tagRuns(raw)), { html: '<p>other</p>', placed: [] });
});

test('store: a chat switched mid-call never shows the old chat\'s phone', async () => {
    const { createStore } = await import('../client/store.js');
    let release;
    const call = (p) => (p.endsWith('/send') ? new Promise(r => { release = () => r({ conversations: [], contacts: [], clock: {}, chat: 'A' }); }) : Promise.resolve({ conversations: [], contacts: [], clock: {}, chat: p.includes('/B') ? 'B' : 'A' }));
    const store = createStore({ call });
    await store.show('A');
    const sending = store.send('c1', 'hi');
    await store.show('B');
    release();
    await sending;
    assert.equal(store.view.chat, 'B');
});

test('parseReply: plain lines for one person, named lines for a group, quotes and bullets trimmed', () => {
    assert.deepEqual(parseReply('"omw!!"\nalmost there', { members: [{ id: 'k', name: 'Kirishima' }], fallbackFrom: 'k' }), [{ from: 'k', text: 'omw!!' }, { from: 'k', text: 'almost there' }]);
    const members = [{ id: 'denki', name: 'Denki Kaminari' }, { id: 'izuku', name: 'Izuku Midoriya' }];
    assert.deepEqual(parseReply('- Denki: lmao\n**Izuku**: Technically\nyes', { group: true, members, fallbackFrom: 'denki' }),
        [{ from: 'denki', text: 'lmao' }, { from: 'izuku', text: 'Technically' }, { from: 'izuku', text: 'yes' }]);
    assert.equal(slug('Class 3-A (Do NOT add)'), 'class-3-a-do-not-add');
    assert.ok(isUser('{{user}}', 'Izzy') && isUser('izzy', 'Izzy') && !isUser('Kirishima', 'Izzy'));
});

// ---------------- the server half, in a throwaway Sigma with a mock model ----------------
let sigma; let s; let mock; let chatId; let lastAsk = null; let answer = 'omw!!\nalmost there';
before(async () => {
    mock = http.createServer(async (req, res) => {
        let body = '';
        for await (const c of req) body += c;
        if (req.url.includes('/models')) { res.end(JSON.stringify({ data: [{ id: 'mock' }] })); return; }
        lastAsk = JSON.parse(body || '{}');
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ choices: [{ index: 0, message: { role: 'assistant', content: answer }, finish_reason: 'stop' }] }));
    });
    await new Promise(r => mock.listen(0, '127.0.0.1', r));
    const { startSigma } = await import(pathToFileURL(path.join(SIGMA_DIR, 'tools/extension-kit/index.mjs')).href);
    sigma = await startSigma({ extensions: [DIR], prefix: 'handset-test' });
    s = sigma.session;
    await s.enable('handset', true);
    await s.api('/llm/profiles', 'POST', { name: 'Mock', kind: 'openai', baseUrl: `http://127.0.0.1:${mock.address().port}/v1`, apiKey: 'x', model: 'mock' });
    const char = await s.importCard({ name: 'Mina Ashido', description: 'A bubbly classmate who loves gossip.', first_mes: 'hi' });
    const chat = await s.api(`/characters/${char.id}/chats`, 'POST', { name: 'Phone test' });
    chatId = chat.body.id || chat.body.chat?.id;
    await s.api(`/chats/${chatId}/messages`, 'PUT', { messages: [firstReply()] });
});
after(async () => {
    mock?.close();
    try { await sigma?.close(); } catch { /* temp home on Windows */ }
});

const SENT_AT = new Date().toISOString();
const FIRST = 'Her phone buzzes. <phone from="Kirishima" to="{{user}}">he knows about the cake</phone>';
// the chat's one reply, on its first swipe or on a second one that went elsewhere
function firstReply(swipe = 0) {
    const swipes = [FIRST, 'Her phone stays quiet.'];
    return { name: 'Mina Ashido', is_user: false, mes: swipes[swipe], swipes, swipe_id: swipe, send_date: SENT_AT };
}

test('server: the view reads story texts, a text gets an answer from the model, and the slot keeps both', async () => {
    const ext = s.ext('handset');
    let v = await ext(`/chats/${chatId}`);
    assert.equal(v.status, 200, JSON.stringify(v.body));
    const kiri = v.body.conversations.find(c => c.id === 'dm:kirishima');
    assert.ok(kiri, 'the tag made a conversation');
    v = await ext(`/chats/${chatId}/send`, 'POST', { conv: 'dm:kirishima', text: 'who told him??' });
    assert.equal(v.status, 200);
    v = await ext(`/chats/${chatId}/reply`, 'POST', { conv: 'dm:kirishima' });
    assert.equal(v.status, 200, JSON.stringify(v.body));
    const texts = v.body.conversations.find(c => c.id === 'dm:kirishima').texts.map(t => [t.from, t.text]);
    assert.deepEqual(texts.slice(-3), [['me', 'who told him??'], ['kirishima', 'omw!!'], ['kirishima', 'almost there']]);
    assert.match(lastAsk.messages[0].content, /Kirishima's next text messages/);
    assert.match(lastAsk.messages[0].content, /\[text: he knows about the cake\]/);
    assert.equal(v.body.conversations.find(c => c.id === 'dm:kirishima').unread, 2);
    await ext(`/chats/${chatId}/read`, 'POST', { conv: 'dm:kirishima' });
    v = await ext(`/chats/${chatId}`);
    assert.equal(v.body.conversations.find(c => c.id === 'dm:kirishima').unread, 0);
    // the reply swiped: the texts typed after it, and their answers, hide with it; swiped back, they return
    await s.api(`/chats/${chatId}/messages`, 'PUT', { messages: [firstReply(1)] });
    v = await ext(`/chats/${chatId}`);
    assert.equal(v.status, 200);
    assert.ok(!v.body.conversations.some(c => c.texts.some(t => t.text === 'who told him??' || t.text === 'omw!!')), JSON.stringify(v.body.conversations));
    await s.api(`/chats/${chatId}/messages`, 'PUT', { messages: [firstReply(0)] });
    v = await ext(`/chats/${chatId}`);
    assert.deepEqual(v.body.conversations.find(c => c.id === 'dm:kirishima').texts.map(t => t.text).slice(-3), ['who told him??', 'omw!!', 'almost there']);
    // a message before it, then gone again: the reply changes place both times, its texts stay
    const earlier = { name: 'Izzy', is_user: true, mes: 'hey', send_date: new Date(Date.parse(SENT_AT) - 60e3).toISOString() };
    await s.api(`/chats/${chatId}/messages`, 'PUT', { messages: [earlier, firstReply(0)] });
    v = await ext(`/chats/${chatId}`);
    assert.ok(v.body.conversations.find(c => c.id === 'dm:kirishima').texts.some(t => t.text === 'almost there'), 'kept at a new place');
    await s.api(`/chats/${chatId}/messages`, 'PUT', { messages: [firstReply(0)] });
});

test('server: a group, the clock, and the phone in the roleplay prompt', async () => {
    const ext = s.ext('handset');
    let v = await ext(`/chats/${chatId}/conversations`, 'POST', { names: ['Denki Kaminari', 'Izuku Midoriya'], title: 'Class 3-A' });
    assert.equal(v.status, 200, JSON.stringify(v.body));
    assert.equal(v.body.conv, 'gc:class-3-a');
    answer = 'Denki: lmao\nIzuku: Technically the timestamps support it.';
    await ext(`/chats/${chatId}/send`, 'POST', { conv: 'gc:class-3-a', text: 'act natural' });
    v = await ext(`/chats/${chatId}/reply`, 'POST', { conv: 'gc:class-3-a' });
    const g = v.body.conversations.find(c => c.id === 'gc:class-3-a');
    assert.deepEqual(g.texts.slice(-2).map(t => t.from), ['denki-kaminari', 'izuku-midoriya']);
    v = await ext(`/chats/${chatId}/clock`, 'POST', { mode: 'story', story: '2026-04-12T20:00:00Z' });
    assert.equal(v.body.clock.mode, 'story');
    v = await ext(`/chats/${chatId}/clock`, 'POST', { skipMinutes: 60 });
    assert.ok(Math.abs(v.body.now - Date.parse('2026-04-12T21:00:00Z')) < 60000);
    const bad = await ext(`/chats/${chatId}/clock`, 'POST', { mode: 'story', story: 'not a date' });
    assert.equal(bad.status, 400);
    const prompt = await s.api(`/chats/${chatId}/prompt`);
    const all = JSON.stringify(prompt.body);
    assert.match(all, /<phone_state>/);
    assert.match(all, /Phone clock: Sunday, Apr 12/);
    assert.match(all, /Izuku Midoriya in Class 3-A: Technically/);
    assert.match(all, /<phone from=\\"Name\\"/);
});

test('server: refusals name the problem', async () => {
    const ext = s.ext('handset');
    assert.equal((await ext(`/chats/${chatId}/send`, 'POST', { conv: 'dm:nobody', text: 'hi' })).status, 404);
    assert.equal((await ext(`/chats/${chatId}/send`, 'POST', { conv: 'dm:kirishima' })).status, 400);
    assert.equal((await ext('/chats/nope/send', 'POST', { conv: 'x', text: 'y' })).status, 404);
});
