import { useEffect, useRef } from 'react';
import { formatExpiry } from '../../lib/url.ts';
import {
    CheckIcon,
    ClockIcon,
    CopyIcon,
    LockIcon,
    QRIcon,
    ShareIcon,
} from '../../components/icons.tsx';
import type { BulkResult } from '../types.ts';

interface ResultViewProps {
    resultUrl: string;
    resultExpiry: string;
    resultProtected: boolean;
    copied: boolean;
    showQR: boolean;
    qrDataUrl: string;
    showShare: boolean;
    shareUrl: string;
    shareText: string;
    onCopy: () => void;
    onToggleQR: () => void;
    onToggleShare: () => void;
    onReset: () => void;
}

export function ResultView({
    resultUrl,
    resultExpiry,
    resultProtected,
    copied,
    showQR,
    qrDataUrl,
    showShare,
    shareUrl,
    shareText,
    onCopy,
    onToggleQR,
    onToggleShare,
    onReset,
}: ResultViewProps) {
    const resultLinkRef = useRef<HTMLAnchorElement>(null);

    useEffect(() => {
        resultLinkRef.current?.focus({ preventScroll: true });
    }, []);

    return (
        <div className="result-view">
            <div className="result-card">
                <div className="result-card__content">
                    <span className="result-label">Shortened URL</span>
                    <a
                        ref={resultLinkRef}
                        href={resultUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="result-link"
                        data-tooltip="Open short URL in a new tab"
                    >
                        {resultUrl}
                    </a>
                    {(resultExpiry || resultProtected) && (
                        <div className="result-badges">
                            {resultExpiry && (
                                <span className="badge badge-warn" data-tooltip="Expiration time">
                                    <ClockIcon />
                                    {formatExpiry(resultExpiry)}
                                </span>
                            )}
                            {resultProtected && (
                                <span
                                    className="badge badge-lock"
                                    data-tooltip="Password protected"
                                >
                                    <LockIcon />
                                    Password
                                </span>
                            )}
                        </div>
                    )}
                </div>
                <div className="result-actions">
                    <button
                        className="btn btn-primary btn-sm"
                        onClick={onCopy}
                        aria-label="Copy URL"
                        type="button"
                        data-tooltip={copied ? 'Copied!' : 'Copy'}
                        data-tooltip-position="left"
                    >
                        {copied ? <CheckIcon /> : <CopyIcon />}
                        {copied ? 'Copied!' : 'Copy'}
                    </button>
                    <button
                        className="btn btn-ghost btn-sm"
                        onClick={onToggleQR}
                        aria-label="Show QR code"
                        type="button"
                        data-tooltip="Toggle QR code"
                        data-tooltip-position="left"
                    >
                        <QRIcon />
                        QR code
                    </button>
                    <button
                        className="btn btn-ghost btn-sm"
                        onClick={onToggleShare}
                        aria-label="Share"
                        type="button"
                        data-tooltip="Show share options"
                        data-tooltip-position="left"
                    >
                        <ShareIcon />
                        Share
                    </button>
                </div>
            </div>

            {showQR && qrDataUrl && (
                <div className="qr-container">
                    <img
                        src={qrDataUrl}
                        alt="QR code for this short link"
                        width={180}
                        height={180}
                    />
                    <a
                        href={qrDataUrl}
                        download="surl-qr.png"
                        className="btn btn-ghost btn-sm"
                        data-tooltip="Download QR image"
                    >
                        Download QR
                    </a>
                </div>
            )}

            {showShare && (
                <div className="share-row">
                    <a
                        href={`https://twitter.com/intent/tweet?url=${shareUrl}&text=${shareText}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="share-btn share-btn--twitter"
                        aria-label="Share on X"
                        title="Share on X"
                        data-tooltip="Share on X"
                    >
                        X
                    </a>
                    <a
                        href={`https://wa.me/?text=${shareText}%20${shareUrl}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="share-btn share-btn--whatsapp"
                        aria-label="Share on WhatsApp"
                        title="Share on WhatsApp"
                        data-tooltip="Share on WhatsApp"
                    >
                        WA
                    </a>
                    <a
                        href={`https://t.me/share/url?url=${shareUrl}&text=${shareText}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="share-btn share-btn--telegram"
                        aria-label="Share on Telegram"
                        title="Share on Telegram"
                        data-tooltip="Share on Telegram"
                    >
                        TG
                    </a>
                </div>
            )}

            <button
                className="btn btn-ghost"
                onClick={onReset}
                type="button"
                data-tooltip="Reset the form"
            >
                Shorten Another
            </button>
        </div>
    );
}

interface BulkResultViewProps {
    bulkResults: BulkResult[];
    onCopy: (text?: string) => void;
    onCopyAllBulk: () => void;
    onReset: () => void;
}

export function BulkResultView({
    bulkResults,
    onCopy,
    onCopyAllBulk,
    onReset,
}: BulkResultViewProps) {
    const summaryRef = useRef<HTMLDivElement>(null);
    const successCount = bulkResults.filter((result) => result.ok && result.shortUrl).length;

    useEffect(() => {
        summaryRef.current?.focus({ preventScroll: true });
    }, []);

    const handleDownload = () => {
        const lines = bulkResults
            .filter((result) => result.ok && result.shortUrl)
            .map((result) => `${result.url}\t${result.shortUrl}`);
        if (lines.length === 0) return;
        const blob = new Blob([lines.join('\n') + '\n'], { type: 'text/plain;charset=utf-8' });
        const objectUrl = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = objectUrl;
        anchor.download = 'surl-links.txt';
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
    };

    return (
        <div className="result-view">
            <div className="result-summary" ref={summaryRef} tabIndex={-1}>
                <span className="result-label">Batch complete</span>
                <strong>
                    {successCount}/{bulkResults.length} succeeded
                </strong>
            </div>
            <div className="bulk-results">
                {bulkResults.map((result, index) => (
                    <div
                        key={`${result.url}-${index}`}
                        className={`bulk-item${result.ok ? '' : ' bulk-item--error'}`}
                    >
                        <div className="bulk-item__original">{result.url}</div>
                        {result.ok && result.shortUrl ? (
                            <div className="bulk-item__short">
                                <a
                                    href={result.shortUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    data-tooltip="Open short URL in a new tab"
                                >
                                    {result.shortUrl}
                                </a>
                                <button
                                    className="icon-btn icon-btn--sm"
                                    onClick={() => onCopy(result.shortUrl)}
                                    type="button"
                                    aria-label={`Copy ${result.shortUrl}`}
                                    data-tooltip="Copy short URL"
                                    data-tooltip-position="left"
                                >
                                    <CopyIcon />
                                </button>
                            </div>
                        ) : (
                            <div className="bulk-item__error">{result.error || 'Failed'}</div>
                        )}
                    </div>
                ))}
            </div>
            <div className="bulk-actions">
                <button
                    className="btn btn-primary"
                    onClick={onCopyAllBulk}
                    type="button"
                    disabled={successCount === 0}
                    data-tooltip={
                        successCount === 0
                            ? 'No successful short URLs to copy'
                            : 'Copy all successful short URLs'
                    }
                >
                    Copy All Short URLs
                </button>
                <button
                    className="btn btn-ghost"
                    type="button"
                    disabled={successCount === 0}
                    data-tooltip={
                        successCount === 0
                            ? 'No successful short URLs to download'
                            : 'Download successful pairs as a text file'
                    }
                    onClick={handleDownload}
                >
                    Download .txt
                </button>
                <button
                    className="btn btn-ghost"
                    onClick={onReset}
                    type="button"
                    data-tooltip="Start another batch"
                >
                    Shorten More
                </button>
            </div>
        </div>
    );
}
