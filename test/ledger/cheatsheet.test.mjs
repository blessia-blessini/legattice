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

import { commitCommand, draftsCommand, draftsNextSteps, renderCheatSheet, rerunCommand } from '../../src/ledger/cheatsheet.mjs';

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

    it('says which terminal, and for step 1 which folder, with an example', () => {
        assert.match(md, /^### What to do now — cheat sheet/);
        assert.match(md, /\*\*Terminal:\*\* PowerShell 7 or bash \(not cmd, not Windows PowerShell 5\.1\)/);
        assert.ok(md.includes('In the folder that holds your `legattice` clone** — its parent folder: with Legattice cloned to'
            + ' `D:\\src\\legattice`, that is `D:\\src`'), md);
    });

    it('gives the drafts and the re-run command with this run\'s values, in order, each in a block of its own', () => {
        const at = [draftsCommand(RUN), rerunCommand(RUN)].map((c) => md.indexOf(`   ${c}\n`));
        assert.ok(at[0] > 0 && at[1] > at[0], md);
        assert.equal((md.match(/^ {3}```$/gm) ?? []).length, 4); // two blocks
    });

    it('sends the commit to the line the drafts command prints, never to a folder it cannot know', () => {
        assert.match(md, /copy the line that step 1 printed under "Step 3"/);
        assert.doesNotMatch(md, /^ {3}git /m);
    });

    it('never names the ledger repository, which may be private', () => {
        assert.doesNotMatch(md, /ledger repository [a-z0-9-]+\/[a-z0-9-]+/i);
    });
});

describe('rerunCommand and commitCommand', () => {
    it('fill in the run, the repository and the ledger folder, stopping at the first failing step', () => {
        assert.equal(rerunCommand(RUN), 'gh run rerun 47657800625 --failed -R owner/product');
        assert.equal(commitCommand({ run: RUN.run, ledgerDir: 'D:\\My Files\\product-ledger\\ledger' }),
            "cd 'D:\\My Files\\product-ledger\\ledger' && git add . && git commit -m \"Ledger: decide the topics of run 47657800625\" && git push");
    });

    it('keep $, backtick and backslash literal inside single quotes', () => {
        const dir = '/home/a$b/x`y\\';
        assert.equal(commitCommand({ run: RUN.run, ledgerDir: dir }).split(' && ')[0], `cd '${dir}'`);
    });

    it('give no command for a folder that cannot be quoted safely', () => {
        // ' ends the string, a line break the command; PowerShell's cd reads * ? [ ] as wildcards.
        for (const ledgerDir of ["/home/o'brien/ledger", '/home/a\nb/ledger', '/home/a\rb/ledger',
            'D:\\ledger[1]', 'D:\\led*ger', 'D:\\led?ger', 'D:\\a]b']) {
            assert.equal(commitCommand({ run: RUN.run, ledgerDir }), null, JSON.stringify(ledgerDir));
        }
    });

    it('refuse values that would not make a working command', () => {
        assert.throws(() => rerunCommand({ ...RUN, run: '1; x' }), RangeError);
        assert.throws(() => rerunCommand({ ...RUN, repository: 'owner' }), RangeError);
        assert.throws(() => commitCommand({ run: '1; x', ledgerDir: '/l' }), RangeError);
        for (const ledgerDir of [undefined, '']) {
            assert.throws(() => commitCommand({ run: RUN.run, ledgerDir }), RangeError, String(ledgerDir));
        }
    });
});

describe('draftsNextSteps', () => {
    const ledgerDir = '/work/product-ledger/ledger';
    const files = ['/work/product-ledger/ledger/1-high.open.LT-1.json', '/work/product-ledger/ledger/2-medium.open.LT-2.json'];

    it('lists each new file with its full path, then steps 2 to 4 with the folder filled in', () => {
        const lines = draftsNextSteps({ ...RUN, ledgerDir, files });
        for (const file of files) assert.ok(lines.includes(`  ${file}`), file);
        const step = (n) => lines.findIndex((l) => l.startsWith(`Step ${n} -- `));
        assert.ok(step(2) > 0 && step(3) > step(2) && step(4) > step(3), lines.join('\n'));
        assert.ok(lines.includes(`  ${commitCommand({ run: RUN.run, ledgerDir })}`), lines.join('\n'));
        assert.ok(lines.includes('  gh run rerun 47657800625 --failed -R owner/product'));
        assert.doesNotMatch(lines.join('\n'), /`|\*\*/); // plain text for a terminal
    });

    it('for a folder that cannot be quoted, names it and gives the git line to run inside it', () => {
        const odd = "/work/o'brien/ledger";
        const text = draftsNextSteps({ ...RUN, ledgerDir: odd, files: [`${odd}/x.json`] }).join('\n');
        assert.match(text, /change into \/work\/o'brien\/ledger yourself, then:\n {2}git add \. && git commit -m "Ledger: decide the topics of run 47657800625" && git push/);
        assert.doesNotMatch(text, /cd '/);
    });

    it('with nothing new, says so and gives only the re-run', () => {
        const lines = draftsNextSteps({ ...RUN, ledgerDir, files: [] });
        assert.equal(lines[0], 'Nothing new in /work/product-ledger/ledger: nothing to decide.');
        assert.doesNotMatch(lines.join('\n'), /git /);
        assert.ok(lines.includes('  gh run rerun 47657800625 --failed -R owner/product'));
    });
});
