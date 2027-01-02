// Words and forms that more than one screen uses.
import { button, el, sheet } from './ui.js';

/** Why something was reported: TwoTickets' reasons and Wayfare's. */
export const REASONS = {
  harassment: 'Harassment or bullying', hate: 'Hate', inappropriate: 'Inappropriate photo or message', sexual: 'Nudity or sexual content', underage: 'May be under 18, or child safety', violence: 'Violence or threats',
  fake_profile: 'Fake profile', impersonation: 'Pretends to be somebody else', spam: 'Spam', scam: 'Scam', unsafe: 'Unsafe or dangerous', other: 'Something else'
};
/** How soon the policies want an answer. What is most urgent stands first, whatever else is waiting. */
export const urgency = reason => (reason === 'underage' ? 0 : ['inappropriate', 'sexual', 'impersonation', 'fake_profile'].includes(reason) ? 1 : 2);
export const SOON = ['At once', 'Within 2 hours', 'Within 24 hours'];

/** A form in a sheet: what was typed stays when saving fails. `read()` gives the changes, or throws what is wrong. */
export function form(title, fill, read, save) {
  let before = null;
  const me = sheet(title, (body, own) => {
    const go = button('Save', async () => { const changes = read(); if (!Object.keys(changes).length) return own.close(); await save(changes); own.close(); }, { kind: 'primary full' });
    body.append(el('form', { class: 'stack', on: { submit: event => { event.preventDefault(); go.click(); } } }, fill, el('button', { type: 'submit', hidden: true, tabindex: '-1' }), el('div', { class: 'sticky' }, go)));
  }, { dirty: () => { try { return JSON.stringify(read()) !== before; } catch { return true; } } });
  before = JSON.stringify(read());
  return me;
}
/** Names with commas between. */
export const list = text => text.split(',').map(one => one.trim()).filter(Boolean);

