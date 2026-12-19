import {
    useState,
    useEffect,
    useCallback,
    useRef,
    lazy,
    Suspense,
    type ClipboardEvent,
} from 'react';
import { config } from '../lib/config.ts';
import { getNetworkParams, getUID, hasConsent } from '../lib/fingerprint.ts';
import { BulkLinkForm } from './components/BulkLinkForm.tsx';
import { ResultView, BulkResultView } from './components/ResultViews.tsx';
import { RightPanel } from './components/RightPanel.tsx';
import { SingleLinkForm } from './components/SingleLinkForm.tsx';
import { useHistory } from './hooks/useHistory.ts';
import { useShorten } from './hooks/useShorten.ts';
import { useTheme } from './hooks/useTheme.ts';
import { generateAlias } from './helpers.ts';
import type { AppView, BulkResult, LinkMode, RightPanelMenu } from './types.ts';
import {
    SunIcon,
    MoonIcon,
    LinkIcon,
    RowsIcon,
    SparkIcon,
    ClockIcon,
} from '../components/icons.tsx';
import { validateTargetUrl } from '../lib/url.ts';

const CookieConsent = lazy(() => import('../components/CookieConsent.tsx'));

export default function App() {
    const [theme, toggleTheme] = useTheme();
    // TEMPORARY: create-screen redesign prototypes, removed once a direction is chosen.
    const [prototype, setPrototype] = useState<'a' | 'b' | 'c'>(() => {
        try {
            const stored = localStorage.getItem('surl-create-prototype');
            return stored === 'b' || stored === 'c' ? stored : 'a';
        } catch {
            return 'a';
        }
    });

    useEffect(() => {
        try {
            localStorage.setItem('surl-create-prototype', prototype);
        } catch {
            // Prototype preference persistence is best-effort.
        }
    }, [prototype]);

    const [longUrl, setLongUrl] = useState('');
    const [alias, setAlias] = useState('');
    const [placeholder, setPlaceholder] = useState(() => generateAlias());
    const [resultUrl, setResultUrl] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const [copied, setCopied] = useState(false);
    const [toast, setToast] = useState('');
    const [shakeField, setShakeField] = useState('');
    const [showQR, setShowQR] = useState(false);
    const [qrDataUrl, setQrDataUrl] = useState('');
    const [showShare, setShowShare] = useState(false);
    const [aliasLength, setAliasLength] = useState<number>(config.aliasLength);

    const [showAdvanced, setShowAdvanced] = useState(false);
    const [expiry, setExpiry] = useState('');
    const [password, setPassword] = useState('');

    const [bulkUrls, setBulkUrls] = useState('');
    const [bulkResults, setBulkResults] = useState<BulkResult[]>([]);

    const [mode, setMode] = useState<LinkMode>('single');
    const [honeypot, setHoneypot] = useState('');

    const [resultExpiry, setResultExpiry] = useState('');
    const [resultProtected, setResultProtected] = useState(false);

    const [userUid, setUserUid] = useState<string | null>(getUID);
    const { historyLinks, setHistoryLinks, historyLoading, historyError, fetchHistory } =
        useHistory();
    const [rightPanelMenu, setRightPanelMenu] = useState<RightPanelMenu>('profile');

    const [view, setView] = useState<AppView>('form');
    const [transitioning, setTransitioning] = useState(false);

    const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
    const shakeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
    const transitionTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
    const pasteTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
    const confettiTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
    const urlInputRef = useRef<HTMLInputElement>(null);
    const aliasInputRef = useRef<HTMLInputElement>(null);
    const bulkTextareaRef = useRef<HTMLTextAreaElement>(null);
    const loadingRef = useRef(false);
    const historyUnlocked = Boolean(userUid && hasConsent());

    const setLoadingState = useCallback((isLoading: boolean) => {
        loadingRef.current = isLoading;
        setLoading(isLoading);
    }, []);

    useEffect(() => {
        return () => {
            clearTimeout(toastTimer.current);
            clearTimeout(shakeTimer.current);
            clearTimeout(transitionTimer.current);
            clearTimeout(pasteTimer.current);
            clearTimeout(confettiTimer.current);
        };
    }, []);

    useEffect(() => {
        const prefetchNetwork = () => {
            if (!hasConsent()) return;
            void getNetworkParams(fetch, config.networkTimeoutMs, config.networkLookupUrl).catch(
                () => {
                    // Prefetch is best-effort; submit retries on demand.
                },
            );
        };
        const onConsent = () => {
            setUserUid(getUID());
            prefetchNetwork();
        };

        prefetchNetwork();
        window.addEventListener('ntsm:consent', onConsent);
        return () => window.removeEventListener('ntsm:consent', onConsent);
    }, []);

    const showToast = useCallback((msg: string, options?: { sticky?: boolean }) => {
        setToast(msg);
        clearTimeout(toastTimer.current);
        if (!options?.sticky) {
            toastTimer.current = setTimeout(() => setToast(''), 2500);
        }
    }, []);

    const triggerShake = useCallback((field: string) => {
        clearTimeout(shakeTimer.current);
        setShakeField(field);
        shakeTimer.current = setTimeout(() => setShakeField(''), 500);
    }, []);

    const transitionTo = useCallback((target: AppView) => {
        clearTimeout(transitionTimer.current);
        setTransitioning(true);
        transitionTimer.current = setTimeout(() => {
            setView(target);
            setTransitioning(false);
        }, 200);
    }, []);

    const scheduleConfetti = useCallback(() => {
        clearTimeout(confettiTimer.current);
        confettiTimer.current = setTimeout(() => {
            void import('../lib/confetti.ts')
                .then((mod) => mod.fireConfetti())
                .catch(() => {
                    // Celebration is optional; chunk load failures are silent.
                });
        }, 300);
    }, []);

    const handlePaste = useCallback(
        (_e: ClipboardEvent<HTMLInputElement>) => {
            clearTimeout(pasteTimer.current);
            pasteTimer.current = setTimeout(() => {
                const value = urlInputRef.current?.value ?? '';
                if (validateTargetUrl(value).ok) {
                    showToast('URL detected. Set an alias or hit Shorten.');
                }
            }, 50);
        },
        [showToast],
    );

    const selectMode = (nextMode: LinkMode) => {
        setMode(nextMode);
        setError('');
    };

    const showLinksMenu = () => {
        if (!historyUnlocked) return;

        setRightPanelMenu('links');
        if (rightPanelMenu !== 'links' && !historyLoading) {
            fetchHistory();
        }
    };

    const {
        handleSubmit,
        handleBulkSubmit,
        handleCopy,
        handleCopyAllBulk,
        handleToggleQR,
        handleDeleteLink,
        handleExtendLink,
        handleReset,
    } = useShorten({
        longUrl,
        alias,
        placeholder,
        aliasLength,
        expiry,
        password,
        honeypot,
        bulkUrls,
        bulkResults,
        resultUrl,
        qrDataUrl,
        showQR,
        setError,
        setCopied,
        setResultUrl,
        setQrDataUrl,
        setResultExpiry,
        setResultProtected,
        setPlaceholder,
        setBulkResults,
        setShowQR,
        setShowShare,
        setLongUrl,
        setAlias,
        setExpiry,
        setPassword,
        setShowAdvanced,
        setBulkUrls,
        setMode,
        setHistoryLinks,
        fetchHistory,
        urlInputRef,
        aliasInputRef,
        bulkTextareaRef,
        loadingRef,
        setLoadingState,
        showToast,
        triggerShake,
        transitionTo,
        scheduleConfetti,
    });

    const shareUrl = encodeURIComponent(resultUrl);
    const shareText = encodeURIComponent('Check out this link!');
    const previewAlias = alias || placeholder;
    const activeAdvancedCount = Number(Boolean(expiry)) + Number(Boolean(password));
    const createdCount = historyLinks.length;
    const activeModeLabel = mode === 'single' ? 'Single link' : 'Bulk batch';
    const activeModeIcon = mode === 'single' ? <LinkIcon /> : <RowsIcon />;
    const panelTitle =
        view === 'result'
            ? 'Short link ready'
            : view === 'bulk-result'
              ? 'Batch results'
              : activeModeLabel;

    return (
        <div className={`app app--proto-${prototype}`}>
            <div className="prototype-bar" role="group" aria-label="Create screen prototype">
                <span>Prototype:</span>
                <button
                    type="button"
                    className="prototype-bar__option"
                    aria-pressed={prototype === 'a'}
                    onClick={() => setPrototype('a')}
                >
                    A · Brand refresh
                </button>
                <button
                    type="button"
                    className="prototype-bar__option"
                    aria-pressed={prototype === 'b'}
                    onClick={() => setPrototype('b')}
                >
                    B · Single column
                </button>
                <button
                    type="button"
                    className="prototype-bar__option"
                    aria-pressed={prototype === 'c'}
                    onClick={() => setPrototype('c')}
                >
                    C · Dark console
                </button>
            </div>
            <p className="expiry-notice">
                <ClockIcon />
                Every short URL expires and is removed after 28 days.
            </p>
            <header className="topbar">
                <div className="brand-lockup">
                    <div className="brand-mark" aria-hidden="true">
                        <SparkIcon />
                    </div>
                    <div>
                        <h1 className="logo">
                            {config.appName}
                            <span>.url</span>
                        </h1>
                        <p className="brand-subtitle">{config.tagline}</p>
                    </div>
                </div>

                <div className="topbar-actions">
                    <span
                        className="system-pill"
                        tabIndex={0}
                        aria-label="Google Sheets backend. Serverless storage runs on Google Sheets"
                        data-tooltip="Serverless storage runs on Google Sheets"
                        data-tooltip-position="bottom"
                    >
                        Google Sheets backend
                    </span>
                    <button
                        className="theme-toggle"
                        onClick={toggleTheme}
                        aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
                        data-tooltip={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
                        data-tooltip-position="left"
                        type="button"
                    >
                        {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
                    </button>
                </div>
            </header>

            <main className="workspace" aria-label="URL shortener workspace">
                <section className="workspace-main">
                    <section
                        className={`tool-panel${transitioning ? ' tool-panel--fading' : ''}${view === 'form' ? ' tool-panel--create' : ''}`}
                    >
                        <div className="panel-header">
                            <div>
                                <span className="panel-kicker">
                                    {activeModeIcon}
                                    {view === 'form' ? activeModeLabel : 'Output'}
                                </span>
                                <h2>{panelTitle}</h2>
                            </div>
                            <span
                                className={`status-chip${loading ? ' status-chip--busy' : ''}`}
                                tabIndex={0}
                                aria-label={
                                    loading
                                        ? 'Request is running'
                                        : 'Ready for your next short link'
                                }
                                data-tooltip={
                                    loading
                                        ? 'Request is running'
                                        : 'Ready for your next short link'
                                }
                            >
                                {loading ? 'Working' : 'Ready'}
                            </span>
                        </div>

                        {view === 'form' && (
                            <>
                                <div className="mode-tabs" aria-label="Shortener modes">
                                    <button
                                        className={`mode-tab${mode === 'single' ? ' mode-tab--active' : ''}`}
                                        onClick={() => selectMode('single')}
                                        type="button"
                                        aria-pressed={mode === 'single'}
                                        data-tooltip="Shorten a single URL"
                                    >
                                        <LinkIcon />
                                        Single
                                    </button>
                                    <button
                                        className={`mode-tab${mode === 'bulk' ? ' mode-tab--active' : ''}`}
                                        onClick={() => selectMode('bulk')}
                                        type="button"
                                        aria-pressed={mode === 'bulk'}
                                        data-tooltip="Shorten multiple URLs"
                                    >
                                        <RowsIcon />
                                        Bulk
                                    </button>
                                </div>

                                {mode === 'single' ? (
                                    <SingleLinkForm
                                        longUrl={longUrl}
                                        onLongUrlChange={(value) => {
                                            setLongUrl(value);
                                            setError('');
                                        }}
                                        alias={alias}
                                        onAliasChange={(value) => {
                                            setAlias(value);
                                            setError('');
                                        }}
                                        placeholder={placeholder}
                                        aliasLength={aliasLength}
                                        onAliasLengthChange={setAliasLength}
                                        onGenerateAlias={() => {
                                            setAlias(generateAlias(aliasLength));
                                            setError('');
                                        }}
                                        showAdvanced={showAdvanced}
                                        onToggleAdvanced={() => setShowAdvanced((value) => !value)}
                                        expiry={expiry}
                                        onExpiryChange={setExpiry}
                                        password={password}
                                        onPasswordChange={setPassword}
                                        honeypot={honeypot}
                                        onHoneypotChange={setHoneypot}
                                        error={error}
                                        shakeField={shakeField}
                                        loading={loading}
                                        onSubmit={handleSubmit}
                                        onPaste={handlePaste}
                                        onUrlBlur={() => {
                                            if (!longUrl.trim()) return;
                                            const validation = validateTargetUrl(longUrl);
                                            if (!validation.ok) {
                                                setError(
                                                    validation.message || 'Enter a valid URL.',
                                                );
                                            }
                                        }}
                                        urlInputRef={urlInputRef}
                                        aliasInputRef={aliasInputRef}
                                    />
                                ) : (
                                    <BulkLinkForm
                                        bulkUrls={bulkUrls}
                                        onBulkUrlsChange={(value) => {
                                            setBulkUrls(value);
                                            setError('');
                                        }}
                                        honeypot={honeypot}
                                        onHoneypotChange={setHoneypot}
                                        error={error}
                                        shakeField={shakeField}
                                        loading={loading}
                                        onSubmit={handleBulkSubmit}
                                        bulkTextareaRef={bulkTextareaRef}
                                    />
                                )}
                            </>
                        )}

                        {view === 'result' && (
                            <ResultView
                                resultUrl={resultUrl}
                                resultExpiry={resultExpiry}
                                resultProtected={resultProtected}
                                copied={copied}
                                showQR={showQR}
                                qrDataUrl={qrDataUrl}
                                showShare={showShare}
                                shareUrl={shareUrl}
                                shareText={shareText}
                                onCopy={() => handleCopy()}
                                onToggleQR={handleToggleQR}
                                onToggleShare={() => setShowShare((value) => !value)}
                                onReset={handleReset}
                            />
                        )}

                        {view === 'bulk-result' && (
                            <BulkResultView
                                bulkResults={bulkResults}
                                onCopy={handleCopy}
                                onCopyAllBulk={handleCopyAllBulk}
                                onReset={handleReset}
                            />
                        )}
                    </section>
                </section>

                <aside className="workspace-side" aria-label="Profile and links">
                    <RightPanel
                        rightPanelMenu={rightPanelMenu}
                        setRightPanelMenu={setRightPanelMenu}
                        showLinksMenu={showLinksMenu}
                        historyUnlocked={historyUnlocked}
                        previewAlias={previewAlias}
                        activeModeLabel={activeModeLabel}
                        aliasLength={aliasLength}
                        activeAdvancedCount={activeAdvancedCount}
                        createdCount={createdCount}
                        longUrl={longUrl}
                        expiry={expiry}
                        password={password}
                        historyLoading={historyLoading}
                        historyError={historyError}
                        historyLinks={historyLinks}
                        fetchHistory={fetchHistory}
                        handleCopy={handleCopy}
                        onDeleteLink={handleDeleteLink}
                        onExtendLink={handleExtendLink}
                        onShortenFirstLink={() => {
                            setRightPanelMenu('profile');
                            urlInputRef.current?.focus();
                        }}
                    />
                </aside>
            </main>

            <footer className="footer">
                <p>
                    Powered by{' '}
                    <a
                        href="https://developers.google.com/apps-script"
                        target="_blank"
                        rel="noopener noreferrer"
                        data-tooltip="Open Google Apps Script docs"
                    >
                        Google Apps Script
                    </a>
                </p>
                <p className="footer-links">
                    <a
                        href="https://github.com/natsumeaoii/surl"
                        target="_blank"
                        rel="noopener noreferrer"
                        data-tooltip="Open GitHub repository"
                    >
                        GitHub
                    </a>
                    <span className="footer-sep">|</span>
                    <a
                        href="https://github.com/natsumeaoii/surl/issues"
                        target="_blank"
                        rel="noopener noreferrer"
                        data-tooltip="Report an issue"
                        data-tooltip-position="left"
                    >
                        Report a Bug
                    </a>
                </p>
            </footer>

            <div className={`toast${toast ? ' visible' : ''}`} role="status" aria-live="polite">
                <span>{toast}</span>
                {toast && (
                    <button
                        className="toast-close"
                        type="button"
                        aria-label="Dismiss notification"
                        onClick={() => {
                            clearTimeout(toastTimer.current);
                            setToast('');
                        }}
                    >
                        ×
                    </button>
                )}
            </div>

            <Suspense fallback={null}>
                <CookieConsent />
            </Suspense>
        </div>
    );
}
