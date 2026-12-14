import { describe, expect, it } from 'vitest';
import { urlFromHash } from '../lib/incoming';

describe('urlFromHash', () => {
  it('reads an encoded http(s) link, keeping its query and fragment', () => {
    const link = 'https://example.com/watch?v=abc&t=10#part';
    expect(urlFromHash(`#url=${encodeURIComponent(link)}`)).toBe(link);
  });
  it('refuses anything else', () => {
    for (const hash of [
      '',
      '#',
      '#notes',
      '#url=',
      '#url=not%20a%20link',
      '#url=javascript%3Aalert(1)',
      '#url=file%3A%2F%2F%2Fetc%2Fpasswd',
    ])
      expect(urlFromHash(hash)).toBeNull();
    expect(urlFromHash(`#url=${encodeURIComponent(`https://example.com/${'a'.repeat(5000)}`)}`)).toBeNull();
  });
});
