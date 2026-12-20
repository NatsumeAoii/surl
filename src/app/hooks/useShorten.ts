import {
    useEffect,
    useRef,
    type Dispatch,
    type FormEvent,
    type RefObject,
    type SetStateAction,
} from 'react';
import { callScript } from '../../lib/api.ts';
import { config } from '../../lib/config.ts';
import { getNetworkParams, getUID, hasConsent } from '../../lib/fingerprint.ts';
import {
    formatExpiry,
    normalizeShortUrl,
    toUtcIsoFromDatetimeLocal,
    validateTargetUrl,
} from '../../lib/url.ts';
import {
    copyText,
    generateAlias,
    getAnalyticsParams,
    getApiErrorMessage,
    hasNetworkPayload,
} from '../helpers.ts';
import type { AppView, BulkResult, HistoryLink, LinkMode } from '../types.ts';

interface UseShortenDeps {
    longUrl: string;
    alias: string;
    placeholder: string;
    aliasLength: number;
    expiry: string;
    password: string;
    honeypot: string;
    bulkUrls: string;
    bulkResults: BulkResult[];
    resultUrl: string;
    qrDataUrl: string;
    showQR: boolean;
    setError: Dispatch<SetStateAction<string>>;
    setCopied: Dispatch<SetStateAction<boolean>>;
    setResultUrl: Dispatch<SetStateAction<string>>;
    setQrDataUrl: Dispatch<SetStateAction<string>>;
    setResultExpiry: Dispatch<SetStateAction<string>>;
    setResultProtected: Dispatch<SetStateAction<boolean>>;
    setPlaceholder: Dispatch<SetStateAction<string>>;
    setBulkResults: Dispatch<SetStateAction<BulkResult[]>>;
    setShowQR: Dispatch<SetStateAction<boolean>>;
    setShowShare: Dispatch<SetStateAction<boolean>>;
    setLongUrl: Dispatch<SetStateAction<string>>;
    setAlias: Dispatch<SetStateAction<string>>;
    setExpiry: Dispatch<SetStateAction<string>>;
    setPassword: Dispatch<SetStateAction<string>>;
    setShowAdvanced: Dispatch<SetStateAction<boolean>>;
    setBulkUrls: Dispatch<SetStateAction<string>>;
    setMode: Dispatch<SetStateAction<LinkMode>>;
    setHistoryLinks: Dispatch<SetStateAction<HistoryLink[]>>;
    setHistoryError: Dispatch<SetStateAction<string>>;
    fetchHistory: () => Promise<void>;
    urlInputRef: RefObject<HTMLInputElement | null>;
    aliasInputRef: RefObject<HTMLInputElement | null>;
    bulkTextareaRef: RefObject<HTMLTextAreaElement | null>;
    loadingRef: { current: boolean };
    setLoadingState: (isLoading: boolean) => void;
    showToast: (message: string, options?: { sticky?: boolean }) => void;
    triggerShake: (field: string) => void;
    transitionTo: (target: AppView) => void;
    scheduleConfetti: () => void;
}

