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

import { it } from 'node:test';

//**************************************************************
// each
//**************************************************************
/**
 * One test per case, named by filling %s (as text) and %j (as JSON) in
 * `name` with the case's values in order. A case that is an array is
 * spread into the test's arguments. The notices tests came from a vitest
 * suite, whose it.each this mirrors; node:test has none.
 * @param {unknown[]} cases
 * @returns {(name: string, fn: Function) => void}
 */
export function each(cases) {
    return (name, fn) => {
        for (const c of cases) {
            const args = Array.isArray(c) ? c : [c];
            let next = 0;
            const title = name.replace(/%[sj]/g, (m) => {
                const v = args[next++];
                return m === '%j' ? JSON.stringify(v) : String(v);
            });
            it(title, () => fn(...args));
        }
    };
}
// each END ****************************************************
