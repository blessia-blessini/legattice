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
// The notices command end to end (src/notices/notices.mjs through
// src/scan/cli.mjs): a made-up Cargo product in a temporary folder,
// `cargo metadata` replaced by its output.
//
// The case that made it: serialport 4.8.1 declares MPL-2.0 and
// ships only the two-line MPL Exhibit A as LICENSE.txt, while its
// deny.toml names Apache-2.0 and its CHANGELOG.md says it was once
// LGPLv3. ORT's plain-text notices printed Apache-2.0 and LGPL-3.0
// texts and no MPL text. The notices must carry the full MPL-2.0
// text and where the source of exactly 4.8.1 is -- and nothing of
// what was only detected.
//**************************************************************

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { BlockedError, main, UsageError } from '../../src/scan/cli.mjs';
import { renderNoticesSummary } from '../../src/notices/render.mjs';
import { introParagraphs, licenceTypes, productIsGplFamily, validateConfig, validateExtraComponents } from '../../src/notices/notices.mjs';

const CRATES_IO = 'registry+https://github.com/rust-lang/crates.io-index';
const EXHIBIT_A = [
    'This Source Code Form is subject to the terms of the Mozilla Public',
    'License, v. 2.0. If a copy of the MPL was not distributed with this',
    'file, You can obtain one at http://mozilla.org/MPL/2.0/.',
].join('\n');
const MIT_TEXT = [
    'Copyright (c) 2020 Jane Doe',
    '',
    'Permission is hereby granted, free of charge, to any person obtaining a copy of this software, subject to the following conditions:',
    'The above copyright notice and this permission notice shall be included in all copies.',
].join('\n');

/** A crate folder with these files, inside the made-up registry. */
function crate(registry, name, version, files) {
    const dir = path.join(registry, `${name}-${version}`);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'Cargo.toml'), `[package]\nname = "${name}"\n`);
    for (const [rel, text] of Object.entries(files)) {
        fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
        fs.writeFileSync(path.join(dir, rel), text);
    }
    return dir;
}

/** `cargo metadata` of the product: app -> serialport, app -> anyhow. */
function metadataFor(registry) {
    const pkg = (name, version, license, authors, repository) => ({
        id: `${CRATES_IO}#${name}@${version}`, name, version, source: CRATES_IO, license, authors, repository,
        manifest_path: path.join(registry, `${name}-${version}`, 'Cargo.toml'), targets: [{ kind: ['lib'] }],
    });
    const packages = [
        { id: 'path+file:///product#app@0.1.0', name: 'app', version: '0.1.0', source: null, license: 'MIT', authors: [], manifest_path: '/product/Cargo.toml', targets: [{ kind: ['bin'] }] },
        pkg('serialport', '4.8.1', 'MPL-2.0', ['Bryant Mairs <bryant@example.org>'], 'https://github.com/serialport/serialport-rs'),
        pkg('anyhow', '1.0.100', 'MIT OR Apache-2.0', ['David Tolnay <dtolnay@example.org>'], 'https://github.com/dtolnay/anyhow'),
    ];
    return {
        packages,
        resolve: {
            root: packages[0].id,
            nodes: packages.map((p) => ({
                id: p.id,
                deps: p.name === 'app' ? packages.slice(1).map((d) => ({ pkg: d.id, dep_kinds: [{ kind: null, target: null }] })) : [],
            })),
        },
    };
}

