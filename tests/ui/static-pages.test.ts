import vm from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import { readProjectFile } from '../support/projectFiles';

class FakeClassList {
    private readonly values = new Set<string>();

    add(...names: string[]) {
        names.forEach((name) => this.values.add(name));
    }

    remove(...names: string[]) {
        names.forEach((name) => this.values.delete(name));
    }

    toggle(name: string, force?: boolean) {
        const shouldAdd = force ?? !this.values.has(name);
        if (shouldAdd) this.values.add(name);
        else this.values.delete(name);
        return shouldAdd;
    }

    contains(name: string) {
        return this.values.has(name);
    }
}

class FakeElement {
    readonly classList = new FakeClassList();
    readonly dataset: Record<string, string> = {};
    readonly style: Record<string, string> = {};
    readonly attributes = new Map<string, string>();
    readonly listeners = new Map<string, Array<(event: unknown) => void>>();
    textContent = '';
    value = '';
    hidden = false;
    disabled = false;
    href = '#';
    private srcValue = '';

    get src() {
        return this.srcValue;
    }

    set src(value: string) {
        this.srcValue = value;
        if (value) this.attributes.set('src', value);
        else this.attributes.delete('src');
    }

    onclick: (() => void) | null = null;
    onload: (() => void) | null = null;
    onkeydown: ((event: { key: string }) => void) | null = null;
    readonly focus = vi.fn();

    getAttribute(name: string) {
        return this.attributes.get(name) ?? null;
    }

    setAttribute(name: string, value: string) {
        this.attributes.set(name, String(value));
    }

    removeAttribute(name: string) {
        this.attributes.delete(name);
        if (name === 'src') this.srcValue = '';
    }

    addEventListener(type: string, handler: (event: unknown) => void) {
        const handlers = this.listeners.get(type) ?? [];
        handlers.push(handler);
        this.listeners.set(type, handlers);
    }

    appendChild() {
        return this;
    }

    remove() {
        // Fake elements have no parent to detach from.
    }
}

class FakeDocument {
    readonly elements = new Map<string, FakeElement>();
    readonly body = new FakeElement();
    referrer = '';

    getElementById(id: string) {
        let element = this.elements.get(id);
        if (!element) {
            element = new FakeElement();
            this.elements.set(id, element);
        }
        return element;
    }

    createElement() {
        return new FakeElement();
    }
}

interface StaticContextOptions {
    pathname: string;
    search?: string;
    fetchImpl: (url: string) => Promise<unknown>;
    staticConfig?: Record<string, unknown>;
    localStorageData?: Record<string, string>;
}

function extractInlineScript(html: string): string {
    const match = html.match(/<script>([\s\S]*?)<\/script>/);
    if (!match) throw new Error('Inline script not found.');
    return match[1];
}

function jsonResponse(payload: unknown) {
    return {
        ok: true,
        json: async () => payload,
    };
}

async function flushPromises() {
    for (let i = 0; i < 12; i++) {
        await new Promise((resolve) => setTimeout(resolve, 0));
    }
}

function loadStaticPage(htmlPath: string, options: StaticContextOptions) {
    const documentFake = new FakeDocument();
    const destinationDocument = {
        title: '',
        body: {
            style: { cssText: '' } as { cssText: string },
            textContent: '',
        },
    };
    const destinationWindow = {
        closed: false,
        opener: null as unknown,
        document: destinationDocument,
        location: { replace: vi.fn() },
    };
    const locationFake = {
        pathname: options.pathname,
        search: options.search ?? '',
        origin: 'https://natsumeaoii.github.io',
        href: '',
        replace: vi.fn(),
    };
    const storage = new Map(Object.entries(options.localStorageData ?? {}));
    const localStorageFake = {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => {
            storage.set(key, value);
        },
        removeItem: (key: string) => {
            storage.delete(key);
        },
    };

    const context: Record<string, unknown> = {
        document: documentFake,
        location: locationFake,
        localStorage: localStorageFake,
        navigator: {},
        URL,
        URLSearchParams,
        fetch: (url: unknown) => options.fetchImpl(String(url)),
        setTimeout,
        clearTimeout,
        AbortController,
        console,
        open: vi.fn(() => destinationWindow),
    };
    context['window'] = context;
    context['windowOpen'] = context['open'];
    (context as { SURL_STATIC_CONFIG?: unknown }).SURL_STATIC_CONFIG = options.staticConfig ?? {
        scriptUrl: 'https://script.example/exec',
        requestTimeoutMs: 1000,
        networkTimeoutMs: 1000,
    };
    context['open'] = vi.fn(() => destinationWindow);

    vm.createContext(context);
    vm.runInContext(readProjectFile('public/static-api.js'), context, {
        filename: 'public/static-api.js',
    });
    vm.runInContext(extractInlineScript(readProjectFile(htmlPath)), context, {
        filename: htmlPath,
    });

    return { context, documentFake, locationFake, destinationWindow };
}

