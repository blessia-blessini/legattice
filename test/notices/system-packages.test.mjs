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
// System packages (src/notices/system-packages.mjs): the settings,
// the list, the policy applied as version "*", the section, the
// data -- and the notices command end to end with them, which no
// longer warns about a policy entry for a Debian package.
//**************************************************************

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { main } from '../../src/scan/cli.mjs';
import { validatePolicy } from '../../src/notices/policy.mjs';
import {
    collectSystemPackages, renderSystemSection, systemPackagesData, validateSystemPackages, validateSystemPackagesConfig,
} from '../../src/notices/system-packages.mjs';

const LABELS = ['win-x64', 'linux-x64', 'linux-arm64'];
const SETTINGS = { list: 'foss/system.json', heading: 'Linux bundle system libraries', intro: ['What the bundle carries.', '**Written offer.** On request.'], platforms: ['linux-x64', 'linux-arm64'] };
const LIST = {
    packages: [
        { package: 'libglib2.0-0t64', source: 'glib2.0', license: 'LGPL-2.1-or-later', copyrightSha256: 'a'.repeat(64), note: 'GLib *core*' },
        { package: 'libdbus-1-3', source: 'dbus', license: 'AFL-2.1 OR GPL-2.0-or-later', platforms: ['linux-x64'] },
    ],
};
const POLICY = () => validatePolicy({
    types: { 'weak-copyleft': ['LGPL-2.1-or-later'], permissive: ['AFL-2.1'] },
    allowed: [],
    sharedLibrary: { allowed: ['LGPL-2.1-or-later'], obligation: {} },
    exceptions: [{ ecosystem: 'debian', name: 'libdbus-1-3', version: '*', reason: 'reviewed', expires: '2027-06-30' }],
});


describe('validateSystemPackagesConfig', () => {
    it('fills the linkage and takes every platform of the product when none is given', () => {
        const v = validateSystemPackagesConfig({ list: 'l.json', heading: 'H' }, LABELS);
        assert.equal(v.linkage, 'shared-library');
        assert.deepEqual(v.platforms, LABELS);
        assert.deepEqual(v.intro, []);
    });

    it('keeps the section\'s platforms in the product\'s order, each once', () => {
        const v = validateSystemPackagesConfig({ list: 'l.json', heading: 'H', platforms: ['linux-arm64', 'linux-x64', 'linux-arm64'] }, LABELS);
        assert.deepEqual(v.platforms, ['linux-x64', 'linux-arm64']);
    });

    it('names the first malformed field', () => {
        const bad = (s) => () => validateSystemPackagesConfig(s, LABELS);
        assert.throws(bad(null), /"systemPackages": not an object/);
        assert.throws(bad({ heading: 'H' }), /"list" must be a path/);
        assert.throws(bad({ list: 'l.json' }), /"heading" is required/);
        assert.throws(bad({ list: 'l.json', heading: 'H', intro: 'one' }), /"intro" must be a list of paragraphs/);
        assert.throws(bad({ list: 'l.json', heading: 'H', linkage: 'build-time' }), /"linkage" must be one of/);
        assert.throws(bad({ list: 'l.json', heading: 'H', platforms: ['linux-riscv'] }), /unknown platform label\(s\) linux-riscv/);
    });
});


