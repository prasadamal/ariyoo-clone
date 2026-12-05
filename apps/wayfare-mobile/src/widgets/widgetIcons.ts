/**
 * The quick-action widget's icons: Wayfare's own drawings (white line art on a coloured disc), so the
 * buttons read at a glance instead of looking like stock emoji. SVG strings for SvgWidget.
 */
const W = 'fill="none" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"';
const disc = (color: string) => `<circle cx="24" cy="24" r="24" fill="${color}"/>`;
const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="48" height="48">${body}</svg>`;

export const WIDGET_COLORS = { moment: '#F59E0B', moments: '#EC4899', pack: '#10B981', notes: '#0EA5E9', record: '#6366F1' } as const;

/** Add moment: a camera with a plus. */
export const ICON_ADD_MOMENT = svg(
  `${disc(WIDGET_COLORS.moment)}<g ${W}><path d="M12 19.5h4.5l2-3h7l2 3H32a2 2 0 0 1 2 2V31a2 2 0 0 1-2 2H14a2 2 0 0 1-2-2v-9.5a2 2 0 0 1 2-2z"/><circle cx="23" cy="26" r="4.2"/></g>` +
    `<circle cx="35" cy="14.5" r="6.5" fill="#ffffff"/><path d="M35 11.2v6.6M31.7 14.5h6.6" stroke="${WIDGET_COLORS.moment}" stroke-width="2.6" stroke-linecap="round"/>`
);

/** Moments: two photo prints, one on top of the other, with a little mountain and sun. */
export const ICON_MOMENTS = svg(
  `${disc(WIDGET_COLORS.moments)}<g ${W}><rect x="18" y="12" width="17" height="19" rx="2.5" transform="rotate(10 26.5 21.5)"/></g>` +
    `<rect x="12.5" y="16" width="17" height="19" rx="2.5" fill="${WIDGET_COLORS.moments}" stroke="#ffffff" stroke-width="2.6" stroke-linejoin="round"/>` +
    `<g ${W}><path d="M15 31.5l4.2-4.6 2.8 2.8 2.4-2.4 3.4 4.2"/></g><circle cx="24.5" cy="21.5" r="1.8" fill="#ffffff"/>`
);

/** Pack: a backpack with a tick on its pocket. */
export const ICON_PACK = svg(
  `${disc(WIDGET_COLORS.pack)}<g ${W}><path d="M16.5 21a7.5 7.5 0 0 1 15 0v11a3 3 0 0 1-3 3h-9a3 3 0 0 1-3-3z"/><path d="M20.5 13.8a3.5 3.5 0 0 1 7 0"/><path d="M20 27.2l2.7 2.7 5.3-5.3"/></g>`
);

/** Notes: a notebook with a pencil. */
export const ICON_NOTES = svg(
  `${disc(WIDGET_COLORS.notes)}<g ${W}><path d="M15 13h13a2 2 0 0 1 2 2v18a2 2 0 0 1-2 2H15z"/><path d="M19 19h7M19 24h5"/><path d="M33.5 18.5l2 2-8 8-3 1 1-3z"/></g>`
);

/** Record: a microphone with sound on either side. */
export const ICON_RECORD = svg(
  `${disc(WIDGET_COLORS.record)}<g ${W}><rect x="20" y="11.5" width="8" height="15" rx="4"/><path d="M15.5 23a8.5 8.5 0 0 0 17 0"/><path d="M24 31.5v4.5M20 36h8"/><path d="M11.5 19.5v5M36.5 19.5v5"/></g>`
);
