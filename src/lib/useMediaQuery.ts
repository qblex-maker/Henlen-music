import { useEffect, useState } from 'react';

/** Phones and small tablets, plus phones turned sideways. Keep in sync with the CSS media query. */
export const MOBILE_QUERY = '(max-width: 820px), (max-height: 500px) and (pointer: coarse)';

/** Tracks whether a CSS media query currently matches. */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [query]);
  return matches;
}
