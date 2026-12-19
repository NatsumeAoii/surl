(function (window) {
    'use strict';

    function api(scriptUrl, timeoutMs, action, params) {
        if (typeof scriptUrl !== 'string' || !scriptUrl.trim()) {
            return Promise.reject(new Error('SCRIPT_URL_MISSING'));
        }

        var requestTimeoutMs =
            typeof timeoutMs === 'number' && Number.isFinite(timeoutMs) && timeoutMs > 0
                ? timeoutMs
                : 30000;
        var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        var timeout = setTimeout(function () {
            if (controller) controller.abort();
        }, requestTimeoutMs);

        var url;
        try {
            url = new URL(scriptUrl);
        } catch (_) {
            clearTimeout(timeout);
            return Promise.reject(new Error('SCRIPT_URL_INVALID'));
        }

        var body = Object.assign({ action: action }, params || {});
        Object.keys(body).forEach(function (key) {
            if (body[key] !== undefined && body[key] !== null) {
                url.searchParams.set(key, String(body[key]));
            }
        });

        return fetch(url.toString(), {
            method: 'GET',
            cache: 'no-store',
            redirect: 'follow',
            signal: controller ? controller.signal : undefined,
        })
            .then(function (response) {
                if (!response.ok) throw new Error('HTTP_' + response.status);
                return response.json();
            })
            .finally(function () {
                clearTimeout(timeout);
            });
    }

    function isSafeHttpUrl(value) {
        try {
            var url = new URL(value);
            return (
                (url.protocol === 'http:' || url.protocol === 'https:') &&
                !url.username &&
                !url.password
            );
        } catch (_) {
            return false;
        }
    }

    function cleanNetworkField(value, maxLength) {
        return String(value || '')
            .replace(/[\x00-\x1f\x7f]/g, '')
            .trim()
            .replace(/^[=+\-@]+/, '')
            .trim()
            .slice(0, maxLength || 64);
    }

    function cleanIp(value) {
        var ip = cleanNetworkField(value, 45);
        return /^[a-fA-F0-9:.]+$/.test(ip) ? ip : '';
    }

    window.SURLStaticApi = Object.freeze({
        api: api,
        isSafeHttpUrl: isSafeHttpUrl,
        cleanNetworkField: cleanNetworkField,
        cleanIp: cleanIp,
    });
})(window);
