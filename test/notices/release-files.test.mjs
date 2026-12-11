// LEGAL NOTE:
// LEGATTICE (tm) - FOSS scans and the ledger of what they leave open
// Copyright (C) 2026 Owner of blessini.com (a.k.a Blessia)
// email: blessia AT blessini.com
// Dual-licensed: AGPL-3.0-or-later (notice below) or a commercial licence,
// see README.md, section LICENSING.
// LEGATTICE is a trademark of the owner of blessini.com. Neither licence grants
// any right to the name; see README.md, section TRADEMARKS.
//
// GNU AFFERO GENERAL PUBLIC LICENSE V3 NOTICE:
//
// This program is free software: you can redistribute it and/or modify
// it under the terms of the GNU Affero General Public License as
// published by the Free Software Foundation, either version 3 of the
// License, or (at your option) any later version.
//
// This program is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU Affero General Public License for more details.
//
// You should have received a copy of the GNU Affero General Public License
// along with this program.  If not, see <https://www.gnu.org/licenses/>.
//
// See LICENSE file in GitHub root folder of the repository.
// END OF NOTE

//**************************************************************
// Tests of the release files (BL-18): src/notices/zip.mjs and the
// release-files command of src/scan/cli.mjs.
//**************************************************************

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { main, UsageError } from '../../src/scan/cli.mjs';
import { checkZipName, zipFiles } from '../../src/notices/zip.mjs';

const TARGETS = [{ triple: 'x86_64-pc-windows-msvc', label: 'win-x64' }, { triple: 'x86_64-unknown-linux-gnu', label: 'linux-x64' }];
const component = (name, extra = {}) => ({
    ecosystem: 'cargo', name, version: '1.0.0', declared: 'MIT', linkage: 'linked', platforms: ['win-x64', 'linux-x64'],
    repository: `https://example.org/${name}`, additions: [], evaluation: { pass: true, clarified: false }, ...extra,
});


//**************************************************************
// readZip
//**************************************************************
/**
 * Reads a zip the way an unzip tool does: from the end record through
 * the central directory to each local header; checks sizes and CRC.
 * Returns [{ name, data, date, time, flags }] in directory order.
 */
function readZip(buf) {
    const end = buf.length - 22;
    assert.equal(buf.readUInt32LE(end), 0x06054b50, 'end record');
    const count = buf.readUInt16LE(end + 10);
    let at = buf.readUInt32LE(end + 16);
    assert.equal(at + buf.readUInt32LE(end + 12), end, 'directory ends at the end record');
    const out = [];
    for (let i = 0; i < count; i++) {
        assert.equal(buf.readUInt32LE(at), 0x02014b50, 'central header');
        const flags = buf.readUInt16LE(at + 8);
        const time = buf.readUInt16LE(at + 12);
        const date = buf.readUInt16LE(at + 14);
        const crc = buf.readUInt32LE(at + 16);
        const packed = buf.readUInt32LE(at + 20);
        const size = buf.readUInt32LE(at + 24);
        const nameLength = buf.readUInt16LE(at + 28);
        const local = buf.readUInt32LE(at + 42);
        const name = buf.subarray(at + 46, at + 46 + nameLength).toString('utf8');
        assert.equal(buf.readUInt32LE(local), 0x04034b50, 'local header');
        const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
        const data = zlib.inflateRawSync(buf.subarray(start, start + packed));
        assert.equal(data.length, size, `${name}: size`);
        assert.equal(zlib.crc32(data), crc, `${name}: crc`);
        out.push({ name, data, date, time, flags });
        at += 46 + nameLength + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32);
    }
    return out;
}
// readZip END *************************************************


describe('zipFiles', () => {
    it('stores every file, in the order given, readable and intact', () => {
        const big = 'x'.repeat(100000);
        const entries = readZip(zipFiles([['a.json', '{"a":1}\n'], ['b.txt', Buffer.from(big)], ['ü.md', 'umlaut']]));
        assert.deepEqual(entries.map((e) => e.name), ['a.json', 'b.txt', 'ü.md']);
        assert.equal(entries[0].data.toString(), '{"a":1}\n');
        assert.equal(entries[1].data.toString(), big);
        assert.ok(entries.every((e) => e.flags === 0x0800), 'names flagged as UTF-8');
    });

    it('gives the same bytes for the same files: a fixed date (1980-01-01, 00:00), no clock', () => {
        const files = [['one.json', '{}\n'], ['two.json', '[]\n']];
        assert.deepEqual(zipFiles(files), zipFiles(files));
        assert.ok(readZip(zipFiles(files)).every((e) => e.date === 0x21 && e.time === 0));
    });

    it('refuses no files, a name twice and names that are not plain file names', () => {
        assert.throws(() => zipFiles([]), /nothing to put in it/);
        assert.throws(() => zipFiles([['a', '1'], ['a', '2']]), /"a" twice/);
        for (const bad of ['', 'dir/a', 'dir\\a', 'C:a', '..', 'a\nb']) assert.throws(() => checkZipName(bad), /zip:/);
        assert.doesNotThrow(() => checkZipName('demo-app_1.0.0_sbom.zip'));
    });
});


