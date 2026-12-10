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
// Tests of the notices inside what a product makes:
// src/notices/embedded.mjs and the "embedded" setting of the
// notices command.
//**************************************************************

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { BlockedError, main } from '../../src/scan/cli.mjs';
import { EmbeddedError, renderEmbedded, selectEmbedded, validateEmbeddedConfig } from '../../src/notices/embedded.mjs';
import { validateConfig } from '../../src/notices/notices.mjs';

/** `texts` of a notices.json: key -> body. */
const TEXTS = {
    'MIT-katex': 'MIT text of katex',
    'MIT-a': 'MIT text of a',
    'MIT-b': 'MIT text of b',
    'MIT-other': 'MIT text of other',
    'OFL-1.1': 'SIL OPEN FONT LICENSE',
    'quote-1': 'Font: SIL Open Font License',
    shared: 'shared text',
    crlf: 'line one\r\nline two\r\n',
};
const FRAME = { output: 'out/notices.txt', header: ['Notices', ''], footer: ['', 'Our own styles: see our licence.'], forbidden: ['*/', '</style'] };

/** A component of notices.json. */
const component = ({ name, version = '1.0.0', ecosystem = 'npm', texts, copyrights = [`Copyright ${name} authors`], repository = null }) => ({
    ecosystem, name, version, used: ['MIT'], repository, copyrights,
    texts: texts ?? [{ id: 'MIT', source: 'package', file: 'LICENSE', key: `MIT-${name}` }],
    additions: [],
});
/** A notice addition of such a component. */
const addition = ({ licences, copyrights = [], texts = [], quotes = [] }) => ({ topic: 'LT-cb1928bbb9', licences, copyrights, texts, quotes, unquoted: [] });
const lock = (packages) => ({ packages: Object.fromEntries(Object.entries(packages).map(([k, version]) => [k, { version }])) });
const listed = (lockKey, material = 'x', topics = []) => ({ lockKey, material, topics });
const render = (selected, texts = TEXTS) => renderEmbedded(selected.map((s) => ({ additions: [], ...s })), texts, FRAME);


describe('validateEmbeddedConfig', () => {
    it('fills header, footer, forbidden and topics, and keeps the order', () => {
        assert.deepEqual(validateEmbeddedConfig([{ output: 'a.txt', components: [{ lockKey: 'node_modules/a', material: 'm' }] }], { npm: true }), [
            { output: 'a.txt', header: [], footer: [], forbidden: [], components: [{ lockKey: 'node_modules/a', material: 'm', topics: [] }] },
        ]);
    });

    it('names the first malformed field', () => {
        const ok = { output: 'a.txt', components: [{ lockKey: 'node_modules/a', material: 'm' }] };
        const bad = (list, has = { npm: true }) => () => validateEmbeddedConfig(list, has);
        assert.throws(bad([]), /"embedded": must be a non-empty list/);
        assert.throws(bad([ok], { npm: false }), /needs "npm"/);
        assert.throws(bad([{ ...ok, output: '' }]), /\[0\]: "output" must be a path/);
        assert.throws(bad([ok, ok]), /\[1\]: "a\.txt" is named twice/);
        assert.throws(bad([{ ...ok, header: 'x' }]), /"header" must be a list of lines/);
        assert.throws(bad([{ ...ok, forbidden: [''] }]), /"forbidden" must be a list of strings/);
        assert.throws(bad([{ ...ok, components: [] }]), /"components" must be a non-empty list/);
        assert.throws(bad([{ ...ok, components: [{ lockKey: 'a', material: 'm' }] }]), /components\[0\]: needs "lockKey"/);
        assert.throws(bad([{ ...ok, components: [{ lockKey: 'node_modules/a', material: '' }] }]), /needs "lockKey" .* and "material"/);
        assert.throws(bad([{ ...ok, components: [{ lockKey: 'node_modules/a', material: 'm', topics: ['OFL-1.1'] }] }]), /"topics" of node_modules\/a/);
    });

    it('is checked with the settings, and a second check of checked settings keeps them', () => {
        const config = validateConfig({ format: 1, product: { name: 'p' }, npm: { lockfile: 'l.json', manifest: 'p.json' }, embedded: [{ output: 'a.txt', components: [listed('node_modules/a')] }] });
        assert.deepEqual(validateConfig(config).embedded, config.embedded);
        assert.throws(() => validateConfig({ format: 1, product: { name: 'p' }, extraComponents: 'e.json', embedded: [{ output: 'a.txt', components: [listed('node_modules/a')] }] }), /needs "npm"/);
    });
});


