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
// Tests of the licence gate: src/notices/gate.mjs and the gate
// command of src/scan/cli.mjs.
//**************************************************************

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { BlockedError, main, UsageError } from '../../src/scan/cli.mjs';
import { checkNoticesData, DEFAULT_REGENERATE, gateFindings, renderGateSummary } from '../../src/notices/gate.mjs';
import { validateConfig } from '../../src/notices/notices.mjs';

const PASS = { pass: true, category: 'allowed', clarified: false, problems: [] };
const FAIL = (why) => ({ pass: false, category: 'denied', clarified: false, problems: [why] });
const component = (name, evaluation = PASS, ecosystem = 'npm') => ({ ecosystem, name, version: '1.0.0', linkage: 'linked', evaluation });
const system = (name, evaluation = PASS) => ({ ecosystem: 'debian', name, linkage: 'shared-library', evaluation });
const data = (extra = {}) => ({ format: 1, components: [component('a'), component('b', PASS, 'cargo')], problems: [], unusedAdditions: [], warnings: [], ...extra });
const findings = (d, { listed = null, block = false } = {}) => gateFindings({ data: d, listed, dataFile: 'foss/notices.json', listFile: 'foss/system.json', block });
const CONTEXT = { product: 'demo-app', licence: 'MIT', policyFile: 'foss/policy.json', additionsFile: 'foss/notice-additions.json', regenerate: DEFAULT_REGENERATE, outputs: ['THIRD-PARTY-NOTICES.md', 'foss/notices.json'] };


describe('checkNoticesData', () => {
    it('accepts format 1 with components and names the file otherwise', () => {
        assert.ok(checkNoticesData(data(), 'n.json'));
        assert.throws(() => checkNoticesData({ format: 2, components: [] }, 'n.json'), /n\.json: not notices\.json format 1/);
        assert.throws(() => checkNoticesData(null, 'n.json'), /make the notices again/);
    });
});


describe('gateFindings', () => {
    it('finds nothing when everything passes, and counts per ecosystem', () => {
        const f = findings(data({ systemPackages: [system('libfoo')] }), { listed: ['libfoo'] });
        assert.deepEqual([f.failed, f.additions, f.stale, f.warnings, f.unused], [[], [], [], [], []]);
        assert.deepEqual(f.counts, { components: 2, byEcosystem: { npm: 1, cargo: 1 }, systemPackages: 1 });
    });

    it('fails components and system packages that do not pass, with their reasons; a missing evaluation fails too', () => {
        const d = data({ components: [component('bad', FAIL('GPL-3.0-only is denied')), { ...component('none'), evaluation: undefined }], systemPackages: [system('libbad', FAIL('expired on 2027-06-30'))] });
        assert.deepEqual(findings(d, { listed: ['libbad'] }).failed, [
            'npm:bad@1.0.0 (linked): GPL-3.0-only is denied',
            'npm:none@1.0.0 (linked): no evaluation',
            'debian:libbad (shared-library): expired on 2027-06-30',
        ]);
    });

    it('fails additions that cannot be applied; unused ones only warn, and fail with block', () => {
        const d = data({ problems: ['x 1.0: file differs'], unusedAdditions: ['y 0.9: no longer shipped'] });
        const warn = findings(d);
        assert.deepEqual([warn.additions, warn.unused], [['x 1.0: file differs'], ['y 0.9: no longer shipped']]);
        const block = findings(d, { block: true });
        assert.deepEqual([block.additions, block.unused], [['x 1.0: file differs', 'y 0.9: no longer shipped'], []]);
    });

    it('reports system packages listed but not judged, and judged but no longer listed, as out of date', () => {
        const f = findings(data({ systemPackages: [system('libold')] }), { listed: ['libnew'] });
        assert.deepEqual(f.stale, [
            'debian:libnew: listed in foss/system.json, but foss/notices.json has no policy result for it',
            'debian:libold: in foss/notices.json, but no longer listed in foss/system.json',
        ]);
        assert.deepEqual(findings(data({ systemPackages: [system('libold')] })).stale, [], 'no setting: nothing to compare');
    });

    it('passes the recorded warnings on', () => {
        assert.deepEqual(findings(data({ warnings: ['unused policy entry exceptions: npm:z@*'] })).warnings, ['unused policy entry exceptions: npm:z@*']);
    });
});


