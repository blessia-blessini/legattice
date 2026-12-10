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
// Tests of the comparison of two notice-additions files:
// additionsDifference and canonicalJson (src/notices/apply-additions.mjs)
// and the compare-additions command of src/scan/cli.mjs.
//**************************************************************

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { main, UsageError } from '../../src/scan/cli.mjs';
import { additionsDifference, canonicalJson } from '../../src/notices/apply-additions.mjs';

const addition = (topic, extra = {}) => ({
    topic, package: { ecosystem: 'npm', name: 'katex', version: '1' }, licences: ['OFL-1.1'],
    files: [{ path: 'a', sha1: '0'.repeat(40), lines: [[1, 1]] }], copyrights: [], ...extra,
});


describe('additionsDifference', () => {
    it('ignores the source, and names topics that are new, gone or changed', () => {
        const committed = { source: { date: '2026-10-28' }, additions: [addition('LT-0000000001'), addition('LT-0000000002')] };
        assert.equal(additionsDifference(committed, { source: { date: '2026-11-01' }, additions: committed.additions }).equal, true);
        const fresh = { additions: [addition('LT-0000000001', { copyrights: ['Copyright X'] }), addition('LT-0000000003')] };
        assert.deepEqual(additionsDifference(committed, fresh), { equal: false, added: ['LT-0000000003'], removed: ['LT-0000000002'], changed: ['LT-0000000001'] });
    });

    it('ignores the order of keys, at any depth, but not the order of list items', () => {
        const one = addition('LT-0000000001');
        const reordered = Object.fromEntries(Object.entries({ ...one, package: { version: '1', name: 'katex', ecosystem: 'npm' } }).reverse());
        assert.notDeepEqual(Object.keys(reordered), Object.keys(one));
        assert.equal(additionsDifference({ additions: [one] }, { additions: [reordered] }).equal, true);
        const two = addition('LT-0000000001', { licences: ['OFL-1.1', 'MIT'] });
        const swapped = addition('LT-0000000001', { licences: ['MIT', 'OFL-1.1'] });
        assert.deepEqual(additionsDifference({ additions: [two] }, { additions: [swapped] }).changed, ['LT-0000000001']);
    });

    it('canonicalJson sorts object keys recursively and keeps arrays and scalars', () => {
        assert.equal(canonicalJson({ b: 1, a: { d: [3, { y: 1, x: 2 }], c: null } }), '{"a":{"c":null,"d":[3,{"x":2,"y":1}]},"b":1}');
        assert.equal(canonicalJson('s'), '"s"');
        assert.equal(canonicalJson(undefined), undefined);
    });
});


describe('compare-additions command', () => {
    let base;
    let product;
    let fresh;
    let output;
    let summary;
    let logged;
    const write = (file, additions, source = {}) => fs.writeFileSync(file, JSON.stringify({ format: 1, source, additions }));
    const committedFile = () => path.join(product, 'foss', 'notice-additions.json');
    const compare = (...args) => main(['compare-additions', '--product', product, '--scanned', fresh, ...args],
        { env: { GITHUB_OUTPUT: output, GITHUB_STEP_SUMMARY: summary }, log: (l) => logged.push(l) });
    const changed = () => fs.readFileSync(output, 'utf8').trim().split('\n').at(-1);

    beforeEach(() => {
        base = fs.mkdtempSync(path.join(os.tmpdir(), 'legattice-compare-'));
        product = path.join(base, 'product');
        fs.mkdirSync(path.join(product, 'foss'), { recursive: true });
        fs.writeFileSync(path.join(product, 'foss', 'notices-config.json'),
            JSON.stringify({ format: 1, product: { name: 'Demo' }, npm: { lockfile: 'package-lock.json', manifest: 'package.json' }, additions: 'foss/notice-additions.json' }));
        write(committedFile(), [addition('LT-0000000001')], { product: { repository: 'o/p', ref: 'a' }, legattice: '7dbda7b1' });
        fresh = path.join(base, 'fresh.json');
        output = path.join(base, 'github-output');
        summary = path.join(base, 'summary.md');
        logged = [];
    });
    afterEach(() => fs.rmSync(base, { recursive: true, force: true }));

    // A Lattice run of 2026-11-12: the same additions, only the ledger commit in
    // `source` differed -- and that is no change.
    it('says changed=false for the same additions from another scan or ledger commit, and writes no summary', async () => {
        write(fresh, [addition('LT-0000000001')], { product: { repository: 'o/p', ref: 'b' }, legattice: 'a9b81f34' });
        await compare();
        assert.equal(changed(), 'changed=false');
        assert.match(logged.at(-1), /the scan adds what foss\/notice-additions\.json says \(1 additions\)/);
        assert.equal(fs.existsSync(summary), false);
    });

    it('says changed=true, the topics, and a summary section when they differ; a missing committed file means all new', async () => {
        write(fresh, [addition('LT-0000000001'), addition('LT-0000000002')]);
        await compare();
        assert.equal(changed(), 'changed=true');
        assert.ok(logged.includes('  new: LT-0000000002'));
        assert.match(fs.readFileSync(summary, 'utf8'), /^## Legattice: notice additions changed\n[\s\S]*- new: LT-0000000002/);
        fs.rmSync(committedFile());
        await compare();
        assert.equal(changed(), 'changed=true');
    });

    it('refuses a missing --scanned, a missing scanned file, a malformed one, and settings without "additions"', async () => {
        await assert.rejects(main(['compare-additions', '--product', product], { env: {}, log: () => {} }), /--scanned/);
        await assert.rejects(compare(), (e) => e instanceof UsageError && /fresh\.json not found/.test(e.message));
        fs.writeFileSync(fresh, JSON.stringify({ format: 2, additions: [] }));
        await assert.rejects(compare(), /"format" must be 1/);
        fs.writeFileSync(path.join(product, 'foss', 'notices-config.json'), JSON.stringify({ format: 1, product: { name: 'Demo' }, npm: { lockfile: 'package-lock.json', manifest: 'package.json' } }));
        await assert.rejects(compare(), /no "additions" file/);
    });
});
