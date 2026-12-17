import React, { useState } from 'react';
import { backUpNow } from '../lib/runner';
import { button } from './ui';

/** Settings section for the container's "Back up now". */
const BackupPanel: React.FC<{ folder: string | null; exportText: () => string }> = ({ folder, exportText }) => {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const run = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const { name, files, bytes } = await backUpNow(exportText());
      setMessage({ ok: true, text: `Saved and verified ${files} files (${(bytes / 1_000_000).toFixed(1)} MB) as ${name}.` });
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-slate-800/50 rounded-xl border border-slate-700 p-6">
      <h3 className="font-semibold text-slate-200 mb-1">Back up this container</h3>
      <p className="text-xs text-slate-400 mb-4">
        Copies your notes, job history, downloads and these settings to{' '}
        <span className="font-mono break-all">{folder ?? 'the backup folder'}</span> on the computer running the container, checks every
        file, and keeps the 2 newest. Your API key and <span className="font-mono">.env</span> files are not included.
      </p>
      <button onClick={() => void run()} disabled={busy} className={button()}>
        {busy ? 'Backing up…' : 'Back up now'}
      </button>
      {message && (
        <p role={message.ok ? 'status' : 'alert'} className={`mt-3 text-xs ${message.ok ? 'text-green-400' : 'text-red-400'}`}>
          {message.text}
        </p>
      )}
    </div>
  );
};

export default BackupPanel;
