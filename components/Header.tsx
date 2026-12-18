import React from 'react';
import { IS_DEMO } from '../constants';
import { HiArrowDownTray, HiCog6Tooth, HiPencilSquare, HiQuestionMarkCircle, HiSignal, HiSparkles } from 'react-icons/hi2';

export type MainView = 'download' | 'party';
export type View = MainView | 'settings' | 'metadata' | 'notes' | 'help';

interface HeaderProps {
  view: View;
  home: MainView;
  setView: (view: View) => void;
  hasConfirmedInstall: boolean;
  /** Served by the container: nothing to install on this computer. */
  container: boolean;
}

const TABS = [
  { view: 'help', label: 'Help', short: 'Help', Icon: HiQuestionMarkCircle, on: 'bg-emerald-600 border-emerald-500 shadow-emerald-500/20' },
  { view: 'notes', label: 'Notes', short: 'Notes', Icon: HiPencilSquare, on: 'bg-amber-700 border-amber-600 shadow-amber-500/20' },
  {
    view: 'metadata',
    label: 'AI Metadata',
    short: 'AI Meta',
    Icon: HiSparkles,
    on: 'bg-purple-600 border-purple-500 shadow-purple-500/20',
  },
  { view: 'settings', label: 'Settings', short: 'Settings', Icon: HiCog6Tooth, on: 'bg-blue-600 border-blue-500 shadow-blue-500/20' },
] as const;

const MAIN_TABS = [
  { view: 'download', label: 'Download', Icon: HiArrowDownTray, on: 'bg-blue-600' },
  { view: 'party', label: 'Party', Icon: HiSignal, on: 'bg-fuchsia-600' },
] as const;

const CHIP = 'flex items-center gap-2 text-xs font-mono text-slate-400 bg-slate-800/50 px-3 py-1 rounded-full border border-slate-700';
/** On phones these sit in one row, icon over label; from small screens up they are pills. */
const TAB =
  'flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 px-1 sm:px-4 py-2 rounded-2xl sm:rounded-full border cursor-pointer transition-all duration-200 active:scale-95';

const Header: React.FC<HeaderProps> = ({ view, home, setView, hasConfirmedInstall, container }) => (
  <>
    <header className="mb-4 sm:mb-6 text-center md:text-left lg:flex lg:items-end lg:justify-between border-b border-slate-700/50 pb-4 sm:pb-8">
      <div>
        <h1 className="text-3xl sm:text-4xl sm:whitespace-nowrap font-bold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-blue-400 to-emerald-400">
          Housecast
        </h1>
        <p className="mt-1 sm:mt-2 text-sm sm:text-base text-slate-400">
          Your music library and private radio, with a safe <span className="text-slate-300 font-mono">yt-dlp</span> command builder.
        </p>
      </div>
      <div className="mt-3 sm:mt-4 lg:mt-0 flex flex-col items-center md:items-start lg:items-end gap-3">
        {container ? (
          <div className={CHIP}>
            <span className="w-2 h-2 rounded-full bg-green-500"></span>
            <span>Container connected</span>
          </div>
        ) : hasConfirmedInstall ? (
          <div className={CHIP}>
            <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse"></span>
            <span>yt-dlp ready</span>
          </div>
        ) : (
          <button
            onClick={() => setView('help')}
            className={`${CHIP} hover:border-yellow-500 hover:text-yellow-400 transition-colors cursor-pointer`}
          >
            <span className="w-2 h-2 rounded-full bg-yellow-500 animate-pulse"></span>
            <span>Setup Required</span>
          </button>
        )}
        <nav className="grid grid-flow-col auto-cols-fr gap-1.5 w-full sm:flex sm:w-auto sm:gap-2">
          {TABS.filter((t) => !IS_DEMO || t.view !== 'metadata').map(({ view: tab, label, short, Icon, on }) => {
            const open = view === tab;
            return (
              <button
                key={tab}
                onClick={() => setView(open ? home : tab)}
                aria-pressed={open}
                className={`${TAB} ${open ? `${on} text-white shadow-lg` : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white hover:border-slate-600'}`}
              >
                <Icon className="w-5 h-5 sm:w-4 sm:h-4" />
                <span className="font-medium text-xs sm:text-sm whitespace-nowrap">
                  {/* The highlight says it is open on a phone; wider screens have room to say how to leave. */}
                  {open && <span className="hidden sm:inline">Close </span>}
                  {open ? short : label}
                </span>
              </button>
            );
          })}
        </nav>
      </div>
    </header>
    <nav aria-label="Main" className="relative grid grid-cols-2 mb-6 sm:mb-8 rounded-2xl border border-slate-700 bg-slate-800/50 p-1">
      {MAIN_TABS.map(({ view: tab, label, Icon }) => (
        <button
          key={tab}
          onClick={() => setView(tab)}
          aria-current={view === tab ? 'page' : undefined}
          className={`relative z-10 flex items-center justify-center gap-2 rounded-xl py-2.5 font-semibold cursor-pointer transition-colors active:scale-95 ${view === tab ? 'text-white' : 'text-slate-400 hover:text-white'}`}
        >
          <Icon aria-hidden="true" className="w-5 h-5" />
          {label}
        </button>
      ))}
      {/* Slides behind whichever main tab is open; fades out on the other screens. */}
      <span
        aria-hidden="true"
        className={`absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-xl shadow-lg transition-all duration-300 ${MAIN_TABS.find((t) => t.view === home)!.on} ${home === 'party' ? 'translate-x-full' : ''} ${view === home ? 'opacity-100' : 'opacity-0'}`}
      />
    </nav>
  </>
);

export default Header;
