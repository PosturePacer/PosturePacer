// Applies the saved theme synchronously before first paint to avoid a flash of wrong theme.
(function () {
  try {
    var saved = localStorage.getItem('pots_theme_v1');
    var theme = saved === 'daylight' || saved === 'midnight' ? saved : 'nordic';
    document.documentElement.setAttribute('data-theme', theme);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', theme === 'daylight' ? '#F6F3EC' : theme === 'midnight' ? '#0F1621' : '#131416');
    }
    if (window.AndroidStorage && typeof window.AndroidStorage.setTheme === 'function') {
      window.AndroidStorage.setTheme(theme);
    }
  } catch (e) {}
})();
