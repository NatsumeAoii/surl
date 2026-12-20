import type { FormEvent, RefObject } from 'react';
import { config } from '../../lib/config.ts';
import { HoneypotField } from './HoneypotField.tsx';
import { RequestProgress } from './RequestProgress.tsx';

interface BulkLinkFormProps {
    bulkUrls: string;
    onBulkUrlsChange: (value: string) => void;
    honeypot: string;
    onHoneypotChange: (value: string) => void;
    error: string;
    shakeField: string;
    loading: boolean;
    onSubmit: (event: FormEvent) => void;
    bulkTextareaRef: RefObject<HTMLTextAreaElement | null>;
}

export function BulkLinkForm({
    bulkUrls,
    onBulkUrlsChange,
    honeypot,
    onHoneypotChange,
    error,
    shakeField,
    loading,
    onSubmit,
    bulkTextareaRef,
}: BulkLinkFormProps) {
    const bulkCount = bulkUrls.split('\n').filter((line) => line.trim()).length;
    const isOverLimit = bulkCount > config.maxBulkUrls;

    return (
        <form className="command-form command-form--create" onSubmit={onSubmit} noValidate>
            <div className="form-group">
                <label htmlFor="bulk-urls">Paste URLs ({config.maxBulkUrls} max)</label>
                <textarea
                    ref={bulkTextareaRef}
                    id="bulk-urls"
                    className={`form-input form-textarea${shakeField === 'bulk' ? ' shake' : ''}`}
                    placeholder={
                        'https://example.com/page-one\nhttps://example.com/page-two\nhttps://example.com/page-three'
                    }
                    value={bulkUrls}
                    onChange={(event) => onBulkUrlsChange(event.target.value)}
                    aria-invalid={!!error || isOverLimit}
                    aria-describedby={error || isOverLimit ? 'bulk-error' : undefined}
                    rows={7}
                    title={`Paste one URL per line, up to ${config.maxBulkUrls}.`}
                />
                <span className="char-counter">
                    {bulkCount}/{config.maxBulkUrls} URLs
                </span>
            </div>

            <HoneypotField value={honeypot} onChange={onHoneypotChange} />

            {error && (
                <p className="error-msg" id="bulk-error" role="alert">
                    {error}
                </p>
            )}
            {!error && isOverLimit && (
                <p className="error-msg" id="bulk-error" role="alert">
                    Remove {bulkCount - config.maxBulkUrls} URL(s) to stay within the{' '}
                    {config.maxBulkUrls}-link limit.
                </p>
            )}

            <RequestProgress active={loading} timeoutMs={config.requestTimeoutMs} />

            <button
                className="btn btn-primary"
                type="submit"
                disabled={loading || bulkCount === 0 || isOverLimit}
                data-tooltip="Create short URLs for every valid line"
            >
                {loading ? (
                    <>
                        <span className="spinner" />
                        Shortening...
                    </>
                ) : (
                    'Shorten All URLs'
                )}
            </button>
        </form>
    );
}
