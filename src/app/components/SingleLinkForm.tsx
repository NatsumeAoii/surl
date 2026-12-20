import type { ClipboardEvent, FormEvent, RefObject } from 'react';
import { config } from '../../lib/config.ts';
import {
    MAX_ALIAS_LENGTH,
    MAX_PASSWORD_LENGTH,
    formatExpiry,
    getMaxExpiryDatetimeLocal,
    getMinExpiryDatetimeLocal,
    sanitizeAliasInput,
    toUtcIsoFromDatetimeLocal,
} from '../../lib/url.ts';
import { ChevronIcon, DiceIcon, LinkIcon } from '../../components/icons.tsx';
import { HoneypotField } from './HoneypotField.tsx';
import { RequestProgress } from './RequestProgress.tsx';

interface SingleLinkFormProps {
    longUrl: string;
    onLongUrlChange: (value: string) => void;
    alias: string;
    onAliasChange: (value: string) => void;
    placeholder: string;
    aliasLength: number;
    onAliasLengthChange: (value: number) => void;
    onGenerateAlias: () => void;
    showAdvanced: boolean;
    onToggleAdvanced: () => void;
    expiry: string;
    onExpiryChange: (value: string) => void;
    password: string;
    onPasswordChange: (value: string) => void;
    honeypot: string;
    onHoneypotChange: (value: string) => void;
    error: string;
    shakeField: string;
    loading: boolean;
    onSubmit: (event: FormEvent) => void;
    onPaste: (event: ClipboardEvent<HTMLInputElement>) => void;
    onUrlBlur: () => void;
    urlInputRef: RefObject<HTMLInputElement | null>;
    aliasInputRef: RefObject<HTMLInputElement | null>;
}