export function useShorten(deps: UseShortenDeps) {
    const copiedTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

    useEffect(() => {
        return () => clearTimeout(copiedTimer.current);
    }, []);

    const handleSubmit = async (e: FormEvent) => {
        e.preventDefault();
        if (deps.loadingRef.current) return;

        deps.setError('');
        deps.setCopied(false);

        if (deps.honeypot) {
            deps.setError('Submission rejected.');
            return;
        }

        const validation = validateTargetUrl(deps.longUrl);
        if (!validation.ok || !validation.normalized) {
            deps.setError(validation.message || 'Enter a valid URL.');
            deps.triggerShake('url');
            deps.urlInputRef.current?.focus();
            return;
        }

        const expiryIso = toUtcIsoFromDatetimeLocal(deps.expiry);
        if (deps.expiry && !expiryIso) {
            deps.setError('Choose a valid expiration date and time.');
            deps.triggerShake('url');
            return;
        }
        if (expiryIso && Date.parse(expiryIso) > Date.now() + 28 * 24 * 60 * 60 * 1000) {
            deps.setError(
                'Expiration must be within 28 days. You can extend it later from My Links.',
            );
            deps.triggerShake('url');
            return;
        }

        if (deps.alias.trim() && deps.alias.trim().length < 2) {
            deps.setError('Alias needs at least 2 characters.');
            deps.triggerShake('alias');
            deps.aliasInputRef.current?.focus();
            return;
        }

        const shortAlias = deps.alias.trim() || deps.placeholder;
        deps.setLoadingState(true);

        try {
            const networkParams = hasConsent()
                ? await getNetworkParams(fetch, config.networkTimeoutMs, config.networkLookupUrl)
                : {};
            const data = await callScript<{
                ok: boolean;
                shortUrl?: string;
                error?: string;
                reused?: boolean;
                expiry?: string;
                isProtected?: boolean;
                metadataStored?: boolean;
            }>(
                config.scriptUrl,
                'write',
                {
                    ...getAnalyticsParams(),
                    ...networkParams,
                    name: shortAlias,
                    allowReuse: deps.alias.trim() ? undefined : '1',
                    url: validation.normalized,
                    expiry: expiryIso,
                    password: deps.password,
                },
                { timeoutMs: config.requestTimeoutMs },
            );

            if (!data || typeof data !== 'object') {
                deps.setError('The shortener service returned an unreadable response.');
                deps.triggerShake('url');
                return;
            }

            if (data.ok && typeof data.shortUrl === 'string' && data.shortUrl) {
                const normalizedShortUrl = normalizeShortUrl(data.shortUrl);
                deps.setResultUrl(normalizedShortUrl);
                deps.setQrDataUrl('');
                deps.setResultExpiry(data.expiry || expiryIso);
                deps.setResultProtected(data.isProtected || !!deps.password);
                deps.setPlaceholder(generateAlias(deps.aliasLength));
                if (hasNetworkPayload(networkParams) && data.metadataStored !== true) {
                    deps.showToast('Short URL created, but metadata storage is not confirmed.');
                } else {
                    deps.showToast(
                        data.reused ? 'URL already exists. Here it is.' : 'Short URL created.',
                    );
                }
                deps.transitionTo('result');
                if (hasConsent()) void deps.fetchHistory();
                if (!data.reused) deps.scheduleConfetti();
            } else {
                deps.setError(data.error || 'Failed to create short URL.');
                deps.triggerShake('url');
            }
        } catch (submitError) {
            deps.setError(getApiErrorMessage(submitError));
        } finally {
            deps.setLoadingState(false);
        }
    };

    const handleBulkSubmit = async (e: FormEvent) => {
        e.preventDefault();
        if (deps.loadingRef.current) return;

        deps.setError('');
        deps.setBulkResults([]);

        if (deps.honeypot) {
            deps.setError('Submission rejected.');
            return;
        }

        const lines = deps.bulkUrls
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean);
        if (lines.length === 0) {
            deps.setError('Paste at least one URL, one per line.');
            deps.triggerShake('bulk');
            deps.bulkTextareaRef.current?.focus();
            return;
        }

        if (lines.length > config.maxBulkUrls) {
            deps.setError(`Maximum ${config.maxBulkUrls} URLs per batch.`);
            deps.triggerShake('bulk');
            deps.bulkTextareaRef.current?.focus();
            return;
        }

        const normalizedLines: string[] = [];
        const invalidLines: Array<{ lineNumber: number; line: string; message?: string }> = [];
        lines.forEach((line, index) => {
            const validation = validateTargetUrl(line);
            if (!validation.ok || !validation.normalized) {
                invalidLines.push({
                    lineNumber: index + 1,
                    line,
                    message: validation.message,
                });
                return;
            }
            normalizedLines.push(validation.normalized);
        });
        if (invalidLines.length > 0) {
            const firstInvalid = invalidLines[0];
            const lineLabel =
                invalidLines.length === 1
                    ? `line ${firstInvalid.lineNumber}`
                    : `lines ${invalidLines.map((invalid) => invalid.lineNumber).join(', ')}`;
            deps.setError(
                `Invalid URL on ${lineLabel}: ${firstInvalid.message || 'Invalid URL'} (${firstInvalid.line})`,
            );
            deps.triggerShake('bulk');
            deps.bulkTextareaRef.current?.focus();
            return;
        }

        deps.setLoadingState(true);

        try {
            const networkParams = hasConsent()
                ? await getNetworkParams(fetch, config.networkTimeoutMs, config.networkLookupUrl)
                : {};
            const data = await callScript<{ ok: boolean; results?: BulkResult[]; error?: string }>(
                config.scriptUrl,
                'bulk',
                {
                    ...getAnalyticsParams(),
                    ...networkParams,
                    urls: JSON.stringify(normalizedLines),
                },
                { timeoutMs: config.requestTimeoutMs },
            );

            if (!data || typeof data !== 'object') {
                deps.setError('The shortener service returned an unreadable response.');
                return;
            }

            if (data.ok && Array.isArray(data.results)) {
                const normalizedResults = data.results
                    .filter(
                        (result): result is BulkResult => !!result && typeof result === 'object',
                    )
                    .map((result) =>
                        typeof result.shortUrl === 'string' && result.shortUrl
                            ? { ...result, shortUrl: normalizeShortUrl(result.shortUrl) }
                            : result,
                    );
                deps.setBulkResults(normalizedResults);
                deps.transitionTo('bulk-result');
                if (hasConsent()) void deps.fetchHistory();
                const successCount = normalizedResults.filter((r) => r.ok).length;
                deps.showToast(`${successCount}/${lines.length} URLs shortened.`);
                if (successCount > 0) deps.scheduleConfetti();
            } else if (data.ok) {
                deps.setError('The shortener service returned an unreadable response.');
            } else {
                deps.setError(
                    typeof data.error === 'string' && data.error
                        ? data.error
                        : 'Bulk shortening failed.',
                );
            }
        } catch (bulkError) {
            deps.setError(getApiErrorMessage(bulkError));
        } finally {
            deps.setLoadingState(false);
        }
    };

    const handleCopy = async (text?: string) => {
        const toCopy = text || deps.resultUrl;
        if (!toCopy) return;

        if (await copyText(toCopy)) {
            if (!text) deps.setCopied(true);
            deps.showToast('Copied to clipboard!');
            if (!text) {
                clearTimeout(copiedTimer.current);
                copiedTimer.current = setTimeout(() => deps.setCopied(false), 2000);
            }
        } else {
            deps.showToast('Copy failed. Select and copy the URL manually.', { sticky: true });
        }
    };

    const handleCopyAllBulk = async () => {
        const urls = deps.bulkResults
            .filter((r) => r.ok && r.shortUrl)
            .map((r) => r.shortUrl)
            .join('\n');
        if (!urls) return;

        if (await copyText(urls)) {
            deps.showToast('All URLs copied!');
        } else {
            deps.showToast('Copy failed. Select and copy the URLs manually.', { sticky: true });
        }
    };

    const handleToggleQR = () => {
        if (!deps.showQR && !deps.qrDataUrl && deps.resultUrl) {
            void import('../../lib/qrcode.ts')
                .then((mod) => {
                    deps.setQrDataUrl(mod.generateQRCodeDataURL(deps.resultUrl, 200));
                })
                .catch(() => {
                    deps.showToast('QR code could not be generated.', { sticky: true });
                });
        }
        deps.setShowQR((value) => !value);
    };

    const handleDeleteLink = async (link: HistoryLink) => {
        const uid = getUID();
        if (!uid || !hasConsent()) {
            deps.showToast('Grant cookie consent to manage your links.');
            return;
        }
        try {
            const data = await callScript<{ ok: boolean; error?: string }>(
                config.scriptUrl,
                'delete',
                { uid, name: link.alias },
                { timeoutMs: config.requestTimeoutMs },
            );
            if (!data || typeof data !== 'object') {
                deps.showToast('The shortener service returned an unreadable response.', {
                    sticky: true,
                });
                return;
            }
            if (data.ok) {
                deps.setHistoryLinks((current) => {
                    const next = current.filter((entry) => entry.alias !== link.alias);
                    if (next.length === 0) {
                        deps.setHistoryError('No links found. Shorten your first URL!');
                    }
                    return next;
                });
                deps.showToast('Link deleted.');
            } else {
                deps.showToast(
                    typeof data.error === 'string' && data.error
                        ? data.error
                        : 'Failed to delete link.',
                    { sticky: true },
                );
            }
        } catch (deleteError) {
            deps.showToast(getApiErrorMessage(deleteError), { sticky: true });
        }
    };

    const handleExtendLink = async (link: HistoryLink) => {
        const uid = getUID();
        if (!uid || !hasConsent()) {
            deps.showToast('Grant cookie consent to manage your links.', { sticky: true });
            return;
        }

        try {
            const data = await callScript<{ ok: boolean; expiry?: string; error?: string }>(
                config.scriptUrl,
                'extend',
                { uid, name: link.alias },
                { timeoutMs: config.requestTimeoutMs },
            );
            if (!data || typeof data !== 'object') {
                deps.showToast('The shortener service returned an unreadable response.', {
                    sticky: true,
                });
                return;
            }
            if (data.ok && typeof data.expiry === 'string' && data.expiry) {
                const newExpiry = data.expiry;
                deps.setHistoryLinks((current) =>
                    current.map((entry) =>
                        entry.alias === link.alias
                            ? { ...entry, expiry: newExpiry, isExpired: false }
                            : entry,
                    ),
                );
                deps.showToast(`Link extended. New expiry: ${formatExpiry(newExpiry)}`);
            } else {
                deps.showToast(
                    typeof data.error === 'string' && data.error
                        ? data.error
                        : 'Failed to extend link.',
                    { sticky: true },
                );
            }
        } catch (extendError) {
            deps.showToast(getApiErrorMessage(extendError), { sticky: true });
        }
    };

    const handleReset = () => {
        deps.setLongUrl('');
        deps.setAlias('');
        deps.setPlaceholder(generateAlias(deps.aliasLength));
        deps.setResultUrl('');
        deps.setQrDataUrl('');
        deps.setError('');
        deps.setCopied(false);
        deps.setShowQR(false);
        deps.setShowShare(false);
        deps.setExpiry('');
        deps.setPassword('');
        deps.setShowAdvanced(false);
        deps.setBulkUrls('');
        deps.setBulkResults([]);
        deps.setResultExpiry('');
        deps.setResultProtected(false);
        deps.setMode('single');
        deps.transitionTo('form');
    };

    return {
        handleSubmit,
        handleBulkSubmit,
        handleCopy,
        handleCopyAllBulk,
        handleToggleQR,
        handleDeleteLink,
        handleExtendLink,
        handleReset,
    };
}
