import { useCallback, useInsertionEffect, useRef } from 'react';

/**
 * A handler whose IDENTITY never changes, but which always runs the LATEST render's function: the React
 * "useEvent" pattern. Unlike a useCallback with a dependency list, it can never freeze stale state, because
 * nothing is captured at creation: every call goes through the ref to the newest closure.
 *
 * The ref is written in an INSERTION effect, which runs before every layout and passive effect of a commit.
 * A child's effect that calls the handler right after a render therefore already gets the new function.
 *
 * Use it for event-style props handed to memo'd screens (dec12 churn pass: App re-renders ~2x/s in a game,
 * and fresh handler props defeated memo(GameScreen)). Never call the returned function DURING render.
 */
export default function useStableEvent(fn) {
  const ref = useRef(fn);
  useInsertionEffect(() => {
    ref.current = fn;
  });
  return useCallback((...args) => ref.current(...args), []);
}
