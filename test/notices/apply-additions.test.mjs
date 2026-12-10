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

/// Tests of apply-additions.mjs: the ledger's notice additions in the notices.

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { each } from './each.mjs';
import {
    attachAdditions, decodeText, MAX_MERGE_GAP, MAX_QUOTE_LINE_LENGTH, MAX_QUOTE_LINES, quoteLines, quoteRanges, readInside, validateAdditions,
} from '../../src/notices/apply-additions.mjs';
import { renderAddition, renderNotices, additionsIntro } from '../../src/notices/render.mjs';
/** Two build targets of a made-up product. */
const TARGETS = Object.freeze([{ triple: 'x86_64-unknown-linux-gnu', label: 'linux-x64' }, { triple: 'aarch64-apple-darwin', label: 'macos-arm64' }]);

const sha1 = (text) => crypto.createHash('sha1').update(Buffer.from(text)).digest('hex');
const HEADER = '; Copyright (c) 2005 x264 project\n;\n; Permission to use, copy, modify, and/or distribute this software\n; for any purpose with or without fee is hereby granted.\nsection .text\n';
const POLICY = { allowed: ['ISC', 'MIT', 'OFL-1.1'], denied: ['GPL-2.0-only'], obligation: {}, allowedExceptions: [] };
const STANDARD = { ISC: 'ISC standard text', MIT: 'MIT standard text' };

/** One well-formed addition; `over` replaces fields. */
const addition = (over = {}) => ({
    topic: 'LT-0123456789',
    package: { id: 'Crate::demo:1.0.0', ecosystem: 'cargo', name: 'demo', version: '1.0.0' },
    licences: ['ISC'],
    decision: { outcome: 'accept-as', licence: 'ISC', date: '2026-10-28' },
    files: [{ path: 'src/x86inc.asm', sha1: sha1(HEADER), lines: [[3, 4]] }],
    copyrights: ['Copyright (c) 2005 x264 project'],
    ...over,
});
const data = (...additions) => ({ format: 1, source: { product: { repository: 'owner/product', ref: 'v1' }, date: '2026-10-28', legattice: null, run: null }, additions });
/** An inventory entry for crate demo 1.0.0 installed in /reg/demo. */
const entry = (version = '1.0.0') => ({ component: { ecosystem: 'cargo', name: 'demo', version, linkage: 'linked', dir: path.join('/reg', 'demo') } });
/** readFile over a map of package-relative paths. */
const files = (map) => (dir, rel) => (Object.hasOwn(map, rel) ? Buffer.from(map[rel]) : null);


describe('validateAdditions', () => {
    it('accepts a well-formed file, with dots inside names', () => {
        assert.doesNotThrow(() => validateAdditions(data(addition())));
        const dotted = addition({ files: [{ path: '.github/a..b/x.rs', sha1: sha1(''), lines: [[1, 1]] }] });
        assert.doesNotThrow(() => validateAdditions(data(dotted)));
    });

    each([
        ['a wrong format', { ...data(addition()), format: 2 }, /"format"/],
        ['no list', { format: 1 }, /"additions" must be a list/],
        ['a bad topic id', data(addition({ topic: 'LT-xyz' })), /"topic"/],
        ['a topic twice', data(addition(), addition()), /listed twice/],
        ['a package without version', data(addition({ package: { ecosystem: 'cargo', name: 'demo' } })), /"package"/],
        ['no licences', data(addition({ licences: [] })), /"licences"/],
        ['no files', data(addition({ files: [] })), /"files"/],
        ['a path leaving the package', data(addition({ files: [{ path: '../evil', sha1: sha1(''), lines: [[1, 1]] }] })), /stay inside the package/],
        ['an absolute path', data(addition({ files: [{ path: '/etc/passwd', sha1: sha1(''), lines: [[1, 1]] }] })), /stay inside the package/],
        ...['a/../b', './a', 'a/./b', 'x/..', 'C:foo', 'C:/x', 'a\\b', '\\\\server\\share', 'a//b', 'a/'].map((p) =>
            [`the path ${JSON.stringify(p)}`, data(addition({ files: [{ path: p, sha1: sha1(''), lines: [[1, 1]] }] })), /stay inside the package/]),
        ['a file without SHA-1', data(addition({ files: [{ path: 'a', sha1: null, lines: [[1, 1]] }] })), /needs its SHA-1/],
        ['an inverted range', data(addition({ files: [{ path: 'a', sha1: sha1(''), lines: [[5, 2]] }] })), /"lines"/],
        ['line 0', data(addition({ files: [{ path: 'a', sha1: sha1(''), lines: [[0, 2]] }] })), /"lines"/],
        ['copyrights not a list', data(addition({ copyrights: 'x' })), /"copyrights"/],
        ['two licences in one entry', data(addition({ licences: ['MIT OR ISC'] })), /"licences": "MIT OR ISC" is not a single licence/],
        ['a malformed licence', data(addition({ licences: ['MIT WITH'] })), /"licences"/],
    ])('refuses %s', (_, bad, message) => {
        assert.throws(() => validateAdditions(bad), message);
    });

    it('writes each licence in the form every lookup uses, whatever the case or spacing of "with"', () => {
        const file = validateAdditions(data(addition({ licences: ['LGPL-2.1-only  with LLVM-exception', ' ISC '] })));
        assert.deepEqual(file.additions[0].licences, ['LGPL-2.1-only WITH LLVM-exception', 'ISC']);
    });
});