export function SingleLinkForm(props: SingleLinkFormProps) {
    const {
        longUrl,
        onLongUrlChange,
        alias,
        onAliasChange,
        placeholder,
        aliasLength,
        onAliasLengthChange,
        onGenerateAlias,
        showAdvanced,
        onToggleAdvanced,
        expiry,
        onExpiryChange,
        password,
        onPasswordChange,
        honeypot,
        onHoneypotChange,
        error,
        shakeField,
        loading,
        onSubmit,
        onPaste,
        onUrlBlur,
        urlInputRef,
        aliasInputRef,
    } = props;
    const activeAdvancedCount = Number(Boolean(expiry)) + Number(Boolean(password));

    return (
        <form className="command-form command-form--create" onSubmit={onSubmit} noValidate>
            <div className="form-grid">
                <div className="form-group form-group--wide">
                    <label htmlFor="long-url">Destination URL</label>
                    <div className="url-input-wrap">
                        <LinkIcon />
                        <input
                            ref={urlInputRef}
                            id="long-url"
                            className={`form-input${shakeField === 'url' ? ' shake' : ''}`}
                            type="url"
                            placeholder="https://example.com/your-long-url"
                            value={longUrl}
                            onChange={(event) => onLongUrlChange(event.target.value)}
                            onBlur={onUrlBlur}
                            onPaste={onPaste}
                            aria-invalid={!!error}
                            aria-describedby={error ? 'form-error' : undefined}
                            autoFocus={
                                typeof window !== 'undefined' &&
                                window.matchMedia('(pointer: fine)').matches
                            }
                            autoComplete="url"
                            title="Paste the destination URL to shorten."
                        />
                    </div>
                </div>

                <div className="form-group form-group--wide">
                    <label htmlFor="alias">Custom Alias</label>
                    <div className="alias-row">
                        <span className="alias-prefix">{config.baseDisplay}</span>
                        <input
                            ref={aliasInputRef}
                            id="alias"
                            className={`form-input${shakeField === 'alias' ? ' shake' : ''}`}
                            type="text"
                            placeholder={placeholder}
                            value={alias}
                            onChange={(event) =>
                                onAliasChange(sanitizeAliasInput(event.target.value))
                            }
                            maxLength={MAX_ALIAS_LENGTH}
                            autoComplete="off"
                            inputMode="text"
                            title="Optional custom alias. Leave empty to use the generated alias."
                        />
                        <button
                            type="button"
                            className="icon-btn icon-btn--dice"
                            onClick={onGenerateAlias}
                            aria-label="Generate random alias"
                            data-tooltip="Generate random alias"
                            data-tooltip-position="left"
                        >
                            <DiceIcon />
                        </button>
                    </div>
                    <div className="alias-controls">
                        <label htmlFor="alias-len" className="alias-len-label">
                            Length <strong>{aliasLength}</strong>
                        </label>
                        <input
                            id="alias-len"
                            type="range"
                            className="alias-slider"
                            min={4}
                            max={MAX_ALIAS_LENGTH}
                            value={aliasLength}
                            onChange={(event) => onAliasLengthChange(Number(event.target.value))}
                            title="Choose the generated alias length."
                        />
                        <span className="char-counter">
                            {alias.length}/{MAX_ALIAS_LENGTH}
                        </span>
                    </div>
                </div>
            </div>

            <button
                type="button"
                className="advanced-toggle"
                onClick={onToggleAdvanced}
                aria-expanded={showAdvanced}
                aria-controls="advanced-panel"
                data-tooltip="Show expiration and password options"
            >
                <ChevronIcon open={showAdvanced} />
                Expiry &amp; password
                {activeAdvancedCount > 0 ? (
                    <span className="advanced-badge">{activeAdvancedCount} active</span>
                ) : (
                    <span className="advanced-toggle__summary">None set</span>
                )}
            </button>

            {showAdvanced && (
                <div className="advanced-panel" id="advanced-panel">
                    <div className="form-grid">
                        <div className="form-group">
                            <label htmlFor="expiry">Expiration</label>
                            <input
                                id="expiry"
                                className="form-input"
                                type="datetime-local"
                                value={expiry}
                                onChange={(event) => onExpiryChange(event.target.value)}
                                min={getMinExpiryDatetimeLocal()}
                                max={getMaxExpiryDatetimeLocal()}
                                title="Optional expiration time (max 28 days; extendable later from My Links). Stored in UTC."
                            />
                            {expiry ? (
                                <div className="field-actions">
                                    <span className="field-preview">
                                        {formatExpiry(toUtcIsoFromDatetimeLocal(expiry))}
                                    </span>
                                    <button
                                        type="button"
                                        className="field-clear"
                                        onClick={() => onExpiryChange('')}
                                        data-tooltip="Clear expiration"
                                        data-tooltip-position="left"
                                    >
                                        Clear
                                    </button>
                                </div>
                            ) : (
                                <span className="field-preview">
                                    Defaults to 28 days; extendable later in My Links.
                                </span>
                            )}
                        </div>

                        <div className="form-group">
                            <label htmlFor="link-password">Password</label>
                            <input
                                id="link-password"
                                className="form-input"
                                type="password"
                                placeholder="Enter a password"
                                value={password}
                                onChange={(event) => onPasswordChange(event.target.value)}
                                autoComplete="new-password"
                                maxLength={MAX_PASSWORD_LENGTH}
                                title="Optional password required before redirecting."
                            />
                            {password && (
                                <div className="field-actions">
                                    <span className="field-preview">
                                        {password.length} characters
                                    </span>
                                    <button
                                        type="button"
                                        className="field-clear"
                                        onClick={() => onPasswordChange('')}
                                        data-tooltip="Clear password"
                                        data-tooltip-position="left"
                                    >
                                        Clear
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            <HoneypotField value={honeypot} onChange={onHoneypotChange} />

            {error && (
                <p className="error-msg" id="form-error" role="alert">
                    {error}
                </p>
            )}

            <RequestProgress active={loading} timeoutMs={config.requestTimeoutMs} />

            <button
                className="btn btn-primary"
                type="submit"
                disabled={loading || !longUrl.trim()}
                data-tooltip="Create a short URL"
            >
                {loading ? (
                    <>
                        <span className="spinner" />
                        Shortening...
                    </>
                ) : (
                    'Shorten URL'
                )}
            </button>
        </form>
    );
}