describe('selectEmbedded', () => {
    const components = [component({ name: 'katex' }), component({ name: 'other' }), component({ name: 'katex', ecosystem: 'cargo' })];

    it('matches by name and locked version, in the order of the list', () => {
        const picked = selectEmbedded(components, [listed('node_modules/other', 'b'), listed('node_modules/katex', 'a')], lock({ 'node_modules/other': '1.0.0', 'node_modules/katex': '1.0.0' }), 'o');
        assert.deepEqual(picked.map((p) => [p.component.name, p.component.ecosystem, p.material]), [['other', 'npm', 'b'], ['katex', 'npm', 'a']]);
    });

    it('tells two installed copies of one package apart by the version the lock file gives, scoped ones too', () => {
        const both = [component({ name: 'katex', version: '0.1.0' }), component({ name: 'katex', version: '0.2.0' })];
        const locked = lock({ 'node_modules/katex': '0.2.0', 'node_modules/rehype-katex/node_modules/katex': '0.1.0' });
        assert.equal(selectEmbedded(both, [listed('node_modules/katex')], locked, 'o')[0].component.version, '0.2.0');
        assert.equal(selectEmbedded(both, [listed('node_modules/rehype-katex/node_modules/katex')], locked, 'o')[0].component.version, '0.1.0');
        const scoped = [component({ name: '@scope/pkg', version: '2.0.0' }), component({ name: '@scope/pkg', version: '1.0.0' })];
        const scopedLock = lock({ 'node_modules/@scope/pkg': '2.0.0', 'node_modules/host/node_modules/@scope/pkg': '1.0.0' });
        assert.equal(selectEmbedded(scoped, [listed('node_modules/host/node_modules/@scope/pkg')], scopedLock, 'o')[0].component.version, '1.0.0');
    });

    it('fails for a package that is not shipped or not in the lock file, naming the output', () => {
        assert.throws(() => selectEmbedded(components, [listed('node_modules/missing')], lock({ 'node_modules/missing': '1.0.0' }), 'o.txt'),
            (e) => e instanceof EmbeddedError && /^o\.txt: "node_modules\/missing" is not a shipped npm package/.test(e.message));
        assert.throws(() => selectEmbedded(components, [listed('node_modules/katex')], {}, 'o'), /not a shipped npm package/);
    });

    it('picks the notice additions a component names by topic, and fails for one it does not have', () => {
        const fonts = addition({ licences: ['OFL-1.1'] });
        const katex = { ...component({ name: 'katex' }), additions: [fonts] };
        const locked = lock({ 'node_modules/katex': '1.0.0' });
        assert.deepEqual(selectEmbedded([katex], [listed('node_modules/katex', 'fonts', [fonts.topic])], locked, 'o')[0].additions, [fonts]);
        assert.throws(() => selectEmbedded([katex], [listed('node_modules/katex', 'fonts', ['LT-0000000000'])], locked, 'o'), /topic LT-0000000000 of "node_modules\/katex" has no notice addition/);
    });
});


describe('renderEmbedded', () => {
    it('frames the entries with the product\'s header and footer, then the texts', () => {
        const c = component({ name: 'katex', version: '0.18.2', repository: 'https://example.org/katex' });
        assert.equal(render([{ component: c, material: 'stylesheet and fonts' }]), [
            'Notices', '',
            '- katex 0.18.2 (stylesheet and fonts): MIT', '  Copyright katex authors', '  Source: https://example.org/katex',
            '', 'Our own styles: see our licence.',
            '', '---- MIT licence text (katex) ----', '', 'MIT text of katex', '',
        ].join('\n'));
    });

    it('joins the licences used with AND', () => {
        assert.match(render([{ component: { ...component({ name: 'a' }), used: ['MIT', 'OFL-1.1'] }, material: 'x' }]), /^- a 1\.0\.0 \(x\): MIT AND OFL-1\.1$/m);
    });

    it('adds the licence, copyright lines, text and excerpts of a notice addition, an excerpt labelled as one', () => {
        const fonts = addition({ licences: ['OFL-1.1'], copyrights: ['Copyright (c) 2009-2010 Design Science, Inc.'], texts: [{ id: 'OFL-1.1', key: 'OFL-1.1' }], quotes: [{ files: ['src/a.ts'], key: 'quote-1' }] });
        const text = render([{ component: component({ name: 'katex' }), material: 'fonts', additions: [fonts] }]);
        assert.match(text, /^ {2}Also: OFL-1\.1\n {4}Copyright \(c\) 2009-2010 Design Science, Inc\.$/m);
        assert.match(text, /^---- OFL-1\.1 licence text \(katex\) ----\n\nSIL OPEN FONT LICENSE$/m);
        assert.match(text, /^---- OFL-1\.1 as found in the code \(katex\) ----\n\nFont: SIL Open Font License$/m);
        const both = addition({ licences: ['OFL-1.1', 'MIT'], quotes: [{ files: ['a'], key: 'quote-1' }] });
        assert.match(render([{ component: component({ name: 'katex' }), material: 'fonts', additions: [both] }]), /^---- MIT, OFL-1\.1 as found in the code \(katex\) ----$/m);
    });

    it('prints an identical text once, naming every component that uses it, each once', () => {
        const same = [{ id: 'MIT', key: 'shared' }];
        const text = render([{ component: component({ name: 'a', texts: same }), material: 'x' }, { component: component({ name: 'b', texts: [...same, ...same] }), material: 'y' }]);
        assert.equal(text.match(/shared text/g).length, 1);
        assert.match(text, /---- MIT licence text \(a, b\) ----/);
    });

    it('normalises CRLF texts to LF, and refuses an unknown text key', () => {
        assert.doesNotMatch(render([{ component: component({ name: 'a', texts: [{ id: 'MIT', key: 'crlf' }] }), material: 'x' }]), /\r/);
        assert.throws(() => render([{ component: component({ name: 'a' }), material: 'x' }], {}), /out\/notices\.txt: notices\.json has no text "MIT-a"/);
    });

    for (const bad of ['*/', '</STYLE>']) {
        it(`refuses a text holding ${bad}, which the container forbids (any case)`, () => {
            assert.throws(() => render([{ component: component({ name: 'a', copyrights: [`Copyright ${bad}`] }), material: 'x' }]),
                (e) => e instanceof EmbeddedError && /which its container forbids/.test(e.message));
        });
    }
});


