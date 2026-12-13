import { useCallback, useEffect, useRef, useState } from 'react';
export type View =
  | { name: 'history' }
  | { name: 'picker' }
  | { name: 'editor'; templateId?: string }
  | { name: 'session'; sessionId: string }
  | { name: 'settings' };
export function useNavigation() {
  const [view, setView] = useState<View>(() => history.state?.liftnote ?? { name: 'history' });
  const guard = useRef<(() => boolean) | undefined>(undefined);
  const restoring = useRef(false);
  const setNavigationGuard = useCallback((next?: () => boolean) => {
    guard.current = next;
  }, []);
  useEffect(() => {
    if (!history.state?.liftnote)
      history.replaceState({ liftnote: { name: 'history' }, depth: 0 }, '');
    const pop = () => {
      if (restoring.current) {
        restoring.current = false;
        return;
      }
      if (guard.current && !guard.current()) {
        restoring.current = true;
        history.forward();
        return;
      }
      setView(history.state?.liftnote ?? { name: 'history' });
    };
    window.addEventListener('popstate', pop);
    return () => window.removeEventListener('popstate', pop);
  }, []);
  const go = (next: View) => {
    // Starting a workout replaces its picker so the browser back gesture returns to History.
    if (next.name === 'session' && view.name === 'picker')
      history.replaceState({ liftnote: next, depth: history.state?.depth ?? 1 }, '');
    else history.pushState({ liftnote: next, depth: (history.state?.depth ?? 0) + 1 }, '');
    setView(next);
    window.scrollTo(0, 0);
  };
  const back = () => {
    if (history.state?.depth > 0) history.back();
    else {
      history.replaceState({ liftnote: { name: 'history' }, depth: 0 }, '');
      setView({ name: 'history' });
    }
  };
  const home = () => {
    if (history.state?.depth > 0) history.go(-history.state.depth);
    else {
      history.replaceState({ liftnote: { name: 'history' }, depth: 0 }, '');
      setView({ name: 'history' });
    }
  };
  return { view, go, back, home, setNavigationGuard };
}
