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
// The policy — a component whose licence breaks the policy
// fails the gate; clarifications are tied to a file hash; exceptions expire.

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { each } from './each.mjs';
import { classifyLeaf, evaluateComponent, licenceTypeMap, loadPolicy, obligationNote, unusedPolicyEntries, validatePolicy } from '../../src/notices/policy.mjs';

const TODAY = '2026-10-20';
const base = () => validatePolicy({
    allowed: ['MIT', 'Apache-2.0', 'BSD-3-Clause'],
    obligation: { 'MPL-2.0': 'keep MPL files MPL' },
    denied: ['GPL-3.0-only', 'AGPL-3.0-or-later'],
    allowedExceptions: ['LLVM-exception'],
    preference: ['MIT', 'BSD-3-Clause', 'Apache-2.0'],
    types: { permissive: ['MIT', 'Apache-2.0', 'BSD-3-Clause'], 'weak-copyleft': ['MPL-2.0'] },
});
const comp = (license, extra = {}) => ({ ecosystem: 'cargo', name: 'demo', version: '1.0.0', license, dir: null, ...extra });

describe('validatePolicy', () => {
    it('fills defaults for missing lists', () => {
        const p = validatePolicy({});
        assert.deepEqual(p.allowed, []);
        assert.deepEqual(p.obligation, {});
    });

    it('rejects a clarification without evidence', () => {
        assert.throws(() => validatePolicy({ clarifications: [{ ecosystem: 'npm', name: 'x', version: '1', license: 'MIT' }] }), /evidence/);
    });

    it('rejects an exception without an expiry date', () => {
        assert.throws(() => validatePolicy({ exceptions: [{ ecosystem: 'npm', name: 'x', version: '1', reason: 'r' }] }), /expires/);
    });

    it('rejects an admitted licence without a type', () => {
        assert.throws(() => validatePolicy({ allowed: ['MIT', 'ISC'], obligation: { 'MPL-2.0': 'x' }, types: { permissive: ['MIT'] } }), /no entry in "types" for ISC, MPL-2.0/);
    });

    it('rejects an unknown licence type and a non-array type entry', () => {
        // Review: a typo'd type crashed the renderer; a bare string passed validation.
        assert.throws(() => validatePolicy({ types: { copyleft: ['GPL-3.0-only'] } }), /unknown licence type "copyleft"/);
        assert.throws(() => validatePolicy({ allowed: ['MIT'], types: { permissive: 'MIT' } }), /must be an array/);
        assert.throws(() => validatePolicy({ types: { permissive: null } }), /must be an array/);
    });

    it('turns "types" into an id -> type lookup', () => {
        assert.partialDeepStrictEqual(licenceTypeMap(base()), { MIT: 'permissive', 'MPL-2.0': 'weak-copyleft' });
    });
});

describe('classifyLeaf', () => {
    it('keeps the base category for an allowed exception', () => {
        assert.equal(classifyLeaf({ id: 'Apache-2.0', exception: 'LLVM-exception' }, base()), 'allowed');
    });

    it('needs review for an unknown exception', () => {
        assert.equal(classifyLeaf({ id: 'Apache-2.0', exception: 'Some-exception' }, base()), 'review');
    });

    it('cannot lift a denied licence with an exception', () => {
        assert.equal(classifyLeaf({ id: 'GPL-3.0-only', exception: 'LLVM-exception' }, base()), 'denied');
    });
});

