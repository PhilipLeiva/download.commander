export const MAX_BATCH_URLS = 10;

/** One URL per line (or space/comma separated). Keeps only unique http(s) links; reports how many were ignored. */
export const parseUrlList = (text: string): { urls: string[]; ignored: number; truncated: boolean } => {
  const seen = new Set<string>();
  const urls: string[] = [];
  let ignored = 0;
  for (const raw of text.split(/[\s,]+/)) {
    const item = raw.trim();
    if (!item) continue;
    let ok: boolean;
    try {
      const u = new URL(item);
      ok = u.protocol === 'http:' || u.protocol === 'https:';
    } catch {
      ok = false;
    }
    if (!ok || seen.has(item)) {
      ignored++;
      continue;
    }
    seen.add(item);
    urls.push(item);
  }
  const truncated = urls.length > MAX_BATCH_URLS;
  return { urls: urls.slice(0, MAX_BATCH_URLS), ignored, truncated };
};
