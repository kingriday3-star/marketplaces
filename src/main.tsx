import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { installUiTranslator } from './utils/uiTranslator';

// Clean up any legacy conflicting manual SW registration so VitePWA's Workbox SW handles updates reliably
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then((regs) => {
    regs.forEach((reg) => {
      if (reg.active?.scriptURL?.endsWith('/sw.js')) {
        reg.unregister().catch(() => {});
      }
    });
  }).catch(() => {});
}

// Global capture for direct Android WebAPK / Chrome install prompt
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    (window as unknown as { deferredPWAInstallPrompt: unknown }).deferredPWAInstallPrompt = e;
    window.dispatchEvent(new CustomEvent('pwa:can-install'));
  });
}

installUiTranslator();

// Scroll lock: while any full-screen panel (.mp-modal-root) is open, lock
// the page behind it so it cannot scroll or peek out during panel scroll.
if (typeof document !== 'undefined') {
  const syncModalScrollLock = () => {
    document.body.classList.toggle(
      'mp-modal-open',
      Boolean(document.querySelector('.mp-modal-root'))
    );
  };
  new MutationObserver(syncModalScrollLock).observe(document.documentElement, {
    childList: true,
    subtree: true
  });
  syncModalScrollLock();
}
document.getElementById('mp-loading')?.remove();
createRoot(document.getElementById('root')!).render(<App />);
