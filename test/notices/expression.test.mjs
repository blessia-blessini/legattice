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
// The licence expressions of the notices — every declared
// expression the way SPDX defines it, including the legacy "/" form.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { each } from './each.mjs';
import { evaluateExpression, formatExpression, leafKey, parseExpression } from '../../src/notices/expression.mjs';

const CATEGORIES = { MIT: 'allowed', 'Apache-2.0': 'allowed', 'MPL-2.0': 'obligation', 'GPL-3.0-only': 'denied' };
const classify = (leaf) => CATEGORIES[leaf.id] ?? 'review';

describe('parseExpression', () => {
    it('parses a single id', () => {
        assert.deepEqual(parseExpression('MIT'), { type: 'license', id: 'MIT', exception: null });
    });

    it('binds AND tighter than OR', () => {
        assert.equal(formatExpression(parseExpression('MIT OR Apache-2.0 AND Zlib')), 'MIT OR (Apache-2.0 AND Zlib)');
    });

    it('honours parentheses', () => {
        assert.equal(formatExpression(parseExpression('(MIT OR Apache-2.0) AND Unicode-3.0')), '(MIT OR Apache-2.0) AND Unicode-3.0');
    });

    it('flattens chains of the same operator', () => {
        const ast = parseExpression('Zlib OR (Apache-2.0 OR MIT)');
        assert.equal(ast.type, 'or');
        assert.deepEqual(ast.args.map(leafKey), ['Zlib', 'Apache-2.0', 'MIT']);
    });

    it('reads the legacy slash as OR', () => {
        assert.equal(formatExpression(parseExpression('MIT/Apache-2.0')), 'MIT OR Apache-2.0');
        assert.equal(formatExpression(parseExpression('Apache-2.0 / MIT')), 'Apache-2.0 OR MIT');
    });

    it('accepts lower-case operators from old npm packages', () => {
        assert.equal(formatExpression(parseExpression('(MPL-2.0 or Apache-2.0)')), 'MPL-2.0 OR Apache-2.0');
    });

    it('attaches a WITH exception to its licence', () => {
        const ast = parseExpression('Apache-2.0 WITH LLVM-exception OR MIT');
        assert.deepEqual(ast.args[0], { type: 'license', id: 'Apache-2.0', exception: 'LLVM-exception' });
        assert.equal(leafKey(ast.args[0]), 'Apache-2.0 WITH LLVM-exception');
    });

    each(['', '   ', 'MIT OR', '(MIT', 'MIT)', 'AND MIT', 'MIT WITH', '(MIT OR Apache-2.0) WITH X'])(
        'rejects the malformed expression %j',
        (bad) => {
            assert.throws(() => parseExpression(bad));
        },
    );
});

describe('evaluateExpression', () => {
    it('chooses the better category of an OR', () => {
        const r = evaluateExpression(parseExpression('GPL-3.0-only OR MIT'), classify);
        assert.equal(r.category, 'allowed');
        assert.deepEqual(r.chosen.map(leafKey), ['MIT']);
    });

    it('prefers allowed over obligation (dompurify: MPL-2.0 OR Apache-2.0)', () => {
        const r = evaluateExpression(parseExpression('MPL-2.0 OR Apache-2.0'), classify);
        assert.deepEqual(r.chosen.map(leafKey), ['Apache-2.0']);
    });

    it('breaks a tie by rank, then by position', () => {
        const ast = parseExpression('Apache-2.0 OR MIT');
        assert.equal(evaluateExpression(ast, classify).chosen[0].id, 'Apache-2.0');
        const rank = (leaf) => (leaf.id === 'MIT' ? 0 : 1);
        assert.equal(evaluateExpression(ast, classify, rank).chosen[0].id, 'MIT');
    });

    it('takes the worst part of an AND and keeps every part', () => {
        const r = evaluateExpression(parseExpression('MIT AND GPL-3.0-only'), classify);
        assert.equal(r.category, 'denied');
        assert.deepEqual(r.chosen.map(leafKey), ['MIT', 'GPL-3.0-only']);
    });

    it('combines AND inside OR', () => {
        const r = evaluateExpression(parseExpression('(MIT OR Apache-2.0) AND MPL-2.0'), classify, (l) => (l.id === 'MIT' ? 0 : 1));
        assert.equal(r.category, 'obligation');
        assert.deepEqual(r.chosen.map(leafKey), ['MIT', 'MPL-2.0']);
    });

    it('reports an unknown licence as review', () => {
        assert.equal(evaluateExpression(parseExpression('WTFPL'), classify).category, 'review');
    });
});