describe('notices command with embedded', () => {
    let base;
    let product;
    const file = (rel) => path.join(product, rel);
    const write = (rel, value) => fs.writeFileSync(file(rel), typeof value === 'string' ? value : JSON.stringify(value));
    const summary = () => fs.readFileSync(path.join(base, 'summary.md'), 'utf8');
    const run = (...args) => main(['notices', '--product', product, ...args], { env: { GITHUB_STEP_SUMMARY: path.join(base, 'summary.md') }, log: () => {}, today: '2026-12-10' });
    const settings = (components, extra = {}) => write('foss/notices-config.json', {
        format: 1, product: { name: 'demo-app' }, npm: { lockfile: 'package-lock.json', manifest: 'package.json' },
        embedded: [{ output: 'gen/notices.txt', header: ['Notices', ''], components }], ...extra,
    });

    beforeEach(() => {
        base = fs.mkdtempSync(path.join(os.tmpdir(), 'legattice-embedded-'));
        product = path.join(base, 'product');
        fs.mkdirSync(path.join(product, 'foss'), { recursive: true });
        fs.mkdirSync(path.join(product, 'node_modules', 'sheet'), { recursive: true });
        write('package.json', { name: 'demo-app', version: '1.0.0', dependencies: { sheet: '^2' } });
        write('package-lock.json', { lockfileVersion: 3, packages: { '': { name: 'demo-app', dependencies: { sheet: '^2' } }, 'node_modules/sheet': { version: '2.1.0', license: 'MIT' } } });
        write('node_modules/sheet/package.json', { name: 'sheet', version: '2.1.0', license: 'MIT', author: 'Sheet Author' });
        write('node_modules/sheet/LICENSE', 'MIT License\n\nCopyright (c) Sheet Author\n\nPermission is hereby granted, free of charge.\n');
    });
    afterEach(() => fs.rmSync(base, { recursive: true, force: true }));

    it('writes each embedded file beside the notices, from the same data, and --check compares it too', async () => {
        settings([listed('node_modules/sheet', 'stylesheet')], { regenerate: ['npm run notices'] });
        await run();
        const text = fs.readFileSync(file('gen/notices.txt'), 'utf8');
        assert.match(text, /^Notices\n\n- sheet 2\.1\.0 \(stylesheet\): MIT\n/);
        assert.match(text, /---- MIT licence text \(sheet\) ----/);
        await run('--check');
        write('gen/notices.txt', text.replace('stylesheet', 'other'));
        await assert.rejects(run('--check'), (e) => e instanceof BlockedError && /out of date: gen\/notices\.txt/.test(e.message));
        assert.match(summary(), /```sh\nnpm run notices\n```\n\nand commit `THIRD-PARTY-NOTICES\.md`, `foss\/notices\.json`, `gen\/notices\.txt`\./);
    });

    it('fails without writing anything when a listed package is not shipped', async () => {
        settings([listed('node_modules/gone')]);
        await assert.rejects(run(), (e) => e instanceof BlockedError && /gen\/notices\.txt: "node_modules\/gone" is not a shipped npm package/.test(e.message));
        assert.equal(fs.existsSync(file('THIRD-PARTY-NOTICES.md')), false);
        assert.match(summary(), /\*\*Embedded notices:\*\* gen\/notices\.txt: "node_modules\/gone"/);
    });
});
