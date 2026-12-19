(function () {
    'use strict';

    try {
        var storedTheme = window.localStorage.getItem('ntsm-theme');
        if (storedTheme === 'light' || storedTheme === 'dark') {
            document.documentElement.setAttribute('data-theme', storedTheme);
        } else if (window.matchMedia('(prefers-color-scheme: dark)').matches) {
            document.documentElement.setAttribute('data-theme', 'dark');
        }
    } catch (_) {
        // Theme init is best-effort; React applies the theme on mount.
    }

    window.__surlSourceLoadFailed = function () {
        var title = document.getElementById('boot-fallback-title');
        var message = document.getElementById('boot-fallback-message');

        if (title) title.textContent = 'Deployment needs a rebuild';
        if (message) {
            message.textContent =
                'This page is serving the raw Vite source entry instead of the built GitHub Pages artifact. Rerun the Deploy to GitHub Pages workflow and confirm Pages uses GitHub Actions as its source.';
        }
    };
})();
