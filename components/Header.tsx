import React from 'react';
import { IS_DEMO } from '../constants';
import { HiCog6Tooth, HiPencilSquare, HiQuestionMarkCircle, HiSparkles } from 'react-icons/hi2';

export type View = 'generator' | 'settings' | 'metadata' | 'notes' | 'help';

interface HeaderProps {
  view: View;
  setView: (view: View) => void;
  hasConfirmedInstall: boolean;
  /** Served by the container: nothing to install on this computer. */
  container: boolean;
}

const Header: React.FC<HeaderProps> = ({ view, setView, hasConfirmedInstall, container }) => (
  <header className="mb-12 text-center md:text-left lg:flex lg:items-end lg:justify-between border-b border-slate-700/50 pb-8">
    <div>
      <h1 className="text-4xl font-bold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-blue-400 to-emerald-400">
        Download Commander
      </h1>
      <p className="mt-2 text-slate-400">
        A high-precision <span className="text-slate-300 font-mono">yt-dlp</span> command generator.
      </p>
    </div>
    <div className="mt-4 lg:mt-0 flex flex-col items-center md:items-start lg:items-end gap-3">
      {container ? (
        <div className="flex items-center space-x-2 text-xs font-mono text-slate-400 bg-slate-800/50 px-3 py-1 rounded-full border border-slate-700">
          <span className="w-2 h-2 rounded-full bg-green-500"></span>
          <span>Container connected</span>
        </div>
      ) : hasConfirmedInstall ? (
        <div className="flex items-center space-x-2 text-xs font-mono text-slate-400 bg-slate-800/50 px-3 py-1 rounded-full border border-slate-700">
          <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse"></span>
          <span>yt-dlp ready</span>
        </div>
      ) : (
        <button
          onClick={() => setView('help')}
          className="flex items-center space-x-2 text-xs font-mono text-slate-400 bg-slate-800/50 px-3 py-1 rounded-full border border-slate-700 hover:border-yellow-500 hover:text-yellow-400 transition-colors cursor-pointer"
        >
          <span className="w-2 h-2 rounded-full bg-yellow-500 animate-pulse"></span>
          <span>Setup Required</span>
        </button>
      )}
      <div className="flex flex-wrap justify-center gap-2">
        <button
          onClick={() => setView(view === 'help' ? 'generator' : 'help')}
          aria-pressed={view === 'help'}
          className={`flex items-center space-x-2 px-4 py-2 rounded-full active:scale-95 transition-all duration-200 border cursor-pointer ${view === 'help' ? 'bg-emerald-600 border-emerald-500 text-white shadow-lg shadow-emerald-500/20' : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white hover:border-slate-600'}`}
        >
          <HiQuestionMarkCircle className="w-4 h-4" />
          <span className="font-medium text-sm">{view === 'help' ? 'Close Help' : 'Help'}</span>
        </button>
        <button
          onClick={() => setView(view === 'notes' ? 'generator' : 'notes')}
          aria-pressed={view === 'notes'}
          className={`flex items-center space-x-2 px-4 py-2 rounded-full active:scale-95 transition-all duration-200 border cursor-pointer ${view === 'notes' ? 'bg-amber-700 border-amber-600 text-white shadow-lg shadow-amber-500/20' : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white hover:border-slate-600'}`}
        >
          <HiPencilSquare className="w-4 h-4" />
          <span className="font-medium text-sm">{view === 'notes' ? 'Close Notes' : 'Notes'}</span>
        </button>
        {!IS_DEMO && (
          <button
            onClick={() => setView(view === 'metadata' ? 'generator' : 'metadata')}
            aria-pressed={view === 'metadata'}
            className={`flex items-center space-x-2 px-4 py-2 rounded-full active:scale-95 transition-all duration-200 border cursor-pointer ${view === 'metadata' ? 'bg-purple-600 border-purple-500 text-white shadow-lg shadow-purple-500/20' : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white hover:border-slate-600'}`}
          >
            <HiSparkles className="w-4 h-4" />
            <span className="font-medium text-sm">{view === 'metadata' ? 'Close AI Meta' : 'AI Metadata'}</span>
          </button>
        )}
        <button
          onClick={() => setView(view === 'settings' ? 'generator' : 'settings')}
          aria-pressed={view === 'settings'}
          className={`flex items-center space-x-2 px-4 py-2 rounded-full active:scale-95 transition-all duration-200 border cursor-pointer ${view === 'settings' ? 'bg-blue-600 border-blue-500 text-white shadow-lg shadow-blue-500/20' : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white hover:border-slate-600'}`}
        >
          <HiCog6Tooth className="w-4 h-4" />
          <span className="font-medium text-sm">{view === 'settings' ? 'Close Settings' : 'Settings'}</span>
        </button>
      </div>
    </div>
  </header>
);

export default Header;
