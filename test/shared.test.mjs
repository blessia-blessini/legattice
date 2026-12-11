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
// UTST for shared.mjs: the helpers every module of Legattice uses.
//**************************************************************

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { isText, readJson, writeJson, writeText } from '../src/shared.mjs';

describe('isText', () => {
    it('accepts a string with content and refuses blanks and non-strings', () => {
        assert.equal(isText('a'), true);
        assert.equal(isText(' a '), true);
        assert.equal(isText(''), false);
        assert.equal(isText(' \t\n'), false);
        assert.equal(isText(null), false);
        assert.equal(isText(1), false);
        assert.equal(isText(['a']), false);
    });
});

describe('readJson, writeText and writeJson', () => {
    let dir;
    beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'legattice-shared-')); });
    afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

    it('writes into folders it makes, and reads the JSON back', () => {
        const file = path.join(dir, 'a', 'b', 'value.json');
        writeJson(file, { x: [1, 2] });
        assert.equal(fs.readFileSync(file, 'utf8'), '{\n  "x": [\n    1,\n    2\n  ]\n}\n');
        assert.deepEqual(readJson(file), { x: [1, 2] });
    });

    it('writes bytes as they are', () => {
        const file = path.join(dir, 'c', 'data.bin');
        writeText(file, Uint8Array.from([0, 13, 10, 255]));
        assert.deepEqual([...fs.readFileSync(file)], [0, 13, 10, 255]);
    });

    it('throws on a missing file and on text that is no JSON', () => {
        assert.throws(() => readJson(path.join(dir, 'missing.json')), /ENOENT/);
        fs.writeFileSync(path.join(dir, 'bad.json'), '{ no');
        assert.throws(() => readJson(path.join(dir, 'bad.json')), SyntaxError);
    });
});
