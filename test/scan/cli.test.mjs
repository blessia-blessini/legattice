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
// The workflow's steps end to end, in a temporary folder:
// managers -> plan -> shard (each) -> timings, on two package
// managers, as scan.yml runs them.
//**************************************************************

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';

import { BlockedError, main, UsageError } from '../../src/scan/cli.mjs';
import {
    analyzerResult, artifactProvenance, pkg, project, REPO, repositoryProvenance, REVISION, scanResult,
} from './fixtures.mjs';

const MB = 1e6;
const CARGO_PACKAGES = ['Crate::serde:1', 'Crate::tokio:1', 'Crate::vendored:1'];
const NPM_PACKAGES = ['NPM::mermaid:11', 'NPM::katex:0.18', 'NPM::excluded:1'];
const SIZES = {
    'Crate::serde:1': 0.1 * MB, 'Crate::tokio:1': 0.8 * MB, 'NPM::mermaid:11': 17.8 * MB, 'NPM::katex:0.18': 1.5 * MB,
    'NPM::excluded:1': 0.2 * MB,
};
const urlOf = (id) => (id === 'Crate::vendored:1' ? null : `https://registry.example.org/${id}.tgz`);

let dir;
const at = (...parts) => path.join(dir, ...parts);
const write = (file, value) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value));
};
const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const quiet = { log: () => {}, env: {} };
const fakeProbe = async (urls) => new Map(urls.map((u) => [u, SIZES[u.slice(u.lastIndexOf('/') + 1, -4)] ?? null]));

before(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'legattice-cli-'));
    const packages = (ids) => ids.map((id) => pkg(id, { url: urlOf(id) }));
    write(at('analyzer', 'Cargo', 'analyzer-result.json'),
        analyzerResult({ projects: [project('Cargo::app:1')], packages: packages(CARGO_PACKAGES) }));
    write(at('analyzer', 'NPM', 'analyzer-result.json'),
        analyzerResult({ projects: [project('NPM::app:1')], packages: packages(NPM_PACKAGES) }));
    write(at('dry-run.txt'), 'Found in total 2 definition file(s) from the following 2 package manager(s):\n\tCargo, NPM\n');
});

