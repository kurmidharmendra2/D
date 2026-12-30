import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Activate deferred stylesheets without inline onload event handlers (strict CSP compatible)
if (typeof document !== 'undefined') {
  document.querySelectorAll<HTMLLinkElement>('link[data-deferred-style="true"]').forEach((link) => {
    link.rel = 'stylesheet';
  });
}

// Permanent DOM reconciliation safeguard against browser auto-translation extensions
// (e.g., Google Translate wrapping text nodes in <font>) and third-party DOM mutations
// causing React "NotFoundError: Failed to execute 'removeChild' on 'Node'" crashes.
if (typeof Node !== 'undefined' && Node.prototype) {
  const originalRemoveChild = Node.prototype.removeChild;
  Node.prototype.removeChild = function <T extends Node>(this: Node, child: T): T {
    if (child && child.parentNode !== this) {
      if (child.parentNode) {
        try {
          return originalRemoveChild.call(child.parentNode, child) as T;
        } catch {
          return child;
        }
      }
      return child;
    }
    return originalRemoveChild.call(this, child) as T;
  };

  const originalInsertBefore = Node.prototype.insertBefore;
  Node.prototype.insertBefore = function <T extends Node>(
    this: Node,
    newNode: T,
    referenceNode: Node | null
  ): T {
    if (referenceNode && referenceNode.parentNode !== this) {
      return this.appendChild(newNode) as T;
    }
    return originalInsertBefore.call(this, newNode, referenceNode) as T;
  };
}

// Ensure stale dev/preview service workers (e.g. old precached index-ByBP48ek.js bundles)
// are unregistered automatically without disabling production PWA installability.
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  const isDevOrPreviewHost =
    import.meta.env.DEV || window.location.hostname.startsWith('ais-dev-');
  void navigator.serviceWorker
    .getRegistrations()
    .then(async (registrations) => {
      let unregistered = false;
      for (const reg of registrations) {
        const scriptUrl =
          reg.active?.scriptURL || reg.waiting?.scriptURL || reg.installing?.scriptURL || '';
        if (isDevOrPreviewHost || /dev-sw\.js|vite-plugin-pwa/i.test(scriptUrl)) {
          const ok = await reg.unregister();
          if (ok) unregistered = true;
        }
      }
      if (unregistered && 'caches' in window) {
        const keys = await caches.keys();
        await Promise.all(
          keys
            .filter((k) => /workbox|precache/i.test(k))
            .map((k) => caches.delete(k))
        );
        const reloadKey = 'dharmendra_sw_cleanup_reloaded';
        try {
          if (!sessionStorage.getItem(reloadKey)) {
            sessionStorage.setItem(reloadKey, '1');
            window.location.reload();
          }
        } catch {
          // Ignore storage restrictions in sandboxed iframes
        }
      }
    })
    .catch(() => {
      // Non-fatal in restricted browser contexts
    });
}

createRoot(document.getElementById('root')!).render(<App />);
