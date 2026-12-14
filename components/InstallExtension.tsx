import React, { useEffect, useState } from 'react';
import { button } from './ui';

/** The Mozilla-signed build, placed in `public/`. */
export const XPI_PATH = '/send-to-download-commander.xpi';
const DEFAULT_ORIGIN = 'http://localhost:8080';

/** Install button for the Firefox extension. Shows only in Firefox, and only if this server has the signed file. */
const InstallExtension: React.FC = () => {
  const [available, setAvailable] = useState(false);

  useEffect(() => {
    if (!navigator.userAgent.includes('Firefox/')) return;
    let live = true;
    fetch(XPI_PATH, { method: 'HEAD' })
      // A server without the file may answer with the page itself, so check what came back.
      .then((r) => live && setAvailable(r.ok && r.headers.get('content-type') === 'application/x-xpinstall'))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  if (!available) return null;
  return (
    <div className="bg-slate-800/50 rounded-xl border border-slate-700 p-6 text-sm text-slate-300">
      <h3 className="text-lg font-semibold text-white mb-2">Firefox extension</h3>
      <p className="mb-4">Send the page or link you are looking at here, from the toolbar or the right-click menu.</p>
      <a href={XPI_PATH} className={`${button('primary')} inline-block`}>
        Install extension
      </a>
      {window.location.origin !== DEFAULT_ORIGIN && (
        <p className="mt-3 text-xs text-slate-400">
          After installing, set the address in the extension's preferences to <code>{window.location.origin}</code>.
        </p>
      )}
    </div>
  );
};

export default InstallExtension;
