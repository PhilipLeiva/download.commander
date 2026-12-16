// A link handed to the app in its address (`/#url=...`) by the Firefox extension or the bookmarklet.
// It only fills the URL box: any website can link here, so it must never start a download.

const MAX_LENGTH = 4000;

/** The http(s) link in a location hash, or null if there is none or it is not acceptable. */
export const urlFromHash = (hash: string): string | null => {
  const value = new URLSearchParams(hash.replace(/^#/, '')).get('url')?.trim();
  if (!value || value.length > MAX_LENGTH) return null;
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:' ? value : null;
  } catch {
    return null;
  }
};

/** The bookmarklet that sends the current page to the app at `origin`, as a `javascript:` URL for a bookmark. */
export const bookmarkletFor = (origin: string): string =>
  `javascript:(()=>{window.open(${JSON.stringify(origin)}+'/#url='+encodeURIComponent(location.href),'_blank','noopener')})()`;
