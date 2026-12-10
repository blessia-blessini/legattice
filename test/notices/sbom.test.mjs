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
// Tests of the product's SBOM: src/notices/sbom.mjs and the sbom
// command of src/scan/cli.mjs.
//**************************************************************

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { main, UsageError } from '../../src/scan/cli.mjs';
import { buildSbom, concludedExpression, purlFor, sbomFiles } from '../../src/notices/sbom.mjs';

const TARGETS = [{ triple: 'x86_64-pc-windows-msvc', label: 'win-x64' }, { triple: 'x86_64-unknown-linux-gnu', label: 'linux-x64' }];
const PRODUCT = { name: 'demo-app', version: '1.2.3', licence: 'MIT' };
const component = (name, extra = {}) => ({
    ecosystem: 'cargo', name, version: '1.0.0', declared: 'MIT', linkage: 'linked', platforms: ['win-x64', 'linux-x64'],
    repository: `https://example.org/${name}`, additions: [], evaluation: { pass: true, clarified: false }, ...extra,
});
const fonts = (licences, topic = 'LT-cb1928bbb9') => ({ topic, licences });


describe('purlFor', () => {
    it('builds purls for Cargo and npm, scoped too, and none for other components', () => {
        assert.equal(purlFor({ ecosystem: 'npm', name: '@scope/pkg', version: '1.0.0' }), 'pkg:npm/%40scope/pkg@1.0.0');
        assert.equal(purlFor({ ecosystem: 'cargo', name: 'serde', version: '1.0.0' }), 'pkg:cargo/serde@1.0.0');
        assert.equal(purlFor({ ecosystem: 'other', name: 'x', version: '1' }), null);
    });
});


describe('concludedExpression (BL-7: the ledger\'s decisions)', () => {
    it('is the declared expression when nothing was added', () => {
        assert.deepEqual(concludedExpression({ declared: 'MIT', additions: [] }), { expression: 'MIT', concluded: false });
        assert.deepEqual(concludedExpression({ declared: null }), { expression: null, concluded: false });
    });

    it('adds each added licence once, sorted, and not one the declared expression already names', () => {
        const c = { declared: 'MIT', additions: [fonts(['Xfig', 'BSD-2-Clause']), fonts(['MIT', 'Xfig'], 'LT-0000000001')] };
        assert.deepEqual(concludedExpression(c), { expression: 'MIT AND BSD-2-Clause AND Xfig', concluded: true });
    });

    it('brackets a compound declared expression, and stands alone without one', () => {
        assert.equal(concludedExpression({ declared: 'MIT OR Apache-2.0', additions: [fonts(['OFL-1.1'])] }).expression, '(MIT OR Apache-2.0) AND OFL-1.1');
        assert.equal(concludedExpression({ declared: null, additions: [fonts(['OFL-1.1'])] }).expression, 'OFL-1.1');
    });
});


