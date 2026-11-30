import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createStore, hueOf, initials, fmtTime } from '../client/core/stub.js';

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SIGMA_DIR = process.env.SIGMA_DIR || 'D:/ProjectSigma-main';

test('lintExtension finds nothing', async () => {
    const { lintExtension } = await import(pathToFileURL(path.join(SIGMA_DIR, 'tools/extension-kit/lint.mjs')).href);
    assert.deepEqual(lintExtension(DIR), []);
});

test('stub store: send adds the line, a canned reply follows, unread clears on read', async () => {
    const s = createStore();
    const before = s.conv('kiri').messages.length;
    const events = [];
    s.subscribe(e => events.push(e.type));
    s.send('kiri', '  hi  ');
    assert.equal(s.conv('kiri').messages.at(-1).text, 'hi');
    await new Promise(r => setTimeout(r, 2300));
    assert.equal(s.conv('kiri').messages.length, before + 2);
    assert.deepEqual(events, ['sent', 'typing', 'received']);
    assert.ok(s.totalUnread() > 0);
    s.markRead('gc');
    assert.equal(s.conv('gc').unread, 0);
    s.simulateIncoming();
    assert.equal(s.conv('gc').unread, 1);
});

test('helpers', () => {
    assert.equal(fmtTime({ h: 20, m: 5 }), '8:05 PM');
    assert.equal(fmtTime({ h: 0, m: 0 }), '12:00 AM');
    assert.equal(initials('+81 90-4417-2209'), '89');
    assert.equal(initials('Eijiro Kirishima'), 'EK');
    assert.equal(hueOf('kiri'), hueOf('kiri'));
});
