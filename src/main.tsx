import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Single unified PWA Service Worker lifecycle
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    if ((import.meta as any).env?.PROD) {
      const hadController = Boolean(navigator.serviceWorker.controller);
      let refreshing = false;

      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (hadController && !refreshing) {
          refreshing = true;
          window.location.reload();
        }
      });

      navigator.serviceWorker
        .register('/sw.js')
        .then((registration) => {
          registration.update().catch(() => {});
          registration.onupdatefound = () => {
            const installingWorker = registration.installing;
            if (installingWorker) {
              installingWorker.onstatechange = () => {
                if (installingWorker.state === 'installed' && navigator.serviceWorker.controller) {
                  installingWorker.postMessage({ type: 'SKIP_WAITING' });
                }
              };
            }
          };
        })
        .catch(() => {});
    } else {
      // Development mode: remove any leftover service worker once without forced reload
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => Promise.all(regs.map((r) => r.unregister())))
        .catch(() => {});
    }
  });
}

// Suppress benign Vite dev server WebSocket disconnect and background network warnings in preview environment
const originalWarn = console.warn;
console.warn = function (...args) {
  const argStr = args.map(a => typeof a === 'object' ? JSON.stringify(a) : String(a)).join(' ');
  if (
    argStr.includes('WebSocket') ||
    argStr.includes('closed without opened') ||
    argStr.includes('Firestore timeout') ||
    argStr.includes('background sync bypassed') ||
    argStr.includes('Firestore Operation Notice') ||
    argStr.includes('Firestore list notice') ||
    argStr.includes('failed to connect to websocket')
  ) {
    return;
  }
  originalWarn.apply(console, args);
};

const originalError = console.error;
console.error = function (...args) {
  const argStr = args.map(a => typeof a === 'object' ? JSON.stringify(a) : String(a)).join(' ');
  if (
    argStr.includes('WebSocket') ||
    argStr.includes('closed without opened') ||
    argStr.includes('failed to connect to websocket')
  ) {
    return;
  }
  originalError.apply(console, args);
};

window.addEventListener('unhandledrejection', (event) => {
  const reasonStr = String(event.reason?.message || event.reason || '');
  if (
    reasonStr.includes('WebSocket') ||
    reasonStr.includes('closed without opened') ||
    reasonStr.includes('Failed to fetch') ||
    reasonStr.includes('Firestore timeout')
  ) {
    event.preventDefault();
  }
});

window.addEventListener('error', (event) => {
  const msg = String(event.message || '');
  if (
    msg.includes('WebSocket') ||
    msg.includes('closed without opened') ||
    msg.includes('Failed to fetch') ||
    msg.includes('Firestore timeout')
  ) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

