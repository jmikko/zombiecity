/**
 * Installable app: production builds register public/sw.js, which keeps the single-file page
 * (and anything else it fetched, such as audio) cached for offline play. Dev servers never
 * register it, so hot reload is never served stale code. The manifest is linked in index.html.
 */
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator) || !window.isSecureContext) return;
  navigator.serviceWorker.register('./sw.js').catch(() => { /* offline play unavailable; the game still runs */ });
}