const scriptConfig = {
    scriptUrl: 'https://script.example/exec',
    requestTimeoutMs: 1000,
    networkTimeoutMs: 1000,
};

describe('static redirect page script', () => {
    it('redirects the bare base path home without calling the API', async () => {
        const fetchImpl = vi.fn(async () => jsonResponse({ ok: true }));
        const { locationFake } = loadStaticPage('public/404.html', {
            pathname: '/surl/',
            fetchImpl,
            staticConfig: scriptConfig,
        });

        await flushPromises();

        expect(locationFake.replace).toHaveBeenCalledWith('/surl/');
        expect(fetchImpl).not.toHaveBeenCalled();
    });

    it('loads the destination preview only after an explicit click', async () => {
        const fetchImpl = vi.fn(async (url: string) => {
            const action = new URL(url).searchParams.get('action');
            if (action === 'preview') {
                return jsonResponse({
                    ok: true,
                    domain: 'example.com',
                    expiry: null,
                    hasPassword: false,
                    isExpired: false,
                    previewUrl: 'https://example.com/landing',
                });
            }
            return jsonResponse({ ok: true, url: 'https://example.com/landing' });
        });
        const { documentFake } = loadStaticPage('public/404.html', {
            pathname: '/surl/abc123',
            fetchImpl,
            staticConfig: scriptConfig,
        });

        await flushPromises();

        const frame = documentFake.getElementById('preview-frame');
        expect(frame.getAttribute('src')).toBeNull();
        expect(documentFake.getElementById('btn-load-preview').hidden).toBe(false);

        documentFake.getElementById('btn-load-preview').onclick?.();

        expect(frame.src).toBe('https://example.com/landing');
    });

    it('rejects preview URLs that carry credentials', async () => {
        const fetchImpl = vi.fn(async () =>
            jsonResponse({
                ok: true,
                domain: 'example.com',
                expiry: null,
                hasPassword: false,
                isExpired: false,
                previewUrl: 'https://user:pass@example.com/landing',
            }),
        );
        const { documentFake } = loadStaticPage('public/404.html', {
            pathname: '/surl/abc123',
            fetchImpl,
            staticConfig: scriptConfig,
        });

        await flushPromises();

        expect(documentFake.getElementById('s-error').classList.contains('hidden')).toBe(false);
        expect(documentFake.getElementById('err-title').textContent).toContain(
            'Unsafe destination',
        );
    });

    it('shows a rate-limit message when preview is throttled', async () => {
        const fetchImpl = vi.fn(async () =>
            jsonResponse({
                ok: false,
                code: 'RATE_LIMITED',
                error: 'Too many requests. Please wait a moment and try again.',
            }),
        );
        const { documentFake } = loadStaticPage('public/404.html', {
            pathname: '/surl/abc123',
            fetchImpl,
            staticConfig: scriptConfig,
        });

        await flushPromises();

        expect(documentFake.getElementById('s-error').classList.contains('hidden')).toBe(false);
        expect(documentFake.getElementById('err-title').textContent).toContain('Too many requests');
        expect(documentFake.getElementById('err-msg').textContent).toContain('wait a moment');
    });

    it('does not trim passwords entered on the unlock page', async () => {
        const requestedUrls: string[] = [];
        const fetchImpl = vi.fn(async (url: string) => {
            requestedUrls.push(url);
            const action = new URL(url).searchParams.get('action');
            if (action === 'preview') {
                return jsonResponse({
                    ok: true,
                    domain: 'example.com',
                    hasPassword: true,
                    isExpired: false,
                    previewUrl: null,
                });
            }
            return jsonResponse({ ok: true, url: 'https://example.com/secret' });
        });
        const { documentFake, destinationWindow } = loadStaticPage('public/404.html', {
            pathname: '/surl/locked1',
            fetchImpl,
            staticConfig: scriptConfig,
        });

        await flushPromises();
        expect(documentFake.getElementById('s-password').classList.contains('hidden')).toBe(false);

        documentFake.getElementById('pwd-input').value = '  spaced password  ';
        documentFake.getElementById('btn-unlock').onclick?.();
        await flushPromises();

        const readUrl = requestedUrls.find(
            (url) => new URL(url).searchParams.get('action') === 'read',
        );
        expect(readUrl).toBeDefined();
        expect(new URL(readUrl as string).searchParams.get('password')).toBe('  spaced password  ');
        expect(destinationWindow.location.replace).toHaveBeenCalledWith(
            'https://example.com/secret',
        );
    });
});