describe('renderGateSummary', () => {
    it('says it passed, naming the product', () => {
        assert.equal(renderGateSummary(findings(data()), CONTEXT), '## Legattice licence gate\n\n**Passed:** everything demo-app ships fits its policy.\n');
    });

    it('gives each kind of failure its own section, with what to do, and the regenerate commands in a block', () => {
        const d = data({ components: [component('bad', FAIL('`GPL` denied'))], problems: ['x: differs'], systemPackages: [] });
        const md = renderGateSummary(findings(d, { listed: ['libnew'] }), { ...CONTEXT, regenerate: ['npm ci', 'npm run foss:notices'] });
        assert.match(md, /\*\*Failed:\*\* 3 finding\(s\) below\./);
        assert.match(md, /### Components outside the policy\n\n1 component\(s\) do not pass the policy for MIT:\n\n- `npm:bad@1\.0\.0 \(linked\): 'GPL' denied`/);
        assert.match(md, /record the outcome in `foss\/policy\.json`/);
        assert.match(md, /### Notice additions cannot be applied\n\n1 decision\(s\) of `foss\/notice-additions\.json`/);
        assert.match(md, /### Notices out of date[\s\S]*```sh\nnpm ci\nnpm run foss:notices\n```\n\nand commit `THIRD-PARTY-NOTICES\.md`, `foss\/notices\.json`\./);
        assert.ok(md.indexOf('Notices out of date') > md.indexOf('Notice additions cannot'), 'what to do last');
    });

    it('lists unused additions and warnings without failing', () => {
        const md = renderGateSummary(findings(data({ unusedAdditions: ['y 0.9'], warnings: ['w <1>'] })), CONTEXT);
        assert.match(md, /\*\*Passed:\*\*/);
        assert.match(md, /### Notice additions not applied\n\n- y 0\.9\n\nA release \(`gate --block`\) fails on these/);
        assert.match(md, /### Warnings\n\nThe gate does not fail on these\.\n\n- w \\<1\\>/);
    });
});


describe('validateConfig: regenerate', () => {
    const base = { format: 1, product: { name: 'p' }, extraComponents: 'e.json' };
    it('accepts a list of command lines and refuses anything else', () => {
        assert.deepEqual(validateConfig({ ...base, regenerate: ['npm run foss:notices'] }).regenerate, ['npm run foss:notices']);
        for (const bad of ['npm run x', [], [''], [1]]) assert.throws(() => validateConfig({ ...base, regenerate: bad }), /"regenerate" must be a list of command lines/);
    });
});


describe('gate command', () => {
    let base;
    let product;
    let logged;
    const summary = () => fs.readFileSync(path.join(base, 'summary.md'), 'utf8');
    const write = (rel, value) => fs.writeFileSync(path.join(product, rel), JSON.stringify(value));
    const settings = (extra = {}) => write('foss/notices-config.json', { format: 1, product: { name: 'demo-app', licence: 'MIT' }, extraComponents: 'foss/extra.json', ...extra });
    const gate = (...args) => main(['gate', '--product', product, ...args], { env: { GITHUB_STEP_SUMMARY: path.join(base, 'summary.md') }, log: (l) => logged.push(l) });
    const notices = () => main(['notices', '--product', product], { env: {}, log: () => {}, today: '2026-12-10' });

    beforeEach(() => {
        base = fs.mkdtempSync(path.join(os.tmpdir(), 'legattice-gate-'));
        product = path.join(base, 'product');
        fs.mkdirSync(path.join(product, 'foss'), { recursive: true });
        write('foss/extra.json', { components: [{ name: 'tool', version: '1.0', license: 'MIT', copyrights: ['Copyright Tool'], linkage: 'linked' }] });
        write('foss/system.json', { packages: [{ package: 'libfoo', source: 'foo', license: 'MIT' }] });
        logged = [];
    });
    afterEach(() => fs.rmSync(base, { recursive: true, force: true }));

    it('passes on the notices the notices command wrote, and says so in the log and the summary', async () => {
        settings({ systemPackages: { list: 'foss/system.json', heading: 'System libraries' } });
        await notices();
        await gate();
        assert.deepEqual(logged, ['gate: 1 components (1 other) from foss/notices.json', 'gate: 1 system packages (foss/system.json)', 'gate: everything demo-app ships fits its policy']);
        assert.match(summary(), /\*\*Passed:\*\* everything demo-app ships fits its policy/);
    });

    it('fails, after writing the summary, when a component does not pass the policy', async () => {
        settings({ policy: 'foss/policy.json' });
        write('foss/policy.json', { types: { permissive: ['Apache-2.0'] }, allowed: ['Apache-2.0'] });
        await notices();
        await assert.rejects(gate(), (e) => e instanceof BlockedError && /licence gate failed: 1 outside the policy/.test(e.message));
        assert.ok(logged.some((l) => l.startsWith('::error title=Policy::other:tool@1.0 (linked): ')), logged.join('\n'));
        assert.match(summary(), /### Components outside the policy/);
    });

    it('fails when the list of system packages changed after the notices were made, with the product\'s regenerate commands', async () => {
        settings({ systemPackages: { list: 'foss/system.json', heading: 'System libraries' }, regenerate: ['npm run foss:notices'] });
        await notices();
        write('foss/system.json', { packages: [{ package: 'libfoo', source: 'foo', license: 'MIT' }, { package: 'libbar', source: 'bar', license: 'MIT' }] });
        await assert.rejects(gate(), /1 system package\(s\) out of date in the notices/);
        assert.match(summary(), /```sh\nnpm run foss:notices\n```/);
    });

    it('fails on an unused addition only with --block', async () => {
        settings();
        await notices();
        const file = path.join(product, 'foss', 'notices.json');
        const d = JSON.parse(fs.readFileSync(file, 'utf8'));
        d.unusedAdditions = ['tool 0.9: no longer shipped'];
        fs.writeFileSync(file, JSON.stringify(d));
        await gate();
        assert.ok(logged.includes('::warning title=Licence gate::tool 0.9: no longer shipped'));
        await assert.rejects(gate('--block'), /1 notice addition\(s\) that cannot be applied/);
    });

    it('refuses to run without notices.json or with a broken list, as a usage error', async () => {
        settings();
        await assert.rejects(gate(), (e) => e instanceof UsageError && /notices\.json not found: make the notices first/.test(e.message));
        settings({ systemPackages: { list: 'foss/system.json', heading: 'H' } });
        await notices();
        write('foss/system.json', { packages: [] });
        await assert.rejects(gate(), (e) => e instanceof UsageError && /"packages" must be a non-empty list/.test(e.message));
    });
});