describe('validateSystemPackages', () => {
    it('sorts by name and fills each package\'s platforms from the section', () => {
        const list = validateSystemPackages(structuredClone(LIST), SETTINGS);
        assert.deepEqual(list.map((p) => p.package), ['libdbus-1-3', 'libglib2.0-0t64']);
        assert.deepEqual(list[1].platforms, ['linux-x64', 'linux-arm64']);
        assert.equal(list[1].copyrightSha256, 'a'.repeat(64), 'fields Legattice does not read stay for the product');
    });

    it('keeps a package\'s platforms in the section\'s order, each once, so a repeated label is not "all"', () => {
        const [p] = validateSystemPackages({ packages: [{ package: 'libfoo', source: 's', license: 'MIT', platforms: ['linux-arm64', 'linux-arm64'] }] }, SETTINGS);
        assert.deepEqual(p.platforms, ['linux-arm64']);
        const [q] = validateSystemPackages({ packages: [{ package: 'libfoo', source: 's', license: 'MIT', platforms: ['linux-arm64', 'linux-x64'] }] }, SETTINGS);
        assert.deepEqual(q.platforms, ['linux-x64', 'linux-arm64']);
    });

    it('names the entry and the field that is missing or wrong', () => {
        const bad = (packages) => () => validateSystemPackages({ packages }, SETTINGS);
        assert.throws(() => validateSystemPackages({}, SETTINGS), /foss\/system\.json: "packages" must be a non-empty list/);
        assert.throws(bad([{ package: 'Lib Foo', source: 's', license: 'MIT' }]), /packages\[0\] \(Lib Foo\): "package" must be a package name/);
        assert.throws(bad([{ package: 'libfoo', license: 'MIT' }]), /packages\[0\] \(libfoo\): "source" is required/);
        assert.throws(bad([{ package: 'libfoo', source: 's', license: 'MIT', platforms: ['win-x64'] }]), /"platforms" must list labels from linux-x64, linux-arm64/);
        assert.throws(bad([{ package: 'libfoo', source: 's', license: 'MIT' }, { package: 'libfoo', source: 's', license: 'MIT' }]), /"libfoo" is listed twice/);
    });
});


describe('collectSystemPackages, renderSystemSection, systemPackagesData', () => {
    let root;
    beforeEach(() => {
        root = fs.mkdtempSync(path.join(os.tmpdir(), 'legattice-system-'));
        fs.mkdirSync(path.join(root, 'foss'));
        fs.writeFileSync(path.join(root, 'foss', 'system.json'), JSON.stringify(LIST));
    });
    afterEach(() => fs.rmSync(root, { recursive: true, force: true }));
    const collect = (today = '2026-12-10', policy = POLICY()) => collectSystemPackages({ root, settings: SETTINGS, labels: LABELS, policy, today });

    it('judges each package as a Debian package of any version, with the shared-library rules and the policy\'s exceptions', () => {
        const { packages } = collect();
        const glib = packages.find((p) => p.item.package === 'libglib2.0-0t64');
        assert.deepEqual([glib.component.ecosystem, glib.component.version, glib.component.linkage], ['debian', '*', 'shared-library']);
        assert.ok(packages.every((p) => p.evaluation.pass), JSON.stringify(packages.map((p) => p.evaluation.problems)));
        const dbus = collect('2027-07-01').packages.find((p) => p.item.package === 'libdbus-1-3');
        assert.equal(dbus.evaluation.pass, false);
        assert.match(dbus.evaluation.problems.join('\n'), /expired on 2027-06-30/);
    });

    it('renders the heading, the product\'s paragraphs and one escaped row per package; "all" only on every platform of the section', () => {
        assert.deepEqual(renderSystemSection(collect()), [
            '## Linux bundle system libraries', '',
            'What the bundle carries.', '',
            '**Written offer.** On request.', '',
            '| Package | Source package | Licence | Platforms | Note |',
            '| --- | --- | --- | --- | --- |',
            '| libdbus-1-3 | dbus | AFL-2.1 OR GPL-2.0-or-later | linux-x64 |  |',
            '| libglib2.0-0t64 | glib2.0 | LGPL-2.1-or-later | all | GLib \\*core\\* |',
            '',
        ]);
    });

    it('gives each package and its evaluation as data', () => {
        const [dbus] = systemPackagesData(collect());
        assert.deepEqual(dbus, {
            ecosystem: 'debian', name: 'libdbus-1-3', source: 'dbus', license: 'AFL-2.1 OR GPL-2.0-or-later', linkage: 'shared-library',
            platforms: ['linux-x64'], note: null, evaluation: { pass: true, category: dbus.evaluation.category, clarified: false, problems: [] },
        });
    });
});


