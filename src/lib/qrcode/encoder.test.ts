import { describe, expect, it } from 'vitest';
import { encodeToModules } from './encoder.ts';

describe('encodeToModules', () => {
    it('encodes text into a square QR module matrix', () => {
        const modules = encodeToModules('https://example.com');

        expect(modules.length).toBeGreaterThanOrEqual(21);
        expect(modules.every((row) => row.length === modules.length)).toBe(true);
        expect(modules.flat().every((module) => typeof module === 'boolean')).toBe(true);
    });

    it('places spec finder patterns, timing, and the dark module for a version 1 code', () => {
        const modules = encodeToModules('HELLO WORLD');
        const size = modules.length;

        expect(size).toBe(21);
        // Top-left finder: solid first row, hollow second row.
        expect(modules[0].slice(0, 7)).toEqual([true, true, true, true, true, true, true]);
        expect(modules[1][0]).toBe(true);
        expect(modules[1][6]).toBe(true);
        expect(modules[1][3]).toBe(false);
        // Top-right and bottom-left finders.
        expect(modules[0].slice(size - 7)).toEqual([true, true, true, true, true, true, true]);
        expect(modules[size - 7][0]).toBe(true);
        // Dark module is always set.
        expect(modules[size - 8][8]).toBe(true);
        // Timing patterns alternate starting dark at index 8.
        for (let i = 8; i < size - 8; i++) {
            expect(modules[6][i]).toBe(i % 2 === 0);
            expect(modules[i][6]).toBe(i % 2 === 0);
        }
    });

    it('selects version 7 and writes version/alignment info for longer payloads', () => {
        const modules = encodeToModules(`https://example.com/${'a'.repeat(90)}`);
        const size = modules.length;

        expect(size).toBe(45);
        // Version info areas are transposes of each other.
        for (let i = 0; i < 18; i++) {
            const row = Math.floor(i / 3);
            const col = size - 11 + (i % 3);
            expect(modules[row][col]).toBe(modules[col][row]);
        }
        // Alignment pattern centered at (22, 22) for version 7.
        expect(modules[22][22]).toBe(true);
        expect(modules[20][20]).toBe(true);
        expect(modules[21][21]).toBe(false);
        // Encoding is deterministic.
        expect(encodeToModules(`https://example.com/${'a'.repeat(90)}`)).toEqual(modules);
    });
});
