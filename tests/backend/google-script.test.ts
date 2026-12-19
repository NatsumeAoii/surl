import { createHash } from 'node:crypto';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { readProjectFile } from '../support/projectFiles';

interface CombinedScriptContext {
    DATABASE_HEADERS: string[];
    DB_COL: Record<string, number>;
    MAX_REQUEST_BODY_LENGTH: number;
    RATE_LIMIT_GLOBAL_MAX: number;
    RATE_LIMIT_MAX: number;
    buildReusableRowMap_(
        data: unknown[][],
        requestedUrls?: Record<string, boolean>,
    ): Record<string, { alias: string; row: unknown[]; rowNumber: number }>;
    findReusableRowForUrl_(
        data: unknown[][],
        targetUrl: string,
    ): { alias: string; row: unknown[]; rowNumber: number } | null;
    checkActionRateLimit_(
        scope: string,
        identity: string,
    ): { allowed: boolean; retryAfter?: number };
    collectAnalytics_(event: { parameter: Record<string, string> }): {
        uid: string;
        device: string;
        browser: string;
        os: string;
        lang: string;
        ref: string;
        scr: string;
    };
    collectNetworkContext_(event: { parameter: Record<string, string> }): {
        ip: string;
        ipHash: string;
        country: string;
        region: string;
        city: string;
        timezone: string;
    };
    normalizeEvent_(event: { postData?: { contents?: string } }): {
        parameter: Record<string, string>;
        error?: { code: string; error: string };
    };
    sanitizeReportReason_(raw: string): string;
    sanitizeSheetCell_(raw: string): string;
    validateUrl_(url: string): { code: string; message: string } | null;
    extractDomain_(url: string): string;
    handlePreview_(event: { parameter: Record<string, string> }): unknown;
    handleRead_(event: { parameter: Record<string, string> }): unknown;
    handleWrite_(event: { parameter: Record<string, string> }): unknown;
    handleReport_(event: { parameter: Record<string, string> }): unknown;
    handleHistory_(event: { parameter: Record<string, string> }): unknown;
    handleDelete_(event: { parameter: Record<string, string> }): unknown;
    handleExtend_(event: { parameter: Record<string, string> }): unknown;
    createPasswordHash_(password: string): string;
    BLOCKED_DOMAINS: string[];
    respond_(payload: unknown): unknown;
    getSheet_(name: string): unknown;
    getSpreadsheet_(): unknown;
    PASSWORD_RATE_LIMIT_MAX: number;
    PASSWORD_RATE_LIMIT_GLOBAL_MAX: number;
    generateAlias_(): string;
    verifyPassword_(password: string, storedHash: string): boolean;
}

function loadScript<TContext extends object>(
    path: string,
    globals: Record<string, unknown> = {},
): TContext {
    const source = readProjectFile(path);
    const context = vm.createContext(globals);
    vm.runInContext(source, context, { filename: path });
    return context as TContext;
}

function createAppsScriptGlobals(): Record<string, unknown> {
    const cache = new Map<string, { value: string; expiresAtMs: number }>();
    const state = { lockShouldFail: false, nowMs: 1_000_000 };

    return {
        CacheService: {
            getScriptCache: () => ({
                get: (key: string) => {
                    const entry = cache.get(key);
                    if (!entry) return null;
                    if (entry.expiresAtMs <= state.nowMs) {
                        cache.delete(key);
                        return null;
                    }
                    return entry.value;
                },
                put: (key: string, value: string, ttlSeconds?: number) => {
                    cache.set(key, {
                        value,
                        expiresAtMs: state.nowMs + (ttlSeconds ?? 60) * 1000,
                    });
                },
            }),
        },
        Utilities: {
            Charset: { UTF_8: 'UTF_8' },
            DigestAlgorithm: { SHA_256: 'SHA_256' },
            computeDigest: (_algorithm: string, value: string) =>
                Array.from(createHash('sha256').update(String(value)).digest()).map((byte) =>
                    byte > 127 ? byte - 256 : byte,
                ),
            getUuid: () => '00000000-0000-4000-8000-000000000000',
        },
        LockService: {
            getScriptLock: () => ({
                tryLock: () => !state.lockShouldFail,
                releaseLock: () => undefined,
            }),
        },
        __setLockShouldFail: (value: boolean) => {
            state.lockShouldFail = value;
        },
        __advanceClock: (ms: number) => {
            state.nowMs += ms;
        },
    };
}

