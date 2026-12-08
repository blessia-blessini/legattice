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

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { draftsCommand, renderCheatSheet } from '../../src/ledger/cheatsheet.mjs';

const RUN = { run: '47657800625', repository: 'owner/product' };

describe('draftsCommand', () => {
    it('is one line with the run and the repository filled in', () => {
        assert.equal(draftsCommand(RUN), 'node legattice/src/scan/cli.mjs drafts --run 47657800625 --repository owner/product');
    });

    it('refuses values that would not make a working command', () => {
        for (const bad of [{ ...RUN, run: '42; rm -rf /' }, { ...RUN, run: '' }, { ...RUN, repository: 'owner' },
            { ...RUN, repository: 'owner/product extra' }]) {
            assert.throws(() => draftsCommand(bad), RangeError, JSON.stringify(bad));
        }
    });
});

describe('renderCheatSheet', () => {
    const md = renderCheatSheet(RUN).join('\n');

    it('says which terminal and which folder', () => {
        assert.match(md, /^### What to do now — cheat sheet/);
        assert.match(md, /\*\*Where:\*\* PowerShell 7 \(any terminal works\), in your \*\*workspace folder\*\*/);
    });

    it('gives every command with this run\'s values, each in a block of its own, in order', () => {
        const commands = [
            'node legattice/src/scan/cli.mjs drafts --run 47657800625 --repository owner/product',
            'git add ledger',
            'git commit -m "Ledger: decide the topics of run 47657800625"',
            'git push',
            'gh run rerun 47657800625 --failed -R owner/product',
        ];
        const at = commands.map((c) => md.indexOf(`   ${c}\n`));
        assert.ok(at.every((i, n) => i > 0 && (n === 0 || i > at[n - 1])), md);
        assert.equal((md.match(/^ {3}```$/gm) ?? []).length, 6); // three blocks
    });

    it('never names the ledger repository, which may be private', () => {
        assert.doesNotMatch(md, /ledger repository [a-z0-9-]+\/[a-z0-9-]+/i);
    });
});
