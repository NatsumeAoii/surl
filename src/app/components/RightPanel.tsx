import { useState } from 'react';
import { config } from '../../lib/config.ts';
import { formatExpiry } from '../../lib/url.ts';
import {
    CopyIcon,
    ClockIcon,
    HistoryIcon,
    LinkIcon,
    LockIcon,
    SparkIcon,
    TrashIcon,
} from '../../components/icons.tsx';
import { canExtendHistoryLink } from '../helpers.ts';
import type { HistoryLink, RightPanelMenu } from '../types.ts';

interface RightPanelProps {
    rightPanelMenu: RightPanelMenu;
    setRightPanelMenu: (menu: RightPanelMenu) => void;
    showLinksMenu: () => void;
    historyUnlocked: boolean;
    previewAlias: string;
    activeModeLabel: string;
    aliasLength: number;
    activeAdvancedCount: number;
    createdCount: number;
    longUrl: string;
    expiry: string;
    password: string;
    historyLoading: boolean;
    historyError: string;
    historyLinks: HistoryLink[];
    fetchHistory: () => void;
    handleCopy: (text?: string) => void;
    onDeleteLink: (link: HistoryLink) => void;
    onExtendLink: (link: HistoryLink) => void;
    onShortenFirstLink: () => void;
}

export function RightPanel({
    rightPanelMenu,
    setRightPanelMenu,
    showLinksMenu,
    historyUnlocked,
    previewAlias,
    activeModeLabel,
    aliasLength,
    activeAdvancedCount,
    createdCount,
    longUrl,
    expiry,
    password,
    historyLoading,
    historyError,
    historyLinks,
    fetchHistory,
    handleCopy,
    onDeleteLink,
    onExtendLink,
    onShortenFirstLink,
}: RightPanelProps) {
    const [historyFilter, setHistoryFilter] = useState('');
    const [pendingDeleteAlias, setPendingDeleteAlias] = useState<string | null>(null);
    const [pendingExtendAlias, setPendingExtendAlias] = useState<string | null>(null);
    const normalizedFilter = historyFilter.trim().toLowerCase();
    const filteredLinks = normalizedFilter
        ? historyLinks.filter(
              (link) =>
                  link.alias.toLowerCase().includes(normalizedFilter) ||
                  link.url.toLowerCase().includes(normalizedFilter),
          )
        : historyLinks;

    return (
        <section className="profile-panel profile-panel--menu">
            <div className="profile-menu" aria-label="Right panel menu">
                <button
                    className={`profile-menu__item${rightPanelMenu === 'profile' ? ' profile-menu__item--active' : ''}`}
                    onClick={() => setRightPanelMenu('profile')}
                    type="button"
                    aria-pressed={rightPanelMenu === 'profile'}
                    aria-controls="profile-panel-body"
                    data-tooltip="View current link profile"
                >
                    <span>
                        <SparkIcon />
                        Profile
                    </span>
                </button>
                <button
                    className={`profile-menu__item${rightPanelMenu === 'links' ? ' profile-menu__item--active' : ''}`}
                    onClick={showLinksMenu}
                    type="button"
                    aria-disabled={!historyUnlocked}
                    aria-pressed={rightPanelMenu === 'links'}
                    aria-controls="history-panel-body"
                    aria-label={
                        historyUnlocked
                            ? 'My Links'
                            : 'My Links (locked until cookie consent is accepted)'
                    }
                    data-tooltip={
                        !historyUnlocked ? 'Accept cookies to view My Links' : 'View saved links'
                    }
                    data-tooltip-position="left"
                >
                    <span>
                        <HistoryIcon />
                        My Links
                    </span>
                    <strong>
                        {!historyUnlocked ? 'Locked' : rightPanelMenu === 'links' ? 'Open' : 'View'}
                    </strong>
                </button>
            </div>

            {rightPanelMenu === 'profile' && (
                <div className="profile-menu__body" id="profile-panel-body">
                    <div
                        className="preview-link"
                        tabIndex={0}
                        aria-label={`Current short link preview: ${config.baseDisplay}${previewAlias}`}
                        data-tooltip="Preview of the short-link alias"
                    >
                        <span>{config.baseDisplay}</span>
                        <strong>{previewAlias}</strong>
                    </div>

                    <div className="metric-grid">
                        <div
                            className="metric"
                            tabIndex={0}
                            aria-label={`Mode: ${activeModeLabel}`}
                            data-tooltip="Current shortening mode"
                        >
                            <span>Mode</span>
                            <strong>{activeModeLabel}</strong>
                        </div>
                        <div
                            className="metric"
                            tabIndex={0}
                            aria-label={`Generated alias length: ${aliasLength}`}
                            data-tooltip="Generated alias length"
                        >
                            <span>Alias</span>
                            <strong>{aliasLength}</strong>
                        </div>
                        <div
                            className="metric"
                            tabIndex={0}
                            aria-label={`Active advanced options: ${activeAdvancedCount}`}
                            data-tooltip="Active advanced options"
                        >
                            <span>Options</span>
                            <strong>{activeAdvancedCount}</strong>
                        </div>
                        <div
                            className="metric"
                            tabIndex={0}
                            aria-label={`Loaded saved-link count: ${createdCount}`}
                            data-tooltip="Loaded saved-link count"
                        >
                            <span>Saved</span>
                            <strong>{createdCount}</strong>
                        </div>
                    </div>

                    <div className="state-list">
                        <div
                            className={`state-row${longUrl ? ' state-row--active' : ''}`}
                            tabIndex={0}
                            aria-label={`Destination URL: ${longUrl ? 'Set' : 'Empty'}`}
                            data-tooltip="Destination URL status"
                        >
                            <LinkIcon />
                            <span>Destination</span>
                            <strong>{longUrl ? 'Set' : 'Empty'}</strong>
                        </div>
                        <div
                            className={`state-row${expiry ? ' state-row--active' : ''}`}
                            tabIndex={0}
                            aria-label={`Expiration: ${expiry ? 'Set' : 'Open'}`}
                            data-tooltip="Expiration setting status"
                        >
                            <ClockIcon />
                            <span>Expiration</span>
                            <strong>{expiry ? 'Set' : 'Open'}</strong>
                        </div>
                        <div
                            className={`state-row${password ? ' state-row--active' : ''}`}
                            tabIndex={0}
                            aria-label={`Password protection: ${password ? 'Set' : 'Off'}`}
                            data-tooltip="Password protection status"
                        >
                            <LockIcon />
                            <span>Password</span>
                            <strong>{password ? 'Set' : 'Off'}</strong>
                        </div>
                    </div>
                </div>
            )}

            {rightPanelMenu === 'links' && (
                <div className="profile-menu__body history-panel__body" id="history-panel-body">
                    {historyLoading && (
                        <div className="history-loading">
                            <span className="spinner" />
                            <p>Loading your links...</p>
                        </div>
                    )}

                    {historyError && !historyLoading && (
                        <div className="history-empty">
                            <p>{historyError}</p>
                            {historyError.startsWith('No links found') && (
                                <button
                                    className="btn btn-primary btn-sm"
                                    type="button"
                                    onClick={onShortenFirstLink}
                                >
                                    Shorten your first URL
                                </button>
                            )}
                        </div>
                    )}

                    {!historyLoading && historyLinks.length > 0 && (
                        <input
                            className="form-input"
                            type="search"
                            aria-label="Filter saved links"
                            placeholder="Filter saved links"
                            value={historyFilter}
                            onChange={(event) => setHistoryFilter(event.target.value)}
                        />
                    )}

                    {!historyLoading && !historyError && filteredLinks.length > 0 && (
                        <div className="history-list">
                            {filteredLinks.map((link) => (
                                <div
                                    key={link.alias}
                                    className={`history-item${link.isExpired ? ' history-item--expired' : ''}`}
                                >
                                    <div className="history-item__header">
                                        <a
                                            href={link.shortUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="history-item__short"
                                            data-tooltip="Open saved short URL"
                                        >
                                            {link.shortUrl}
                                        </a>
                                        {pendingDeleteAlias === link.alias ? (
                                            <span
                                                className="delete-confirm"
                                                role="group"
                                                aria-label={`Confirm deletion of ${link.shortUrl}`}
                                            >
                                                <span className="delete-confirm__prompt">
                                                    Delete this link?
                                                </span>
                                                <button
                                                    className="btn btn-danger btn-sm"
                                                    type="button"
                                                    onClick={() => {
                                                        setPendingDeleteAlias(null);
                                                        onDeleteLink(link);
                                                    }}
                                                >
                                                    Delete
                                                </button>
                                                <button
                                                    className="btn btn-ghost btn-sm"
                                                    type="button"
                                                    onClick={() => setPendingDeleteAlias(null)}
                                                >
                                                    Keep
                                                </button>
                                            </span>
                                        ) : pendingExtendAlias === link.alias ? (
                                            <span
                                                className="delete-confirm"
                                                role="group"
                                                aria-label={`Confirm extension of ${link.shortUrl}`}
                                            >
                                                <span className="delete-confirm__prompt">
                                                    Extend this link?
                                                </span>
                                                <button
                                                    className="btn btn-primary btn-sm"
                                                    type="button"
                                                    onClick={() => {
                                                        setPendingExtendAlias(null);
                                                        onExtendLink(link);
                                                    }}
                                                >
                                                    Extend
                                                </button>
                                                <button
                                                    className="btn btn-ghost btn-sm"
                                                    type="button"
                                                    onClick={() => setPendingExtendAlias(null)}
                                                >
                                                    Keep
                                                </button>
                                            </span>
                                        ) : (
                                            <>
                                                <button
                                                    className="icon-btn icon-btn--sm"
                                                    onClick={() => handleCopy(link.shortUrl)}
                                                    type="button"
                                                    aria-label={`Copy ${link.shortUrl}`}
                                                    data-tooltip="Copy saved short URL"
                                                    data-tooltip-position="left"
                                                >
                                                    <CopyIcon />
                                                </button>
                                                {canExtendHistoryLink(link) && (
                                                    <button
                                                        className="btn btn-ghost btn-sm"
                                                        onClick={() => {
                                                            setPendingExtendAlias(link.alias);
                                                            setPendingDeleteAlias(null);
                                                        }}
                                                        type="button"
                                                        aria-label={`Extend ${link.shortUrl}`}
                                                        data-tooltip="Extend expiry by 28 days (needs 7+ days left, max 50 days)"
                                                        data-tooltip-position="left"
                                                    >
                                                        <ClockIcon />
                                                        Extend
                                                    </button>
                                                )}
                                                <button
                                                    className="icon-btn icon-btn--sm"
                                                    onClick={() => {
                                                        setPendingDeleteAlias(link.alias);
                                                        setPendingExtendAlias(null);
                                                    }}
                                                    type="button"
                                                    aria-label={`Delete ${link.shortUrl}`}
                                                    data-tooltip="Delete saved short URL"
                                                    data-tooltip-position="left"
                                                >
                                                    <TrashIcon />
                                                </button>
                                            </>
                                        )}
                                    </div>
                                    <div className="history-item__url">{link.url}</div>
                                    <div className="history-item__meta">
                                        <span>{formatExpiry(link.created)}</span>
                                        {typeof link.accessCount === 'number' && (
                                            <span
                                                className="badge"
                                                data-tooltip="Successful redirects"
                                            >
                                                {link.accessCount} views
                                            </span>
                                        )}
                                        {link.lastAccessed && (
                                            <span
                                                className="badge"
                                                data-tooltip="Last successful redirect"
                                            >
                                                Last viewed {formatExpiry(link.lastAccessed)}
                                            </span>
                                        )}
                                        {link.isExpired && (
                                            <span
                                                className="badge badge-warn"
                                                data-tooltip="This link is expired"
                                            >
                                                Expired
                                            </span>
                                        )}
                                        {link.expiry && !link.isExpired && (
                                            <span
                                                className="badge badge-warn"
                                                data-tooltip="Expiration date"
                                            >
                                                Expires {formatExpiry(link.expiry)}
                                            </span>
                                        )}
                                        {link.isProtected && (
                                            <span
                                                className="badge badge-lock"
                                                data-tooltip="Password protected link"
                                            >
                                                Protected
                                            </span>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}

                    {!historyLoading &&
                        !historyError &&
                        normalizedFilter &&
                        filteredLinks.length === 0 && (
                            <div className="history-empty">
                                <p>No saved links match "{historyFilter.trim()}".</p>
                            </div>
                        )}

                    {!historyLoading && (
                        <button
                            className="btn btn-ghost btn-sm"
                            onClick={fetchHistory}
                            type="button"
                            data-tooltip={
                                historyError && !historyError.startsWith('No links found')
                                    ? 'Retry loading saved links'
                                    : 'Refresh saved links'
                            }
                        >
                            {historyError && !historyError.startsWith('No links found')
                                ? 'Retry'
                                : 'Refresh'}
                        </button>
                    )}
                </div>
            )}
        </section>
    );
}