after(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('scan workflow steps', () => {
    it('config: writes the ORT configuration', async () => {
        await main(['config', '--manager', 'NPM', '--out', at('config-NPM.yml')], quiet);
        assert.match(fs.readFileSync(at('config-NPM.yml'), 'utf8'), /enabledPackageManagers: \[NPM\]/);
    });

    it('managers: from the dry run, or from a list given by hand', async () => {
        await main(['managers', '--dry-run', at('dry-run.txt'), '--out', at('managers.txt')], quiet);
        assert.equal(fs.readFileSync(at('managers.txt'), 'utf8'), 'Cargo\nNPM\n');
        await main(['managers', '--list', 'NPM,Cargo', '--out', at('managers-list.txt')], quiet);
        assert.equal(fs.readFileSync(at('managers-list.txt'), 'utf8'), 'Cargo\nNPM\n');
    });

    it('managers: refuses to go on with nothing to scan', async () => {
        write(at('empty-dry-run.txt'), 'No definition files found.\n');
        await assert.rejects(main(['managers', '--dry-run', at('empty-dry-run.txt'), '--out', at('m.txt')], quiet),
            (e) => e instanceof UsageError && /nothing to scan/.test(e.message));
        await assert.rejects(main(['managers', '--out', at('m.txt')], quiet), /either --dry-run or --list/);
    });

    it('skip-own: leaves the product\'s own repository packages out in place and names them; changes nothing otherwise', async () => {
        const own = pkg('GitHubAction:owner:product:' + REVISION, {
            url: null, vcs_processed: { type: 'Git', url: REPO, revision: REVISION, path: 'legattice/.github/actions/ledger' },
        });
        write(at('own', 'GitHubAction', 'analyzer-result.json'), analyzerResult({ projects: [project('GitHubAction::product:')], packages: [own] }));
        write(at('own', 'NPM', 'analyzer-result.json'), analyzerResult({ projects: [project('NPM::app:1')], packages: [pkg('NPM::a:1')] }));
        write(at('own-managers.txt'), 'GitHubAction\nNPM\n');
        const npmBefore = fs.readFileSync(at('own', 'NPM', 'analyzer-result.json'), 'utf8');
        const env = { GITHUB_STEP_SUMMARY: at('own-summary.md') };
        await main(['skip-own', '--analyzer-dir', at('own'), '--managers', at('own-managers.txt')], { ...quiet, env });
        assert.deepEqual(read(at('own', 'GitHubAction', 'analyzer-result.json')).analyzer.result.packages[0].source_code_origins, []);
        assert.equal(fs.readFileSync(at('own', 'NPM', 'analyzer-result.json'), 'utf8'), npmBefore);
        assert.match(fs.readFileSync(at('own-summary.md'), 'utf8'), /own repository[\s\S]*GitHubAction:owner:product:0123/);
        await assert.rejects(main(['skip-own', '--analyzer-dir', at('own')], quiet), /--managers is required/);
    });

    it('plan: writes the plan, the job summary and the shard list', async () => {
        const env = { GITHUB_OUTPUT: at('github-output.txt'), GITHUB_STEP_SUMMARY: at('summary.md') };
        await main(['plan', '--analyzer-dir', at('analyzer'), '--managers', at('managers.txt'), '--max-shards', '16',
            '--timings', at('no-timings-yet.json'), '--out', at('plan.json')], { ...quiet, env, probe: fakeProbe });
        const plan = read(at('plan.json'));
        assert.equal(plan.units.length, CARGO_PACKAGES.length + NPM_PACKAGES.length + 1);
        const shards = plan.shards.map((s) => s.index);
        assert.equal(fs.readFileSync(at('github-output.txt'), 'utf8'), `shards=${JSON.stringify(shards)}\n`);
        assert.match(fs.readFileSync(at('summary.md'), 'utf8'), /## Scan plan/);
        assert.equal(plan.units.find((u) => u.id === 'NPM::mermaid:11').bytes, 17.8 * MB);
        assert.equal(plan.units.find((u) => u.id === 'Crate::vendored:1').basis, 'unknown');
    });

    it('shard: every package is scanned by exactly one shard, the projects by one', async () => {
        const plan = read(at('plan.json'));
        const scannedBy = new Map();
        const projectRuns = [];
        for (const { index } of plan.shards) {
            const out = at('shard', String(index));
            await main(['shard', '--plan', at('plan.json'), '--index', String(index), '--analyzer-dir', at('analyzer'),
                '--out-dir', out], quiet);
            for (const line of fs.readFileSync(path.join(out, 'runs.tsv'), 'utf8').trim().split('\n')) {
                const [manager, types] = line.split('\t');
                assert.match(types, /^(PROJECT,PACKAGE|PROJECT|PACKAGE)$/);
                if (types.includes('PROJECT')) projectRuns.push([index, manager]);
                for (const p of read(path.join(out, `${manager}.json`)).analyzer.result.packages) {
                    if (p.source_code_origins?.length === 0) continue;
                    assert.ok(!scannedBy.has(p.id), `${p.id} in two shards`);
                    scannedBy.set(p.id, index);
                }
            }
        }
        assert.deepEqual([...scannedBy.keys()].sort(), [...CARGO_PACKAGES, ...NPM_PACKAGES].sort());
        assert.equal(new Set(projectRuns.map(([index]) => index)).size, 1);
        assert.deepEqual(projectRuns.map(([, m]) => m).sort(), ['Cargo', 'NPM']);
    });

    it('timings: records what was scanned and reports what the merge job had to scan itself', async () => {
        const scans = (ids, freshId) => ids.filter((id) => id !== 'NPM::excluded:1').map((id) => ({
            id,
            provenance: urlOf(id) ? artifactProvenance(urlOf(id)) : repositoryProvenance(`https://example.org/${id}.git`, 'v1'),
            start: id === freshId ? 10 : -600,
            end: id === freshId ? 70 : -590,
        }));
        const projectScan = (id) => ({ id, provenance: repositoryProvenance(REPO, REVISION), start: -900, end: -713 });
        write(at('scanner', 'Cargo', 'scan-result.json'), scanResult({
            projects: [project('Cargo::app:1')], packages: CARGO_PACKAGES.map((id) => pkg(id)),
            scans: [projectScan('Cargo::app:1'), ...scans(CARGO_PACKAGES, 'Crate::tokio:1')],
        }));
        write(at('scanner', 'NPM', 'scan-result.json'), scanResult({
            projects: [project('NPM::app:1')], packages: NPM_PACKAGES.map((id) => pkg(id)),
            scans: [projectScan('NPM::app:1'), ...scans(NPM_PACKAGES)],
        }));
        const env = { GITHUB_STEP_SUMMARY: at('timings-summary.md') };
        await main(['timings', '--scanner-dir', at('scanner'), '--managers', at('managers.txt'), '--plan', at('plan.json'),
            '--timings', at('no-timings-yet.json'), '--out', at('timings', 'timings.json'), '--today', '2026-10-26'],
        { ...quiet, env });
        const timings = read(at('timings', 'timings.json'));
        assert.deepEqual(timings.units['NPM::mermaid:11'], { seconds: 10, bytes: 17.8 * MB, seen: '2026-10-26' });
        assert.deepEqual(timings.units['NPM::excluded:1'], { seconds: 0, bytes: 0.2 * MB, seen: '2026-10-26' });
        assert.deepEqual(timings.units[`project:${REPO}`], { seconds: 187, revision: REVISION, seen: '2026-10-26' });
        assert.match(fs.readFileSync(at('timings-summary.md'), 'utf8'), /\*\*1 result\(s\) were scanned by this merge job\*\*/);
    });

    it('timings: with the store status, says how much this run scanned and where the rest came from', async () => {
        const argv = ['timings', '--scanner-dir', at('scanner'), '--managers', at('managers.txt'), '--plan', at('plan.json'),
            '--timings', at('no-timings-yet.json'), '--out', at('timings-s', 'timings.json'), '--today', '2026-10-26'];
        // Broker started at the scan run's start: only the result 10 s later is this run's.
        write(at('status-used.json'), { format: 1, startedAt: '2026-10-26T10:00:00Z', used: true, run: { runId: 300 }, reason: null });
        const used = { GITHUB_STEP_SUMMARY: at('timings-used.md') };
        await main([...argv, '--store-status', at('status-used.json')], { ...quiet, env: used });
        assert.match(fs.readFileSync(at('timings-used.md'), 'utf8'),
            /1 of 7 result\(s\) were scanned in this run \(1\.0 min\), 6 came from earlier runs\. Earlier results: run 300\./);

        write(at('status-cold.json'), { format: 1, startedAt: '2026-10-26T09:00:00Z', used: false, run: null,
            reason: 'none', detail: {}, repository: 'owner/product' });
        const cold = { GITHUB_STEP_SUMMARY: at('timings-cold.md') };
        await main([...argv, '--store-status', at('status-cold.json')], { ...quiet, env: cold });
        assert.match(fs.readFileSync(at('timings-cold.md'), 'utf8'),
            /7 of 7 result\(s\) were scanned in this run .* \*\*No earlier results were used:\*\* no earlier scan results were found/);

        // A status that is not there only leaves the line out.
        const none = { GITHUB_STEP_SUMMARY: at('timings-none.md') };
        await main([...argv, '--store-status', at('no-status.json')], { ...quiet, env: none });
        assert.doesNotMatch(fs.readFileSync(at('timings-none.md'), 'utf8'), /scanned in this run/);
    });

    it('check: passes a clean scan, fails one where a file timed out', async () => {
        await main(['check', '--scanner-dir', at('scanner'), '--managers', at('managers.txt')], quiet);
        const npm = read(at('scanner', 'NPM', 'scan-result.json'));
        npm.scanner.scan_results[0].summary.issues = [{ severity: 'ERROR', message: 'Timeout after 600 seconds' }];
        write(at('scanner-bad', 'NPM', 'scan-result.json'), npm);
        fs.writeFileSync(at('npm-only.txt'), 'NPM\n');
        await assert.rejects(main(['check', '--scanner-dir', at('scanner-bad'), '--managers', at('npm-only.txt')], quiet),
            (e) => e instanceof BlockedError && /1 scan error\(s\)/.test(e.message) && /^NPM .*Timeout after 600/m.test(e.message));
    });

    it('plan: the next run counts stored units as lookups', async () => {
        await main(['plan', '--analyzer-dir', at('analyzer'), '--managers', at('managers.txt'), '--max-shards', '16',
            '--timings', at('timings', 'timings.json'), '--out', at('plan-2.json')], { ...quiet, probe: fakeProbe });
        const plan = read(at('plan-2.json'));
        assert.ok(plan.units.every((u) => u.basis === 'stored'), JSON.stringify(plan.units.map((u) => [u.key, u.basis])));
        assert.equal(plan.shards.length, 1);
    });

    it('topics: lists what a person must decide, in a file and the job summary', async () => {
        const env = { GITHUB_STEP_SUMMARY: at('topics-summary.md') };
        await main(['topics', '--scanner-dir', at('scanner'), '--managers', at('managers.txt'), '--out-dir', at('topics')],
            { ...quiet, env });
        const { topics } = read(at('topics', 'topics.json'));
        // The fixture packages declare no licence: one topic each, for those ORT scanned.
        const scanned = [...CARGO_PACKAGES, ...NPM_PACKAGES].filter((id) => id !== 'NPM::excluded:1');
        assert.deepEqual(topics.map((t) => t.package).sort(), scanned.sort());
        assert.ok(topics.every((t) => t.rule === 'no-declared-licence'));
        assert.ok(topics.every((t) => t.status === 'open'));
        assert.match(fs.readFileSync(at('topics', 'topics.md'), 'utf8'), /^## Open topics/);
        assert.match(fs.readFileSync(at('topics-summary.md'), 'utf8'), /5 topic\(s\) .* \*\*To decide: 5\*\*/);
        // One draft per undecided topic, named by severity, status and id.
        assert.deepEqual(fs.readdirSync(at('topics', 'drafts')).sort(), topics.map((t) => `2-medium.open.${t.id}.json`).sort());
    });

    it('topics: a decision filled in from its draft closes the topic; the rest can block', async () => {
        const { topics } = read(at('topics', 'topics.json'));
        const chosen = topics.find((t) => t.package === 'NPM::katex:0.18');
        const draftName = `2-medium.open.${chosen.id}.json`;
        const entry = read(at('topics', 'drafts', draftName));
        entry.decision = { ...entry.decision, outcome: 'accept-as', licence: 'MIT', rationale: 'Its files say MIT.',
            decidedBy: 'A. Reviewer', date: '2026-10-27' };
        write(at('ledger', draftName), entry); // copied as it is, label and all
        write(at('ledger', 'README.md'), 'not a decision');
        const argv = ['topics', '--scanner-dir', at('scanner'), '--managers', at('managers.txt'), '--out-dir', at('topics-2'),
            '--ledger', at('ledger'), '--today', '2026-10-28'];

        await assert.rejects(main([...argv, '--block-at', 'medium'], quiet), BlockedError);
        // Written before failing: the run still shows what is left.
        const after = read(at('topics-2', 'topics.json'));
        assert.equal(after.statusCounts.closed, 1);
        assert.equal(after.topics.find((t) => t.id === chosen.id).status, 'closed');
        assert.ok(!fs.readdirSync(at('topics-2', 'drafts')).some((n) => n.includes(chosen.id)));
        assert.equal(fs.readdirSync(at('topics-2', 'drafts')).length, 4);

        const env = { GITHUB_SERVER_URL: 'https://github.com', GITHUB_REPOSITORY: 'owner/legattice', GITHUB_RUN_ID: '42', GITHUB_SHA: 'the-product-commit' };
        await main([...argv, '--block-at', 'high', '--product-repository', 'owner/product', '--product-ref', 'v1',
            '--legattice-commit', 'abc123'], { ...quiet, env });
        // Called from a product, GITHUB_SHA is the product's commit: never recorded as Legattice's.
        // A package without a declared licence settles its own metadata: no addition.
        assert.deepEqual(read(at('topics-2', 'notice-additions.json')), {
            format: 1,
            source: { product: { repository: 'owner/product', ref: 'v1' }, date: '2026-10-28', legattice: 'abc123',
                ledger: null, run: 'https://github.com/owner/legattice/actions/runs/42' },
            additions: [],
        });
        assert.equal(fs.existsSync(at('topics', 'notice-additions.json')), false); // no ledger, no additions
    });

    it('topics: all drafts copied into the ledger at once are work in progress, not errors', async () => {
        fs.mkdirSync(at('wip-ledger'));
        for (const name of fs.readdirSync(at('topics', 'drafts'))) {
            fs.copyFileSync(at('topics', 'drafts', name), at('wip-ledger', name));
        }
        const logged = [];
        await main(['topics', '--scanner-dir', at('scanner'), '--managers', at('managers.txt'), '--out-dir', at('topics-5'),
            '--ledger', at('wip-ledger')], { ...quiet, log: (l) => logged.push(l) });
        assert.ok(logged.includes(`ledger ${at('wip-ledger')}: 0 decision(s), 5 unsigned draft(s)`), logged.join('\n'));
        const { statusCounts } = read(at('topics-5', 'topics.json'));
        assert.deepEqual([statusCounts.open, statusCounts.drafting, statusCounts.closed], [5, 5, 0]);
    });

    it('topics: a decided finding in a file ORT recorded no SHA-1 for is left out of the additions, with a warning', async () => {
        // An MIT crate with ISC code in src/x86.asm; the scan's file list has no SHA-1 for it.
        const id = 'Crate::asm:1';
        const provenance = repositoryProvenance('https://example.org/asm.git', 'v1');
        write(at('nosha', 'managers.txt'), 'Cargo\n');
        write(at('nosha', 'scanner', 'Cargo', 'scan-result.json'), {
            repository: { vcs_processed: { type: 'Git', url: REPO, revision: REVISION, path: '' }, config: {} },
            analyzer: { result: { projects: [], packages: [pkg(id, { url: null, declared_licenses_processed: { spdx_expression: 'MIT' } })] } },
            scanner: {
                provenances: [{ id, package_provenance: provenance }],
                scan_results: [{ provenance, summary: { licenses: [
                    { license: 'ISC', location: { path: 'src/x86.asm', start_line: 11, end_line: 21 } },
                ] } }],
                files: [{ provenance, files: [{ path: 'src/x86.asm' }] }],
            },
        });
        const argv = (out, more = []) => ['topics', '--scanner-dir', at('nosha', 'scanner'), '--managers', at('nosha', 'managers.txt'),
            '--out-dir', at('nosha', out), '--today', '2026-10-28', ...more];
        await main(argv('first'), quiet);
        const [draft] = fs.readdirSync(at('nosha', 'first', 'drafts'));
        const entry = read(at('nosha', 'first', 'drafts', draft));
        entry.decision = { ...entry.decision, outcome: 'comply', rationale: 'Keep the ISC notice.', decidedBy: 'A. Reviewer', date: '2026-10-27' };
        write(at('nosha', 'ledger', draft), entry);

        const logged = [];
        await main(argv('second', ['--ledger', at('nosha', 'ledger')]), { ...quiet, log: (l) => logged.push(l) });
        assert.equal(read(at('nosha', 'second', 'topics.json')).statusCounts.closed, 1);
        assert.deepEqual(read(at('nosha', 'second', 'notice-additions.json')).additions, []);
        assert.ok(logged.some((l) => /^::warning title=Notice addition::decision \S+ \(Crate::asm:1\) is not in notice-additions\.json: the scan recorded no SHA-1 for src\/x86\.asm/.test(l)),
            logged.join('\n'));
    });

    it('topics: refuses a ledger with a bad file, naming the file and the problem', async () => {
        write(at('bad-ledger', 'LT-0000000000.json'), '{ "format": 1,');
        await assert.rejects(
            main(['topics', '--scanner-dir', at('scanner'), '--managers', at('managers.txt'), '--out-dir', at('topics-3'),
                '--ledger', at('bad-ledger')], quiet),
            (e) => e instanceof UsageError && /LT-0000000000\.json: not readable JSON/.test(e.message));
        assert.equal(fs.existsSync(at('topics-3')), false);
    });

    it('topics: a missing ledger folder is an empty ledger', async () => {
        const logged = [];
        await main(['topics', '--scanner-dir', at('scanner'), '--managers', at('managers.txt'), '--out-dir', at('topics-4'),
            '--ledger', at('no-ledger-here')], { ...quiet, log: (l) => logged.push(l) });
        assert.ok(logged.some((l) => /does not exist: no decisions yet/.test(l)));
        assert.equal(read(at('topics-4', 'topics.json')).statusCounts.open, 5);
    });

    it('topics: no output says why a topic was decided or who decided, not even the draft of a reopened topic', async () => {
        const { topics } = read(at('topics', 'topics.json'));
        const [kept, moved] = topics;
        const signed = (t) => {
            const entry = read(at('topics', 'drafts', `2-medium.open.${t.id}.json`));
            return { ...entry, decision: { ...entry.decision, outcome: 'accept-as', licence: 'MIT',
                rationale: 'PRIVATE-RATIONALE', decidedBy: 'PRIVATE-PERSON', date: '2026-10-27' } };
        };
        write(at('private-ledger', `${kept.id}.json`), signed(kept));
        const stale = signed(moved); // decided on older evidence: reopens
        write(at('private-ledger', `${moved.id}.json`), { ...stale, evidence: { ...stale.evidence, hash: 'older-evidence' } });
        const env = { GITHUB_STEP_SUMMARY: at('private-summary.md') };
        const logged = [];
        await main(['topics', '--scanner-dir', at('scanner'), '--managers', at('managers.txt'), '--out-dir', at('topics-6'),
            '--ledger', at('private-ledger'), '--today', '2026-10-28', '--ledger-commit', 'def456'],
        { log: (l) => logged.push(l), env });

        const written = fs.readdirSync(at('topics-6'), { recursive: true })
            .map((name) => at('topics-6', name)).filter((file) => fs.statSync(file).isFile());
        for (const text of [...written.map((file) => fs.readFileSync(file, 'utf8')), fs.readFileSync(env.GITHUB_STEP_SUMMARY, 'utf8'),
            logged.join('\n')]) {
            assert.doesNotMatch(text, /PRIVATE-/);
        }
        const report = read(at('topics-6', 'topics.json'));
        assert.deepEqual([kept, moved].map((t) => report.topics.find((r) => r.id === t.id).status), ['closed', 'reopened']);
        // The draft keeps what may be public: the outcome and the licence.
        assert.deepEqual(read(at('topics-6', 'drafts', `2-medium.reopened.${moved.id}.json`)).decision,
            { outcome: 'accept-as', licence: 'MIT', rationale: '', decidedBy: '', date: '', expires: null });
        assert.equal(read(at('topics-6', 'notice-additions.json')).source.ledger, 'def456');
    });

    it('fill-drafts: completes a reopened draft from the ledger and keeps a file already there', async () => {
        const drafts = at('topics-6', 'drafts');
        const names = fs.readdirSync(drafts).sort();
        const reopened = names.find((n) => n.includes('.reopened.'));
        const other = names.find((n) => n.includes('.open.'));
        write(at('filled', other), 'work in progress');
        const logged = [];
        await main(['fill-drafts', '--drafts', drafts, '--ledger', at('private-ledger'), '--out-dir', at('filled')],
            { ...quiet, log: (l) => logged.push(l) });
        assert.deepEqual(read(at('filled', reopened)).decision,
            { outcome: 'accept-as', licence: 'MIT', rationale: 'PRIVATE-RATIONALE', decidedBy: '', date: '', expires: null });
        assert.equal(fs.readFileSync(at('filled', other), 'utf8'), 'work in progress');
        assert.deepEqual(fs.readdirSync(at('filled')).sort(), names);
        assert.ok(logged.includes(`fill-drafts: 1 completed from the ledger, ${names.length - 2} without an earlier decision,`
            + ` 1 kept (already in ${at('filled')})`), logged.join('\n'));
    });

    it('fill-drafts: refuses signed files among the drafts and writes nothing, not even the sound drafts before them', async () => {
        fs.cpSync(at('topics-6', 'drafts'), at('mixed-drafts'), { recursive: true }); // "2-medium..." sorts first
        const [signedName] = fs.readdirSync(at('private-ledger'));
        fs.copyFileSync(at('private-ledger', signedName), at('mixed-drafts', signedName));
        await assert.rejects(
            main(['fill-drafts', '--drafts', at('mixed-drafts'), '--ledger', at('private-ledger'), '--out-dir', at('filled-2')], quiet),
            (e) => e instanceof UsageError && /signed: a scan writes unsigned drafts only/.test(e.message));
        assert.equal(fs.existsSync(at('filled-2')), false);
    });

    it('topics: with something to decide, the summary ends with the cheat sheet for this run; locally it has none', async () => {
        const run = (env, out) => main(['topics', '--scanner-dir', at('scanner'), '--managers', at('managers.txt'),
            '--out-dir', at(out), '--ledger', at('private-ledger'), '--today', '2026-10-28'], { ...quiet, env });
        const env = { GITHUB_STEP_SUMMARY: at('cheat-summary.md'), GITHUB_RUN_ID: '4242', GITHUB_REPOSITORY: 'owner/product' };
        await run(env, 'topics-7');
        const summary = fs.readFileSync(env.GITHUB_STEP_SUMMARY, 'utf8');
        assert.match(summary, /### What to do now — cheat sheet/);
        assert.match(summary, /node legattice\/src\/scan\/cli\.mjs drafts --run 4242 --repository owner\/product/);
        assert.match(summary, /gh run rerun 4242 --failed -R owner\/product/);
        await run({ GITHUB_STEP_SUMMARY: at('cheat-summary-local.md') }, 'topics-8');
        assert.doesNotMatch(fs.readFileSync(at('cheat-summary-local.md'), 'utf8'), /cheat sheet/);
    });

    // A workspace as a person has it: Legattice and the ledger repository side by side.
    const workspace = (name, ledgers) => {
        fs.mkdirSync(at(name, 'legattice'), { recursive: true });
        for (const ledger of ledgers) {
            fs.cpSync(at('private-ledger'), at(name, ledger, 'ledger'), { recursive: true });
            // "<name>-no-ort": no ort.yml, as for a product that excludes nothing.
            if (!ledger.endsWith('-no-ort')) write(at(name, ledger, 'ort.yml'), 'excludes: {}\n');
        }
        fs.mkdirSync(at(name, 'some-other-repo'), { recursive: true });
        return at(name, 'legattice');
    };
    /** Stands in for gh: puts the drafts of topics-6 where gh would. */
    const fakeDownload = (seen) => async ({ run, repository, dir }) => {
        seen.push({ run, repository, dir });
        fs.cpSync(at('topics-6', 'drafts'), path.join(dir, 'ort-97.2.0-results', 'topics', 'drafts'), { recursive: true });
    };

    it('drafts: downloads the run\'s drafts and fills them into the ledger it finds next to Legattice, then says what next', async () => {
        const legatticeDir = workspace('ws-1', ['product-ledger']);
        const seen = [];
        const logged = [];
        await main(['drafts', '--run', '4242', '--repository', 'owner/product'],
            { ...quiet, log: (l) => logged.push(l), download: fakeDownload(seen), legatticeDir });
        assert.deepEqual(seen.map(({ run, repository }) => [run, repository]), [['4242', 'owner/product']]);
        assert.equal(fs.existsSync(seen[0].dir), false); // the download is removed again
        const ledger = at('ws-1', 'product-ledger', 'ledger');
        const reopened = fs.readdirSync(ledger).find((n) => n.includes('.reopened.'));
        assert.equal(read(path.join(ledger, reopened)).decision.rationale, 'PRIVATE-RATIONALE');
        assert.equal(fs.readdirSync(ledger).length, 2 + fs.readdirSync(at('topics-6', 'drafts')).length);
        const lines = logged.join('\n').split('\n');
        // Full paths and a commit line that works from any folder.
        assert.ok(lines.includes(`  ${path.join(path.resolve(ledger), reopened)}`), lines.join('\n'));
        assert.ok(lines.includes(`  cd '${path.resolve(ledger)}' && git add .`
            + ' && git commit -m "Ledger: decide the topics of run 4242" && git push'), lines.join('\n'));
        assert.ok(lines.includes('  gh run rerun 4242 --failed -R owner/product'));
    });

    it('drafts: finds a ledger repository that has no ort.yml (a product that excludes nothing)', async () => {
        const legatticeDir = workspace('ws-4', ['product-ledger-no-ort']);
        await main(['drafts', '--run', '4242', '--repository', 'owner/product'],
            { ...quiet, download: fakeDownload([]), legatticeDir });
        assert.equal(fs.readdirSync(at('ws-4', 'product-ledger-no-ort', 'ledger')).length,
            2 + fs.readdirSync(at('topics-6', 'drafts')).length);
    });

    it('drafts: with --ledger naming a folder of another name, the commit line goes into that folder; a second run finds nothing new', async () => {
        const legatticeDir = workspace('ws-3', []);
        const decisions = at('ws-3', 'decisions');
        fs.mkdirSync(decisions, { recursive: true });
        const argv = ['drafts', '--run', '4242', '--repository', 'owner/product', '--ledger', decisions];
        const first = [];
        await main(argv, { ...quiet, log: (l) => first.push(l), download: fakeDownload([]), legatticeDir });
        assert.ok(first.join('\n').split('\n').includes(`  cd '${path.resolve(decisions)}' && git add .`
            + ' && git commit -m "Ledger: decide the topics of run 4242" && git push'), first.join('\n'));
        const second = [];
        await main(argv, { ...quiet, log: (l) => second.push(l), download: fakeDownload([]), legatticeDir });
        const text = second.join('\n');
        assert.ok(text.includes(`Nothing new in ${path.resolve(decisions)}: nothing to decide.`), text);
        assert.doesNotMatch(text, /git add/);
    });

    it('drafts: with two ledger repositories next to Legattice it asks for --ledger, and takes the one given', async () => {
        const legatticeDir = workspace('ws-2', ['a-ledger', 'b-ledger']);
        const argv = ['drafts', '--run', '4242', '--repository', 'owner/product'];
        await assert.rejects(main(argv, { ...quiet, download: fakeDownload([]), legatticeDir }),
            (e) => e instanceof UsageError && /2 ledger repositories .*\(a-ledger, b-ledger\): give --ledger/.test(e.message));
        await main([...argv, '--ledger', at('ws-2', 'b-ledger', 'ledger')], { ...quiet, download: fakeDownload([]), legatticeDir });
        assert.ok(fs.readdirSync(at('ws-2', 'b-ledger', 'ledger')).length > 2);
        assert.equal(fs.readdirSync(at('ws-2', 'a-ledger', 'ledger')).length, 2);
    });

    it('drafts: refuses a bad run id or repository before downloading anything', async () => {
        const seen = [];
        for (const argv of [['--run', '42x', '--repository', 'owner/product'], ['--run', '42', '--repository', 'product'],
            ['--run', '42']]) {
            await assert.rejects(main(['drafts', ...argv], { ...quiet, download: fakeDownload(seen), legatticeDir: at('ws-1', 'legattice') }),
                UsageError, argv.join(' '));
        }
        assert.equal(seen.length, 0);
    });

    it('drafts: refuses a --ledger that is a file or missing, before downloading anything', async () => {
        const seen = [];
        const file = at('ws-4', 'not-a-folder.txt');
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, 'x');
        for (const ledger of [file, at('ws-4', 'missing')]) {
            await assert.rejects(main(['drafts', '--run', '42', '--repository', 'owner/product', '--ledger', ledger],
                { ...quiet, download: fakeDownload(seen), legatticeDir: at('ws-4', 'legattice') }),
            (e) => e instanceof UsageError && /is not a folder: give the ledger folder/.test(e.message), ledger);
        }
        assert.equal(seen.length, 0);
    });

    it('rejects unknown commands, options and bad numbers as usage errors', async () => {
        for (const argv of [[], ['frobnicate'], ['config', '--bogus', 'x'], ['config'],
            ['plan', '--analyzer-dir', 'a', '--managers', 'm', '--max-shards', 'many', '--out', 'o'],
            ['shard', '--plan', 'p', '--index', '0', '--analyzer-dir', 'a', '--out-dir', 'o'],
            ['config', '--out', 'x', 'extra'],
            ['topics', '--scanner-dir', 's', '--managers', 'm', '--out-dir', 'o', '--block-at', 'urgent'],
            ['topics', '--scanner-dir', 's', '--managers', 'm', '--out-dir', 'o', '--today', '28.10.2026'],
            ['fill-drafts', '--drafts', 'd', '--ledger', 'l'],
            ['fill-drafts', '--drafts', at('no-drafts-here'), '--ledger', at('private-ledger'), '--out-dir', at('filled-3')],
            ['fill-drafts', '--drafts', at('topics-6', 'drafts'), '--ledger', at('no-ledger-here'), '--out-dir', at('filled-3')]]) {
            await assert.rejects(main(argv, quiet), UsageError, argv.join(' '));
        }
    });
});