describe('release-files command', () => {
    let base;
    let product;
    let out;
    const write = (rel, value) => fs.writeFileSync(path.join(product, rel), typeof value === 'string' ? value : JSON.stringify(value));
    const releaseFiles = (...args) => main(['release-files', '--product', product, '--out-dir', out, ...args], { env: {}, log: () => {} });
    const zipEntries = (name) => readZip(fs.readFileSync(path.join(out, name)));

    beforeEach(() => {
        base = fs.mkdtempSync(path.join(os.tmpdir(), 'legattice-release-files-'));
        product = path.join(base, 'product');
        out = path.join(base, 'out');
        fs.mkdirSync(path.join(product, 'foss'), { recursive: true });
        write('package.json', { name: 'demo-app', version: '2.0.0' });
        write('foss/notices-config.json', {
            format: 1, product: { name: 'Demo App', licence: 'MIT' }, npm: { lockfile: 'package-lock.json', manifest: 'package.json' },
            cargo: { manifests: ['Cargo.toml'], targets: TARGETS },
        });
        write('foss/notices.json', { format: 1, components: [component('serde'), component('winapi', { platforms: ['win-x64'] })] });
        write('THIRD-PARTY-NOTICES.md', '# Notices\n');
    });
    afterEach(() => fs.rmSync(base, { recursive: true, force: true }));

    it('writes one zip with every target\'s SBOM (each target all its components) and a copy of the notices', async () => {
        await releaseFiles();
        assert.deepEqual(fs.readdirSync(out).sort(), ['THIRD-PARTY-NOTICES.md', 'demo-app_2.0.0_sbom.zip']);
        const entries = zipEntries('demo-app_2.0.0_sbom.zip');
        assert.deepEqual(entries.map((e) => e.name), ['demo-app-linux-x64.cdx.json', 'demo-app-win-x64.cdx.json']);
        assert.deepEqual(JSON.parse(entries[1].data).components.map((c) => c.name), ['serde', 'winapi']);
        assert.equal(fs.readFileSync(path.join(out, 'THIRD-PARTY-NOTICES.md'), 'utf8'), '# Notices\n');
    });

    it('is the same file twice: the same commit gives the same zip', async () => {
        await releaseFiles();
        const first = fs.readFileSync(path.join(out, 'demo-app_2.0.0_sbom.zip'));
        await releaseFiles();
        assert.deepEqual(fs.readFileSync(path.join(out, 'demo-app_2.0.0_sbom.zip')), first);
    });

    it('adds the product\'s own SBOMs (--include), sorted by name, and takes --version and --targets', async () => {
        const own = path.join(base, 'demo-app-linux-x64-appimage.cdx.json');
        fs.writeFileSync(own, JSON.stringify({ bomFormat: 'CycloneDX', specVersion: '1.6', components: [] }));
        await releaseFiles('--include', own, '--version', '2.0.1', '--targets', 'x86_64-unknown-linux-gnu');
        const entries = zipEntries('demo-app_2.0.1_sbom.zip');
        assert.deepEqual(entries.map((e) => e.name), ['demo-app-linux-x64-appimage.cdx.json', 'demo-app-linux-x64.cdx.json']);
        assert.equal(entries[0].data.toString(), fs.readFileSync(own, 'utf8'));
    });

    it('refuses an included file that is missing, not JSON or not CycloneDX, and one named like a target\'s SBOM', async () => {
        const file = (name, text) => { const f = path.join(base, name); fs.writeFileSync(f, text); return f; };
        await assert.rejects(releaseFiles('--include', path.join(base, 'none.json')), (e) => e instanceof UsageError && /not found/.test(e.message));
        await assert.rejects(releaseFiles('--include', file('bad.json', '{')), /is not JSON/);
        await assert.rejects(releaseFiles('--include', file('spdx.json', '{"spdxVersion":"SPDX-2.3"}')), /not a CycloneDX document/);
        await assert.rejects(releaseFiles('--include', file('demo-app-win-x64.cdx.json', '{"bomFormat":"CycloneDX"}')), /two release files named demo-app-win-x64\.cdx\.json/);
        await assert.rejects(releaseFiles('--include', ','), /--include: no file given/);
    });

    it('writes nothing when the zip name is not a plain file name (a scoped npm name), and logs the files in zip order', async () => {
        write('package.json', { name: '@scope/app', version: '1.0.0' });
        await assert.rejects(releaseFiles(), (e) => e instanceof UsageError && /not a plain file name/.test(e.message));
        assert.equal(fs.existsSync(out), false);
        write('package.json', { name: 'demo-app', version: '2.0.0' });
        const lines = [];
        await main(['release-files', '--product', product, '--out-dir', out], { env: {}, log: (l) => lines.push(l) });
        assert.match(lines[0], /(2 SBOMs: demo-app-linux-x64.cdx.json, demo-app-win-x64.cdx.json)/);
    });

    it('refuses missing notices, a missing version and a missing --out-dir, like the sbom command', async () => {
        fs.rmSync(path.join(product, 'THIRD-PARTY-NOTICES.md'));
        await assert.rejects(releaseFiles(), /THIRD-PARTY-NOTICES\.md not found/);
        write('package.json', { name: 'demo-app' });
        await assert.rejects(releaseFiles(), /no product version/);
        await assert.rejects(main(['release-files', '--product', product], { env: {}, log: () => {} }), /--out-dir is required/);
    });
});