describe('buildSbom', () => {
    const build = (components) => buildSbom({ product: PRODUCT, target: TARGETS[0], components, policyFile: 'foss/policy.json' });

    it('is deterministic, with a valid content-derived serial number and no timestamp', () => {
        const bom = build([component('serde', { linkage: 'build-time' })]);
        assert.deepEqual(build([component('serde', { linkage: 'build-time' })]), bom);
        assert.match(bom.serialNumber, /^urn:uuid:[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
        assert.equal(JSON.stringify(bom).includes('timestamp'), false);
        assert.deepEqual(bom.metadata.component, { type: 'application', 'bom-ref': 'pkg:generic/demo-app@1.2.3', name: 'demo-app', version: '1.2.3', licenses: [{ expression: 'MIT' }] });
        assert.deepEqual(bom.metadata.properties, [{ name: 'legattice:target', value: 'x86_64-pc-windows-msvc' }]);
        assert.deepEqual(bom.components[0], {
            type: 'library', 'bom-ref': 'pkg:cargo/serde@1.0.0', name: 'serde', version: '1.0.0', scope: 'excluded', purl: 'pkg:cargo/serde@1.0.0',
            licenses: [{ expression: 'MIT', acknowledgement: 'declared' }], externalReferences: [{ type: 'vcs', url: 'https://example.org/serde' }],
            properties: [{ name: 'legattice:linkage', value: 'build-time' }],
        });
    });

    it('gives the concluded licence for a component the ledger added to, with the declared one and the topics', () => {
        const [c] = build([component('color_quant', { additions: [fonts(['Xfig'])], evaluation: { pass: true, clarified: true } })]).components;
        assert.deepEqual(c.licenses, [{ expression: 'MIT AND Xfig', acknowledgement: 'concluded' }]);
        assert.deepEqual(c.properties, [
            { name: 'legattice:linkage', value: 'linked' }, { name: 'legattice:declared-licence', value: 'MIT' },
            { name: 'legattice:ledger-topic', value: 'LT-cb1928bbb9' }, { name: 'legattice:licence-clarified', value: 'foss/policy.json' },
        ]);
    });

    it('sorts by bom-ref; a component no package manager knows gets an other: reference and no purl', () => {
        const refs = build([component('zeta'), component('Rust std', { ecosystem: 'other' }), component('alpha')]).components;
        assert.deepEqual(refs.map((c) => c['bom-ref']), ['other:Rust std@1.0.0', 'pkg:cargo/alpha@1.0.0', 'pkg:cargo/zeta@1.0.0']);
        assert.equal('purl' in refs[0], false);
    });
});


describe('sbomFiles', () => {
    it('writes one file per target with the components shipped there; "all" ships everywhere', () => {
        const files = sbomFiles({ product: PRODUCT, targets: TARGETS, components: [component('win-only', { platforms: ['win-x64'] }), component('both'), component('any', { platforms: ['all'] })], policyFile: null });
        assert.deepEqual(files.map(([name, , n]) => [name, n]), [['demo-app-win-x64.cdx.json', 3], ['demo-app-linux-x64.cdx.json', 2]]);
        assert.ok(files[0][1].endsWith('\n'));
    });
});


describe('sbom command', () => {
    let base;
    let product;
    let out;
    const write = (rel, value) => fs.writeFileSync(path.join(product, rel), JSON.stringify(value));
    const sbom = (...args) => main(['sbom', '--product', product, '--out-dir', out, ...args], { env: {}, log: () => {} });
    const read = (name) => JSON.parse(fs.readFileSync(path.join(out, name), 'utf8'));

    beforeEach(() => {
        base = fs.mkdtempSync(path.join(os.tmpdir(), 'legattice-sbom-'));
        product = path.join(base, 'product');
        out = path.join(base, 'out');
        fs.mkdirSync(path.join(product, 'foss'), { recursive: true });
        write('package.json', { name: 'demo-app', version: '2.0.0' });
        write('foss/notices-config.json', {
            format: 1, product: { name: 'Demo App', licence: 'MIT' }, npm: { lockfile: 'package-lock.json', manifest: 'package.json' },
            cargo: { manifests: ['Cargo.toml'], targets: TARGETS },
        });
        write('foss/notices.json', { format: 1, components: [component('serde'), component('winapi', { platforms: ['win-x64'] })] });
    });
    afterEach(() => fs.rmSync(base, { recursive: true, force: true }));

    it('writes one SBOM per target, named and versioned by the npm manifest', async () => {
        await sbom();
        assert.deepEqual(fs.readdirSync(out).sort(), ['demo-app-linux-x64.cdx.json', 'demo-app-win-x64.cdx.json']);
        assert.deepEqual(read('demo-app-win-x64.cdx.json').components.map((c) => c.name), ['serde', 'winapi']);
        assert.equal(read('demo-app-linux-x64.cdx.json').metadata.component.version, '2.0.0');
    });

    it('takes only the targets --targets names, and --version over the manifest', async () => {
        await sbom('--targets', 'x86_64-unknown-linux-gnu', '--version', '2.0.1');
        assert.deepEqual(fs.readdirSync(out), ['demo-app-linux-x64.cdx.json']);
        assert.equal(read('demo-app-linux-x64.cdx.json').metadata.component.version, '2.0.1');
    });

    it('refuses an unknown target, a missing version, a missing notices.json and a missing --out-dir', async () => {
        await assert.rejects(sbom('--targets', 'riscv64gc-unknown-linux-gnu'), (e) => e instanceof UsageError && /unknown target\(s\) riscv64gc/.test(e.message));
        write('package.json', { name: 'demo-app' });
        await assert.rejects(sbom(), /no product version: give --version/);
        fs.rmSync(path.join(product, 'foss', 'notices.json'));
        await assert.rejects(sbom('--version', '1'), /notices\.json not found/);
        await assert.rejects(main(['sbom', '--product', product], { env: {}, log: () => {} }), /--out-dir is required/);
    });
});