describe('notices command (serialport 4.8.1, MPL-2.0)', () => {
    let base;
    let product;
    let registry;
    let logs;
    const log = (line) => logs.push(line);
    // A summary file of the test's own: never the GITHUB_STEP_SUMMARY of the CI job running the tests.
    const run = (...args) => main(['notices', '--product', product, ...args], {
        env: { GITHUB_STEP_SUMMARY: path.join(base, 'summary.md') },
        log, today: '2026-12-07', cargoMetadata: async () => metadataFor(registry),
    });
    const summary = () => fs.readFileSync(path.join(base, 'summary.md'), 'utf8');
    const lastSummary = () => summary().split('## Legattice third-party notices').at(-1);
    const read = (rel) => fs.readFileSync(path.join(product, rel), 'utf8');
    const writeConfig = (config) => {
        fs.mkdirSync(path.join(product, 'foss'), { recursive: true });
        fs.writeFileSync(path.join(product, 'foss', 'notices-config.json'), JSON.stringify(config));
    };
    const CONFIG = { format: 1, product: { name: 'demo-cli', licence: 'MIT OR Apache-2.0' }, cargo: { manifests: ['Cargo.toml'] } };

    beforeEach(() => {
        base = fs.mkdtempSync(path.join(os.tmpdir(), 'legattice-notices-'));
        product = path.join(base, 'product');
        registry = path.join(base, 'registry');
        fs.mkdirSync(product);
        logs = [];
        crate(registry, 'serialport', '4.8.1', {
            'LICENSE.txt': EXHIBIT_A,
            'deny.toml': '[licenses]\nallow = ["Apache-2.0", "MIT", "MPL-2.0"]\n',
            'CHANGELOG.md': '## 3.0.0\n- Software license has changed from LGPLv3+ to MPL-2.0.\n',
            'src/lib.rs': '// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.\n',
        });
        crate(registry, 'anyhow', '1.0.100', { 'LICENSE-MIT': MIT_TEXT });
        writeConfig(CONFIG);
    });
    afterEach(() => fs.rmSync(base, { recursive: true, force: true }));

    it('reproduces the full MPL-2.0 text and the source of exactly 4.8.1', async () => {
        await run();
        const md = read('THIRD-PARTY-NOTICES.md');
        const section = md.slice(md.indexOf('### serialport 4.8.1'), md.indexOf('\n### ', md.indexOf('### serialport 4.8.1') + 1));
        assert.match(section, /- Licence: MPL-2\.0\n/);
        assert.match(section, /- Source code of this version: https:\/\/static\.crates\.io\/crates\/serialport\/serialport-4\.8\.1\.crate\n/);
        assert.match(section, /- Licence text \(MPL-2\.0\): \[text-[0-9a-f]{8}\]\(#text-[0-9a-f]{8}\), standard text/);
        assert.equal(md.split('Mozilla Public License Version 2.0').length - 1, 1, 'the full MPL text, once');
        assert.match(md, /Weak copyleft, MPL-2\.0: serialport 4\.8\.1\./);
    });

    it('prints nothing that was only detected: no Apache-2.0 under serialport, no LGPL text at all', async () => {
        await run();
        const md = read('THIRD-PARTY-NOTICES.md');
        assert.doesNotMatch(md, /GNU LESSER GENERAL PUBLIC LICENSE|LGPL/);
        assert.doesNotMatch(md, /Apache License/);
        const data = JSON.parse(read('foss/notices.json'));
        const serialport = data.components.find((c) => c.name === 'serialport');
        assert.deepEqual(serialport.used, ['MPL-2.0']);
        assert.deepEqual(serialport.texts.map((t) => [t.id, t.source]), [['MPL-2.0', 'standard']]);
        assert.match(data.texts[serialport.texts[0].key], /^Mozilla Public License Version 2\.0/);
        assert.equal(serialport.sourceOffer, 'https://static.crates.io/crates/serialport/serialport-4.8.1.crate');
    });

    it('takes the package\'s own text for a per-copy licence, and gives no source offer for a permissive one', async () => {
        await run();
        const anyhow = JSON.parse(read('foss/notices.json')).components.find((c) => c.name === 'anyhow');
        assert.deepEqual(anyhow.used, ['MIT'], 'without a policy, the OR option whose text the package ships');
        assert.deepEqual(anyhow.texts.map((t) => [t.id, t.source, t.file]), [['MIT', 'package', 'LICENSE-MIT']]);
        assert.deepEqual(anyhow.copyrights, ['Copyright (c) 2020 Jane Doe']);
        assert.equal(anyhow.sourceOffer, null);
    });

    it('checks the committed files: up to date, then out of date after an edit', async () => {
        await run();
        await run('--check');
        assert.match(logs.at(-1), /are up to date \(2 components\)/);
        fs.appendFileSync(path.join(product, 'THIRD-PARTY-NOTICES.md'), 'edited\n');
        await assert.rejects(run('--check'), (e) => e instanceof BlockedError && /out of date: THIRD-PARTY-NOTICES\.md/.test(e.message));
        // The job summary says it too, once per run: written, up to date, failed.
        const parts = summary().split('## Legattice third-party notices').slice(1);
        assert.equal(parts.length, 3);
        assert.match(parts[0], /\*\*Result:\*\* wrote THIRD-PARTY-NOTICES\.md and foss\/notices\.json \(2 components\)/);
        assert.match(parts[1], /\*\*Result:\*\* THIRD-PARTY-NOTICES\.md and foss\/notices\.json are up to date \(2 components\)/);
        assert.match(parts[2], /\*\*Failed:\*\* out of date: THIRD-PARTY-NOTICES\.md/);
    });

    it('writes under --out-dir and leaves the product alone', async () => {
        const out = path.join(base, 'out');
        await run('--out-dir', out);
        assert.ok(fs.existsSync(path.join(out, 'THIRD-PARTY-NOTICES.md')));
        assert.ok(fs.existsSync(path.join(out, 'foss', 'notices.json')));
        assert.ok(!fs.existsSync(path.join(product, 'THIRD-PARTY-NOTICES.md')));
    });

    it('names the file where the product keeps the additions, also when a scan\'s copy is given', async () => {
        const lines = [[1, 1]];
        const sha1 = crypto.createHash('sha1').update(fs.readFileSync(path.join(registry, 'serialport-4.8.1', 'src', 'lib.rs'))).digest('hex');
        const additions = {
            format: 1,
            source: { ledger: 'abc1234' },
            additions: [{
                topic: 'LT-0123456789',
                package: { id: 'Crate::serialport:4.8.1', ecosystem: 'cargo', name: 'serialport', version: '4.8.1' },
                licences: ['ISC'],
                decision: { outcome: 'accept-as', licence: 'ISC', date: '2026-12-07' },
                files: [{ path: 'src/lib.rs', sha1, lines }],
                copyrights: ['Copyright (c) 2019 Someone'],
            }],
        };
        const scanCopy = path.join(base, 'results', 'topics', 'notice-additions.json');
        fs.mkdirSync(path.dirname(scanCopy), { recursive: true });
        fs.writeFileSync(scanCopy, JSON.stringify(additions));
        writeConfig({ ...CONFIG, additions: 'foss/notice-additions.json' });
        await run('--additions', scanCopy);
        const md = read('THIRD-PARTY-NOTICES.md');
        assert.match(md, /recorded in foss\/notice-additions\.json \(decided in the Legattice ledger at abc1234\)/);
        assert.match(md, /from Cargo\.lock and foss\/notice-additions\.json\. Do not edit it by hand\./);
        assert.doesNotMatch(md, /results[\\/]topics/);
        assert.match(md, /- Also in its code: ISC, in 1 file \(ledger decision LT-0123456789\)/);
    });

    it('treats a copyleft licence the ledger added, written by hand with "with", as copyleft with its texts', async () => {
        const sha1 = crypto.createHash('sha1').update(fs.readFileSync(path.join(registry, 'anyhow-1.0.100', 'LICENSE-MIT'))).digest('hex');
        fs.writeFileSync(path.join(product, 'foss', 'notice-additions.json'), JSON.stringify({
            format: 1,
            source: {},
            additions: [{
                topic: 'LT-0123456789',
                package: { id: 'Crate::anyhow:1.0.100', ecosystem: 'cargo', name: 'anyhow', version: '1.0.100' },
                licences: ['LGPL-2.1-only with LLVM-exception'],
                decision: { outcome: 'accept-as', licence: 'LGPL-2.1-only with LLVM-exception', date: '2026-12-07' },
                files: [{ path: 'LICENSE-MIT', sha1, lines: [[1, 1]] }],
                copyrights: [],
            }],
        }));
        writeConfig({ ...CONFIG, additions: 'foss/notice-additions.json' });
        await run();
        const anyhow = JSON.parse(read('foss/notices.json')).components.find((c) => c.name === 'anyhow');
        assert.equal(anyhow.sourceOffer, 'https://static.crates.io/crates/anyhow/anyhow-1.0.100.crate');
        assert.deepEqual(anyhow.additions[0].licences, ['LGPL-2.1-only WITH LLVM-exception']);
        assert.deepEqual(anyhow.additions[0].texts.map((t) => t.id), ['LGPL-2.1-only WITH LLVM-exception']);
        const md = read('THIRD-PARTY-NOTICES.md');
        assert.match(md, /- Licence text \(LGPL-2\.1-only WITH LLVM-exception\): \[text-[0-9a-f]{8}\]/);
        assert.match(md, /Weak copyleft, LGPL-2\.1-only WITH LLVM-exception: anyhow 1\.0\.100\./);
    });

    it('writes nothing when an addition was decided on other file content', async () => {
        const additions = {
            format: 1,
            source: {},
            additions: [{
                topic: 'LT-0123456789',
                package: { id: 'Crate::serialport:4.8.1', ecosystem: 'cargo', name: 'serialport', version: '4.8.1' },
                licences: ['ISC'],
                decision: { outcome: 'accept-as', licence: 'ISC', date: '2026-12-07' },
                files: [{ path: 'src/lib.rs', sha1: '0'.repeat(40), lines: [[1, 1]] }],
                copyrights: [],
            }],
        };
        fs.writeFileSync(path.join(product, 'foss', 'notice-additions.json'), JSON.stringify(additions));
        writeConfig({ ...CONFIG, additions: 'foss/notice-additions.json' });
        await assert.rejects(run(), (e) => e instanceof BlockedError && /do not match the installed packages/.test(e.message));
        assert.ok(logs.some((l) => /^::error title=Notice addition::.*differs from the file the decision was made on/.test(l)));
        assert.ok(!fs.existsSync(path.join(product, 'THIRD-PARTY-NOTICES.md')));
    });

    it('leaves out an addition for a version no longer shipped: warns, records it, and does not fail', async () => {
        const additions = {
            format: 1,
            source: {},
            additions: [{
                topic: 'LT-0123456789',
                package: { id: 'Crate::serialport:0.0.1', ecosystem: 'cargo', name: 'serialport', version: '0.0.1' },
                licences: ['ISC'],
                decision: { outcome: 'accept-as', licence: 'ISC', date: '2026-12-07' },
                files: [{ path: 'src/lib.rs', sha1: '0'.repeat(40), lines: [[1, 1]] }],
                copyrights: [],
            }],
        };
        fs.writeFileSync(path.join(product, 'foss', 'notice-additions.json'), JSON.stringify(additions));
        writeConfig({ ...CONFIG, additions: 'foss/notice-additions.json' });
        await run();
        const expected = 'unused notice addition LT-0123456789 (cargo:serialport@0.0.1): that version is no longer shipped,'
            + ' so this addition is left out of the notices; scan the new version with Legattice and update the'
            + " product's notice-additions.json";
        assert.ok(logs.includes(`::warning title=Notices::${expected}`), logs.join('\n'));
        const notices = JSON.parse(read('foss/notices.json'));
        assert.deepEqual(notices.unusedAdditions, [expected]);
        assert.deepEqual(notices.components.flatMap((c) => c.additions), []);
        assert.doesNotMatch(read('THIRD-PARTY-NOTICES.md'), /LT-0123456789/);
    });

    it('warns about a copyleft component whose source location is unknown', async () => {
        fs.writeFileSync(path.join(product, 'extra.json'), JSON.stringify({
            components: [{ name: 'libfoo', version: '1.0', license: 'LGPL-2.1-only', copyrights: ['Copyright Foo'], linkage: 'linked' }],
        }));
        writeConfig({ ...CONFIG, extraComponents: 'extra.json' });
        await run();
        assert.ok(logs.some((l) => /^::warning title=Notices::other:libfoo@1\.0: copyleft licence, but no source location/.test(l)));
    });

    it('treats a copyleft licence with an exception as copyleft, also when no component uses it without one', async () => {
        fs.writeFileSync(path.join(product, 'extra.json'), JSON.stringify({
            components: [
                { name: 'libbar', version: '2.0', license: 'LGPL-2.1-only WITH LLVM-exception', copyrights: ['Copyright Bar'], linkage: 'linked' },
                { name: 'libbaz', version: '3.0', license: 'LGPL-2.1-only WITH LLVM-exception', copyrights: ['Copyright Baz'], linkage: 'linked', sourceArchive: 'https://example.org/libbaz-3.0.tar.gz' },
            ],
        }));
        writeConfig({ ...CONFIG, extraComponents: 'extra.json' });
        await run();
        assert.ok(logs.some((l) => /^::warning title=Notices::other:libbar@2\.0: copyleft licence, but no source location/.test(l)));
        const libbaz = JSON.parse(read('foss/notices.json')).components.find((c) => c.name === 'libbaz');
        assert.equal(libbaz.sourceOffer, 'https://example.org/libbaz-3.0.tar.gz');
        assert.match(read('THIRD-PARTY-NOTICES.md'), /Weak copyleft, LGPL-2\.1-only WITH LLVM-exception: libbar 2\.0, libbaz 3\.0\./);
    });

    it('judges a policy exception\'s expiry on the day --today gives', async () => {
        fs.writeFileSync(path.join(product, 'foss', 'policy.json'), JSON.stringify({
            allowed: ['MIT', 'Apache-2.0'],
            types: { permissive: ['MIT', 'Apache-2.0'] },
            exceptions: [{ ecosystem: 'cargo', name: 'serialport', version: '4.8.1', reason: 'not yet in the policy', expires: '2026-12-31' }],
        }));
        writeConfig({ ...CONFIG, policy: 'foss/policy.json' });
        const problems = () => JSON.parse(read('foss/notices.json')).components.find((c) => c.name === 'serialport').evaluation.problems;
        await run();
        assert.deepEqual(problems(), []);
        await run('--today', '2027-01-01');
        assert.match(problems().join('\n'), /expired on 2026-12-31/);
        // Not only in notices.json: the run says it too.
        assert.ok(logs.some((l) => /^::warning title=Policy::1 component\(s\) do not pass the policy .*: serialport 4\.8\.1$/.test(l)),
            logs.join('\n'));
        // Also on the run's page, not only as an annotation.
        assert.match(lastSummary(), /### Warnings \(\d+\)[\s\S]*- \*\*Policy:\*\* 1 component\(s\) do not pass the policy .*: serialport 4\.8\.1/);
    });

    it('says when the settings name an additions file that does not exist, and still writes the notices', async () => {
        writeConfig({ ...CONFIG, additions: 'foss/notice-additions.json' });
        await run();
        assert.ok(logs.some((l) => /^::warning title=Notices::the settings name "additions": foss\/notice-additions\.json, which does not exist/.test(l)),
            logs.join('\n'));
        assert.match(lastSummary(), /- \*\*Notices:\*\* the settings name "additions": foss\/notice-additions\.json, which does not exist/);
        assert.ok(fs.existsSync(path.join(product, 'THIRD-PARTY-NOTICES.md')));
    });

    it('stops on a missing or malformed settings file, naming it', async () => {
        fs.rmSync(path.join(product, 'foss', 'notices-config.json'));
        await assert.rejects(run(), (e) => e instanceof UsageError && /notices-config\.json not found/.test(e.message));
        writeConfig({ format: 1 });
        await assert.rejects(run(), (e) => e instanceof UsageError && /"product\.name" is required/.test(e.message));
    });
});


describe('validateConfig', () => {
    const ok = { format: 1, product: { name: 'p' }, cargo: { manifests: ['Cargo.toml'] } };

    it('fills the output paths', () => {
        assert.deepEqual(validateConfig({ ...ok }).output, { notices: 'THIRD-PARTY-NOTICES.md', data: 'foss/notices.json' });
    });

    it('names the first malformed field', () => {
        assert.throws(() => validateConfig({ ...ok, format: 2 }), /"format" must be 1/);
        assert.throws(() => validateConfig({ ...ok, cargo: { manifests: [] } }), /"cargo\.manifests"/);
        assert.throws(() => validateConfig({ ...ok, cargo: { manifests: ['Cargo.toml'], targets: [{ triple: 'x' }] } }), /"cargo\.targets"/);
        assert.throws(() => validateConfig({ ...ok, npm: { lockfile: 'package-lock.json' } }), /"npm" needs/);
        assert.throws(() => validateConfig({ ...ok, intro: 'one paragraph' }), /"intro" must be a list/);
        assert.throws(() => validateConfig({ format: 1, product: { name: 'p' } }), /nothing to list/);
    });
});

describe('validateExtraComponents', () => {
    const good = { name: 'libwebkit2gtk', version: '2.44', license: 'LGPL-2.1-or-later', linkage: 'shared-library' };

    it('returns the components of a complete file', () => {
        const extra = { components: [good, { ...good, name: 'x', platforms: ['linux'], copyrights: ['Copyright X'], sourceArchive: null }] };
        assert.equal(validateExtraComponents(extra, ['linux', 'windows']).length, 2);
    });

    it('names the entry and the field that is missing or wrong, instead of printing "undefined" in the notices', () => {
        const fails = (component, re, labels = ['linux']) => assert.throws(
            () => validateExtraComponents({ components: [good, component] }, labels), re);
        fails({ ...good, version: undefined }, /components\[1\] \(libwebkit2gtk\): "version" is required/);
        fails({ ...good, linkage: undefined }, /"linkage" must be one of linked, build-time, shared-library, separate-program/);
        fails({ ...good, linkage: 'static' }, /"linkage" must be one of/);
        fails({ ...good, copyrights: 'Copyright X' }, /"copyrights" must be a list of lines/);
        fails({ ...good, platforms: [] }, /"platforms" must be "all" or a list/);
        assert.throws(() => validateExtraComponents({}, ['all']), /needs "components"/);
    });

    it('refuses a platform label the product does not have, which would drop the component silently', () => {
        assert.throws(() => validateExtraComponents({ components: [{ ...good, platforms: ['macos'] }] }, ['linux', 'windows']),
            /unknown platform label\(s\) macos; the product's are linux, windows/);
    });
});


describe('introParagraphs', () => {
    it('says who the product is, what it lists and which inputs made it', () => {
        const config = validateConfig({ format: 1, product: { name: 'P', licence: 'MIT' }, cargo: { manifests: ['Cargo.toml'] } });
        const [licence, lists, made] = introParagraphs(config, null);
        assert.equal(licence, 'P is licensed under MIT.');
        assert.match(lists, /^P includes the third-party components listed below\./);
        assert.equal(made, 'This file is generated by Legattice (command `notices`) from Cargo.lock. Do not edit it by hand.');
    });

    it('keeps the product\'s own paragraphs, then names every input', () => {
        const config = validateConfig({
            format: 1, product: { name: 'P' }, intro: ['Own.'], cargo: { manifests: ['Cargo.toml'] },
            npm: { lockfile: 'package-lock.json', manifest: 'package.json' }, extraComponents: 'foss/extra.json',
        });
        assert.deepEqual(introParagraphs(config, 'foss/notice-additions.json'), [
            'Own.',
            'This file is generated by Legattice (command `notices`) from Cargo.lock, package-lock.json, foss/extra.json and foss/notice-additions.json. Do not edit it by hand.',
        ]);
    });
});


describe('licenceTypes', () => {
    it('takes the policy\'s types first, then Legattice\'s licence classes', () => {
        const policy = { types: { permissive: ['OFL-1.1'] } };
        assert.deepEqual(licenceTypes(policy, ['OFL-1.1', 'MPL-2.0', 'LGPL-2.1-only', 'GPL-3.0-only', 'MIT', 'LicenseRef-x-patent']), {
            'OFL-1.1': 'permissive', 'MPL-2.0': 'weak-copyleft', 'LGPL-2.1-only': 'weak-copyleft', 'GPL-3.0-only': 'strong-copyleft', MIT: 'permissive',
        });
    });

    it('keys a licence with an exception by the licence alone, where every reader looks it up', () => {
        assert.deepEqual(licenceTypes(null, ['GPL-3.0-or-later WITH GCC-exception-3.1', 'LGPL-2.1-or-later with Classpath-exception-2.0']), {
            'GPL-3.0-or-later': 'strong-copyleft', 'LGPL-2.1-or-later': 'weak-copyleft',
        });
    });
});


describe('productIsGplFamily', () => {
    it('is true when one licence of the product is GPL, LGPL or AGPL', () => {
        assert.equal(productIsGplFamily('AGPL-3.0-or-later'), true);
        assert.equal(productIsGplFamily('MIT OR LGPL-2.1-only'), true);
        assert.equal(productIsGplFamily('MIT OR Apache-2.0'), false);
        assert.equal(productIsGplFamily(undefined), false);
        assert.equal(productIsGplFamily('not an ( expression'), false);
    });
});


describe('renderNoticesSummary (the job summary of the notices command)', () => {
    it('lists errors before warnings, each with its title, and escapes Markdown', () => {
        const md = renderNoticesSummary({
            failed: '1 notice addition(s) do not match',
            notes: [
                { level: 'warning', title: 'Notices', message: 'no source for <libfoo> | 1.0' },
                { level: 'error', title: 'Notice addition', message: 'file src/a.c differs' },
            ],
        });
        assert.match(md, /^## Legattice third-party notices\n\n\*\*Failed:\*\* 1 notice addition\(s\) do not match\n/);
        assert.ok(md.indexOf('### Errors (1)') < md.indexOf('### Warnings (1)'), md);
        assert.match(md, /- \*\*Notice addition:\*\* file src\/a\.c differs/);
        assert.match(md, /- \*\*Notices:\*\* no source for \<libfoo\> \\| 1\.0/);
    });

    it('says plainly when there was nothing to warn about', () => {
        const md = renderNoticesSummary({ outcome: 'wrote X (3 components)' });
        assert.match(md, /\*\*Result:\*\* wrote X \(3 components\)\n\nNo warnings\.\n/);
        assert.doesNotMatch(md, /### /);
    });
});
