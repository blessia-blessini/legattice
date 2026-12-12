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
// Small helpers every part of Legattice uses (shared.mjs): one
// definition each, instead of a copy per module.
//**************************************************************

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

//**************************************************************
// LEGATTICE_ROOT
//**************************************************************
/** The folder Legattice is in (this file is `src/shared.mjs` in it). */
export const LEGATTICE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// LEGATTICE_ROOT END ******************************************


//**************************************************************
// isText
//**************************************************************
/** A string with something besides white space in it. */
export const isText = (v) => typeof v === 'string' && v.trim() !== '';
// isText END **************************************************


//**************************************************************
// readJson
//**************************************************************
/**
 * A JSON file, parsed.
 * @param {string} file
 * @returns {any}
 * @throws {Error} when it cannot be read or is no JSON
 */
export const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
// readJson END ************************************************


//**************************************************************
// isMainModule
//**************************************************************
/**
 * True when the module at `moduleUrl` (its `import.meta.url`) is the script
 * node was started with. Both paths are compared after resolving links and the
 * spelling of the path (real path), so a symlink or a drive letter in another
 * case still counts as the same file.
 * @param {string} moduleUrl
 * @returns {boolean}
 */
export function isMainModule(moduleUrl) {
    if (!process.argv[1]) return false;
    const real = (p) => {
        try { return fs.realpathSync.native(p); } catch { return path.resolve(p); }
    };
    return real(process.argv[1]) === real(fileURLToPath(moduleUrl));
}
// isMainModule END ********************************************


//**************************************************************
// writeText
//**************************************************************
/**
 * Writes a file, making its folder first.
 * @param {string} file
 * @param {string|Uint8Array} content
 */
export function writeText(file, content) {
    fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
    fs.writeFileSync(file, content);
}
// writeText END ***********************************************


//**************************************************************
// writeJson
//**************************************************************
/** Writes a value as indented JSON with a final newline, making the folder first. */
export const writeJson = (file, value) => writeText(file, JSON.stringify(value, null, 2) + '\n');
// writeJson END ***********************************************