describe('static report page script', () => {
    it('submits cleaned network metadata when consent was granted', async () => {
        const requestedUrls: string[] = [];
        const fetchImpl = vi.fn(async (url: string) => {
            requestedUrls.push(url);
            if (url.includes('ipapi.example')) {
                return jsonResponse({
                    ip: '203.0.113.4',
                    country_name: '+Indonesia',
                    region: '-Jakarta',
                    city: '@Central Jakarta',
                    timezone: 'Asia/Jakarta',
                });
            }
            return jsonResponse({ ok: true });
        });
        const { documentFake } = loadStaticPage('public/report.html', {
            pathname: '/surl/report.html',
            search: '?slug=abc123&url=https%3A%2F%2Fexample.com%2Flogin',
            fetchImpl,
            staticConfig: {
                ...scriptConfig,
                networkLookupUrl: 'https://ipapi.example/json/',
            },
            localStorageData: { 'ntsm-consent': 'granted' },
        });

        expect(documentFake.getElementById('short-code').textContent).toBe('abc123');
        documentFake.getElementById('reason').value = 'Malicious or phishing';
        documentFake.getElementById('details').value = 'looks phishy';

        const submitHandler = documentFake
            .getElementById('report-form')
            .listeners.get('submit')?.[0];
        submitHandler?.({ preventDefault: vi.fn() });
        await flushPromises();

        const reportUrl = requestedUrls.find(
            (url) => new URL(url).searchParams.get('action') === 'report',
        );
        expect(reportUrl).toBeDefined();
        const params = new URL(reportUrl as string).searchParams;
        expect(params.get('name')).toBe('abc123');
        expect(params.get('ip')).toBe('203.0.113.4');
        expect(params.get('country')).toBe('Indonesia');
        expect(params.get('region')).toBe('Jakarta');
        expect(params.get('city')).toBe('Central Jakarta');
        expect(documentFake.getElementById('status').textContent).toContain('Report submitted');
    });

    it('skips the network lookup when consent was not granted', async () => {
        const requestedUrls: string[] = [];
        const fetchImpl = vi.fn(async (url: string) => {
            requestedUrls.push(url);
            return jsonResponse({ ok: true });
        });
        const { documentFake } = loadStaticPage('public/report.html', {
            pathname: '/surl/report.html',
            search: '?slug=abc123',
            fetchImpl,
            staticConfig: {
                ...scriptConfig,
                networkLookupUrl: 'https://ipapi.example/json/',
            },
        });

        documentFake.getElementById('reason').value = 'Spam or abuse';
        const submitHandler = documentFake
            .getElementById('report-form')
            .listeners.get('submit')?.[0];
        submitHandler?.({ preventDefault: vi.fn() });
        await flushPromises();

        expect(requestedUrls.some((url) => url.includes('ipapi.example'))).toBe(false);
        const reportUrl = requestedUrls.find(
            (url) => new URL(url).searchParams.get('action') === 'report',
        );
        expect(new URL(reportUrl as string).searchParams.get('ip')).toBeNull();
    });

    it('disables submission for an invalid short code', async () => {
        const fetchImpl = vi.fn(async () => jsonResponse({ ok: true }));
        const { documentFake } = loadStaticPage('public/report.html', {
            pathname: '/surl/report.html',
            search: '?slug=bad%20slug!',
            fetchImpl,
            staticConfig: scriptConfig,
        });

        expect(documentFake.getElementById('submit-button').disabled).toBe(true);
        expect(documentFake.getElementById('status').textContent).toContain(
            'missing a valid short code',
        );
    });
});
