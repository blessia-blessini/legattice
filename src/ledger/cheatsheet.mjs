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
// The cheat sheet a person needs after a scan that left topics to
// decide: which terminal, which folder, and the exact commands with
// this run's values filled in, ready to copy. Written into the job
// summary (the topics command); a product's build can repeat it.
//
// The ledger repository is never named: it may be private, and its
// name with it. The drafts command finds it as the folder next to
// the Legattice clone that holds ledger/ and ort.yml.
//**************************************************************

import { isRepository } from '../scan/store.mjs';

/** A GitHub Actions run id: digits only. */
const RUN_RE = /^[0-9]+$/;


//**************************************************************
// draftsCommand
//**************************************************************
/**
 * The one command that puts a run's drafts into the ledger, completed
 * with the earlier decisions (the `drafts` command of src/scan/cli.mjs).
 * Run from the workspace folder; forward slashes work in PowerShell and
 * in a POSIX shell alike.
 */
export function draftsCommand({ run, repository }) {
    if (!RUN_RE.test(String(run ?? ''))) throw new RangeError(`not a run id: ${run}`);
    if (!isRepository(repository)) throw new RangeError(`not owner/name: ${repository}`);
    return `node legattice/src/scan/cli.mjs drafts --run ${run} --repository ${repository}`;
}
// draftsCommand END *******************************************


//**************************************************************
// renderCheatSheet
//**************************************************************
/**
 * The cheat sheet as Markdown lines, for run `run` of `repository`
 * (owner/name of the repository the run belongs to).
 */
export function renderCheatSheet({ run, repository }) {
    const fence = (...lines) => ['   ```', ...lines.map((l) => `   ${l}`), '   ```'];
    return [
        '### What to do now — cheat sheet',
        '',
        '**Where:** PowerShell 7 (any terminal works), in your **workspace folder** — the folder that holds your'
            + ' clones of `legattice` and of the ledger repository side by side. Needs `node` and `gh` (logged in).',
        '',
        '1. Put this run\'s drafts into the ledger, the earlier decisions filled in:',
        ...fence(draftsCommand({ run, repository })),
        '2. In the ledger clone, for each new file in `ledger/`: check the decision, fill in `decidedBy` and `date`,'
            + ' rename `.open.` or `.reopened.` in its name to `.decided.`, and delete the older `.decided.` file of the'
            + ' same topic id.',
        '3. In the ledger clone, commit and push:',
        ...fence('git add ledger', `git commit -m "Ledger: decide the topics of run ${run}"`, 'git push'),
        '4. Once this run has finished, re-run its stopped jobs (any folder):',
        ...fence(`gh run rerun ${run} --failed -R ${repository}`),
        '',
    ];
}
// renderCheatSheet END ****************************************
