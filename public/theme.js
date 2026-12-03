/*
 * Applies the saved colour theme before the first paint, so a light theme
 * never flashes dark while the bundles load. Kept in step with
 * src/utils/theme.ts (same storage key, same attribute).
 */
(function () {
  var choice = 'system';
  try {
    var saved = localStorage.getItem('velopulse_theme');
    if (saved === 'light' || saved === 'dark' || saved === 'system') choice = saved;
  } catch (e) {
    // storage unavailable: follow the system
  }
  var light =
    choice === 'light' ||
    (choice === 'system' && window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches);
  document.documentElement.setAttribute('data-theme', light ? 'light' : 'dark');
})();
