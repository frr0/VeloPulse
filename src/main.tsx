import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { isMobile, subscribeMobileLayout } from './utils/platform';
import { takeAuthModeFromUrl } from './utils/authMode';
// Registers the install-prompt listener before the first render.
import './utils/installPrompt';
import './index.css';
// Keeps the light / dark theme current (system changes, saved choice).
import './utils/theme';

takeAuthModeFromUrl();

// Recover gracefully when a new deploy invalidates hashed lazy-loaded chunks mid-session.
// The repair (refetch the bundles bypassing the cache, then reload) lives in
// public/recover.js, loaded before this bundle so it also covers a broken entry bundle.
type RepairFn = (failedUrl?: string) => boolean;
const PRELOAD_RELOAD_KEY = 'veloberg_preload_reload_at';

window.addEventListener('vite:preloadError', (event) => {
  // Chrome and Firefox name the failed file in the error; Safari does not.
  const failed = /https?:\/\/[^\s"']+?\.(?:js|css)\b/.exec(String((event as Event & { payload?: unknown }).payload))?.[0];
  const repair = (window as Window & { velobergRepair?: RepairFn }).velobergRepair;
  if (repair) {
    if (repair(failed)) event.preventDefault();
    return;
  }
  // recover.js missing (should not happen): a plain reload, at most once every 15 s.
  try {
    const last = Number(sessionStorage.getItem(PRELOAD_RELOAD_KEY) || 0);
    if (Date.now() - last < 15_000) return;
    sessionStorage.setItem(PRELOAD_RELOAD_KEY, String(Date.now()));
  } catch {
    // sessionStorage unavailable; still attempt one reload
  }
  event.preventDefault();
  window.location.reload();
});

const syncMobileClasses = () => {
  const mobile = isMobile();
  document.documentElement.classList.toggle('android-app', mobile);
  document.documentElement.classList.toggle('mobile-app', mobile);
};
syncMobileClasses();
subscribeMobileLayout(syncMobileClasses);

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