describe('evaluateComponent', () => {
    it('passes an allowed licence', () => {
        const r = evaluateComponent(comp('MIT OR Apache-2.0'), base(), TODAY);
        assert.equal(r.pass, true);
        assert.deepEqual(r.chosen.map((l) => l.id), ['MIT']);
    });

    it('passes MPL-2.0 as an obligation', () => {
        const r = evaluateComponent(comp('MPL-2.0'), base(), TODAY);
        assert.partialDeepStrictEqual(r, { pass: true, category: 'obligation' });
    });

    it('fails a denied licence (negative test of the gate)', () => {
        const r = evaluateComponent(comp('GPL-3.0-only'), base(), TODAY);
        assert.equal(r.pass, false);
        assert.match(r.problems[0], /denied/);
    });

    it('fails a missing licence', () => {
        const r = evaluateComponent(comp(null), base(), TODAY);
        assert.partialDeepStrictEqual(r, { pass: false, category: 'denied' });
    });

    it('fails an unparsable licence', () => {
        assert.equal(evaluateComponent(comp('MIT OR'), base(), TODAY).pass, false);
    });

    it('fails an unknown licence unless excepted, and again once the exception expires', () => {
        const p = base();
        assert.equal(evaluateComponent(comp('LGPL-2.1-or-later'), p, TODAY).pass, false);
        p.exceptions.push({ ecosystem: 'cargo', name: 'demo', version: '1.0.0', reason: 'dynamic', expires: '2026-12-31' });
        assert.equal(evaluateComponent(comp('LGPL-2.1-or-later'), p, TODAY).pass, true);
        const expired = evaluateComponent(comp('LGPL-2.1-or-later'), p, '2027-01-01');
        assert.equal(expired.pass, false);
        assert.match(expired.problems[0], /expired/);
    });

    it('prefers an OR option whose text the package ships', () => {
        const r = evaluateComponent(comp('BSD-3-Clause OR MIT'), base(), TODAY, new Set(['BSD-3-Clause']));
        assert.deepEqual(r.chosen.map((l) => l.id), ['BSD-3-Clause']);
    });

    describe('clarifications', () => {
        let dir;
        const TEXT = 'MIT licence text\n';
        const sha = crypto.createHash('sha256').update(TEXT).digest('hex');
        const clarified = () => {
            const p = base();
            p.clarifications.push({ ecosystem: 'npm', name: 'nolic', version: '2.1.0', license: 'MIT', evidence: { file: 'license', sha256: sha } });
            return p;
        };
        beforeEach(() => {
            dir = fs.mkdtempSync(path.join(os.tmpdir(), 'foss-policy-'));
        });
        afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

        it('replaces a missing licence when the evidence matches', () => {
            fs.writeFileSync(path.join(dir, 'license'), TEXT);
            const r = evaluateComponent({ ecosystem: 'npm', name: 'nolic', version: '2.1.0', license: null, dir }, clarified(), TODAY);
            assert.partialDeepStrictEqual(r, { pass: true, clarified: true, expression: 'MIT' });
        });

        it('fails when the evidence file changed', () => {
            fs.writeFileSync(path.join(dir, 'license'), 'GPL now\n');
            const r = evaluateComponent({ ecosystem: 'npm', name: 'nolic', version: '2.1.0', license: null, dir }, clarified(), TODAY);
            assert.equal(r.pass, false);
            assert.match(r.problems[0], /changed/);
        });

        it('fails when the evidence file is missing', () => {
            const r = evaluateComponent({ ecosystem: 'npm', name: 'nolic', version: '2.1.0', license: null, dir }, clarified(), TODAY);
            assert.equal(r.pass, false);
            assert.match(r.problems[0], /missing/);
        });

        it('does not apply to another version', () => {
            const r = evaluateComponent({ ecosystem: 'npm', name: 'nolic', version: '2.2.0', license: null, dir }, clarified(), TODAY);
            assert.equal(r.pass, false);
        });

        it('reports entries no component uses any more', () => {
            assert.deepEqual(unusedPolicyEntries(clarified(), [comp('MIT')]), ['clarifications: npm:nolic@2.1.0']);
        });
    });
});

