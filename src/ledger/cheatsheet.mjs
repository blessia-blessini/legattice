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
// The drafts command, which runs on the person's machine and knows
// the ledger folder, prints the remaining steps with it filled in.
//
// The ledger repository is never named: it may be private, and its
// name with it. The drafts command finds it as the folder next to
// the Legattice clone that holds ledger/ and ort.yml.
//**************************************************************

import { isRepository } from '../scan/store.mjs';

/** A GitHub Actions run id: digits only. */
const RUN_RE = /^[0-9]+$/;

/** What a person does with each new file of the ledger (step 2), in Markdown. */
const DECIDE_TITLE = 'Decide each new file:';
const DECIDE_TEXT = 'open it, check the decision, fill in `decidedBy` and `date`, rename `.open.` or `.reopened.`'
    + ' in its name to `.decided.`, and delete the older `.decided.` file of the same topic id.';

/**
 * A folder that cannot be put between single quotes safely: a single
 * quote ends the string, a control character (line break) ends the
 * command, and PowerShell's cd reads * ? [ ] as a wildcard even inside
 * single quotes. Single quotes keep everything else literal in
 * PowerShell 7 and in a POSIX shell alike ($, `, \ included).
 */
const UNQUOTABLE_RE = /['*?[\]\u0000-\u001f]/;

/** The shells the printed command lines work in (&&, single quotes). */
const SHELLS = 'PowerShell 7 or bash';


/** True for a GitHub Actions run id (digits only). */
export const isRunId = (value) => RUN_RE.test(String(value ?? ''));


//**************************************************************
// checkRunAndRepository
//**************************************************************
/** Throws a RangeError unless `run` is a run id and `repository` owner/name. */
function checkRunAndRepository({ run, repository }) {
    if (!isRunId(run)) throw new RangeError(`not a run id: ${run}`);
    if (!isRepository(repository)) throw new RangeError(`not owner/name: ${repository}`);
}
// checkRunAndRepository END ***********************************


//**************************************************************
// draftsCommand
//**************************************************************
/**
 * The one command that puts a run's drafts into the ledger, completed
 * with the earlier decisions (the `drafts` command of src/scan/cli.mjs).
 * Run from the folder that holds the Legattice clone; forward slashes
 * work in PowerShell and in a POSIX shell alike.
 */
export function draftsCommand({ run, repository }) {
    checkRunAndRepository({ run, repository });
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
        `**Terminal:** ${SHELLS} (not cmd, not Windows PowerShell 5.1). Needs \`node\` and \`gh\` (logged in).`,
        '',
        '1. **In the folder that holds your `legattice` clone** — its parent folder: with Legattice cloned to'
            + ' `D:\\src\\legattice`, that is `D:\\src`. Your clone of the ledger repository sits in the same folder.'
            + ' This puts the run\'s drafts into your ledger clone, the earlier decisions filled in:',
        ...fence(draftsCommand({ run, repository })),
        '   It ends by listing each new file with its full path, and prints steps 2 to 4 again with your'
            + ' ledger folder filled in.',
        `2. **${DECIDE_TITLE}** ${DECIDE_TEXT}`,
        '3. **Commit and push the ledger:** copy the line that step 1 printed under "Step 3" — it starts with'
            + ' `cd` into your ledger folder, so it works from any folder, and stops at the first step that fails.',
        '4. **Once this run has finished, re-run its stopped jobs** (any folder):',
        ...fence(rerunCommand({ run, repository })),
        '',
    ];
}
// renderCheatSheet END ****************************************


//**************************************************************
// rerunCommand
//**************************************************************
/** Re-runs the stopped jobs of run `run` of `repository`; any folder. */
export function rerunCommand({ run, repository }) {
    checkRunAndRepository({ run, repository });
    return `gh run rerun ${run} --failed -R ${repository}`;
}
// rerunCommand END ********************************************


/** add, commit and push, run inside the ledger folder; stops at the first failure. */
const gitCommitChain = (run) => `git add . && git commit -m "Ledger: decide the topics of run ${run}" && git push`;


//**************************************************************
// commitCommand
//**************************************************************
/**
 * One line that commits and pushes the ledger from any folder: `cd`
 * into `ledgerDir` (the absolute path of the ledger folder, whatever its
 * name), then `git add .` (that folder only: new files, changes and
 * deleted older decisions), commit and push. `&&` stops at the first
 * step that fails, in PowerShell 7 and a POSIX shell alike (SHELLS). Null when
 * the folder cannot be quoted safely (UNQUOTABLE_RE).
 */
export function commitCommand({ run, ledgerDir }) {
    if (!isRunId(run)) throw new RangeError(`not a run id: ${run}`);
    if (typeof ledgerDir !== 'string' || ledgerDir === '') throw new RangeError(`not a folder: ${ledgerDir}`);
    if (UNQUOTABLE_RE.test(ledgerDir)) return null;
    return `cd '${ledgerDir}' && ${gitCommitChain(run)}`;
}
// commitCommand END *******************************************


//**************************************************************
// draftsNextSteps
//**************************************************************
/**
 * What the drafts command prints at its end, as plain lines: each new
 * file with its full path, then steps 2 to 4 with the ledger folder
 * filled in -- so nothing is left to look up. `ledgerDir`: absolute
 * path of the ledger folder; `files`: absolute paths of the files
 * written into it.
 */
export function draftsNextSteps({ run, repository, ledgerDir, files }) {
    const rerun = ['Step 4 -- once the run has finished, re-run its stopped jobs (any folder):',
        `  ${rerunCommand({ run, repository })}`];
    if (!files.length) return [`Nothing new in ${ledgerDir}: nothing to decide.`, '', ...rerun];
    const commit = commitCommand({ run, ledgerDir });
    return [
        'New files to decide:',
        ...files.map((file) => `  ${file}`),
        '',
        `Step 2 -- ${DECIDE_TITLE} ${DECIDE_TEXT.replace(/`/g, '')}`,
        '',
        ...(commit
            ? [`Step 3 -- commit and push the ledger (${SHELLS}, any folder):`, `  ${commit}`]
            : ['Step 3 -- commit and push the ledger. The folder name holds a character no command line can quote',
                `safely, so change into ${ledgerDir} yourself, then:`,
                `  ${gitCommitChain(run)}`]),
        '',
        ...rerun,
    ];
}
// draftsNextSteps END *****************************************
