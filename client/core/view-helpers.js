// Small helpers for drawing the phone, DOM-free.
export { storyNow, clockParts } from './phone-core.js';

/** A contact's tint: one of six muted hues, fixed per id, so a group's senders stay apart. */
export function hueOf(id) {
    let h = 0;
    for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return [210, 150, 25, 330, 270, 95][h % 6];
}

/** One or two letters for an avatar. */
export const initials = (name) => String(name || '?').replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '#';

/** A first name for previews and group senders. */
export const shortName = (name) => String(name || '').trim().split(/\s+/)[0] || String(name || '');
