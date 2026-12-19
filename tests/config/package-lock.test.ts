import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
    findMissingPackageSnapshots,
    findRootManifestMismatches,
    formatMissingPackageSnapshots,
} from '../../scripts/check-package-lock.mjs';
import { projectFilePath, readProjectFile } from '../support/projectFiles';

function runLockfileCli(args: string[], files: Record<string, unknown>) {
    const cwd = mkdtempSync(join(tmpdir(), 'surl-lock-'));
    try {
        for (const [name, content] of Object.entries(files)) {
            writeFileSync(join(cwd, name), JSON.stringify(content));
        }
        const result = spawnSync(
            process.execPath,
            [projectFilePath('scripts/check-package-lock.mjs'), ...args],
            { cwd, encoding: 'utf8' },
        );
        return { status: result.status, stdout: result.stdout, stderr: result.stderr };
    } finally {
        rmSync(cwd, { recursive: true, force: true });
    }
}

describe('package-lock consistency guard', () => {
    it('reports root dependency ranges that differ between package.json and package-lock.json', () => {
        const mismatches = findRootManifestMismatches(
            {
                dependencies: {
                    react: '^19.2.6',
                },
            },
            {
                lockfileVersion: 3,
                packages: {
                    '': {
                        dependencies: {
                            react: '^19.0.0',
                        },
                    },
                },
            },
        );

        expect(mismatches).toEqual([
            {
                dependencyName: 'react',
                dependencyType: 'dependencies',
                lockfileRange: '^19.0.0',
                packageRange: '^19.2.6',
            },
        ]);
    });

    it('reports dependency snapshots missing from the lockfile packages map', () => {
        const missing = findMissingPackageSnapshots({
            lockfileVersion: 3,
            packages: {
                '': {},
                'node_modules/@rolldown/binding-wasm32-wasi': {
                    optionalDependencies: {
                        '@emnapi/core': '1.10.0',
                        '@emnapi/runtime': '1.10.0',
                    },
                },
            },
        });

        expect(missing).toEqual([
            {
                dependencyName: '@emnapi/core',
                dependencyType: 'optionalDependencies',
                importerPath: 'node_modules/@rolldown/binding-wasm32-wasi',
                expectedPath: 'node_modules/@emnapi/core',
            },
            {
                dependencyName: '@emnapi/runtime',
                dependencyType: 'optionalDependencies',
                importerPath: 'node_modules/@rolldown/binding-wasm32-wasi',
                expectedPath: 'node_modules/@emnapi/runtime',
            },
        ]);
        expect(formatMissingPackageSnapshots(missing)).toContain(
            'LOCKFILE_MISSING_PACKAGE_SNAPSHOT',
        );
    });

    it('accepts dependency snapshots resolved from an ancestor node_modules directory', () => {
        const missing = findMissingPackageSnapshots({
            lockfileVersion: 3,
            packages: {
                '': {},
                'node_modules/parent': {
                    dependencies: {
                        child: '1.0.0',
                    },
                },
                'node_modules/parent/node_modules/nested': {
                    dependencies: {
                        child: '1.0.0',
                    },
                },
                'node_modules/child': {},
            },
        });

        expect(missing).toEqual([]);
    });

    it('wires the guard into npm scripts and the committed pre-push hook', () => {
        const packageJson = JSON.parse(readProjectFile('package.json')) as {
            scripts?: Record<string, string>;
        };
        const prePushHook = readProjectFile('.githooks/pre-push');

        expect(packageJson.scripts).toMatchObject({
            prepare: 'node scripts/install-git-hooks.mjs',
            'verify:lockfile': 'node scripts/check-package-lock.mjs',
        });
        expect(prePushHook).toContain('npm run verify:lockfile');
    });

    it('exits 0 for --help and for a consistent lockfile', () => {
        expect(runLockfileCli(['--help'], {}).status).toBe(0);

        const result = runLockfileCli([], {
            'package.json': { name: 'fixture', version: '1.0.0', dependencies: {} },
            'package-lock.json': { lockfileVersion: 3, packages: { '': {} } },
        });
        expect(result.status).toBe(0);
        expect(result.stdout).toContain('Package lock consistency check passed.');
    });

    it('exits 2 for unknown arguments and unreadable files, 1 for a stale lockfile', () => {
        const usage = runLockfileCli(['--bogus'], {});
        expect(usage.status).toBe(2);
        expect(usage.stderr).toContain('LOCKFILE_CHECK_USAGE');

        const missing = runLockfileCli([], {});
        expect(missing.status).toBe(2);
        expect(missing.stderr).toContain('LOCKFILE_CHECK_READ_FAILED');

        const stale = runLockfileCli([], {
            'package.json': {
                name: 'fixture',
                version: '1.0.0',
                dependencies: { react: '^19.0.0' },
            },
            'package-lock.json': {
                lockfileVersion: 3,
                packages: { '': { dependencies: { react: '^18.0.0' } } },
            },
        });
        expect(stale.status).toBe(1);
        expect(stale.stderr).toContain('LOCKFILE_ROOT_MISMATCH');
    });
});
