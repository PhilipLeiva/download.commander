import { useEffect } from 'react';
import { urlFromHash } from '../lib/incoming';

/** Calls onUrl for a link passed as `#url=...`, on load and when the address changes, then removes it. */
export const useIncomingUrl = (onUrl: (url: string) => void) => {
  useEffect(() => {
    const take = () => {
      if (!new URLSearchParams(window.location.hash.slice(1)).has('url')) return;
      const url = urlFromHash(window.location.hash);
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      if (url) onUrl(url);
    };
    take();
    window.addEventListener('hashchange', take);
    return () => window.removeEventListener('hashchange', take);
  }, [onUrl]);
};