describe('decodeText', () => {
    it('reads UTF-8, refuses binary, and maps Windows-1252 quotes instead of control characters', () => {
        assert.equal(decodeText(Buffer.from('Grüße')), 'Grüße');
        assert.equal(decodeText(Buffer.from([0x41, 0x00, 0x42])), null);
        assert.equal(decodeText(Buffer.from([0x93, 0x41, 0x94, 0x20, 0x96, 0xe9])), '“A” –é');
    });
});


describe('quoteLines and quoteRanges', () => {
    const text = 'one\r\ntwo  \nthree\nfour\n';

    it('quotes lines start..end, normalised', () => {
        assert.equal(quoteLines(text, [2, 3]), 'two\nthree');
    });

    it('refuses ranges past the end, too many lines, too long a line, or blank lines only', () => {
        assert.equal(quoteLines(text, [4, 9]), null);
        const many = Array.from({ length: MAX_QUOTE_LINES + 1 }, () => 'x').join('\n');
        assert.equal(quoteLines(many, [1, MAX_QUOTE_LINES + 1]), null);
        assert.equal(quoteLines('x'.repeat(MAX_QUOTE_LINE_LENGTH + 1), [1, 1]), null);
        assert.equal(quoteLines('a\n\n\nb', [2, 3]), null);
    });

    it('merges ranges of one file that are close together, keeps ranges further apart separate', () => {
        assert.deepEqual(quoteRanges([[27, 27], [23, 23], [60, 60], [68, 72]]), [[23, 27], [60, 72]]);
        assert.deepEqual(quoteRanges([[5, 10], [10 + MAX_MERGE_GAP + 1, 30]]), [[5, 30]]);
        assert.deepEqual(quoteRanges([[5, 10], [10 + MAX_MERGE_GAP + 2, 30]]), [[5, 10], [10 + MAX_MERGE_GAP + 2, 30]]);
        assert.deepEqual(quoteRanges([[5, 10], [185, 190]]), [[5, 10], [185, 190]]);
        assert.deepEqual(quoteRanges([[1, 40], [3, 8]]), [[1, 40]]);
    });
});


