import { useEffect, useRef } from 'react';
import type { AppSection } from '../types/islamic';

export interface SakinaHistoryState {
  __sakina: true;
  depth: number;
  section: AppSection;
  layerId?: string;
}

interface ActiveBackLayer {
  id: string;
  section: AppSection;
  onClose: () => void;
}

const VALID_SECTIONS = new Set<AppSection>([
  'home',
  'quran',
  'tafsir',
  'reciters',
  'prayer',
  'adhan',
  'adhkar',
  'tasbih',
  'qibla',
  'madhahib',
  'haqiba',
  'akhi',
  'offline',
  'settings',
]);

let initialized = false;
let currentDepth = 0;
let currentSection: AppSection = 'home';
let activeLayers: ActiveBackLayer[] = [];
let sectionListener: ((section: AppSection) => void) | null = null;
let ignoreNextPopCount = 0;

function isSakinaState(s: unknown): s is SakinaHistoryState {
  return Boolean(s && typeof s === 'object' && (s as SakinaHistoryState).__sakina === true);
}

function buildSectionUrl(section: AppSection): string {
  const basePath = window.location.pathname || '/';
  return section === 'home' ? basePath : `${basePath}?section=${encodeURIComponent(section)}`;
}

function parseSectionFromLocation(): AppSection {
  try {
    const param = new URLSearchParams(window.location.search).get('section') as AppSection | null;
    if (param && VALID_SECTIONS.has(param)) return param;
  } catch {
    // Ignore malformed search query
  }
  return 'home';
}

function onPopState(event: PopStateEvent): void {
  if (ignoreNextPopCount > 0) {
    ignoreNextPopCount--;
    return;
  }

  const state = isSakinaState(event.state) ? event.state : null;
  const targetSection: AppSection =
    state && VALID_SECTIONS.has(state.section) ? state.section : parseSectionFromLocation();
  const targetDepth = state ? state.depth : 0;

  // 1. If a modal/drawer/sub-screen layer is currently active and we stepped back, close only the top layer
  if (activeLayers.length > 0 && targetDepth < currentDepth) {
    const top = activeLayers.pop()!;
    currentDepth = targetDepth;
    if (targetSection !== currentSection) {
      currentSection = targetSection;
      sectionListener?.(targetSection);
    }
    top.onClose();
    return;
  }

  // 2. If we landed on a stale historical layer entry from a section we jumped away from,
  // skip it automatically when the visible section wouldn't change.
  if (
    state?.layerId &&
    activeLayers.length === 0 &&
    targetSection === currentSection &&
    targetDepth > 0
  ) {
    currentDepth = targetDepth;
    window.history.back();
    return;
  }

  currentDepth = targetDepth;
  if (targetSection !== currentSection) {
    activeLayers = [];
    currentSection = targetSection;
    sectionListener?.(targetSection);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

export function handleHardwareBackAction(): boolean {
  if (typeof window === 'undefined') return false;
  if (activeLayers.length > 0 || currentDepth > 0) {
    window.history.back();
    return true;
  }
  return false;
}

export function initBackNavigation(
  onSectionChange: (section: AppSection) => void,
  initialSection: AppSection = 'home'
): () => void {
  sectionListener = onSectionChange;
  if (typeof window === 'undefined') return () => {};

  if (!initialized) {
    initialized = true;
    const basePath = window.location.pathname || '/';

    if (initialSection === 'home') {
      currentDepth = 0;
      currentSection = 'home';
      const rootState: SakinaHistoryState = { __sakina: true, depth: 0, section: 'home' };
      window.history.replaceState(rootState, '', basePath);
    } else {
      // Seed Home at depth 0 so pressing Back from a notification deep-link goes to Home first
      const rootState: SakinaHistoryState = { __sakina: true, depth: 0, section: 'home' };
      window.history.replaceState(rootState, '', basePath);
      currentDepth = 1;
      currentSection = initialSection;
      const targetState: SakinaHistoryState = { __sakina: true, depth: 1, section: initialSection };
      window.history.pushState(targetState, '', buildSectionUrl(initialSection));
    }

    window.addEventListener('popstate', onPopState);

    const win = window as unknown as {
      __sakinaHandleBack?: () => boolean;
      Capacitor?: {
        Plugins?: {
          App?: {
            addListener?: (
              event: string,
              cb: (data: { canGoBack?: boolean }) => void
            ) => void;
            exitApp?: () => void;
          };
        };
      };
    };

    win.__sakinaHandleBack = handleHardwareBackAction;

    document.addEventListener('backbutton', (e: Event) => {
      if (handleHardwareBackAction()) {
        e.preventDefault();
      }
    });

    try {
      win.Capacitor?.Plugins?.App?.addListener?.('backButton', ({ canGoBack }) => {
        if (handleHardwareBackAction()) return;
        if (canGoBack) {
          window.history.back();
          return;
        }
        win.Capacitor?.Plugins?.App?.exitApp?.();
      });
    } catch {
      // Capacitor App plugin optional outside native wrapper
    }
  }

  return () => {
    if (sectionListener === onSectionChange) {
      sectionListener = null;
    }
  };
}

export function pushSectionHistory(nextSection: AppSection): void {
  if (typeof window === 'undefined') return;
  if (!initialized) {
    currentSection = nextSection;
    return;
  }
  if (nextSection === currentSection && activeLayers.length === 0) {
    return;
  }

  const currentState = isSakinaState(window.history.state) ? window.history.state : null;
  const topWasTransientLayer = Boolean(currentState?.layerId && activeLayers.length > 0);

  // Clear layer registry synchronously before React unmounts old section views
  // so layer cleanups will not fire conflicting history.back() calls.
  activeLayers = [];
  currentSection = nextSection;

  if (topWasTransientLayer) {
    const nextState: SakinaHistoryState = {
      __sakina: true,
      depth: currentDepth,
      section: nextSection,
    };
    window.history.replaceState(nextState, '', buildSectionUrl(nextSection));
  } else {
    currentDepth += 1;
    const nextState: SakinaHistoryState = {
      __sakina: true,
      depth: currentDepth,
      section: nextSection,
    };
    window.history.pushState(nextState, '', buildSectionUrl(nextSection));
  }
}

export function pushBackLayer(id: string, onClose: () => void): void {
  if (typeof window === 'undefined' || !initialized) return;
  if (activeLayers.some((l) => l.id === id)) return;

  activeLayers.push({ id, section: currentSection, onClose });
  currentDepth += 1;
  const nextState: SakinaHistoryState = {
    __sakina: true,
    depth: currentDepth,
    section: currentSection,
    layerId: id,
  };
  window.history.pushState(nextState, '', window.location.href);
}

export function removeBackLayer(id: string): void {
  const idx = activeLayers.findIndex((l) => l.id === id);
  if (idx === -1) return;

  const isTop = idx === activeLayers.length - 1;
  activeLayers.splice(idx, 1);

  if (typeof window !== 'undefined' && isTop && currentDepth > 0) {
    ignoreNextPopCount += 1;
    currentDepth -= 1;
    window.history.back();
  }
}

export function useHardwareBackLayer(
  isActive: boolean,
  onClose: () => void,
  idPrefix: string
): void {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const layerIdRef = useRef<string | null>(null);
  if (!layerIdRef.current) {
    layerIdRef.current = `${idPrefix}_${Math.random().toString(36).slice(2, 9)}`;
  }

  useEffect(() => {
    const id = layerIdRef.current!;
    if (!isActive) return;

    pushBackLayer(id, () => onCloseRef.current());

    return () => {
      removeBackLayer(id);
    };
  }, [isActive]);
}