describe('notices command with systemPackages', () => {
    let base;
    let product;
    const read = (rel) => fs.readFileSync(path.join(product, rel), 'utf8');
    const run = () => main(['notices', '--product', product], { env: { GITHUB_STEP_SUMMARY: path.join(base, 'summary.md') }, log: () => {}, today: '2026-12-10' });
    const config = (extra) => fs.writeFileSync(path.join(product, 'foss', 'notices-config.json'), JSON.stringify({
        format: 1, product: { name: 'demo-app' }, extraComponents: 'foss/extra.json', policy: 'foss/policy.json', ...extra,
    }));

    beforeEach(() => {
        base = fs.mkdtempSync(path.join(os.tmpdir(), 'legattice-system-cmd-'));
        product = path.join(base, 'product');
        fs.mkdirSync(path.join(product, 'foss'), { recursive: true });
        fs.writeFileSync(path.join(product, 'foss', 'extra.json'), JSON.stringify({
            components: [{ name: 'tool', version: '1.0', license: 'MIT', copyrights: ['Copyright Tool'], linkage: 'linked' }],
        }));
        // A product without Cargo targets has one platform, "all": the section takes it.
        fs.writeFileSync(path.join(product, 'foss', 'system.json'), JSON.stringify({ packages: LIST.packages.map(({ platforms, ...p }) => p) }));
        const policy = POLICY();
        policy.types.permissive.push('MIT');
        policy.allowed.push('MIT');
        fs.writeFileSync(path.join(product, 'foss', 'policy.json'), JSON.stringify(policy));
    });
    afterEach(() => fs.rmSync(base, { recursive: true, force: true }));

    it('without it, warns that the policy\'s Debian exception is unused, and notices.json has no systemPackages', async () => {
        config({});
        await run();
        const data = JSON.parse(read('foss/notices.json'));
        assert.deepEqual(data.warnings, ['unused policy entry exceptions: debian:libdbus-1-3@*']);
        assert.equal('systemPackages' in data, false);
    });

    it('with it, writes the section after the components and before the licence texts, names the list as an input, and warns no more', async () => {
        config({ systemPackages: { ...SETTINGS, platforms: undefined } });
        await run();
        const md = read('THIRD-PARTY-NOTICES.md');
        assert.match(md, /from foss\/extra\.json and foss\/system\.json\. Do not edit it by hand\./);
        const at = md.indexOf('## Linux bundle system libraries');
        assert.ok(at > md.indexOf('tool 1.0') && at < md.indexOf('## Licence texts'), md);
        const data = JSON.parse(read('foss/notices.json'));
        assert.deepEqual(data.warnings, []);
        assert.deepEqual(data.systemPackages.map((p) => p.name), ['libdbus-1-3', 'libglib2.0-0t64']);
        assert.deepEqual(data.components.map((c) => c.name), ['tool'], 'system packages are not components: SBOM and gate readers stay as they are');
    });

    it('says on the run\'s page when a system package does not pass the policy, not only in notices.json', async () => {
        config({ systemPackages: { ...SETTINGS, platforms: undefined } });
        await main(['notices', '--product', product, '--today', '2027-07-01'], { env: { GITHUB_STEP_SUMMARY: path.join(base, 'summary.md') }, log: () => {}, today: '2026-12-10' });
        assert.match(fs.readFileSync(path.join(base, 'summary.md'), 'utf8'), /\*\*Policy:\*\* 1 component\(s\) do not pass the policy .*: libdbus-1-3 \(system package\)/);
    });

    it('refuses malformed settings when they are read, and accepts a product that lists only system packages', async () => {
        fs.writeFileSync(path.join(product, 'foss', 'notices-config.json'), JSON.stringify({ format: 1, product: { name: 'demo-app' }, systemPackages: { list: 'foss/system.json' } }));
        await assert.rejects(run(), /"systemPackages": "heading" is required/);
        fs.writeFileSync(path.join(product, 'foss', 'notices-config.json'), JSON.stringify({ format: 1, product: { name: 'demo-app' }, systemPackages: { list: 'foss/system.json', heading: 'H' } }));
        await run();
        assert.deepEqual(JSON.parse(read('foss/notices.json')).systemPackages.length, 2);
    });
});
