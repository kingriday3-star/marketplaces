import { useEffect, useRef, useState, useCallback } from 'react';

export type ModalKey =
  | 'search_modal'
  | 'product_detail'
  | 'admin_panel'
  | 'agent_portal'
  | 'quick_order'
  | 'order_confirmation'
  | 'product_form'
  | 'auth_modal'
  | 'customer_orders'
  | 'review_modal'
  | 'cart_drawer'
  | 'download_modal'
  | 'user_profile'
  | 'menu_drawer'
  | 'variant_sheet'
  | 'settings_modal'
  | 'messages_modal'
  | 'language_selector'
  | 'trust_protection'
  | 'support_center'
  | 'help_articles'
  | 'safety_center'
  | 'referral_modal'
  | 'category_page'
  | 'nav_tab';

export type NavTabKey = 'home' | 'categories' | 'you' | 'cart';

interface StackEntry {
  key: ModalKey;
  tab?: NavTabKey;
  url?: string;
  data?: string;
}

interface BackNavigationOptions {
  onCloseModal: (key: ModalKey, tab?: NavTabKey, data?: string) => void;
  onRestoreModal?: (key: ModalKey, tab?: NavTabKey, data?: string) => void;
  isAnyModalOpen: boolean;
  onRootBack?: () => boolean;
}

// Sublayers inside a modal (settings sub-page, order tracking, AI setup…)
// register here so one phone-back closes only the sublayer, not the modal.
declare global {
  interface Window {
    __mpSubLayerCount?: number;
    __mpSuppressNextPop?: boolean;
  }
}

/**
 * Phone-style step-by-step back navigation.
 *
 * Every opened layer (tab, modal, page) is one stack entry + one history
 * entry. Phone back / swipe-back / in-app back closes exactly the top
 * layer and reopens the layer underneath it. Only at the root homepage
 * with nothing open does back warn (toast) and then exit on a second tap.
 */
