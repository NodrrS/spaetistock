import { Platform } from 'react-native';

function register(): void {
  navigator.serviceWorker.register('/sw.js').catch(() => {
    // Best effort: ohne Service Worker läuft die App trotzdem, nur nicht offline.
  });
}

/**
 * Registriert den PWA-Service-Worker (dist/sw.js, erzeugt von `npm run build:pwa`).
 * Nur im Produktions-Web-Build: der Metro-Dev-Server liefert kein sw.js aus, und
 * Caching würde die Entwicklung stören.
 */
export function registerServiceWorker(): void {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  if (process.env.NODE_ENV !== 'production') return;
  if (!('serviceWorker' in navigator)) return;

  // Der Aufruf kommt erst nach dem Laden der Schriften – das load-Event ist
  // dann meist schon vorbei, also direkt registrieren statt darauf zu warten.
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}
