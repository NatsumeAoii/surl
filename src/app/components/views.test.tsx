import { describe, expect, it, vi } from 'vitest';
import { renderToString } from 'react-dom/server';
import CookieConsent from '../../components/CookieConsent.tsx';
import { RightPanel } from './RightPanel.tsx';
import { BulkResultView, ResultView } from './ResultViews.tsx';
import type { HistoryLink } from '../types.ts';

const historyLink: HistoryLink = {
    alias: 'abc123',
    url: 'https://example.com/landing',
    shortUrl: 'https://natsumeaoii.github.io/surl/abc123',
    created: '2999-01-01T00:00:00.000Z',
    expiry: '2999-01-20T00:00:00.000Z',
    isExpired: false,
    isProtected: true,
    accessCount: 5,
    lastAccessed: '2999-02-01T00:00:00.000Z',
};

const rightPanelProps = {
    rightPanelMenu: 'links' as const,
    setRightPanelMenu: vi.fn(),
    showLinksMenu: vi.fn(),
    historyUnlocked: true,
    previewAlias: 'abc123',
    activeModeLabel: 'Single link',
    aliasLength: 6,
    activeAdvancedCount: 0,
    createdCount: 1,
    longUrl: '',
    expiry: '',
    password: '',
    historyLoading: false,
    historyError: '',
    historyLinks: [historyLink],
    fetchHistory: vi.fn(),
    handleCopy: vi.fn(),
    onDeleteLink: vi.fn(),
    onExtendLink: vi.fn(),
    onShortenFirstLink: vi.fn(),
};

describe('presentational views', () => {
    it('renders result badges and the QR image', () => {
        const html = renderToString(
            <ResultView
                resultUrl="https://natsumeaoii.github.io/surl/abc123"
                resultExpiry="2030-01-01T00:00:00.000Z"
                resultProtected
                copied={false}
                showQR
                qrDataUrl="data:image/png;base64,AAAA"
                showShare={false}
                shareUrl="https%3A%2F%2Fnatsumeaoii.github.io%2Fsurl%2Fabc123"
                shareText="Check%20out%20this%20link!"
                onCopy={vi.fn()}
                onToggleQR={vi.fn()}
                onToggleShare={vi.fn()}
                onReset={vi.fn()}
            />,
        );

        expect(html).toContain('Password');
        expect(html).toContain('data:image/png;base64,AAAA');
        expect(html).toContain('Download QR');
    });

    it('renders bulk successes, errors, and the download action', () => {
        const html = renderToString(
            <BulkResultView
                bulkResults={[
                    {
                        url: 'https://example.com/one',
                        ok: true,
                        shortUrl: 'https://natsumeaoii.github.io/surl/one',
                    },
                    { url: 'https://example.com/two', ok: false, error: 'URL_INVALID' },
                ]}
                onCopy={vi.fn()}
                onCopyAllBulk={vi.fn()}
                onReset={vi.fn()}
            />,
        );

        const text = html.replace(/<!-- -->/g, '');
        expect(text).toContain('1/2');
        expect(text).toContain('URL_INVALID');
        expect(text).toContain('Download .txt');
    });

    it('marks My Links as locked until consent is granted', () => {
        const html = renderToString(
            <RightPanel {...rightPanelProps} historyUnlocked={false} rightPanelMenu="profile" />,
        );

        expect(html).toContain('Locked');
        expect(html).toContain('aria-disabled="true"');
        expect(html).toContain('locked until cookie consent');
    });

    it('renders access stats and a delete action for saved links', () => {
        const html = renderToString(<RightPanel {...rightPanelProps} />);

        const text = html.replace(/<!-- -->/g, '');
        expect(text).toContain('5 views');
        expect(text).toContain('Last viewed');
        expect(text).toContain('Delete https://natsumeaoii.github.io/surl/abc123');
        expect(text).toContain('Extend https://natsumeaoii.github.io/surl/abc123');
        expect(text).toContain('Protected');
    });

    it('renders no consent banner before effects run', () => {
        expect(renderToString(<CookieConsent />)).toBe('');
    });
});