export function useBackNavigation({ onCloseModal, onRestoreModal, onRootBack }: BackNavigationOptions) {
  const stackRef = useRef<StackEntry[]>([]);
  const pendingCloseRef = useRef<{ entry: StackEntry; timer: ReturnType<typeof setTimeout> } | null>(null);
  const lastBackPressTimeRef = useRef<number>(0);
  const [showExitToast, setShowExitToast] = useState(false);

  // Always call the latest callbacks (the popstate listener is bound once;
  // a stale onRootBack used to capture the initial tab forever).
  const callbacksRef = useRef({ onCloseModal, onRestoreModal, onRootBack });
  callbacksRef.current = { onCloseModal, onRestoreModal, onRootBack };

  const restoreTop = useCallback(() => {
    const top = stackRef.current[stackRef.current.length - 1];
    if (top) callbacksRef.current.onRestoreModal?.(top.key, top.tab, top.data);
  }, []);

  const rearmGuardIfRoot = useCallback(() => {
    if (stackRef.current.length === 0) {
      window.history.pushState({ __app_guard: true, depth: 1 }, '');
    }
  }, []);

  useEffect(() => {
    if (!window.history.state || !window.history.state.__app_root) {
      window.history.replaceState({ __app_root: true, depth: 0 }, '');
    }
    window.history.pushState({ __app_guard: true, depth: 1 }, '');

    const handlePopState = () => {
      // A sublayer inside a modal consumed this back press.
      if (window.__mpSubLayerCount && window.__mpSubLayerCount > 0) return;
      // Programmatic history.back() from a UI close / sublayer close.
      if (window.__mpSuppressNextPop) {
        window.__mpSuppressNextPop = false;
        return;
      }

      // UI closed the top layer a moment ago and phone-back arrived before
      // the deferred history sync: that press is the sync, restore below.
      if (pendingCloseRef.current) {
        clearTimeout(pendingCloseRef.current.timer);
        const { entry } = pendingCloseRef.current;
        pendingCloseRef.current = null;
        const idx = stackRef.current.lastIndexOf(entry);
        if (idx !== -1) stackRef.current.splice(idx, 1);
        restoreTop();
        rearmGuardIfRoot();
        return;
      }

      if (stackRef.current.length > 0) {
        const top = stackRef.current.pop()!;
        callbacksRef.current.onCloseModal(top.key, top.tab, top.data);
        restoreTop();
        rearmGuardIfRoot();
        return;
      }

      if (callbacksRef.current.onRootBack && callbacksRef.current.onRootBack()) {
        window.history.pushState({ __app_guard: true, depth: 1 }, '');
        return;
      }

      const now = Date.now();
      if (now - lastBackPressTimeRef.current < 2000) {
        setShowExitToast(false);
        window.history.back();
      } else {
        lastBackPressTimeRef.current = now;
        setShowExitToast(true);
        setTimeout(() => setShowExitToast(false), 2200);
        window.history.pushState({ __app_guard: true, depth: 1 }, '');
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [restoreTop, rearmGuardIfRoot]);

  // Open a layer: one stack entry + one history entry.
  // If the previous layer was closed by UI in the same tick (close-then-open
  // transitions like support -> login), the new layer replaces it, so back
  // skips the closed layer instead of reopening it.
  const pushModal = useCallback((key: ModalKey, tab?: NavTabKey, url?: string, data?: string) => {
    const top = stackRef.current[stackRef.current.length - 1];
    if (pendingCloseRef.current) {
      clearTimeout(pendingCloseRef.current.timer);
      pendingCloseRef.current.entry.key = key;
      pendingCloseRef.current.entry.tab = tab;
      pendingCloseRef.current.entry.url = url;
      pendingCloseRef.current.entry.data = data;
      pendingCloseRef.current = null;
      window.history.replaceState({ __app_modal: key, depth: stackRef.current.length + 1 }, '', url);
      return;
    }
    if (top && top.key === key && top.tab === tab && top.url === url && top.data === data) return;
    stackRef.current.push({ key, tab, url, data });
    // url (e.g. /p/<id>, /c/<category>, /offers) makes the layer a real
    // shareable/refreshable page; back returns to the previous URL.
    window.history.pushState({ __app_modal: key, depth: stackRef.current.length + 1 }, '', url);
  }, []);

  const pushNavTab = useCallback((tab: NavTabKey, url = '/') => pushModal('nav_tab', tab, url), [pushModal]);

  // Close a layer via in-app UI (X, back arrow, backdrop).
  const popModal = useCallback((key: ModalKey): boolean => {
    const top = stackRef.current[stackRef.current.length - 1];
    callbacksRef.current.onCloseModal(key, top?.key === key ? top.tab : undefined, top?.key === key ? top.data : undefined);
    if (!top || top.key !== key) {
      // Not on top (or not tracked, e.g. direct deep-link load): drop its
      // entry if present, no history move. Caller normalises the URL.
      const idx = stackRef.current.map((e) => e.key).lastIndexOf(key);
      if (idx !== -1) stackRef.current.splice(idx, 1);
      return false;
    }
    // Defer history sync one tick: a same-tick open replaces this layer.
    if (pendingCloseRef.current) clearTimeout(pendingCloseRef.current.timer);
    const timer = setTimeout(() => {
      if (!pendingCloseRef.current || pendingCloseRef.current.entry !== top) return;
      pendingCloseRef.current = null;
      const idx = stackRef.current.lastIndexOf(top);
      if (idx !== -1) stackRef.current.splice(idx, 1);
      window.__mpSuppressNextPop = true;
      window.history.back();
      restoreTop();
      rearmGuardIfRoot();
    }, 0);
    pendingCloseRef.current = { entry: top, timer };
    return true;
  }, [restoreTop, rearmGuardIfRoot]);

  // Bottom-nav tab tap while layers are open: forget modal layers so back
  // does not resurrect them; the tab itself is pushed by the caller.
  const clearModalLayers = useCallback(() => {
    if (pendingCloseRef.current) {
      clearTimeout(pendingCloseRef.current.timer);
      pendingCloseRef.current = null;
    }
    stackRef.current = stackRef.current.filter((e) => e.key === 'nav_tab');
  }, []);

  const triggerInAppBack = useCallback(() => {
    const top = stackRef.current[stackRef.current.length - 1];
    if (top && top.key !== 'nav_tab') popModal(top.key);
    else window.history.back();
  }, [popModal]);

  return {
    pushModal,
    pushNavTab,
    popModal,
    clearModalLayers,
    triggerInAppBack,
    showExitToast,
    openModalCount: stackRef.current.length
  };
}

/**
 * Register an in-modal sublayer (settings sub-page, tracking sheet, …).
 * While active, one phone-back closes only this sublayer.
 */
export function useSubLayerBack(active: boolean, onBack: () => void) {
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;
  const wasActiveRef = useRef(false);
  const handlerRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (active && !wasActiveRef.current) {
      wasActiveRef.current = true;
      window.__mpSubLayerCount = (window.__mpSubLayerCount || 0) + 1;
      window.history.pushState({ __app_sublayer: true }, '');
      const handler = () => {
        if (!wasActiveRef.current) return;
        wasActiveRef.current = false;
        window.__mpSubLayerCount = Math.max(0, (window.__mpSubLayerCount || 1) - 1);
        window.removeEventListener('popstate', handler);
        onBackRef.current();
      };
      window.addEventListener('popstate', handler);
      handlerRef.current = handler;
    } else if (!active && wasActiveRef.current) {
      // Closed via UI: consume the sublayer history entry silently.
      wasActiveRef.current = false;
      window.__mpSubLayerCount = Math.max(0, (window.__mpSubLayerCount || 1) - 1);
      if (handlerRef.current) window.removeEventListener('popstate', handlerRef.current);
      handlerRef.current = null;
      window.__mpSuppressNextPop = true;
      window.history.back();
    }
  }, [active]);
}