describe('sharedLibrary — licences only for libraries loaded at run time', () => {
    const shared = () => validatePolicy({
        ...base(),
        denied: ['GPL-3.0-only', 'GPL-3.0-or-later', 'GPL-2.0-or-later', 'AGPL-3.0-or-later'],
        sharedLibrary: {
            allowed: ['GPL-3.0-or-later WITH GCC-exception-3.1'],
            obligation: { 'LGPL-2.1-or-later': 'replaceable; source offered' },
        },
        types: {
            permissive: ['MIT', 'Apache-2.0', 'BSD-3-Clause'],
            'weak-copyleft': ['MPL-2.0', 'LGPL-2.1-or-later'],
            'strong-copyleft': ['GPL-3.0-or-later'],
        },
    });
    const lib = (license) => ({ ecosystem: 'debian', name: 'libdemo1', version: '*', license, linkage: 'shared-library', dir: null });

    it('admits the LGPL for a shared library, with its obligation', () => {
        const r = evaluateComponent(lib('LGPL-2.1-or-later'), shared(), TODAY);
        assert.partialDeepStrictEqual(r, { pass: true, category: 'obligation' });
        assert.equal(obligationNote({ id: 'LGPL-2.1-or-later', exception: null }, shared(), 'shared-library'), 'replaceable; source offered');
    });

    each([['cargo', 'linked'], ['npm', 'linked'], ['cargo', 'build-time']])(
        'keeps the LGPL at review for a %s component (%s) — it would be linked into the product itself',
        (ecosystem, linkage) => {
            const r = evaluateComponent({ ...comp('LGPL-2.1-or-later'), ecosystem, linkage }, shared(), TODAY);
            assert.partialDeepStrictEqual(r, { pass: false, category: 'review' });
            assert.equal(obligationNote({ id: 'LGPL-2.1-or-later', exception: null }, shared(), linkage), null);
        },
    );

    it('admits a whole "ID WITH exception" leaf for a shared library only, though the base licence is denied', () => {
        assert.equal(evaluateComponent(lib('GPL-3.0-or-later WITH GCC-exception-3.1'), shared(), TODAY).pass, true);
        assert.equal(evaluateComponent(comp('GPL-3.0-or-later WITH GCC-exception-3.1'), shared(), TODAY).category, 'denied');
    });

    it('still denies plain GPL for a shared library', () => {
        assert.partialDeepStrictEqual(evaluateComponent(lib('GPL-2.0-or-later'), shared(), TODAY), { pass: false, category: 'denied' });
    });

    it('requires a type for every sharedLibrary licence, by its base id', () => {
        assert.throws(() => validatePolicy({ sharedLibrary: { allowed: ['X-1.0 WITH Y-exception'], obligation: {} } }), /no entry in "types" for X-1\.0/);
        assert.throws(() => validatePolicy({ sharedLibrary: { allowed: 'LGPL-2.1-or-later' } }), /sharedLibrary/);
    });

    it('lets a version wildcard match any version, for Debian packages only', () => {
        const p = validatePolicy({ ...shared(), exceptions: [{ ecosystem: 'debian', name: 'libdemo1', version: '*', reason: 'r', expires: '2099-01-01' }] });
        assert.equal(evaluateComponent({ ...lib('AFL-2.1'), version: '1.14.10-4ubuntu4' }, p, TODAY).pass, true);
        assert.throws(() => validatePolicy({ exceptions: [{ ecosystem: 'npm', name: 'x', version: '*', reason: 'r', expires: '2099-01-01' }] }), /no "\*" except for ecosystem debian/);
        assert.throws(() => validatePolicy({ clarifications: [{ ecosystem: 'cargo', name: 'x', version: '*', license: 'MIT', evidence: { file: 'f', sha256: 'a' } }] }), /no "\*"/);
    });
});

describe('separateProgram — licences only for programs the product does not link with', () => {
    const separate = () => validatePolicy({
        ...base(),
        sharedLibrary: { allowed: [], obligation: { 'LGPL-2.1-or-later': 'replaceable file' } },
        separateProgram: { allowed: [], obligation: { 'LGPL-2.1-only': 'separate program; source public' } },
        types: { permissive: ['MIT', 'Apache-2.0', 'BSD-3-Clause'], 'weak-copyleft': ['MPL-2.0', 'LGPL-2.1-only', 'LGPL-2.1-or-later'] },
    });
    const part = (license, linkage = 'separate-program') => ({ ecosystem: 'other', name: 'libfuse (in the runtime)', version: '3.15.0', license, linkage, dir: null });

    it('admits its own licences for a separate program, with its own obligation note', () => {
        assert.partialDeepStrictEqual(evaluateComponent(part('LGPL-2.1-only'), separate(), TODAY), { pass: true, category: 'obligation' });
        assert.equal(obligationNote({ id: 'LGPL-2.1-only', exception: null }, separate(), 'separate-program'), 'separate program; source public');
    });

    it('keeps each linkage to its own section', () => {
        assert.partialDeepStrictEqual(evaluateComponent(part('LGPL-2.1-or-later'), separate(), TODAY), { pass: false, category: 'review' });
        assert.partialDeepStrictEqual(evaluateComponent(part('LGPL-2.1-only', 'shared-library'), separate(), TODAY), { pass: false, category: 'review' });
        assert.partialDeepStrictEqual(evaluateComponent(part('LGPL-2.1-only', 'linked'), separate(), TODAY), { pass: false, category: 'review' });
    });

    it('validates the section like sharedLibrary', () => {
        assert.throws(() => validatePolicy({ separateProgram: { allowed: 'LGPL-2.1-only' } }), /"separateProgram" needs/);
        assert.throws(() => validatePolicy({ separateProgram: { allowed: [], obligation: { 'X-1.0': 'n' } } }), /no entry in "types" for X-1\.0/);
    });
});
