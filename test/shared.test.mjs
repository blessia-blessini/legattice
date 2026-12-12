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

import { pathToFileURL } from 'node:url';

import { isMainModule, isText, LEGATTICE_ROOT, readJson, writeJson, writeText } from '../src/shared.mjs';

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


describe('LEGATTICE_ROOT', () => {
    it('is the folder with package.json, src/ and test/', () => {
        assert.equal(readJson(path.join(LEGATTICE_ROOT, 'package.json')).name, 'legattice');
        assert.ok(fs.existsSync(path.join(LEGATTICE_ROOT, 'src', 'shared.mjs')));
        assert.ok(fs.existsSync(path.join(LEGATTICE_ROOT, 'test', 'shared.test.mjs')));
    });
});

describe('isMainModule', () => {
    let dir;
    let argv1;
    beforeEach(() => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), 'is-main-'));
        argv1 = process.argv[1];
    });
    afterEach(() => {
        process.argv[1] = argv1;
        fs.rmSync(dir, { recursive: true, force: true });
    });

    it('is true for the started script, by absolute or relative path', () => {
        const file = path.join(dir, 'tool.mjs');
        fs.writeFileSync(file, '');
        process.argv[1] = file;
        assert.equal(isMainModule(pathToFileURL(file).href), true);
        process.argv[1] = path.relative(process.cwd(), file);
        assert.equal(isMainModule(pathToFileURL(file).href), true);
    });

    it('is false for another module, and when no script was started', () => {
        const file = path.join(dir, 'tool.mjs');
        const other = path.join(dir, 'other.mjs');
        fs.writeFileSync(file, '');
        fs.writeFileSync(other, '');
        process.argv[1] = file;
        assert.equal(isMainModule(pathToFileURL(other).href), false);
        process.argv[1] = undefined;
        assert.equal(isMainModule(pathToFileURL(file).href), false);
        process.argv[1] = '';
        assert.equal(isMainModule(pathToFileURL(file).href), false);
    });

    it('is true when the script was started through a symlink', (t) => {
        const file = path.join(dir, 'tool.mjs');
        const link = path.join(dir, 'link.mjs');
        fs.writeFileSync(file, '');
        try {
            fs.symlinkSync(file, link);
        } catch {
            t.skip('symlinks need a privilege on this machine');
            return;
        }
        process.argv[1] = link;
        assert.equal(isMainModule(pathToFileURL(file).href), true);
    });

    it('is true with the drive letter in another case (Windows paths only)', (t) => {
        const file = path.join(dir, 'tool.mjs');
        fs.writeFileSync(file, '');
        if (!/^[A-Za-z]:/.test(file)) {
            t.skip('no drive letter in this path');
            return;
        }
        const flipped = (file[0] === file[0].toLowerCase() ? file[0].toUpperCase() : file[0].toLowerCase()) + file.slice(1);
        process.argv[1] = flipped;
        assert.equal(isMainModule(pathToFileURL(file).href), true);
    });
});
