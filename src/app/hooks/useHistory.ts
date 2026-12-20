import { useCallback, useRef, useState } from 'react';
import { callScript } from '../../lib/api.ts';
import { config } from '../../lib/config.ts';
import { getUID, hasConsent } from '../../lib/fingerprint.ts';
import { normalizeShortUrl } from '../../lib/url.ts';
import { getApiErrorMessage } from '../helpers.ts';
import type { HistoryLink } from '../types.ts';

export function useHistory() {
    const [historyLinks, setHistoryLinks] = useState<HistoryLink[]>([]);
    const [historyLoading, setHistoryLoading] = useState(false);
    const [historyError, setHistoryError] = useState('');
    const historyRequestId = useRef(0);

    const fetchHistory = useCallback(async () => {
        const requestId = historyRequestId.current + 1;
        historyRequestId.current = requestId;
        const isCurrentRequest = () => historyRequestId.current === requestId;
        const uid = getUID();
        if (!uid || !hasConsent()) {
            if (historyRequestId.current !== requestId) return;
            setHistoryLinks([]);
            setHistoryError('Grant cookie consent to view your link history.');
            setHistoryLoading(false);
            return;
        }

        setHistoryLoading(true);
        setHistoryError('');

        try {
            const data = await callScript<{ ok: boolean; links?: HistoryLink[]; error?: string }>(
                config.scriptUrl,
                'history',
                { uid },
                { timeoutMs: config.requestTimeoutMs, retries: 1 },
            );

            if (historyRequestId.current !== requestId) return;
            if (!data || typeof data !== 'object') {
                setHistoryLinks([]);
                setHistoryError('The shortener service returned an unreadable response.');
                return;
            }
            if (data.ok && Array.isArray(data.links)) {
                const normalizedLinks = data.links
                    .filter((link): link is HistoryLink => !!link && typeof link === 'object')
                    .map((link) => ({
                        ...link,
                        shortUrl: normalizeShortUrl(String((link as HistoryLink).shortUrl || '')),
                    }));
                setHistoryLinks(normalizedLinks);
                setHistoryError(
                    normalizedLinks.length === 0 ? 'No links found. Shorten your first URL!' : '',
                );
            } else if (data.ok) {
                setHistoryLinks([]);
                setHistoryError('The shortener service returned an unreadable response.');
            } else {
                setHistoryLinks([]);
                setHistoryError(
                    typeof data.error === 'string' && data.error
                        ? data.error
                        : 'Failed to load history.',
                );
            }
        } catch (historyError) {
            if (historyRequestId.current !== requestId) return;
            setHistoryLinks([]);
            setHistoryError(getApiErrorMessage(historyError));
        } finally {
            if (isCurrentRequest()) setHistoryLoading(false);
        }
    }, []);

    return {
        historyLinks,
        setHistoryLinks,
        historyLoading,
        historyError,
        setHistoryError,
        fetchHistory,
    };
}
