import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const basePath = '/surl/';
const staticFilePattern = /\/[^/]+\.[^/]+$/;
const devOnlyPrefixes = [
    `${basePath}@`,
    `${basePath}src/`,
    `${basePath}node_modules/`,
    `${basePath}.vite/`,
];

export function isLocalShortLinkRoute(requestUrl: string | undefined): boolean {
    if (!requestUrl) return false;

    const pathname = requestUrl.split(/[?#]/, 1)[0] || '';
    if (!pathname.startsWith(basePath)) return false;
    if (pathname === basePath || pathname === `${basePath}index.html`) return false;
    if (pathname.startsWith(`${basePath}assets/`)) return false;
    if (devOnlyPrefixes.some((prefix) => pathname.startsWith(prefix))) return false;

    return !staticFilePattern.test(pathname);
}

const BUILD_CSP = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    'font-src https://fonts.gstatic.com',
    'connect-src https://script.google.com https://script.googleusercontent.com https://ipapi.co',
    "img-src 'self' data:",
    "manifest-src 'self'",
    "worker-src 'self'",
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
].join('; ');

function buildContentSecurityPolicyPlugin(): Plugin {
    return {
        name: 'surl-build-csp',
        apply: 'build',
        transformIndexHtml(html) {
            return html.replace(
                '<meta charset="UTF-8" />',
                `<meta charset="UTF-8" />\n        <meta http-equiv="Content-Security-Policy" content="${BUILD_CSP}" />`,
            );
        },
    };
}

function localShortLinkFallbackPlugin(): Plugin {
    return {
        name: 'surl-local-short-link-fallback',
        apply: 'serve',
        configureServer(server) {
            server.middlewares.use((req, res, next) => {
                const request = req as { url?: string };
                if (!isLocalShortLinkRoute(request.url)) {
                    next();
                    return;
                }

                res.statusCode = 404;
                request.url = `${basePath}404.html`;
                next();
            });
        },
    };
}

export default defineConfig({
    plugins: [react(), localShortLinkFallbackPlugin(), buildContentSecurityPolicyPlugin()],
    base: basePath,
    server: {
        host: '127.0.0.1',
        port: 5174,
        strictPort: true,
    },
});
