import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { isAndroid } from './utils/platform';
import { takeAuthModeFromUrl } from './utils/authMode';
import './index.css';

takeAuthModeFromUrl();

// Recover gracefully when a new deploy invalidates hashed lazy-loaded chunks mid-session.
const PRELOAD_RELOAD_KEY = 'veloberg_preload_reload_at';
window.addEventListener('vite:preloadError', (event) => {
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

if (isAndroid()) {
  document.documentElement.classList.add('android-app', 'mobile-app');
}

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