describe('Google Apps Script URL validation', () => {
    it('defines database row access through named schema columns', () => {
        const source = readProjectFile('apps-script/combined.gs');
        const script = loadScript<CombinedScriptContext>('apps-script/combined.gs');

        expect(script.DB_COL.ALIAS).toBe(script.DATABASE_HEADERS.indexOf('Alias'));
        expect(script.DB_COL.LONG_LINK).toBe(script.DATABASE_HEADERS.indexOf('Long link'));
        expect(script.DB_COL.EXP).toBe(script.DATABASE_HEADERS.indexOf('exp'));
        expect(script.DB_COL.PASSWORD_HASH).toBe(script.DATABASE_HEADERS.indexOf('password hash'));
        expect(script.DB_COL.CREATOR_IP).toBe(script.DATABASE_HEADERS.indexOf('creator IP'));
        expect(source).not.toMatch(/\brow\[(?:1|2|10|11|14|15|16|17|18|19)\]/);
        expect(source).not.toMatch(/\bdata\[i\]\[(?:1|2|3|10|11)\]/);
    });

    it('keeps the combined API validator aligned with browser URL parsing', () => {
        const script = loadScript<CombinedScriptContext>('apps-script/combined.gs');

        expect(script.validateUrl_('https://example.com/@profile')).toBeNull();
        expect(script.extractDomain_('https://example.com:443/path')).toBe('example.com');
        expect(script.extractDomain_('https://[2001:db8::1]:443/path')).toBe('2001:db8::1');
        expect(script.validateUrl_('https://example.com:bad/path')).toMatchObject({
            code: 'URL_INVALID',
        });
        expect(script.validateUrl_('https://[2001:db8::1/path')).toMatchObject({
            code: 'URL_INVALID',
        });
        expect(script.validateUrl_('https://example.com:70000/path')).toMatchObject({
            code: 'URL_INVALID',
        });

        script.BLOCKED_DOMAINS = ['evil.example'];
        expect(script.validateUrl_('https://sub.evil.example/phish')).toMatchObject({
            code: 'URL_BLOCKED_DOMAIN',
        });
        expect(script.validateUrl_('https://example.com/path')).toBeNull();
    });

    it('neutralizes spreadsheet formula injection in untrusted stored text fields', () => {
        const script = loadScript<CombinedScriptContext>('apps-script/combined.gs');

        expect(script.sanitizeSheetCell_('=IMPORTXML("https://evil.example")')).toBe(
            '\'=IMPORTXML("https://evil.example")',
        );
        expect(script.sanitizeSheetCell_('+cmd')).toBe("'+cmd");
        expect(script.sanitizeSheetCell_('-cmd')).toBe("'-cmd");
        expect(script.sanitizeSheetCell_('@cmd')).toBe("'@cmd");
        expect(script.sanitizeSheetCell_('normal text')).toBe('normal text');
        expect(script.sanitizeReportReason_('=HYPERLINK("https://evil.example","x")')).toMatch(
            /^'=/,
        );

        const analytics = script.collectAnalytics_({
            parameter: {
                uid: '=uid',
                device: '+device',
                browser: '-browser',
                os: '@os',
                lang: 'en-US',
                ref: 'example.com',
                scr: '1920x1080',
            },
        });

        expect(analytics).toMatchObject({
            uid: '',
            device: "'+device",
            browser: "'-browser",
            os: "'@os",
            lang: 'en-US',
            ref: 'example.com',
            scr: '1920x1080',
        });

        const network = script.collectNetworkContext_({
            parameter: {
                ip: '=203.0.113.4',
                country: '+Indonesia',
                region: '-Jakarta',
                city: '@Central',
                tz: 'Asia/Jakarta',
            },
        });

        expect(network).toEqual({
            ip: '',
            ipHash: '',
            country: "'+Indonesia",
            region: "'-Jakarta",
            city: "'@Central",
            timezone: 'Asia/Jakarta',
        });
    });

    it('avoids prototype-polluting request parameter names while normalizing events', () => {
        const script = loadScript<CombinedScriptContext>('apps-script/combined.gs');

        const event = script.normalizeEvent_({
            postData: {
                contents: JSON.stringify({
                    action: 'write',
                    name: 'safe',
                    __proto__: { polluted: true },
                    constructor: 'blocked',
                    prototype: 'blocked',
                }),
            },
        });

        expect(event.parameter).toEqual({
            action: 'write',
            name: 'safe',
        });
        expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
    });

    it('uses non-Math.random alias generation and constant-time password hash comparison', () => {
        const source = readProjectFile('apps-script/combined.gs');
        const script = loadScript<CombinedScriptContext>(
            'apps-script/combined.gs',
            createAppsScriptGlobals(),
        );

        expect(source).not.toContain('Math.random');
        expect(source).toContain('constantTimeEquals_');
        expect(script.generateAlias_()).toMatch(/^[abcdefghjkmnpqrstuvwxyz23456789]{6}$/);
    });

    it('collects network metadata from the serialized client fallback payload', () => {
        const script = loadScript<CombinedScriptContext>(
            'apps-script/combined.gs',
            createAppsScriptGlobals(),
        );

        expect(
            script.collectNetworkContext_({
                parameter: {
                    network: JSON.stringify({
                        ip: '203.0.113.4',
                        country: 'Indonesia',
                        city: 'Central Jakarta',
                        tz: 'Asia/Jakarta',
                    }),
                },
            }),
        ).toEqual({
            ip: '203.0.113.4',
            ipHash: createHash('sha256').update('203.0.113.4').digest('hex'),
            country: 'Indonesia',
            region: 'Central Jakarta',
            city: 'Central Jakarta',
            timezone: 'Asia/Jakarta',
        });
    });

    it('increments access counters only when a link read succeeds', () => {
        const script = loadScript<CombinedScriptContext>('apps-script/combined.gs');
        const rows = [
            [
                '2999-01-01T00:00:00.000Z',
                'open',
                'https://example.com/open',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                2,
                '',
            ],
            [
                '2999-01-01T00:00:00.000Z',
                'locked',
                'https://example.com/locked',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                'hash',
                7,
                '',
            ],
        ];
        const writes: Array<{ row: number; column: number; values: unknown[][] }> = [];

        script.respond_ = (payload: unknown) => payload;
        script.getSheet_ = () => ({
            getLastRow: () => rows.length,
            getDataRange: () => ({ getValues: () => rows }),
            getRange: (row: number, column: number, _rowCount: number, _columnCount: number) => ({
                getValues: () =>
                    rows
                        .slice(row - 1, row - 1 + _rowCount)
                        .map((sourceRow) => sourceRow.slice(column - 1, column - 1 + _columnCount)),
                setValues: (values: unknown[][]) => {
                    writes.push({ row, column, values });
                },
            }),
        });

        expect(script.handleRead_({ parameter: { name: 'open' } })).toMatchObject({
            ok: true,
            url: 'https://example.com/open',
        });
        expect(writes).toHaveLength(1);
        expect(writes[0]).toMatchObject({
            row: 1,
            column: 13,
            values: [[3, expect.any(String)]],
        });

        expect(script.handleRead_({ parameter: { name: 'locked' } })).toMatchObject({
            ok: false,
            code: 'PASSWORD_REQUIRED',
        });
        expect(writes).toHaveLength(1);
    });

    it('avoids full-sheet reads on the single-alias redirect path', () => {
        const script = loadScript<CombinedScriptContext>('apps-script/combined.gs');
        const rows = [
            [
                'Timestamp',
                'Alias',
                'Long link',
                'uid',
                'device',
                'browser',
                'OS',
                'lang',
                'referer',
                'screen',
                'exp',
                'password hash',
                'access count',
                'last accessed',
                'creator IP',
                'creator IP hash',
                'country',
                'region',
                'city',
                'timezone',
            ],
            ...Array.from({ length: 250 }, (_, index) => [
                '2999-01-01T00:00:00.000Z',
                index === 249 ? 'target' : `alias${index}`,
                `https://example.com/${index}`,
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                0,
                '',
                '',
                '',
                '',
                '',
                '',
                '',
            ]),
        ];
        let fullDataRangeReads = 0;
        let cellsRead = 0;

        script.respond_ = (payload: unknown) => payload;
        script.getSheet_ = () => ({
            getLastRow: () => rows.length,
            getDataRange: () => ({
                getValues: () => {
                    fullDataRangeReads += 1;
                    cellsRead += rows.length * rows[0].length;
                    return rows;
                },
            }),
            getRange: (row: number, column: number, rowCount: number, columnCount: number) => ({
                getValues: () => {
                    cellsRead += rowCount * columnCount;
                    return rows
                        .slice(row - 1, row - 1 + rowCount)
                        .map((sourceRow) => sourceRow.slice(column - 1, column - 1 + columnCount));
                },
                setValues: () => undefined,
            }),
        });

        expect(script.handleRead_({ parameter: { name: 'target' } })).toMatchObject({
            ok: true,
            url: 'https://example.com/249',
        });
        expect(fullDataRangeReads).toBe(0);
        expect(cellsRead).toBe(rows.length + 20);
    });

    it('rate-limits password verification attempts for protected short links', () => {
        const script = loadScript<CombinedScriptContext>(
            'apps-script/combined.gs',
            createAppsScriptGlobals(),
        );
        script.PASSWORD_RATE_LIMIT_MAX = 1;
        script.PASSWORD_RATE_LIMIT_GLOBAL_MAX = 20;
        const passwordHash = createHash('sha256').update('correct-password').digest('hex');
        const rows = [
            [
                '2999-01-01T00:00:00.000Z',
                'locked',
                'https://example.com/locked',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                passwordHash,
                0,
                '',
            ],
        ];

        script.respond_ = (payload: unknown) => payload;
        script.getSheet_ = () => ({
            getLastRow: () => rows.length,
            getDataRange: () => ({ getValues: () => rows }),
            getRange: (row: number, column: number, rowCount: number, columnCount: number) => ({
                getValues: () =>
                    rows
                        .slice(row - 1, row - 1 + rowCount)
                        .map((sourceRow) => sourceRow.slice(column - 1, column - 1 + columnCount)),
                setValues: () => undefined,
            }),
        });

        expect(
            script.handleRead_({
                parameter: {
                    name: 'locked',
                    password: 'wrong-password',
                    device: 'desktop',
                    browser: 'Chrome',
                    os: 'Windows',
                    lang: 'en-US',
                    scr: '1920x1080',
                },
            }),
        ).toMatchObject({
            ok: false,
            code: 'WRONG_PASSWORD',
        });

        expect(
            script.handleRead_({
                parameter: {
                    name: 'locked',
                    password: 'another-wrong-password',
                    device: 'desktop',
                    browser: 'Chrome',
                    os: 'Windows',
                    lang: 'en-US',
                    scr: '1920x1080',
                },
            }),
        ).toMatchObject({
            ok: false,
            code: 'RATE_LIMITED',
        });
    });

    it('stores reports with separate reason, description, destination, and network context columns', () => {
        const script = loadScript<CombinedScriptContext>(
            'apps-script/combined.gs',
            createAppsScriptGlobals(),
        );
        const appendedRows: unknown[][] = [];
        const insertedSheets: string[] = [];

        script.respond_ = (payload: unknown) => payload;
        const databaseRows = [
            script.DATABASE_HEADERS,
            [
                '2999-01-01T00:00:00.000Z',
                'abc123',
                'https://example.com/login',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
            ],
        ];
        const databaseSheet = {
            getLastRow: () => databaseRows.length,
            getRange: (row: number, column: number, rowCount: number, columnCount: number) => ({
                getValues: () =>
                    databaseRows
                        .slice(row - 1, row - 1 + rowCount)
                        .map((sourceRow) => sourceRow.slice(column - 1, column - 1 + columnCount)),
            }),
        };
        script.getSpreadsheet_ = () => ({
            getSheetByName: (name: string) => (name === 'database' ? databaseSheet : null),
            insertSheet: (name: string) => {
                insertedSheets.push(name);
                return {
                    appendRow: (row: unknown[]) => appendedRows.push(row),
                };
            },
        });

        expect(
            script.handleReport_({
                parameter: {
                    name: 'abc123',
                    reason: 'Malicious or phishing',
                    description: '=clicked prompt',
                    destination: 'https://example.com/login',
                    ip: '203.0.113.4',
                    country: 'Indonesia',
                    city: 'Central Jakarta',
                    tz: 'Asia/Jakarta',
                },
            }),
        ).toMatchObject({ ok: true });

        expect(
            script.handleReport_({
                parameter: {
                    name: 'missing1',
                    reason: 'Malicious or phishing',
                    description: 'no such alias',
                    destination: 'https://example.com/login',
                },
            }),
        ).toMatchObject({ ok: false, code: 'NOT_FOUND' });
        expect(appendedRows).toHaveLength(2);

        expect(insertedSheets).toEqual(['reports']);
        expect(appendedRows[0]).toEqual([
            'Timestamp',
            'Alias',
            'Reason',
            'Description',
            'Destination',
            'ReporterIp',
            'ReporterIpHash',
            'Country',
            'Region',
            'City',
            'Timezone',
            'Reporter',
        ]);
        expect(appendedRows[1]).toEqual([
            expect.any(String),
            'abc123',
            'Malicious or phishing',
            "'=clicked prompt",
            'https://example.com/login',
            '203.0.113.4',
            createHash('sha256').update('203.0.113.4').digest('hex'),
            'Indonesia',
            'Central Jakarta',
            'Central Jakarta',
            'Asia/Jakarta',
            '',
        ]);
    });

    it('upgrades database headers and writes network metadata across the full database row', () => {
        const script = loadScript<CombinedScriptContext>(
            'apps-script/combined.gs',
            createAppsScriptGlobals(),
        );
        const headerWrites: unknown[][][] = [];
        const dataWrites: Array<{
            row: number;
            column: number;
            rowCount: number;
            columnCount: number;
            rows: unknown[][];
        }> = [];

        script.respond_ = (payload: unknown) => payload;
        script.getSheet_ = () => ({
            getLastRow: () => 1,
            getDataRange: () => ({
                getValues: () => [
                    [
                        'Timestamp',
                        'Alias',
                        'Long link',
                        'uid',
                        'device',
                        'browser',
                        'OS',
                        'lang',
                        'referer',
                        'screen',
                        'exp',
                        'password hash',
                    ],
                ],
            }),
            getRange: (row: number, column: number, rowCount: number, columnCount: number) => ({
                getValues: () => [
                    [
                        'Timestamp',
                        'Alias',
                        'Long link',
                        'uid',
                        'device',
                        'browser',
                        'OS',
                        'lang',
                        'referer',
                        'screen',
                        'exp',
                        'password hash',
                    ],
                ],
                setValues: (rows: unknown[][]) => {
                    if (row === 1) {
                        headerWrites.push(rows);
                    } else {
                        dataWrites.push({ row, column, rowCount, columnCount, rows });
                    }
                },
            }),
        });

        expect(
            script.handleWrite_({
                parameter: {
                    name: 'netmeta',
                    url: 'https://example.com/path',
                    ip: '203.0.113.4',
                    country: 'Indonesia',
                    city: 'Central Jakarta',
                    tz: 'Asia/Jakarta',
                },
            }),
        ).toMatchObject({
            ok: true,
            shortUrl: 'https://natsumeaoii.github.io/surl/netmeta',
            metadataStored: true,
        });

        expect(headerWrites[0][0]).toEqual([
            'Timestamp',
            'Alias',
            'Long link',
            'uid',
            'device',
            'browser',
            'OS',
            'lang',
            'referer',
            'screen',
            'exp',
            'password hash',
            'access count',
            'last accessed',
            'creator IP',
            'creator IP hash',
            'country',
            'region',
            'city',
            'timezone',
        ]);
        expect(dataWrites[0]).toMatchObject({
            row: 2,
            column: 1,
            rowCount: 1,
            columnCount: 20,
        });
        expect(dataWrites[0].rows[0].slice(12)).toEqual([
            0,
            '',
            '203.0.113.4',
            createHash('sha256').update('203.0.113.4').digest('hex'),
            'Indonesia',
            'Central Jakarta',
            'Central Jakarta',
            'Asia/Jakarta',
        ]);
    });

    it('updates missing network metadata when a write reuses an existing URL row', () => {
        const script = loadScript<CombinedScriptContext>(
            'apps-script/combined.gs',
            createAppsScriptGlobals(),
        );
        const dataRows = [
            [
                'Timestamp',
                'Alias',
                'Long link',
                'uid',
                'device',
                'browser',
                'OS',
                'lang',
                'referer',
                'screen',
                'exp',
                'password hash',
                'access count',
                'last accessed',
                'creator IP',
                'creator IP hash',
                'country',
                'region',
                'city',
                'timezone',
            ],
            [
                '2999-05-18T10:00:00.000Z',
                'existing',
                'https://example.com/path',
                '',
                'desktop',
                'Chrome 148.0',
                'Windows 10+',
                'en-US',
                '',
                '1920x1080',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
            ],
        ];
        const metadataWrites: Array<{ row: number; column: number; rows: unknown[][] }> = [];

        script.respond_ = (payload: unknown) => payload;
        script.getSheet_ = () => ({
            getLastRow: () => dataRows.length,
            getDataRange: () => ({ getValues: () => dataRows }),
            getRange: (row: number, column: number, rowCount = 1, columnCount = 1) => ({
                getValues: () =>
                    dataRows
                        .slice(row - 1, row - 1 + rowCount)
                        .map((sourceRow) => sourceRow.slice(column - 1, column - 1 + columnCount)),
                setValues: (rows: unknown[][]) => {
                    if (row !== 1) metadataWrites.push({ row, column, rows });
                },
            }),
        });

        expect(
            script.handleWrite_({
                parameter: {
                    name: 'newalias',
                    allowReuse: '1',
                    url: 'https://example.com/path',
                    ip: '203.0.113.4',
                    country: 'Indonesia',
                    city: 'Central Jakarta',
                    tz: 'Asia/Jakarta',
                },
            }),
        ).toMatchObject({
            ok: true,
            shortUrl: 'https://natsumeaoii.github.io/surl/existing',
            reused: true,
            metadataStored: true,
        });

        expect(metadataWrites).toEqual([
            {
                row: 2,
                column: 15,
                rows: [
                    [
                        '203.0.113.4',
                        createHash('sha256').update('203.0.113.4').digest('hex'),
                        'Indonesia',
                        'Central Jakarta',
                        'Central Jakarta',
                        'Asia/Jakarta',
                    ],
                ],
            },
        ]);
    });

    it('updates an existing reports sheet header before appending expanded report rows', () => {
        const script = loadScript<CombinedScriptContext>(
            'apps-script/combined.gs',
            createAppsScriptGlobals(),
        );
        const headerWrites: unknown[][][] = [];
        const appendedRows: unknown[][] = [];

        script.respond_ = (payload: unknown) => payload;
        const databaseRows = [
            script.DATABASE_HEADERS,
            [
                '2999-01-01T00:00:00.000Z',
                'abc123',
                'https://example.com/spam',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
            ],
        ];
        script.getSpreadsheet_ = () => ({
            getSheetByName: (name: string) =>
                name === 'database'
                    ? {
                          getLastRow: () => databaseRows.length,
                          getRange: (
                              row: number,
                              column: number,
                              rowCount: number,
                              columnCount: number,
                          ) => ({
                              getValues: () =>
                                  databaseRows
                                      .slice(row - 1, row - 1 + rowCount)
                                      .map((sourceRow) =>
                                          sourceRow.slice(column - 1, column - 1 + columnCount),
                                      ),
                          }),
                      }
                    : {
                          getLastRow: () => 1,
                          getRange: () => ({
                              getValues: () => [['Timestamp', 'Alias', 'Reason']],
                              setValues: (rows: unknown[][]) => headerWrites.push(rows),
                          }),
                          appendRow: (row: unknown[]) => appendedRows.push(row),
                      },
        });

        expect(
            script.handleReport_({
                parameter: {
                    name: 'abc123',
                    reason: 'Spam or abuse',
                    description: 'spam landing page',
                    destination: 'https://example.com/spam',
                },
            }),
        ).toMatchObject({ ok: true });

        expect(headerWrites).toEqual([
            [
                [
                    'Timestamp',
                    'Alias',
                    'Reason',
                    'Description',
                    'Destination',
                    'ReporterIp',
                    'ReporterIpHash',
                    'Country',
                    'Region',
                    'City',
                    'Timezone',
                    'Reporter',
                ],
            ],
        ]);
        expect(appendedRows[0]).toEqual([
            expect.any(String),
            'abc123',
            'Spam or abuse',
            'spam landing page',
            'https://example.com/spam',
            '',
            '',
            '',
            '',
            '',
            '',
            '',
        ]);
    });

    it('enforces a global action rate limit that spoofed client identities cannot bypass', () => {
        const script = loadScript<CombinedScriptContext>(
            'apps-script/combined.gs',
            createAppsScriptGlobals(),
        );
        script.RATE_LIMIT_GLOBAL_MAX = 2;
        script.RATE_LIMIT_MAX = 10;

        expect(script.checkActionRateLimit_('write', 'uid:one')).toMatchObject({ allowed: true });
        expect(script.checkActionRateLimit_('write', 'uid:two')).toMatchObject({ allowed: true });
        expect(script.checkActionRateLimit_('write', 'uid:three')).toMatchObject({
            allowed: false,
        });
    });

    it('rejects oversized POST bodies before parsing JSON payloads', () => {
        const script = loadScript<CombinedScriptContext>('apps-script/combined.gs');
        script.MAX_REQUEST_BODY_LENGTH = 32;

        const event = script.normalizeEvent_({
            postData: { contents: JSON.stringify({ action: 'bulk', urls: 'x'.repeat(80) }) },
        });

        expect(event.error).toMatchObject({
            code: 'PAYLOAD_TOO_LARGE',
        });
    });

    it('builds a reusable URL lookup map in one sheet pass for bulk duplicate checks', () => {
        const script = loadScript<CombinedScriptContext>('apps-script/combined.gs');
        const data = [
            [
                '2999-01-01T00:00:00.000Z',
                'alpha',
                'https://example.com/a',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
            ],
            [
                '2999-01-01T00:00:00.000Z',
                'unrequested',
                'https://example.com/unrequested',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
            ],
            [
                '2999-01-01T00:00:00.000Z',
                'beta',
                'https://example.com/b',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '2030-01-01T00:00:00.000Z',
                '',
            ],
            [
                '2999-01-01T00:00:00.000Z',
                'gamma',
                'https://example.com/c',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                'hash',
            ],
            [
                '2999-01-01T00:00:00.000Z',
                '',
                'https://example.com/no-alias',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
            ],
            [
                '2999-01-01T00:00:00.000Z',
                'bad',
                'javascript:alert(1)',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
            ],
        ];

        expect(
            script.buildReusableRowMap_(data, {
                'https://example.com/a': true,
                'https://example.com/b': true,
                'https://example.com/unrequested': false,
            }),
        ).toMatchObject({
            'https://example.com/a': { alias: 'alpha' },
        });
        expect(
            Object.keys(
                script.buildReusableRowMap_(data, {
                    'https://example.com/a': true,
                    'https://example.com/b': true,
                    'https://example.com/unrequested': false,
                }),
            ),
        ).toEqual(['https://example.com/a']);
    });

    it('reuses bulk duplicate rows without rescanning existing data per URL', () => {
        const script = loadScript<CombinedScriptContext>(
            'apps-script/combined.gs',
            createAppsScriptGlobals(),
        );
        const originalFindReusableRow = script.findReusableRowForUrl_;
        let repeatedScans = 0;
        const rows = [
            [
                'Timestamp',
                'Alias',
                'Long link',
                'uid',
                'device',
                'browser',
                'OS',
                'lang',
                'referer',
                'screen',
                'exp',
                'password hash',
            ],
            [
                '2999-01-01T00:00:00.000Z',
                'first',
                'https://example.com/first',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
            ],
            [
                '2999-01-01T00:00:00.000Z',
                'second',
                'https://example.com/second',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
            ],
        ];

        script.findReusableRowForUrl_ = (data: unknown[][], targetUrl: string) => {
            repeatedScans += 1;
            return originalFindReusableRow(data, targetUrl);
        };
        script.respond_ = (payload: unknown) => payload;
        script.getSheet_ = () => ({
            getLastRow: () => rows.length,
            getDataRange: () => ({ getValues: () => rows }),
            getRange: (row: number, column: number, rowCount = 1, columnCount = 1) => ({
                getValues: () =>
                    rows
                        .slice(row - 1, row - 1 + rowCount)
                        .map((sourceRow) => sourceRow.slice(column - 1, column - 1 + columnCount)),
                setValues: () => undefined,
            }),
        });

        expect(
            script.handleBulk_({
                parameter: {
                    urls: JSON.stringify([
                        'https://example.com/first',
                        'https://example.com/second',
                    ]),
                },
            }),
        ).toMatchObject({
            ok: true,
            results: [
                {
                    url: 'https://example.com/first',
                    ok: true,
                    shortUrl: 'https://natsumeaoii.github.io/surl/first',
                    reused: true,
                },
                {
                    url: 'https://example.com/second',
                    ok: true,
                    shortUrl: 'https://natsumeaoii.github.io/surl/second',
                    reused: true,
                },
            ],
        });
        expect(repeatedScans).toBe(0);
    });

    it('returns sandbox preview URLs only for unprotected and unexpired links', () => {
        const script = loadScript<CombinedScriptContext>('apps-script/combined.gs');
        const rows = [
            [
                '2999-01-01T00:00:00.000Z',
                'open',
                'https://example.com/open',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
            ],
            [
                '2999-01-01T00:00:00.000Z',
                'locked',
                'https://example.com/locked',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                'hash',
            ],
            [
                '2999-01-01T00:00:00.000Z',
                'expired',
                'https://example.com/expired',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '2000-01-01T00:00:00.000Z',
                '',
            ],
        ];

        script.respond_ = (payload: unknown) => payload;
        script.getSheet_ = () => ({
            getLastRow: () => rows.length,
            getDataRange: () => ({ getValues: () => rows }),
            getRange: (row: number, column: number, rowCount: number, columnCount: number) => ({
                getValues: () =>
                    rows
                        .slice(row - 1, row - 1 + rowCount)
                        .map((sourceRow) => sourceRow.slice(column - 1, column - 1 + columnCount)),
            }),
        });

        expect(script.handlePreview_({ parameter: { name: 'open' } })).toMatchObject({
            ok: true,
            domain: 'example.com',
            previewUrl: 'https://example.com/open',
            hasPassword: false,
            isExpired: false,
            expiry: '2999-01-29T00:00:00.000Z',
        });
        expect(script.handlePreview_({ parameter: { name: 'locked' } })).toMatchObject({
            ok: true,
            domain: 'example.com',
            hasPassword: true,
            previewUrl: null,
        });
        expect(script.handlePreview_({ parameter: { name: 'expired' } })).toMatchObject({
            ok: true,
            domain: 'example.com',
            isExpired: true,
            previewUrl: null,
        });
    });

    it('keeps legacy split Apps Script files from defining deployment entry points', () => {
        const getScript = readProjectFile('apps-script/get.gs');
        const postScript = readProjectFile('apps-script/post.gs');

        expect(getScript).not.toMatch(/\bfunction\s+do(?:Get|Post)\s*\(/);
        expect(postScript).not.toMatch(/\bfunction\s+do(?:Get|Post)\s*\(/);
        expect(getScript).toContain('Deploy apps-script/combined.gs instead.');
        expect(postScript).toContain('Deploy apps-script/combined.gs instead.');
    });

    it('hashes new passwords with the iterated v2 format and still verifies v1 and bare hashes', () => {
        const script = loadScript<CombinedScriptContext>(
            'apps-script/combined.gs',
            createAppsScriptGlobals(),
        );

        const hash = script.createPasswordHash_('correct horse battery');
        expect(hash).toMatch(/^v2:[0-9a-f]+:10000:[0-9a-f]{64}$/);
        expect(script.verifyPassword_('correct horse battery', hash)).toBe(true);
        expect(script.verifyPassword_('wrong password', hash)).toBe(false);

        const v1Digest = createHash('sha256').update('somesalt:secret').digest('hex');
        expect(script.verifyPassword_('secret', `v1:somesalt:${v1Digest}`)).toBe(true);
        expect(
            script.verifyPassword_('secret', createHash('sha256').update('secret').digest('hex')),
        ).toBe(true);
        expect(script.verifyPassword_('secret', `v2:somesalt:999999999:${v1Digest}`)).toBe(false);
    });

    it('keys IP hashes with the IP_HASH_SALT script property when configured', () => {
        const script = loadScript<CombinedScriptContext>('apps-script/combined.gs', {
            ...createAppsScriptGlobals(),
            PropertiesService: {
                getScriptProperties: () => ({
                    getProperty: (key: string) => (key === 'IP_HASH_SALT' ? 'test-salt' : null),
                }),
            },
        });

        expect(script.collectNetworkContext_({ parameter: { ip: '203.0.113.4' } })).toMatchObject({
            ipHash: createHash('sha256').update('test-salt:203.0.113.4').digest('hex'),
        });
    });

    it('expires rate-limit windows and fails closed while the script lock is contended', () => {
        const globals = createAppsScriptGlobals();
        const script = loadScript<CombinedScriptContext>('apps-script/combined.gs', globals);
        script.RATE_LIMIT_MAX = 2;
        script.RATE_LIMIT_GLOBAL_MAX = 100;

        expect(script.checkActionRateLimit_('write', 'uid:one')).toMatchObject({ allowed: true });
        expect(script.checkActionRateLimit_('write', 'uid:one')).toMatchObject({ allowed: true });
        expect(script.checkActionRateLimit_('write', 'uid:one')).toMatchObject({ allowed: false });

        (globals['__advanceClock'] as (ms: number) => void)(61_000);
        expect(script.checkActionRateLimit_('write', 'uid:one')).toMatchObject({ allowed: true });

        script.respond_ = (payload: unknown) => payload;
        (globals['__setLockShouldFail'] as (value: boolean) => void)(true);
        expect(
            script.handleWrite_({
                parameter: { name: 'lockfail', url: 'https://example.com/x' },
            }),
        ).toMatchObject({ ok: false, code: 'RATE_LIMITED' });
        (globals['__setLockShouldFail'] as (value: boolean) => void)(false);
    });

    it('honors an explicit custom alias instead of silently reusing an existing URL row', () => {
        const script = loadScript<CombinedScriptContext>(
            'apps-script/combined.gs',
            createAppsScriptGlobals(),
        );
        const dataRows = [
            script.DATABASE_HEADERS,
            [
                '2999-01-01T00:00:00.000Z',
                'existing',
                'https://example.com/path',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
            ],
        ];
        const writes: Array<{ row: number; column: number; rows: unknown[][] }> = [];

        script.respond_ = (payload: unknown) => payload;
        script.getSheet_ = () => ({
            getLastRow: () => dataRows.length,
            getRange: (row: number, column: number, rowCount = 1, columnCount = 1) => ({
                getValues: () =>
                    dataRows
                        .slice(row - 1, row - 1 + rowCount)
                        .map((sourceRow) => sourceRow.slice(column - 1, column - 1 + columnCount)),
                setValues: (rows: unknown[][]) => {
                    if (row !== 1) writes.push({ row, column, rows });
                },
            }),
        });

        expect(
            script.handleWrite_({
                parameter: { name: 'newalias', url: 'https://example.com/path' },
            }),
        ).toMatchObject({ ok: true, shortUrl: 'https://natsumeaoii.github.io/surl/newalias' });
        expect(writes).toHaveLength(1);
        expect(writes[0].row).toBe(3);
        expect(writes[0].rows[0][1]).toBe('newalias');
    });

    it('uses TextFinder lookups for alias checks and reuse when the sheet supports it', () => {
        const script = loadScript<CombinedScriptContext>(
            'apps-script/combined.gs',
            createAppsScriptGlobals(),
        );
        const dataRows = [
            script.DATABASE_HEADERS,
            [
                '2999-01-01T00:00:00.000Z',
                'taken',
                'https://example.com/old',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
                '',
            ],
        ];

        script.respond_ = (payload: unknown) => payload;
        script.getSheet_ = () => ({
            getLastRow: () => dataRows.length,
            getRange: (row: number, column: number, rowCount = 1, columnCount = 1) => ({
                getValues: () =>
                    dataRows
                        .slice(row - 1, row - 1 + rowCount)
                        .map((sourceRow) => sourceRow.slice(column - 1, column - 1 + columnCount)),
                setValues: () => undefined,
            }),
            createTextFinder: (query: string) => {
                const finder: Record<string, unknown> = {
                    setMatchCase: () => finder,
                    setMatchEntireCell: () => finder,
                    setUseRegex: () => finder,
                    findAll: () =>
                        dataRows.flatMap((sourceRow, rowIndex) =>
                            sourceRow.flatMap((cell, columnIndex) =>
                                String(cell) === query
                                    ? [
                                          {
                                              getRow: () => rowIndex + 1,
                                              getColumn: () => columnIndex + 1,
                                          },
                                      ]
                                    : [],
                            ),
                        ),
                };
                return finder;
            },
        });

        expect(
            script.handleWrite_({
                parameter: { name: 'taken', url: 'https://example.com/new' },
            }),
        ).toMatchObject({ ok: false, code: 'ALIAS_TAKEN' });
        expect(
            script.handleWrite_({ parameter: { url: 'https://example.com/old' } }),
        ).toMatchObject({
            ok: true,
            reused: true,
            shortUrl: 'https://natsumeaoii.github.io/surl/taken',
        });
    });

    it('deletes only links owned by the requesting uid', () => {
        const script = loadScript<CombinedScriptContext>(
            'apps-script/combined.gs',
            createAppsScriptGlobals(),
        );
        const uid = 'a'.repeat(32);
        const otherUid = 'b'.repeat(32);
        const makeRow = (alias: string, rowUid: string) => {
            const row: unknown[] = Array(20).fill('');
            row[0] = '2999-01-01T00:00:00.000Z';
            row[1] = alias;
            row[2] = `https://example.com/${alias}`;
            row[3] = rowUid;
            return row;
        };
        const dataRows = [
            script.DATABASE_HEADERS,
            makeRow('mine', uid),
            makeRow('theirs', otherUid),
        ];
        const deletedRows: number[] = [];

        script.respond_ = (payload: unknown) => payload;
        script.getSheet_ = () => ({
            getLastRow: () => dataRows.length,
            getRange: (row: number, column: number, rowCount: number, columnCount: number) => ({
                getValues: () =>
                    dataRows
                        .slice(row - 1, row - 1 + rowCount)
                        .map((sourceRow) => sourceRow.slice(column - 1, column - 1 + columnCount)),
            }),
            deleteRow: (rowNumber: number) => {
                deletedRows.push(rowNumber);
            },
        });

        expect(script.handleDelete_({ parameter: { name: 'mine', uid } })).toMatchObject({
            ok: true,
            deleted: true,
        });
        expect(deletedRows).toEqual([2]);
        expect(script.handleDelete_({ parameter: { name: 'theirs', uid } })).toMatchObject({
            ok: false,
            code: 'FORBIDDEN',
        });
        expect(script.handleDelete_({ parameter: { name: 'mine', uid: 'nope' } })).toMatchObject({
            ok: false,
            code: 'INVALID_UID',
        });
        expect(deletedRows).toEqual([2]);
    });

    it('returns access counts and last-accessed timestamps in history', () => {
        const script = loadScript<CombinedScriptContext>(
            'apps-script/combined.gs',
            createAppsScriptGlobals(),
        );
        const uid = 'c'.repeat(32);
        const makeRow = (alias: string, count: number, lastAccessed: string) => {
            const row: unknown[] = Array(20).fill('');
            row[0] = '2999-01-01T00:00:00.000Z';
            row[1] = alias;
            row[2] = `https://example.com/${alias}`;
            row[3] = uid;
            row[12] = count;
            row[13] = lastAccessed;
            return row;
        };
        const dataRows = [
            script.DATABASE_HEADERS,
            makeRow('first', 3, '2026-02-01T00:00:00.000Z'),
            makeRow('second', 7, '2026-03-01T00:00:00.000Z'),
        ];

        script.respond_ = (payload: unknown) => payload;
        script.getSheet_ = () => ({
            getLastRow: () => dataRows.length,
            getRange: (row: number, column: number, rowCount: number, columnCount: number) => ({
                getValues: () =>
                    dataRows
                        .slice(row - 1, row - 1 + rowCount)
                        .map((sourceRow) => sourceRow.slice(column - 1, column - 1 + columnCount)),
            }),
        });

        expect(script.handleHistory_({ parameter: { uid } })).toMatchObject({
            ok: true,
            links: [
                {
                    alias: 'second',
                    accessCount: 7,
                    lastAccessed: '2026-03-01T00:00:00.000Z',
                    expiry: '2999-01-29T00:00:00.000Z',
                },
                {
                    alias: 'first',
                    accessCount: 3,
                    lastAccessed: '2026-02-01T00:00:00.000Z',
                    expiry: '2999-01-29T00:00:00.000Z',
                },
            ],
        });
    });

    it('rejects a creation expiry beyond 28 days', () => {
        const script = loadScript<CombinedScriptContext>(
            'apps-script/combined.gs',
            createAppsScriptGlobals(),
        );
        script.respond_ = (payload: unknown) => payload;

        expect(
            script.handleWrite_({
                parameter: {
                    name: 'farfuture',
                    url: 'https://example.com/x',
                    expiry: new Date(Date.now() + 29 * 24 * 60 * 60 * 1000).toISOString(),
                },
            }),
        ).toMatchObject({ ok: false, code: 'EXPIRY_TOO_FAR' });
    });

    it('extends by 28 days capped at 50 days from creation, with owner and 7-day guards', () => {
        const script = loadScript<CombinedScriptContext>(
            'apps-script/combined.gs',
            createAppsScriptGlobals(),
        );
        const dayMs = 24 * 60 * 60 * 1000;
        const now = Date.now();
        const uid = 'd'.repeat(32);
        const otherUid = 'e'.repeat(32);
        const makeRow = (alias: string, rowUid: string, createdMs: number) => {
            const row: unknown[] = Array(20).fill('');
            row[0] = new Date(createdMs).toISOString();
            row[1] = alias;
            row[2] = `https://example.com/${alias}`;
            row[3] = rowUid;
            return row;
        };
        const createdMs = now - 20 * dayMs;
        const dataRows = [
            script.DATABASE_HEADERS,
            makeRow('extendable', uid, createdMs),
            makeRow('theirs', otherUid, createdMs),
            makeRow('toolate', uid, now - 25 * dayMs),
            makeRow('oldone', uid, now - 40 * dayMs),
        ];

        script.respond_ = (payload: unknown) => payload;
        script.getSheet_ = () => ({
            getLastRow: () => dataRows.length,
            getRange: (row: number, column: number, rowCount: number, columnCount: number) => ({
                getValues: () =>
                    dataRows
                        .slice(row - 1, row - 1 + rowCount)
                        .map((sourceRow) => sourceRow.slice(column - 1, column - 1 + columnCount)),
                setValues: (values: unknown[][]) => {
                    const target = dataRows[row - 1];
                    if (target) target[column - 1] = values[0][0];
                },
            }),
        });

        const expectedCap = new Date(createdMs + 50 * dayMs).toISOString();
        expect(script.handleExtend_({ parameter: { name: 'extendable', uid } })).toMatchObject({
            ok: true,
            alias: 'extendable',
            expiry: expectedCap,
        });
        expect(script.handleExtend_({ parameter: { name: 'extendable', uid } })).toMatchObject({
            ok: false,
            code: 'EXTENSION_MAXED',
        });
        expect(script.handleExtend_({ parameter: { name: 'theirs', uid } })).toMatchObject({
            ok: false,
            code: 'FORBIDDEN',
        });
        expect(script.handleExtend_({ parameter: { name: 'toolate', uid } })).toMatchObject({
            ok: false,
            code: 'EXTENSION_TOO_LATE',
        });
        expect(script.handleExtend_({ parameter: { name: 'oldone', uid } })).toMatchObject({
            ok: false,
            code: 'LINK_EXPIRED',
        });
    });
});
