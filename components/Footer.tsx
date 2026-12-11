import React from 'react';
import { IS_DEMO } from '../constants';

/** Responsible-use notice, shown on every page. Keep the wording in sync with README.md and docs/POSITIONING.md. */
const Footer: React.FC = () => (
  <footer className="mt-16 pt-6 border-t border-slate-700/50 text-xs text-slate-400 space-y-1 text-center md:text-left">
    <p>
      Download Commander only builds <span className="font-mono">yt-dlp</span> commands. Use them for content you have the right to
      download, such as your own uploads, public-domain or Creative Commons material, or where the law and the site&rsquo;s terms allow it.
      You are responsible for how you use them.
    </p>
    {IS_DEMO && (
      <p>
        This hosted demo only builds commands. Running downloads in a container, AI metadata and settings files are in the self-hosted
        version.
      </p>
    )}
    <p>An independent open-source project, not affiliated with yt-dlp, YouTube or any other site. Provided as is, with no warranty.</p>
  </footer>
);

export default Footer;
