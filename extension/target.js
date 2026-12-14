// Pure helpers shared by the background script and the options page.

export const DEFAULT_SERVER = 'http://localhost:8080';

const parseWeb = (value) => {
  try {
    const u = new URL(value);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u : null;
  } catch {
    return null;
  }
};

/** A tidy server address, or null if the text is not an http(s) address. */
export const normalizeServer = (value) => {
  const u = parseWeb(value.trim());
  return u ? u.origin + u.pathname.replace(/\/+$/, '') : null;
};

/** The app address that pre-fills `link`, or null if the link is not a web page. */
export const buildTarget = (server, link) => (parseWeb(link) ? `${server}/#url=${encodeURIComponent(link)}` : null);
