// The notepad: limits, link detection and where it is kept. Shared by the UI and the server.
export const NOTES_MAX_CHARS = 100_000;
export const NOTES_KEY = 'dl-commander-notes';

export interface Notes {
  text: string;
  /** Counts saves on the server, so a stale page cannot silently overwrite newer notes. Always 0 in the browser. */
  rev: number;
}

/** Web links in the text, in order of first appearance. Trailing sentence punctuation is not part of a link. */
export const findLinks = (text: string): string[] => {
  const links = (text.match(/https?:\/\/[^\s<>"'`]+/gi) ?? []).map((raw) => {
    let link = raw.replace(/[.,;:!?\]}]+$/, '');
    // Keep a closing bracket only if the link opened one, as in Wikipedia addresses.
    while (link.endsWith(')') && link.split('(').length < link.split(')').length) link = link.slice(0, -1).replace(/[.,;:!?]+$/, '');
    return link;
  });
  return [...new Set(links.filter((l) => !l.endsWith('://')))];
};
