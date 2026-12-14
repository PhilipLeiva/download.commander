/** One look for buttons and fields across the app. Add sizing or layout classes beside these, not new colors. */
const BUTTON_BASE =
  'inline-flex items-center justify-center gap-1.5 rounded-full font-medium cursor-pointer transition active:scale-95 disabled:opacity-40 disabled:cursor-default disabled:active:scale-100';

const TONE = {
  primary: 'bg-emerald-500 text-slate-950 font-semibold hover:bg-emerald-400 disabled:hover:bg-emerald-500',
  secondary: 'bg-white/10 text-slate-200 hover:bg-white/20',
  ai: 'bg-purple-600 text-white font-semibold hover:bg-purple-500',
  danger: 'bg-red-500 text-white font-semibold hover:bg-red-400',
  quiet: 'text-slate-300 hover:bg-white/10 hover:text-white',
  quietDanger: 'text-red-400 hover:bg-red-500/15 hover:text-red-300',
} as const;

const SIZE = { sm: 'px-3 py-1.5 text-xs', md: 'px-4 py-2 text-sm' } as const;

export const button = (tone: keyof typeof TONE = 'secondary', size: keyof typeof SIZE = 'sm') =>
  `${BUTTON_BASE} ${TONE[tone]} ${SIZE[size]}`;

/** A round button holding only an icon; give it an aria-label. */
export const ICON_BUTTON =
  'shrink-0 grid place-items-center w-9 h-9 rounded-full text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer transition active:scale-90';

/** Text inputs, text areas and drop-downs. */
export const FIELD =
  'rounded-xl border border-transparent bg-white/5 text-slate-100 transition hover:border-white/10 focus:bg-white/10 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 aria-[invalid=true]:border-red-500 disabled:opacity-40';
