import React, { useState } from 'react';
import { HiClipboard, HiCheck } from 'react-icons/hi2';
import { CommandConfig } from '../types';
import { OS, WindowsTerminal } from '../constants';
import { buildYtDlpCommand, isPlaceholder } from '../lib/commands';

interface TerminalOutputProps {
  config: CommandConfig;
  os: OS;
  winTerminal: WindowsTerminal;
  onCopy?: (command: string) => void;
}

const TerminalOutput: React.FC<TerminalOutputProps> = ({ config, os, winTerminal, onCopy }) => {
  const [copied, setCopied] = useState(false);

  const getTerminalPrompt = () => {
    if (os === 'windows') {
      switch (winTerminal) {
        case 'powershell':
          return 'PS C:\\Users\\user>';
        case 'wsl':
          return 'user@host:~$';
        case 'native':
        default:
          return 'C:\\Users\\user>';
      }
    }
    return 'user@host:~$';
  };

  const command = buildYtDlpCommand(config, os, winTerminal);

  const handleCopy = () => {
    if (isPlaceholder(command)) return;
    navigator.clipboard.writeText(command);
    onCopy?.(command);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="w-full bg-slate-900 rounded-xl overflow-hidden shadow-2xl border border-slate-700 mt-8">
      {/* Terminal Header */}
      <div className="bg-slate-800 px-4 py-2 flex items-center justify-between border-b border-slate-700">
        <div className="flex items-center space-x-2">
          <div className="w-3 h-3 rounded-full bg-red-500"></div>
          <div className="w-3 h-3 rounded-full bg-yellow-500"></div>
          <div className="w-3 h-3 rounded-full bg-green-500"></div>
          <span className="ml-3 text-xs text-slate-400 font-mono">{getTerminalPrompt()}</span>
        </div>
        <button
          onClick={handleCopy}
          disabled={isPlaceholder(command)}
          className={`
            flex items-center space-x-2 px-3 py-1 rounded text-xs font-medium transition-colors
            ${copied ? 'bg-green-500/20 text-green-400' : 'bg-slate-700 text-slate-300 hover:bg-slate-600 hover:text-white'}
            ${isPlaceholder(command) ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}
          `}
        >
          {copied ? <HiCheck className="w-3 h-3" /> : <HiClipboard className="w-3 h-3" />}
          <span aria-live="polite">{copied ? 'Copied' : 'Copy Command'}</span>
        </button>
      </div>

      {/* Terminal Body */}
      <div className="p-6 font-mono text-sm leading-relaxed overflow-x-auto custom-scrollbar">
        <div className="flex">
          <span className="text-green-400 mr-2">➜</span>
          <span className="text-blue-400 mr-2">~</span>
          <code className="text-slate-100 whitespace-pre-wrap break-all selection:bg-blue-500/30">{command}</code>
        </div>
      </div>
    </div>
  );
};

export default TerminalOutput;