describe('attachAdditions', () => {
    it('attaches a checked addition with its quoted excerpt; components without one get []', () => {
        const entries = [entry(), { component: { ecosystem: 'npm', name: 'other', version: '1', linkage: 'linked', dir: '/x' } }];
        const { problems, unused } = attachAdditions(entries, data(addition()), POLICY, STANDARD, files({ 'src/x86inc.asm': HEADER }));
        assert.deepEqual(problems, []);
        assert.deepEqual(unused, []);
        assert.deepEqual(entries[0].additions, [{
            topic: 'LT-0123456789', licences: ['ISC'], copyrights: ['Copyright (c) 2005 x264 project'],
            quotes: [{ text: '; Permission to use, copy, modify, and/or distribute this software\n; for any purpose with or without fee is hereby granted.', files: ['src/x86inc.asm'] }],
            unquoted: [], fileCount: 1,
        }]);
        assert.deepEqual(entries[1].additions, []);
    });

    it('fails on a file that differs from the one decided on, or is missing', () => {
        const changed = attachAdditions([entry()], data(addition()), POLICY, STANDARD, files({ 'src/x86inc.asm': HEADER + 'changed' }));
        assert.match(changed.problems.join('\n'), /src\/x86inc\.asm differs from the file the decision was made on/);
        const missing = attachAdditions([entry()], data(addition()), POLICY, STANDARD, files({}));
        assert.match(missing.problems.join('\n'), /is not a file inside the installed package/);
    });

    it('fails on an added licence the policy does not admit', () => {
        const { problems } = attachAdditions([entry()], data(addition({ licences: ['GPL-2.0-only'] })), POLICY, { 'GPL-2.0-only': 'GPL' }, files({ 'src/x86inc.asm': HEADER }));
        assert.match(problems.join('\n'), /GPL-2\.0-only is denied in the policy file/);
    });

    it('fails on an added licence with neither a standard text nor a quotable excerpt (a font file)', () => {
        const font = Buffer.from([0, 1, 0, 0]).toString('latin1');
        const a = addition({ licences: ['OFL-1.1'], files: [{ path: 'fonts/a.ttf', sha1: crypto.createHash('sha1').update(Buffer.from(font, 'latin1')).digest('hex'), lines: [[1, 1]] }] });
        const readFont = (dir, rel) => (rel === 'fonts/a.ttf' ? Buffer.from(font, 'latin1') : null);
        const entries = [entry()];
        const { problems } = attachAdditions(entries, data(a), POLICY, STANDARD, readFont);
        assert.match(problems.join('\n'), /no text for OFL-1\.1.*add OFL-1\.1\.txt to the product's licence texts/);
        assert.deepEqual(entries[0].additions[0].unquoted, ['fonts/a.ttf']);
        assert.deepEqual(attachAdditions([entry()], data(a), POLICY, { 'OFL-1.1': 'OFL text' }, readFont).problems, []);
    });

    it('judges an added licence with an exception by the licence and its exception, and needs both texts', () => {
        const key = 'GPL-2.0-only WITH LLVM-exception';
        const policy = { ...POLICY, allowedExceptions: ['LLVM-exception'] };
        const font = Buffer.from([0, 1]).toString('latin1');
        const a = addition({ licences: [key], files: [{ path: 'a.bin', sha1: crypto.createHash('sha1').update(Buffer.from(font, 'latin1')).digest('hex'), lines: [[1, 1]] }] });
        const read = (dir, rel) => (rel === 'a.bin' ? Buffer.from(font, 'latin1') : null);
        // Denied GPL-2.0-only stays denied with an exception the policy allows.
        assert.match(attachAdditions([entry()], data(a), policy, {}, read).problems.join('\n'), /GPL-2\.0-only WITH LLVM-exception is denied/);
        const allowed = { ...policy, denied: [], allowed: [...policy.allowed, 'GPL-2.0-only'] };
        assert.match(attachAdditions([entry()], data(a), allowed, { 'GPL-2.0-only': 'GPL' }, read).problems.join('\n'),
            /no text for GPL-2\.0-only WITH LLVM-exception: .*add LLVM-exception\.txt to/);
        assert.deepEqual(attachAdditions([entry()], data(a), allowed, { 'GPL-2.0-only': 'GPL', 'LLVM-exception': 'LLVM' }, read).problems, []);
    });

    it('names only the ranges that could not be quoted when a file is partly quoted', () => {
        const long = `${HEADER}${'\n'.repeat(20)}${'x'.repeat(MAX_QUOTE_LINE_LENGTH + 1)}\n`;
        const a = addition({ files: [{ path: 'src/x86inc.asm', sha1: sha1(long), lines: [[3, 4], [26, 26]] }] });
        const entries = [entry()];
        assert.deepEqual(attachAdditions(entries, data(a), POLICY, STANDARD, files({ 'src/x86inc.asm': long })).problems, []);
        assert.deepEqual(entries[0].additions[0].quotes.map((q) => q.files), [['src/x86inc.asm']]);
        assert.deepEqual(entries[0].additions[0].unquoted, ['src/x86inc.asm:26-26']);
    });

    it('reports an addition for a version that is not shipped as unused, not as a problem', () => {
        const { problems, unused } = attachAdditions([entry('1.1.0')], data(addition()), POLICY, STANDARD, files({}));
        assert.deepEqual(problems, []);
        assert.equal(unused.length, 1);
        assert.match(unused[0], /^unused notice addition LT-0123456789 \(cargo:demo@1\.0\.0\): that version is no longer shipped, so this addition is left out of the notices; scan the new version with Legattice and update the product's notice-additions\.json$/);
    });

    it('does nothing without a file', () => {
        const entries = [entry()];
        assert.deepEqual(attachAdditions(entries, null, POLICY, STANDARD), { problems: [], unused: [] });
        assert.deepEqual(entries[0].additions, []);
    });
});


describe('rendering additions', () => {
    const a = { topic: 'LT-0123456789', licences: ['ISC'], copyrights: ['Copyright (c) 2005 x264 project'], quotes: [{ text: 'quoted', files: ['a', 'b', 'c', 'd'] }], unquoted: ['x.map'], fileCount: 5 };

    it('lists licences, copyright lines, the standard text and each excerpt under the component', () => {
        const added = [];
        const lines = renderAddition(a, 'demo 1.0.0', STANDARD, (body, id) => { added.push([body, id]); return `text-${added.length}`; });
        assert.deepEqual(lines, [
            '- Also in its code: ISC, in 5 files (ledger decision LT-0123456789)',
            '  - Copyright (c) 2005 x264 project',
            '  - Licence text (ISC): [text-1](#text-1), standard text',
            '  - As found in a, b, c and 1 more: [text-2](#text-2)',
            '  - Not quoted (binary, minified or too long): x.map',
        ]);
        assert.deepEqual(added.map(([, ids]) => ids), [['ISC'], ['ISC (as found in the code)']]);
    });

    it('prints an added licence with an exception with both standard texts, as a declared one', () => {
        const withExc = { ...a, licences: ['ISC WITH LLVM-exception'], quotes: [], unquoted: [] };
        const added = [];
        renderAddition(withExc, 'demo 1.0.0', { ...STANDARD, 'LLVM-exception': 'LLVM text' }, (body) => { added.push(body); return 'text-1'; });
        assert.deepEqual(added, ['ISC standard text\n\n---- LLVM-exception ----\n\nLLVM text']);
        assert.deepEqual(renderAddition(withExc, 'demo 1.0.0', STANDARD, () => assert.fail('no text without the exception\'s')).length, 2);
    });

    it('names only the Legattice commit in the introduction and counts added licences in the type summary', () => {
        const source = { product: { repository: 'owner/product', ref: 'v1' }, date: '2026-10-28', legattice: 'abc123',
            run: 'https://example.org/run/1' };
        // Product commit, date and run change with every scan: naming them made every release's notices differ.
        const intro = additionsIntro(source, 'foss/notice-additions.json');
        assert.match(intro, /recorded in foss\/notice-additions\.json \(decided in the Legattice ledger at abc123\);/);
        assert.doesNotMatch(intro, /owner\/product|2026-10-28|example\.org/);
        assert.match(additionsIntro({ ...source, legattice: null }), /recorded in notice-additions\.json; they are/);
        assert.match(additionsIntro({ ...source, legattice: null }, 'foss/notice-additions.json'), /recorded in foss\/notice-additions\.json; they are/);
        // Since the ledger has a repository of its own, its commit is the one that decided.
        assert.match(additionsIntro({ ...source, ledger: 'def456' }), /\(decided in the Legattice ledger at def456\);/);
        assert.match(additionsIntro({ ...source, ledger: null }), /\(decided in the Legattice ledger at abc123\);/);
        const notices = renderNotices({
            entries: [{
                component: { ecosystem: 'cargo', name: 'demo', version: '1.0.0', linkage: 'linked' },
                evaluation: { expression: 'MIT', chosen: [{ id: 'MIT', exception: null }] },
                selection: { copyrights: ['Copyright Demo'], texts: [{ id: 'MIT', source: 'standard' }], notices: [] },
                platforms: TARGETS.map((t) => t.label), obligation: null, additions: [a],
            }],
            standardTexts: STANDARD, targets: TARGETS, intro: [], licenceTypes: { MIT: 'permissive', ISC: 'permissive' }, additionsSource: source,
        });
        assert.match(notices, /Some components contain code from other projects/);
        assert.match(notices, /\| ISC \| permissive \| 1 \| 1 \|/);
        assert.match(notices, /Licence: ISC \(as found in the code\)\. Used by: demo 1\.0\.0\.\n\n```text\nquoted\n```/);
    });
});


describe('readInside', () => {
    it('reads a file inside the package, refuses one a link leads out to, and a folder', () => {
        const base = fs.mkdtempSync(path.join(os.tmpdir(), 'notice-additions-'));
        try {
            const pkg = path.join(base, 'pkg');
            fs.mkdirSync(path.join(pkg, 'src'), { recursive: true });
            fs.writeFileSync(path.join(pkg, 'src', 'a.rs'), 'inside');
            fs.writeFileSync(path.join(base, 'secret.txt'), 'outside');
            assert.equal(readInside(pkg, 'src/a.rs').toString(), 'inside');
            assert.equal(readInside(pkg, 'src/missing.rs'), null);
            assert.equal(readInside(pkg, 'src'), null);
            let linked = true;
            try {
                fs.symlinkSync(path.join(base, 'secret.txt'), path.join(pkg, 'src', 'link.rs'));
            } catch {
                linked = false; // Windows without the symlink privilege: nothing to test
            }
            if (linked) assert.equal(readInside(pkg, 'src/link.rs'), null);
        } finally {
            fs.rmSync(base, { recursive: true, force: true });
        }
    });
});


describe('notices with several additions (review cycle 1)', () => {
    const quoted = (topic, licences, text) => ({ topic, licences, copyrights: [], quotes: [{ text, files: ['src/`odd`.S'] }], unquoted: [], fileCount: 1 });
    const notices = () => renderNotices({
        entries: [{
            component: { ecosystem: 'cargo', name: 'demo', version: '1.0.0', linkage: 'linked' },
            evaluation: { expression: 'MIT', chosen: [{ id: 'MIT', exception: null }] },
            selection: { copyrights: ['Copyright Demo'], texts: [{ id: 'MIT', source: 'standard' }], notices: [] },
            platforms: TARGETS.map((t) => t.label), obligation: null,
            additions: [quoted('LT-0000000001', ['ISC'], 'same header'), quoted('LT-0000000002', ['ISC', 'MIT'], 'same header')],
        }],
        standardTexts: STANDARD, targets: TARGETS, intro: [], licenceTypes: { MIT: 'permissive', ISC: 'permissive' },
    });

    it('lists each licence id of an excerpt once, and each user once', () => {
        assert.match(notices(), /Licence: ISC \(as found in the code\), MIT \(as found in the code\)\. Used by: demo 1\.0\.0\.\n/);
        assert.match(notices(), /Licence: ISC\. Used by: demo 1\.0\.0\.\n/);
    });

    it('counts a component once per licence in the type summary, however many additions carry it', () => {
        assert.match(notices(), /\| ISC \| permissive \| 1 \| 1 \|/);
        assert.match(notices(), /\| MIT \| permissive \| 1 \| 1 \|/);
    });

    it('escapes file paths, which may hold a backtick', () => {
        assert.ok(notices().includes('As found in src/\\`odd\\`.S:'));
    });
});
