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
// The steps of the scan workflow (.github/workflows/scan.yml):
//
//   config   --out F [--manager M]       ORT config.yml
//   managers --out F (--dry-run F | --list "A,B")
//                                        package managers, one per line
//   plan     --analyzer-dir D --managers F --max-shards N --out F
//            [--timings F]               the scan plan; GitHub output
//                                        "shards" = [1, 2, ...]
//   shard    --plan F --index I --analyzer-dir D --out-dir D
//                                        D/<manager>.json + D/runs.tsv
//   skip-own --analyzer-dir D --managers F
//                                        the product's own repository
//                                        packages (uses: ./... in its
//                                        workflows) left out of the
//                                        scan, in place; the project
//                                        covers their code
//   check    --scanner-dir D --managers F
//                                        fails on any ScanCode error,
//                                        e.g. a file that timed out
//   timings  --scanner-dir D --managers F --plan F --out F
//            [--timings F] [--today YYYY-MM-DD]
//            [--store-status F]          the updated timings file; with
//                                        the store status, also how many
//                                        results this run scanned
//   store-find --out F --product-repository R [--fresh]
//                                        the newest trusted store of
//                                        earlier results (store.mjs) of
//                                        product R in GITHUB_REPOSITORY;
//                                        GitHub outputs "run_id" (empty:
//                                        none) and "name" (the store
//                                        artifact's name); --fresh:
//                                        none is looked for (a scan of
//                                        everything was asked for)
//   store-use  --find F --store-dir D --ort-version V --out F
//                                        checks the store downloaded to
//                                        D; F: the status (used or why
//                                        not); removes D when not used;
//                                        warns when everything is
//                                        scanned again; GitHub output
//                                        "run_id" (empty: not used)
//   store-meta --ort-version V --out F [--ort-image I]
//            [--product-repository R] [--product-ref REF]
//                                        store.json for the store this
//                                        run leaves behind
//   topics   --scanner-dir D --managers F --out-dir D
//            [--ledger L] [--today YYYY-MM-DD]
//            [--block-at none|high|medium|low]
//            [--product-repository R] [--product-ref REF]
//            [--legattice-commit SHA] [--ledger-commit SHA]
//                                        D/topics.json + D/topics.md:
//                                        what a person must decide,
//                                        after the decisions in the
//                                        ledger folder L; D/drafts/:
//                                        a ledger file to fill in per
//                                        undecided topic, named
//                                        1-high.open.<id>.json.
//                                        With a ledger, also
//                                        D/notice-additions.json:
//                                        what its decisions add to the
//                                        product's notices (R and REF
//                                        name what was scanned, the
//                                        SHAs the Legattice that ran
//                                        and the ledger it read).
//                                        Fails when undecided topics
//                                        reach the block level (after
//                                        writing). Every file and the
//                                        summary leave out why a topic
//                                        was decided and who decided
//                                        (publicView): the ledger may
//                                        be private, the run public.
//
// Run where the ledger is, not in the scan workflow:
//
//   drafts --run ID --repository OWNER/NAME [--ledger L]
//                                        one step for a person: downloads
//                                        the drafts of that run (gh, its
//                                        ort-*-results artifact) and does
//                                        fill-drafts into L, in place. L
//                                        by default: the one folder next
//                                        to this Legattice clone holding
//                                        a ledger/ folder. The scan's
//                                        job summary prints this command
//                                        with the values filled in.
//   fill-drafts --drafts D --ledger L --out-dir O
//                                        the drafts of a scan (its
//                                        topics/drafts/) completed
//                                        from ledger folder L: a
//                                        reopened topic's draft gets
//                                        its earlier decision in full,
//                                        rationale included. Written
//                                        to O, which may be L; a file
//                                        already in O is kept, never
//                                        overwritten.
//
// A product's notices, run by the product (CI: the action.yml at the repository root;
// by hand: this file by its path):
//
//   notices --product P [--config F] [--additions F] [--out-dir D]
//           [--check] [--today YYYY-MM-DD]
//                                        THIRD-PARTY-NOTICES.md and
//                                        notices.json of the product in
//                                        folder P (src/notices/), as its
//                                        settings file F says (default
//                                        P/foss/notices-config.json,
//                                        docs/notices.md). --additions:
//                                        another notice-additions.json
//                                        than the settings name (a scan's
//                                        fresh one). Written under D
//                                        (default P); --check writes
//                                        nothing and fails when the
//                                        product's files differ.
//   gate    --product P [--config F] [--block]
//                                        the licence gate: fails when a
//                                        component or system package of
//                                        P's notices.json does not pass
//                                        the policy, a notice addition
//                                        cannot be applied (--block, a
//                                        release: also one for a version
//                                        no longer shipped), or the
//                                        notices are older than the list
//                                        of system packages. Reads
//                                        notices.json only.
//   sbom    --product P --out-dir D [--config F]
//           [--targets T1,T2] [--version V]
//                                        one CycloneDX SBOM per target of
//                                        P's settings, D/<name>-<label>
//                                        .cdx.json, from notices.json,
//                                        with the ledger's decisions
//                                        (the concluded licence).
//   release-files --product P --out-dir D [--config F]
//           [--targets T1,T2] [--version V] [--include F1,F2]
//                                        what a release attaches, in one
//                                        step: D/<name>_<version>_sbom.zip
//                                        with every target's SBOM and the
//                                        CycloneDX files --include names
//                                        (SBOMs the product made itself),
//                                        and a copy of P's notices.
//   audit   --product P [--config F] [--npm-report F]
//           [--cargo-report F] [--block] [--today YYYY-MM-DD]
//                                        the vulnerability audit: the
//                                        reports of npm audit --json and
//                                        cargo audit --json against P's
//                                        notices.json and its dated
//                                        exceptions. Without a report
//                                        option Legattice runs the tools
//                                        itself, on the lock files of P's
//                                        settings. Reports only, unless
//                                        --block (a release).
//   compare-additions --product P --scanned F [--config F]
//                                        whether a scan's notice-additions
//                                        .json F says what P's committed
//                                        one says, by content; GitHub
//                                        output "changed" (true | false).
//   appimage --product P --appimage F --unpacked D --target L
//           --out-dir O [--config F] [--version V]
//                                        on the Ubuntu machine that built
//                                        the Linux AppImage F (unpacked in
//                                        D) for target label L: checks it
//                                        against P's system packages, the
//                                        "own" and "generated" globs of
//                                        their list and the bundler parts
//                                        of its extra components; writes
//                                        O/<name>-<L>-appimage.cdx.json
//                                        (exact package versions), then
//                                        fails on any problem.
//
// Analyzer and scanner results are D/<manager>/analyzer-result.json
// and D/<manager>/scan-result.json, as `ort ... -o D/<manager>`
// writes them. Node 24 built-ins only.
//**************************************************************

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { ortConfigYaml, SCANCODE_OPTIONS } from './ort-config.mjs';
import {
    filterAnalyzerResult, parseDryRunManagers, parseManagerList, scanErrors, scanTimings, skipOwnRepositoryPackages, workUnits,
} from './ort-result.mjs';
import { mergeTimings, planScan, renderPlanSummary, shardRuns } from './plan.mjs';
import { probeSizes } from './sizes.mjs';
import {
    annotation, checkStore, findStore, githubApi, isRepository, REASONS, reasonText, renderStoreSummary, STORE_FILE,
    storeArtifactName, STORE_FORMAT, storeDescription,
} from './store.mjs';
import {
    applyLedger, blockingTopics, checkEntry, checkLedger, draftEntry, draftFileName, emptyLedger, fillDraft, isDate, isSigned,
    LedgerError, publicView, UNDECIDED,
} from '../ledger/ledger.mjs';
import { noticeAdditions } from '../ledger/additions.mjs';
import { draftsNextSteps, isRunId, renderCheatSheet } from '../ledger/cheatsheet.mjs';
import { renderTopics } from '../ledger/report.mjs';
import { EmbeddedError } from '../notices/embedded.mjs';
import { checkNoticesData, DEFAULT_REGENERATE, gateFindings, renderGateSummary } from '../notices/gate.mjs';
import { collect, CONFIG_FILE, outputFiles, platformLabels, platformTargets, renderOutputs, validateConfig } from '../notices/notices.mjs';
import { buildSbom, sbomFiles } from '../notices/sbom.mjs';
import { checkZipName, zipFiles } from '../notices/zip.mjs';
import { AUDIT_ECOSYSTEMS, evaluateFindings, findingLabel, parseCargoAudit, parseNpmAudit, renderAuditSummary, validateAdvisoryExceptions } from '../notices/audit.mjs';
import { auditTools, runAuditTools } from '../notices/audit-tools.mjs';
import { bundlerParts, debianArch, inventoryAppImage, readRuntimeCommit, validateBundleFiles } from '../notices/appimage.mjs';
import { validateSystemPackages, validateSystemPackagesConfig } from '../notices/system-packages.mjs';
import { escapeInline, renderNoticesSummary } from '../notices/render.mjs';
import { additionsDifference, loadAdditions } from '../notices/apply-additions.mjs';
import { SEVERITIES } from '../topics/licence-classes.mjs';
import { FORMAT, openTopics } from '../topics/topics.mjs';

/** Topic rows per section in the job summary; topics.md has them all. */
const SUMMARY_TOPIC_ROWS = 25;


/** An error the user caused (bad option, missing file): printed without a stack. */
export class UsageError extends Error {}

/** Undecided topics at the block level: the run fails, printed without a stack. */
export class BlockedError extends Error {}

/** The product's committed notices differ (notices --check): the summary says how to make them again. */
class StaleError extends BlockedError {
    constructor(message, remake) {
        super(message);
        this.remake = remake;
    }
}

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

/** --ledger must name an existing folder, not a file. */
function requireFolder(dir, what = 'the ledger folder') {
    if (!fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory()) {
        throw new UsageError(`${dir} is not a folder: give ${what}`);
    }
}

const writeText = (file, text) => {
    fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
    fs.writeFileSync(file, text);
};

const writeJson = (file, value) => writeText(file, JSON.stringify(value, null, 2) + '\n');


//**************************************************************
// requireOptions
//**************************************************************
/** Throws a UsageError naming the first missing option. */
function requireOptions(values, names) {
    for (const name of names) {
        if (values[name] === undefined) throw new UsageError(`--${name} is required`);
    }
}
// requireOptions END ******************************************


//**************************************************************
// readManagers
//**************************************************************
/** The managers file: one checked name per line. */
function readManagers(file) {
    const managers = parseManagerList(fs.readFileSync(file, 'utf8').split(/\r?\n/).join(','));
    if (managers.length === 0) throw new UsageError(`${file}: no package manager`);
    return managers;
}
// readManagers END ********************************************


//**************************************************************
// readTimings
//**************************************************************
/**
 * The timings file of earlier runs, or null on a first run. A broken
 * file only makes the plan worse, never the scan wrong: warn, go on.
 */
function readTimings(file, log) {
    if (file === undefined || !fs.existsSync(file)) return null;
    try {
        return readJson(file);
    } catch (e) {
        log(annotation('warning', 'Timings', `${file} is not readable (${e.message}); planning without earlier timings`));
        return null;
    }
}
// readTimings END *********************************************


/** Append to a file GitHub Actions names in an environment variable, when set. */
function appendGitHub(env, variable, text) {
    if (env[variable]) fs.appendFileSync(env[variable], text);
}


//**************************************************************
// commandConfig
//**************************************************************
function commandConfig(values) {
    requireOptions(values, ['out']);
    writeText(values.out, ortConfigYaml({ manager: values.manager ?? null }));
}
// commandConfig END *******************************************


//**************************************************************
// commandManagers
//**************************************************************
function commandManagers(values, log) {
    requireOptions(values, ['out']);
    if ((values['dry-run'] === undefined) === (values.list === undefined)) {
        throw new UsageError('give either --dry-run or --list');
    }
    const managers = values.list !== undefined
        ? parseManagerList(values.list)
        : parseDryRunManagers(fs.readFileSync(values['dry-run'], 'utf8'));
    if (managers.length === 0) throw new UsageError('no package manager found: nothing to scan');
    writeText(values.out, managers.join('\n') + '\n');
    log(`package managers: ${managers.join(', ')}`);
}
// commandManagers END *****************************************


//**************************************************************
// commandPlan
//**************************************************************
async function commandPlan(values, { env, log, probe }) {
    requireOptions(values, ['analyzer-dir', 'managers', 'max-shards', 'out']);
    const maxShards = Number(values['max-shards']);
    if (!Number.isInteger(maxShards) || maxShards < 1) {
        throw new UsageError(`--max-shards must be a whole number of at least 1, not ${values['max-shards']}`);
    }
    const analyzed = readManagers(values.managers).map((manager) => ({
        manager,
        result: readJson(path.join(values['analyzer-dir'], manager, 'analyzer-result.json')),
    }));
    const units = workUnits(analyzed);
    const timings = readTimings(values.timings, log);
    const urls = units.filter((u) => u.kind === 'package' && u.url && !timings?.units?.[u.id]).map((u) => u.url);
    const sizes = await probe(urls);
    const plan = planScan({ units, timings, sizes, maxShards });
    writeJson(values.out, plan);
    const summary = renderPlanSummary(plan, { earlier: timings !== null });
    log(summary);
    appendGitHub(env, 'GITHUB_STEP_SUMMARY', summary + '\n');
    appendGitHub(env, 'GITHUB_OUTPUT', `shards=${JSON.stringify(plan.shards.map((s) => s.index))}\n`);
}
// commandPlan END *********************************************


//**************************************************************
// commandSkipOwn
//**************************************************************
/**
 * Leaves the product's own repository packages out of the scan, in the
 * analyzer results under --analyzer-dir, in place (ORT skips a package
 * whose source origins are empty). The merge job's final scan reads
 * these files; the plan leaves the packages out by itself (workUnits).
 */
function commandSkipOwn(values, { env, log }) {
    requireOptions(values, ['analyzer-dir', 'managers']);
    const lines = [];
    for (const manager of readManagers(values.managers)) {
        const file = path.join(values['analyzer-dir'], manager, 'analyzer-result.json');
        const { result, skipped } = skipOwnRepositoryPackages(readJson(file));
        if (!skipped.length) continue;
        writeJson(file, result);
        for (const id of skipped) lines.push(`- \`${id}\` (${manager})`);
    }
    if (!lines.length) return;
    const summary = ['### Not scanned as packages: the product\'s own repository', '',
        'Scanned as the project already (a workflow calling `uses: ./…`):', '', ...lines].join('\n');
    log(summary);
    appendGitHub(env, 'GITHUB_STEP_SUMMARY', summary + '\n');
}
// commandSkipOwn END ******************************************


//**************************************************************
// commandShard
//**************************************************************
function commandShard(values, log) {
    requireOptions(values, ['plan', 'index', 'analyzer-dir', 'out-dir']);
    const index = Number(values.index);
    if (!Number.isInteger(index) || index < 1) throw new UsageError(`bad --index: ${values.index}`);
    const runs = shardRuns(readJson(values.plan), index);
    const lines = [];
    for (const run of runs) {
        const result = readJson(path.join(values['analyzer-dir'], run.manager, 'analyzer-result.json'));
        writeJson(path.join(values['out-dir'], `${run.manager}.json`), filterAnalyzerResult(result, new Set(run.packageIds)));
        lines.push(`${run.manager}\t${run.packageTypes}`);
        log(`shard ${index}: ${run.manager} -- ${run.packageIds.length} package(s)`
            + `${run.packageTypes.includes('PROJECT') ? ' and the project(s)' : ''}`);
    }
    writeText(path.join(values['out-dir'], 'runs.tsv'), lines.map((l) => l + '\n').join(''));
}
// commandShard END ********************************************


//**************************************************************
// commandCheck
//**************************************************************
/** Fails when ScanCode reported an error: that scan is incomplete. */
function commandCheck(values, log) {
    requireOptions(values, ['scanner-dir', 'managers']);
    const errors = readManagers(values.managers).flatMap((manager) =>
        scanErrors(readJson(path.join(values['scanner-dir'], manager, 'scan-result.json')))
            .map((e) => `${manager} ${e}`));
    if (errors.length > 0) {
        throw new BlockedError(`${errors.length} scan error(s), so the scan is incomplete:\n${errors.join('\n')}`);
    }
    log('scan check: no ScanCode errors');
}
// commandCheck END ********************************************


//**************************************************************
// commandTimings
//**************************************************************
function commandTimings(values, { env, log, today }) {
    requireOptions(values, ['scanner-dir', 'managers', 'plan', 'out']);
    // Only for the summary line: a missing status (a scan without the broker's
    // store check) leaves that line out, never fails the timings.
    const status = values['store-status'] !== undefined && fs.existsSync(values['store-status'])
        ? readJson(values['store-status'])
        : null;
    const since = status?.startedAt ?? null;
    const measured = readManagers(values.managers).map((manager) =>
        scanTimings(readJson(path.join(values['scanner-dir'], manager, 'scan-result.json')), { since }));
    const timings = mergeTimings({
        previous: readTimings(values.timings, log),
        measured,
        plan: readJson(values.plan),
        today: values.today ?? today,
    });
    writeJson(values.out, timings);
    const fresh = measured.reduce((sum, m) => ({
        count: sum.count + m.fresh.count, seconds: sum.seconds + m.fresh.seconds,
    }), { count: 0, seconds: 0 });
    const summary = [
        '## Scan times',
        '',
        ...(status === null ? [] : [storeOutcomeLine(status, measured), '']),
        `${Object.keys(timings.units).length} timings kept for the next plan.`,
        fresh.count === 0
            ? 'Every result came from the shards or earlier runs.'
            : `**${fresh.count} result(s) were scanned by this merge job** (${(fresh.seconds / 60).toFixed(1)} min):`
                + ' a shard did not deliver them (failed or out of time).',
        '',
    ].join('\n');
    log(summary);
    appendGitHub(env, 'GITHUB_STEP_SUMMARY', summary + '\n');
}
// commandTimings END ******************************************


//**************************************************************
// storeOutcomeLine
//**************************************************************
/**
 * One summary line for the merge job: how many results this run scanned
 * and how many came from earlier runs, and where those came from.
 */
function storeOutcomeLine(status, measured) {
    const sources = measured.reduce((sum, m) => sum + m.sources, 0);
    const scanned = measured.reduce((sum, m) => sum + (m.since?.count ?? 0), 0);
    const seconds = measured.reduce((sum, m) => sum + (m.since?.seconds ?? 0), 0);
    const counts = `${scanned} of ${sources} result(s) were scanned in this run (${(seconds / 60).toFixed(1)} min),`
        + ` ${sources - scanned} came from earlier runs.`;
    return status.used
        ? `${counts} Earlier results: run ${status.run.runId}.`
        : `${counts} **No earlier results were used:** ${reasonText(status)}`;
}
// storeOutcomeLine END ****************************************


//**************************************************************
// commandStoreFind
//**************************************************************
/**
 * Looks for the newest trusted store of earlier results. A failed lookup
 * is not an error of the scan -- it only makes it slower -- so it is
 * recorded as the reason, never thrown. With --fresh nothing is looked
 * up: the run asked for everything to be scanned again (reason ASKED).
 */
async function commandStoreFind(values, { env, log, github }) {
    requireOptions(values, ['out', 'product-repository']);
    const repository = env.GITHUB_REPOSITORY;
    if (!isRepository(repository)) throw new UsageError(`GITHUB_REPOSITORY must be owner/name, not ${repository ?? '(unset)'}`);
    const product = values['product-repository'];
    if (!isRepository(product)) throw new UsageError(`--product-repository must be owner/name, not ${product}`);
    let result;
    if (values.fresh) {
        result = { found: null, reason: REASONS.ASKED, detail: {} };
    } else {
        try {
            result = await findStore({ api: github ?? githubApi({ env }), repository, product });
        } catch (e) {
            result = { found: null, reason: REASONS.LOOKUP_FAILED, detail: { message: e.message } };
        }
    }
    writeJson(values.out, { format: STORE_FORMAT, repository, product, ...result });
    log(result.found
        ? `earlier scan results: run ${result.found.runId} (${result.found.event}, ${result.found.ref ?? 'no ref'})`
        : `no earlier scan results: ${result.reason}`);
    appendGitHub(env, 'GITHUB_OUTPUT', `run_id=${result.found?.runId ?? ''}\nname=${storeArtifactName(product)}\n`);
}
// commandStoreFind END ****************************************


//**************************************************************
// commandStoreUse
//**************************************************************
/**
 * Decides whether the store found by store-find, downloaded to
 * --store-dir, is used: it must have arrived and fit this scan (ORT
 * version, ScanCode options). Writes the status, the job summary and,
 * when everything is scanned again, a warning with the reason. A store
 * not used is removed, so nothing after reads it by mistake.
 */
function commandStoreUse(values, { env, log, now }) {
    requireOptions(values, ['find', 'store-dir', 'ort-version', 'out']);
    const find = readJson(values.find);
    const storeDir = values['store-dir'];
    const run = find.found ?? null;
    let reason = find.reason ?? (run ? null : REASONS.NONE);
    let detail = find.detail ?? {};
    if (run) {
        if (!fs.existsSync(storeDir)) {
            reason = REASONS.DOWNLOAD_FAILED;
            detail = {};
        } else {
            let description = null;
            try {
                description = readJson(path.join(storeDir, STORE_FILE));
            } catch {
                description = null;
            }
            const problem = checkStore(description, { ortVersion: values['ort-version'], scancodeOptions: SCANCODE_OPTIONS });
            if (problem) ({ reason, detail } = problem);
        }
    }
    const used = run !== null && reason === null;
    if (!used) fs.rmSync(storeDir, { recursive: true, force: true });
    const status = { format: STORE_FORMAT, startedAt: now(), repository: find.repository ?? null, product: find.product ?? null, used, run, reason, detail };
    writeJson(values.out, status);
    const summary = renderStoreSummary(status);
    log(summary);
    if (!used) log(annotation('warning', 'Full scan', `Everything is scanned again: ${reasonText(status)}`));
    appendGitHub(env, 'GITHUB_STEP_SUMMARY', summary + '\n');
    appendGitHub(env, 'GITHUB_OUTPUT', `run_id=${used ? run.runId : ''}\n`);
}
// commandStoreUse END *****************************************


//**************************************************************
// commandStoreMeta
//**************************************************************
/** store.json for the store this run leaves behind. */
function commandStoreMeta(values, { env, now }) {
    requireOptions(values, ['ort-version', 'out']);
    const server = env.GITHUB_SERVER_URL;
    const repo = env.GITHUB_REPOSITORY;
    writeJson(values.out, storeDescription({
        ortVersion: values['ort-version'],
        scancodeOptions: SCANCODE_OPTIONS,
        ortImage: values['ort-image'] ?? null,
        repository: values['product-repository'] ?? null,
        ref: values['product-ref'] ?? null,
        run: server && repo && env.GITHUB_RUN_ID ? `${server}/${repo}/actions/runs/${env.GITHUB_RUN_ID}` : null,
        at: now(),
    }));
}
// commandStoreMeta END ****************************************


//**************************************************************
// commandTopics
//**************************************************************
function commandTopics(values, { env, log, today }) {
    requireOptions(values, ['scanner-dir', 'managers', 'out-dir']);
    const blockAt = values['block-at'] ?? 'none';
    if (blockAt !== 'none' && !SEVERITIES.includes(blockAt)) {
        throw new UsageError(`--block-at must be none, ${SEVERITIES.join(', ')}, not ${blockAt}`);
    }
    const day = values.today ?? today;
    if (!isDate(day)) throw new UsageError(`--today must be a day, YYYY-MM-DD, not ${day}`);
    // Checked before the scan results are read: a broken ledger is the
    // cheaper mistake to report, and must never pass silently.
    const ledger = values.ledger === undefined ? emptyLedger() : readLedger(values.ledger, log);
    const results = readManagers(values.managers).map((manager) =>
        readJson(path.join(values['scanner-dir'], manager, 'scan-result.json')));
    const { counts, topics, items } = openTopics(results);
    // From here on only the public view: the private fields of the
    // decisions never reach a file, the summary or the log.
    const report = { format: FORMAT, counts, ...publicView(applyLedger(topics, ledger, day)) };

    const outDir = values['out-dir'];
    writeJson(path.join(outDir, 'topics.json'), report);
    writeText(path.join(outDir, 'topics.md'), renderTopics(report) + '\n');
    if (values.ledger !== undefined) {
        const unverifiable = [];
        const additions = noticeAdditions(items, report.topics, additionsSource(values, env, day), unverifiable);
        writeJson(path.join(outDir, 'notice-additions.json'), additions);
        for (const u of unverifiable) {
            log(annotation('warning', 'Notice addition', `decision ${u.topic} (${u.package}) is not in notice-additions.json:`
                + ` the scan recorded no SHA-1 for ${u.files.join(', ')}, so the product could not check it`));
        }
        const packages = new Set(additions.additions.map((a) => a.package.id)).size;
        log(`notice additions: ${additions.additions.length} decision(s) add licences to ${packages} package(s)`);
    }
    const drafts = path.join(outDir, 'drafts');
    fs.rmSync(drafts, { recursive: true, force: true });
    const undecidedTopics = report.topics.filter((t) => UNDECIDED.includes(t.status));
    for (const topic of undecidedTopics) {
        writeJson(path.join(drafts, draftFileName(topic)), draftEntry(topic));
    }
    const undecided = undecidedTopics.length;
    const summary = [
        renderTopics(report, { limit: SUMMARY_TOPIC_ROWS }),
        // On GitHub Actions, with something to decide: the exact commands.
        ...(undecided && isRepository(env.GITHUB_REPOSITORY) && isRunId(env.GITHUB_RUN_ID)
            ? ['', ...renderCheatSheet({ run: env.GITHUB_RUN_ID, repository: env.GITHUB_REPOSITORY })]
            : []),
    ].join('\n');
    log(summary);
    appendGitHub(env, 'GITHUB_STEP_SUMMARY', summary + '\n');

    const blocking = blockingTopics(report.topics, blockAt);
    if (blocking.length) {
        throw new BlockedError(`${blocking.length} undecided topic(s) at severity ${blockAt} or above,`
            + ` e.g. ${blocking.slice(0, 5).map((t) => t.id).join(', ')}`);
    }
}
// commandTopics END *******************************************


//**************************************************************
// additionsSource
//**************************************************************
/**
 * What notice-additions.json was made from: the product repository and
 * ref, the Legattice commit that ran and the commit of the ledger it read
 * (options), the day, and on GitHub Actions the run. Unknown parts are
 * null. The commits are options, not GITHUB_SHA: called from a product's
 * workflow, GITHUB_SHA is the product's commit. The ledger's repository
 * is not named: it may be private, and its name with it.
 */
function additionsSource(values, env, day) {
    const server = env.GITHUB_SERVER_URL;
    const repo = env.GITHUB_REPOSITORY;
    return {
        product: { repository: values['product-repository'] ?? null, ref: values['product-ref'] ?? null },
        date: day,
        legattice: values['legattice-commit'] ?? null,
        ledger: values['ledger-commit'] ?? null,
        run: server && repo && env.GITHUB_RUN_ID ? `${server}/${repo}/actions/runs/${env.GITHUB_RUN_ID}` : null,
    };
}
// additionsSource END *****************************************


//**************************************************************
// readLedger
//**************************************************************
/**
 * The decisions and unsigned drafts in a ledger folder (every *.json
 * file), checked. A folder that does not exist is an empty ledger:
 * Git keeps no empty folders, and a wrong path can only leave more
 * topics open, never close one.
 */
function readLedger(dir, log) {
    if (!fs.existsSync(dir)) {
        log(`ledger ${dir} does not exist: no decisions yet`);
        return emptyLedger();
    }
    const files = fs.readdirSync(dir).filter((name) => name.endsWith('.json')).sort().map((fileName) => {
        try {
            return { fileName, entry: readJson(path.join(dir, fileName)) };
        } catch (e) {
            return { fileName, error: e.message };
        }
    });
    try {
        const ledger = checkLedger(files);
        log(`ledger ${dir}: ${ledger.decisions.size} decision(s), ${ledger.drafts.size} unsigned draft(s)`);
        return ledger;
    } catch (e) {
        if (e instanceof LedgerError) throw new UsageError(`${dir}: ${e.message}`);
        throw e;
    }
}
// readLedger END **********************************************


//**************************************************************
// commandFillDrafts
//**************************************************************
/**
 * Completes a scan's drafts from the ledger (fillDraft) and writes them
 * to --out-dir. Each draft must be a sound, unsigned ledger file; all are
 * checked before the first is written, so a bad one leaves nothing
 * half done. A file of the same name already in --out-dir is kept: it
 * may hold work.
 */
function commandFillDrafts(values, log) {
    requireOptions(values, ['drafts', 'ledger', 'out-dir']);
    fillDraftsInto({ draftsDir: values.drafts, ledgerDir: values.ledger, outDir: values['out-dir'], log });
}
// commandFillDrafts END ***************************************


//**************************************************************
// fillDraftsInto
//**************************************************************
/**
 * The work of fill-drafts (see commandFillDrafts). Returns the names of
 * the files written.
 */
function fillDraftsInto({ draftsDir, ledgerDir, outDir, log }) {
    if (!fs.existsSync(draftsDir)) throw new UsageError(`${draftsDir} does not exist: give the drafts/ folder of a scan's topics`);
    requireFolder(ledgerDir);
    const ledger = readLedger(ledgerDir, log);
    const drafts = fs.readdirSync(draftsDir).filter((name) => name.endsWith('.json')).sort().map((fileName) => {
        let draft;
        try {
            draft = readJson(path.join(draftsDir, fileName));
        } catch (e) {
            throw new UsageError(`${fileName}: not readable JSON (${e.message})`);
        }
        const problems = checkEntry(draft, fileName);
        if (isSigned(draft?.decision)) problems.push('signed: a scan writes unsigned drafts only');
        if (problems.length) throw new UsageError(`${fileName}: ${problems.join('; ')}`);
        return { fileName, draft };
    });
    const counts = { filled: 0, unchanged: 0, kept: 0 };
    const written = [];
    for (const { fileName, draft } of drafts) {
        const target = path.join(outDir, fileName);
        if (fs.existsSync(target)) {
            log(`kept ${target}: already there`);
            counts.kept += 1;
            continue;
        }
        const filled = fillDraft(draft, ledger);
        writeJson(target, filled);
        written.push(fileName);
        counts[filled === draft ? 'unchanged' : 'filled'] += 1;
    }
    log(`fill-drafts: ${counts.filled} completed from the ledger, ${counts.unchanged} without an earlier decision,`
        + ` ${counts.kept} kept (already in ${outDir})`);
    return written;
}
// fillDraftsInto END ******************************************


/** Longest wait for `gh run download`: an artifact of ~10 MB takes seconds. */
const DOWNLOAD_TIMEOUT_MS = 10 * 60 * 1000;

/** The scan's results artifact, whatever ORT version made it. */
const RESULTS_ARTIFACT_PATTERN = 'ort-*-results';


//**************************************************************
// ghDownload
//**************************************************************
/**
 * Downloads the results artifact of run `run` of `repository` into
 * `dir` with the GitHub CLI (gh, logged in). Throws a UsageError when gh
 * is missing, fails or exceeds DOWNLOAD_TIMEOUT_MS.
 */
function ghDownload({ run, repository, dir }) {
    const result = spawnSync('gh', ['run', 'download', run, '-R', repository, '-p', RESULTS_ARTIFACT_PATTERN, '-D', dir], {
        stdio: 'inherit', timeout: DOWNLOAD_TIMEOUT_MS,
    });
    if (result.error) throw new UsageError(`gh run download failed: ${result.error.message} (is gh installed and logged in?)`);
    if (result.status !== 0) throw new UsageError(`gh run download failed (exit ${result.status}): is ${run} a run of ${repository}?`);
}
// ghDownload END **********************************************


//**************************************************************
// findLedger
//**************************************************************
/**
 * The ledger folder when none is given: the folders next to the
 * Legattice clone (`legatticeDir`) that hold a ledger/ folder -- a
 * product's ledger repository. Its ort.yml is optional: a product that
 * excludes nothing from the scan has none. Exactly one must be found.
 */
function findLedger(legatticeDir) {
    const workspace = path.dirname(legatticeDir);
    const found = fs.readdirSync(workspace, { withFileTypes: true })
        .filter((e) => e.isDirectory() && path.join(workspace, e.name) !== legatticeDir)
        .map((e) => path.join(workspace, e.name))
        .filter((dir) => fs.statSync(path.join(dir, 'ledger'), { throwIfNoEntry: false })?.isDirectory());
    if (found.length !== 1) {
        throw new UsageError(`${found.length ? `${found.length} ledger repositories` : 'no ledger repository'} next to`
            + ` ${legatticeDir}${found.length ? ` (${found.map((d) => path.basename(d)).join(', ')})` : ''}: give --ledger <folder>`);
    }
    return path.join(found[0], 'ledger');
}
// findLedger END **********************************************


//**************************************************************
// commandDrafts
//**************************************************************
/**
 * One step for a person after a scan: downloads the drafts of run --run
 * of --repository and completes them into the ledger (fillDraftsInto).
 * The ledger is --ledger, or found next to this Legattice clone
 * (findLedger). Ends with what to do next.
 */
async function commandDrafts(values, { log, download, legatticeDir }) {
    requireOptions(values, ['run', 'repository']);
    const { run, repository } = values;
    if (!isRunId(run)) throw new UsageError(`--run must be a run id (digits), not ${run}`);
    if (!isRepository(repository)) throw new UsageError(`--repository must be owner/name, not ${repository}`);
    const ledgerDir = values.ledger ?? findLedger(legatticeDir);
    requireFolder(ledgerDir);
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'legattice-drafts-'));
    try {
        log(`downloading the drafts of run ${run} of ${repository} ...`);
        await download({ run, repository, dir: tmp });
        // gh puts each artifact matched by a pattern into a folder of its name.
        const candidates = [tmp, ...fs.readdirSync(tmp).map((name) => path.join(tmp, name))]
            .map((dir) => path.join(dir, 'topics', 'drafts')).filter((dir) => fs.existsSync(dir));
        if (candidates.length !== 1) throw new UsageError(`run ${run} has ${candidates.length ? 'more than one' : 'no'} topics/drafts/ in its results`);
        const written = fillDraftsInto({ draftsDir: candidates[0], ledgerDir, outDir: ledgerDir, log });
        // Full paths, so the next steps work from any folder.
        const absoluteLedger = path.resolve(ledgerDir);
        log(['', ...draftsNextSteps({
            run,
            repository,
            ledgerDir: absoluteLedger,
            files: written.map((name) => path.join(absoluteLedger, name)),
        })].join('\n'));
    } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
    }
}
// commandDrafts END *******************************************


//**************************************************************
// readSettings
//**************************************************************
/** The product's folder (--product) and its checked notices settings (--config). */
function readSettings(values) {
    requireOptions(values, ['product']);
    const root = path.resolve(values.product);
    const configFile = path.resolve(root, values.config ?? CONFIG_FILE);
    if (!fs.existsSync(configFile)) throw new UsageError(`${configFile} not found: the product's notices settings (docs/notices.md, "The settings file")`);
    try {
        return { root, config: validateConfig(JSON.parse(fs.readFileSync(configFile, 'utf8'))) };
    } catch (e) {
        throw new UsageError(`${configFile}: ${e.message}`);
    }
}
// readSettings END ********************************************


//**************************************************************
// noticesDataOf
//**************************************************************
/** The product's notices.json, checked; a usage error when it is missing or malformed. */
function noticesDataOf(root, config) {
    const dataPath = path.resolve(root, config.output.data);
    if (!fs.existsSync(dataPath)) throw new UsageError(`${dataPath} not found: make the notices first (docs/notices.md, 1)`);
    try {
        return checkNoticesData(readJson(dataPath), config.output.data);
    } catch (e) {
        throw new UsageError(e.message);
    }
}
// noticesDataOf END *******************************************


//**************************************************************
// productOf
//**************************************************************
/**
 * The product an SBOM describes. Name and version: the npm manifest's,
 * else the settings' product name; --version overrides the version.
 */
function productOf(root, config, values) {
    let manifest = {};
    if (config.npm) {
        try {
            manifest = readJson(path.resolve(root, config.npm.manifest)) ?? {};
        } catch (e) {
            throw new UsageError(`npm manifest: ${e.message}`);
        }
    }
    const version = values.version ?? manifest.version;
    if (typeof version !== 'string' || !version) throw new UsageError('no product version: give --version (or "version" in the npm manifest)');
    return { name: manifest.name ?? config.product.name, version, licence: config.product.licence ?? null };
}
// productOf END ***********************************************


//**************************************************************
// commandNotices
//**************************************************************
/**
 * The product's notices: written, or with --check compared with the
 * product's committed files. Fails before writing anything when an
 * addition does not match the installed package (a decision made on
 * other file content); warns about additions for versions no longer
 * shipped and copyleft components without a known source location.
 */
async function commandNotices(values, { env, log, today, cargoMetadata }) {
    // Every annotation is also kept for the job summary: an annotation alone is easy to miss.
    const notes = [];
    const say = (level, title, message) => {
        notes.push({ level, title, message });
        log(annotation(level, title, message));
    };
    let outcome = null;
    let failed = null;
    let remake = null;
    try {
        outcome = await makeNotices(values, { log, say, today, cargoMetadata });
    } catch (e) {
        failed = e instanceof UsageError || e instanceof BlockedError ? e.message : String(e?.message ?? e);
        if (e instanceof StaleError) remake = e.remake;
        throw e;
    } finally {
        appendGitHub(env, 'GITHUB_STEP_SUMMARY', renderNoticesSummary({ outcome, failed, notes, remake }) + '\n');
    }
}
// commandNotices END ******************************************


//**************************************************************
// makeNotices
//**************************************************************
/**
 * The work of commandNotices. Reports through `say` (an annotation that, by LGT-REQ-17,
 * also reaches the job summary) and returns the result line.
 */
async function makeNotices(values, { log, say, today, cargoMetadata }) {
    const { root, config } = readSettings(values);
    const additionsFile = values.additions ? path.resolve(values.additions) : config.additions ? path.resolve(root, config.additions) : null;
    if (values.additions && !fs.existsSync(additionsFile)) throw new UsageError(`${additionsFile} not found`);
    // Before a product's first scan the settings may name a file that does not exist yet;
    // later the same silence would hide a deleted file or a typo, so it is said each time.
    if (!values.additions && additionsFile && !fs.existsSync(additionsFile)) {
        say('warning', 'Notices', `the settings name "additions": ${config.additions}, which does not exist:`
            + ' the notices carry no decided additions (expected only before the first scan)');
    }
    // The introduction names the file where the product keeps the additions, never the
    // path of a scan's download: the notices must not change with where the file came from.
    const additionsName = additionsFile && fs.existsSync(additionsFile) ? config.additions ?? 'notice-additions.json' : null;
    const inventory = await collect({ root, config, additionsFile, today: values.today ?? today, cargoMetadata });
    for (const line of [...inventory.warnings, ...inventory.additions.unused]) say('warning', 'Notices', line);
    // Recorded in notices.json (evaluation.pass); said here too, so it is not seen only by a gate that reads it.
    const failing = [
        ...inventory.entries.filter((e) => !e.evaluation.pass).map((e) => `${e.component.name} ${e.component.version}`),
        ...(inventory.system?.packages ?? []).filter((p) => !p.evaluation.pass).map((p) => `${p.item.package} (system package)`),
    ];
    if (failing.length) {
        say('warning', 'Policy', `${failing.length} component(s) do not pass the policy (notices.json,`
            + ` evaluation.problems): ${failing.join(', ')}`);
    }
    if (inventory.additions.problems.length) {
        for (const line of inventory.additions.problems) say('error', 'Notice addition', line);
        throw new BlockedError(`${inventory.additions.problems.length} notice addition(s) do not match the installed packages: scan this tree with Legattice again and take its notice-additions.json`);
    }
    let outputs;
    try {
        outputs = renderOutputs(config, inventory, { root, additionsName });
    } catch (e) {
        // A file of "embedded" that cannot be made: nothing is written (docs/notices.md, 2.5).
        if (!(e instanceof EmbeddedError)) throw e;
        say('error', 'Embedded notices', e.message);
        throw new BlockedError(e.message);
    }
    if (values.check) {
        const stale = outputs.filter(([rel, text]) => {
            const file = path.join(root, rel);
            return !fs.existsSync(file) || fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') !== text;
        }).map(([rel]) => rel);
        if (stale.length) {
            throw new StaleError(`out of date: ${stale.join(', ')} -- run the notices command without --check and commit them`,
                { commands: config.regenerate ?? DEFAULT_REGENERATE, files: outputFiles(config) });
        }
        const upToDate = `${outputs.map(([rel]) => rel).join(' and ')} are up to date (${inventory.entries.length} components)`;
        log(`notices: ${upToDate}`);
        return upToDate;
    }
    const outDir = path.resolve(values['out-dir'] ?? root);
    for (const [rel, text] of outputs) {
        const file = path.join(outDir, rel);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, text);
        log(`notices: wrote ${file} (${Buffer.byteLength(text)} bytes)`);
    }
    return `wrote ${outputs.map(([rel]) => rel).join(' and ')} (${inventory.entries.length} components)`;
}
// makeNotices END *********************************************


//**************************************************************
// commandGate
//**************************************************************
/**
 * The licence gate (docs/notices.md, 5): fails when a component or
 * system package does not pass the policy, a notice addition cannot be
 * applied (with --block also one for a version no longer shipped), or
 * the notices are older than the list of system packages. Reads
 * notices.json only; writes its section of the job summary.
 */
function commandGate(values, { env, log }) {
    const { root, config } = readSettings(values);
    const dataFile = config.output.data;
    const data = noticesDataOf(root, config);
    let listed = null;
    let listFile = null;
    try {
        if (config.systemPackages) {
            const settings = validateSystemPackagesConfig(config.systemPackages, platformLabels(config));
            listFile = settings.list;
            listed = validateSystemPackages(readJson(path.resolve(root, listFile)), settings).map((p) => p.package);
        }
    } catch (e) {
        throw new UsageError(e.message);
    }
    const findings = gateFindings({ data, listed, dataFile, listFile, block: values.block === true });
    const { counts } = findings;
    const ecosystems = Object.entries(counts.byEcosystem).sort(([a], [b]) => a.localeCompare(b, 'en')).map(([eco, n]) => `${n} ${eco}`).join(', ');
    log(`gate: ${counts.components} components${ecosystems ? ` (${ecosystems})` : ''} from ${dataFile}`);
    if (listed !== null) log(`gate: ${counts.systemPackages} system packages (${listFile})`);
    for (const line of [...findings.warnings, ...findings.unused]) log(annotation('warning', 'Licence gate', line));
    for (const line of findings.failed) log(annotation('error', 'Policy', line));
    for (const line of findings.additions) log(annotation('error', 'Notice addition', line));
    for (const line of findings.stale) log(annotation('error', 'Notices out of date', line));
    appendGitHub(env, 'GITHUB_STEP_SUMMARY', renderGateSummary(findings, {
        product: config.product.name,
        licence: config.product.licence ?? null,
        policyFile: config.policy ?? null,
        additionsFile: config.additions ?? null,
        regenerate: config.regenerate ?? DEFAULT_REGENERATE,
        outputs: outputFiles(config),
    }) + '\n');
    const counted = [
        [findings.failed.length, 'outside the policy'],
        [findings.additions.length, 'notice addition(s) that cannot be applied'],
        [findings.stale.length, 'system package(s) out of date in the notices'],
    ].filter(([n]) => n > 0);
    if (counted.length) throw new BlockedError(`licence gate failed: ${counted.map(([n, what]) => `${n} ${what}`).join(', ')}`);
    log(`gate: everything ${config.product.name} ships fits its policy`);
}
// commandGate END *********************************************


//**************************************************************
// sbomInputs
//**************************************************************
/**
 * What the sbom and release-files commands both start from: the product,
 * its targets (--targets: only these triples) and its SBOM files, from
 * notices.json with the ledger's decisions (productOf names it).
 */
function sbomInputs(values) {
    const { root, config } = readSettings(values);
    const data = noticesDataOf(root, config);
    const product = productOf(root, config, values);
    let targets = platformTargets(config);
    if (values.targets !== undefined) {
        const wanted = values.targets.split(',').map((t) => t.trim()).filter(Boolean);
        const unknown = wanted.filter((w) => !targets.some((t) => t.triple === w));
        if (!wanted.length || unknown.length) throw new UsageError(`--targets: unknown target(s) ${unknown.join(', ') || '(none given)'}; the settings' are ${targets.map((t) => t.triple).join(', ')}`);
        targets = targets.filter((t) => wanted.includes(t.triple));
    }
    const files = sbomFiles({ product, targets, components: data.components, policyFile: config.policy ?? null });
    return { root, config, product, files };
}
// sbomInputs END **********************************************


//**************************************************************
// commandSbom
//**************************************************************
/** The product's SBOMs (docs/notices.md, 6): one CycloneDX file per target. */
function commandSbom(values, { log }) {
    requireOptions(values, ['out-dir']);
    const { files } = sbomInputs(values);
    const outDir = path.resolve(values['out-dir']);
    fs.mkdirSync(outDir, { recursive: true });
    for (const [name, text, count] of files) {
        fs.writeFileSync(path.join(outDir, name), text);
        log(`sbom: ${name} (${count} components)`);
    }
}
// commandSbom END *********************************************


//**************************************************************
// commandReleaseFiles
//**************************************************************
/**
 * What a release attaches, in one step (docs/notices.md, 6.1): into
 * --out-dir, <name>_<version>_sbom.zip with every target's SBOM and
 * the CycloneDX files --include names (SBOMs the product made itself,
 * such as one of a bundle's system packages), and a copy of the
 * product's notices. Refuses an included file that is not a CycloneDX
 * JSON document, and two files of the same name.
 */
function commandReleaseFiles(values, { log }) {
    requireOptions(values, ['out-dir']);
    const { root, config, product, files } = sbomInputs(values);
    const notices = path.resolve(root, config.output.notices);
    if (!fs.existsSync(notices)) throw new UsageError(`${notices} not found: make the notices first (docs/notices.md, 1)`);
    const entries = files.map(([name, text]) => [name, text]);
    const included = values.include === undefined ? [] : values.include.split(',').map((f) => f.trim()).filter(Boolean);
    if (values.include !== undefined && included.length === 0) throw new UsageError('--include: no file given');
    for (const file of included) {
        const full = path.resolve(file);
        if (!fs.existsSync(full)) throw new UsageError(`--include: ${full} not found`);
        const text = fs.readFileSync(full, 'utf8');
        let bom;
        try {
            bom = JSON.parse(text);
        } catch (e) {
            throw new UsageError(`--include: ${full} is not JSON (${e.message})`);
        }
        if (bom?.bomFormat !== 'CycloneDX') throw new UsageError(`--include: ${full} is not a CycloneDX document ("bomFormat": "CycloneDX")`);
        entries.push([path.basename(full), text]);
    }
    const names = entries.map(([name]) => name);
    const twice = names.find((n, i) => names.indexOf(n) !== i);
    if (twice) throw new UsageError(`two release files named ${twice}: rename the one given with --include`);
    entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

    // Everything checked and the zip built before anything is written.
    const zipName = `${product.name}_${product.version}_sbom.zip`;
    let zip;
    try {
        checkZipName(zipName);
        zip = zipFiles(entries);
    } catch (e) {
        throw new UsageError(e.message);
    }
    const outDir = path.resolve(values['out-dir']);
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, zipName), zip);
    log(`release-files: ${zipName} (${entries.length} SBOMs: ${entries.map(([name]) => name).join(', ')})`);
    fs.copyFileSync(notices, path.join(outDir, path.basename(notices)));
    log(`release-files: ${path.basename(notices)}`);
}
// commandReleaseFiles END *************************************


//**************************************************************
// commandAudit
//**************************************************************
/**
 * The vulnerability audit (docs/notices.md, 7): the reports of `npm audit
 * --json` and `cargo audit --json` sorted against notices.json and the
 * settings' "advisoryExceptions". Without --npm-report and --cargo-report
 * Legattice runs the tools itself (audit-tools.mjs); with either, it reads
 * the reports given. Only reports, unless --block (a release): then a
 * vulnerable shipped component without a valid exception fails, and so does
 * a report that is missing or unreadable.
 */
async function commandAudit(values, { env, log, today, auditExec }) {
    const { root, config } = readSettings(values);
    const data = noticesDataOf(root, config);
    const block = values.block === true;
    const day = values.today ?? today;
    if (!isDate(day)) throw new UsageError(`--today must be YYYY-MM-DD, not ${day}`);
    let exceptions = [];
    const exceptionsFile = config.advisoryExceptions ?? null;
    try {
        if (exceptionsFile) exceptions = validateAdvisoryExceptions(readJson(path.resolve(root, exceptionsFile)), exceptionsFile);
    } catch (e) {
        throw new UsageError(e.message);
    }

    // One report per package manager of the settings (cargo: per lock file);
    // each read on its own, so one unreadable report still leaves the others audited.
    const findings = [];
    const errors = [];
    const parsers = {
        npm: (report) => parseNpmAudit(report, readJson(path.resolve(root, config.npm.lockfile))),
        cargo: parseCargoAudit,
    };
    const reports = [];
    if (values['npm-report'] === undefined && values['cargo-report'] === undefined) {
        const { tools, errors: missing } = auditTools(config, root);
        const ran = await runAuditTools(tools, auditExec);
        errors.push(...missing, ...ran.errors);
        reports.push(...ran.reports);
    } else {
        for (const ecosystem of AUDIT_ECOSYSTEMS.filter((e) => config[e])) {
            const option = `${ecosystem}-report`;
            const file = values[option];
            if (file === undefined) {
                errors.push(`${ecosystem} audit: no report given (--${option})`);
                continue;
            }
            let text = '';
            try {
                text = fs.readFileSync(path.resolve(file), 'utf8');
            } catch {
                // An unreadable file is reported below, as one without a JSON report.
            }
            reports.push({ ecosystem, label: `${ecosystem} audit: ${file}`, text });
        }
    }
    for (const { ecosystem, label, text } of reports) {
        let report;
        try {
            report = JSON.parse(text);
        } catch {
            errors.push(`${label} holds no JSON report (did the tool run?)`);
            continue;
        }
        try {
            findings.push(...parsers[ecosystem](report));
        } catch (e) {
            errors.push(e.message);
        }
    }

    const { findings: evaluated, unused } = evaluateFindings({ findings, shipped: data.components, exceptions, today: day });
    const of = (status) => evaluated.filter((f) => f.status === status);
    const blocking = of('blocking');
    log(`audit: ${blocking.length} blocking, ${of('excepted').length} excepted, ${of('development').length} development only, `
        + `${of('informational').length} informational${block ? '' : ' (report only, no --block)'}`);
    // Would block a release: an error on a release, a warning anywhere else.
    const level = block ? 'error' : 'warning';
    for (const f of blocking) log(annotation(level, 'Vulnerable shipped component', `${findingLabel(f)}${f.note ? ` — ${f.note}` : ''}`));
    for (const e of errors) log(annotation(level, 'Vulnerability audit incomplete', e));
    for (const f of evaluated.filter((x) => x.status !== 'blocking')) log(`  [${f.status.toUpperCase()}] ${findingLabel(f)}`);
    for (const e of unused) log(annotation('warning', 'Vulnerability audit', `unused advisory exception ${e.ecosystem}:${e.package} ${e.advisory}: remove it from ${exceptionsFile}`));
    appendGitHub(env, 'GITHUB_STEP_SUMMARY', `${renderAuditSummary({ findings: evaluated, unused, errors, block, exceptionsFile }).join('\n')}\n`);
    if (!block) return;
    if (blocking.length || errors.length) {
        throw new BlockedError(`vulnerability audit: ${blocking.length} vulnerable shipped component(s) without exception, ${errors.length} report(s) missing or unreadable; a release is blocked`);
    }
}
// commandAudit END ********************************************


//**************************************************************
// commandAppImage
//**************************************************************
/**
 * The check of a built Linux AppImage (docs/notices.md, 8), on the Ubuntu
 * machine that built it: against the settings' system packages, the "own"
 * and "generated" globs of their list, and the bundler parts of the extra
 * components. Writes <name>-<label>-appimage.cdx.json (the exact package
 * versions) into --out-dir, also when the check fails, then fails on any
 * problem. `probes` replaces dpkg in tests ({owners, versions}).
 */
function commandAppImage(values, { log, probes }) {
    requireOptions(values, ['appimage', 'unpacked', 'target', 'out-dir']);
    const { root, config } = readSettings(values);
    if (!config.systemPackages) throw new UsageError('the settings name no "systemPackages" (docs/notices.md, 2.4): nothing to check an AppImage against');
    if (!config.extraComponents) throw new UsageError('the settings name no "extraComponents" with the AppImage\'s bundler parts (docs/notices.md, 8)');
    const data = noticesDataOf(root, config);
    const product = productOf(root, config, values);
    const label = values.target;
    const target = platformTargets(config).find((t) => t.label === label);
    if (!target) throw new UsageError(`--target: unknown label ${label}; the settings' are ${platformLabels(config).join(', ')}`);
    const arch = debianArch(target.triple);
    if (!arch) throw new UsageError(`--target ${label}: no AppImage is built for ${target.triple ?? 'it'} (Linux on x86_64 or aarch64)`);
    const unpacked = path.resolve(values.unpacked);
    requireFolder(unpacked, 'the unpacked AppImage folder (--unpacked)');
    let settings;
    let list;
    let globs;
    let bundler;
    let runtimeCommit;
    try {
        settings = validateSystemPackagesConfig(config.systemPackages, platformLabels(config));
        const parsed = readJson(path.resolve(root, settings.list));
        list = validateSystemPackages(parsed, settings);
        globs = validateBundleFiles(parsed, settings.list);
        bundler = bundlerParts(readJson(path.resolve(root, config.extraComponents))?.components, config.extraComponents);
        runtimeCommit = readRuntimeCommit(path.resolve(values.appimage));
    } catch (e) {
        throw new UsageError(e.message);
    }
    if (!settings.platforms.includes(label)) throw new UsageError(`--target ${label}: not a platform of the system packages (${settings.platforms.join(', ')})`);

    const evaluations = new Map((data.systemPackages ?? []).map((p) => [p.name, p.evaluation]));
    const files = { list: settings.list, extra: config.extraComponents, data: config.output.data };
    const { problems, warnings, components } = inventoryAppImage({
        root: unpacked, label, arch, list, globs, bundler, runtimeCommit, evaluations, files, ...probes,
    });
    const count = components.reduce((n, c) => n + c.files.length, 0);
    log(`appimage: ${components.length} packages, ${count} of their files in the ${label} AppImage; runtime type2-runtime ${runtimeCommit ?? 'unknown'}`);
    for (const w of warnings) log(annotation('warning', 'AppImage check', w));
    for (const p of problems) log(annotation('error', 'AppImage check', p));

    const bom = buildSbom({ product, target, components, policyFile: config.policy ?? null });
    const name = `${product.name}-${label}-appimage.cdx.json`;
    writeJson(path.join(path.resolve(values['out-dir']), name), bom);
    log(`appimage: ${name} (${components.length} components)`);
    if (problems.length) throw new BlockedError(`appimage: ${problems.length} problem(s); fix ${settings.list} or the build`);
}
// commandAppImage END *****************************************


//**************************************************************
// commandCompareAdditions
//**************************************************************
/**
 * Whether a scan's notice-additions.json says what the product's committed
 * one says (docs/notices.md, 4.4), by content: `source` and key order are
 * ignored. GitHub output "changed" (true | false), the topics that are new,
 * gone or changed, and a job-summary section when they differ. Never fails
 * on a difference: what it means for a release is the product's decision.
 */
function commandCompareAdditions(values, { env, log }) {
    requireOptions(values, ['scanned']);
    const { root, config } = readSettings(values);
    if (!config.additions) throw new UsageError('the settings name no "additions" file to compare with (docs/notices.md, 2)');
    const fresh = path.resolve(values.scanned);
    if (!fs.existsSync(fresh)) throw new UsageError(`${fresh} not found`);
    let committed;
    let scanned;
    try {
        committed = loadAdditions(path.resolve(root, config.additions)) ?? { additions: [] };
        scanned = loadAdditions(fresh);
    } catch (e) {
        throw new UsageError(e.message);
    }
    const diff = additionsDifference(committed, scanned);
    appendGitHub(env, 'GITHUB_OUTPUT', `changed=${!diff.equal}\n`);
    if (diff.equal) {
        log(`compare-additions: the scan adds what ${config.additions} says (${committed.additions.length} additions)`);
        return;
    }
    const lines = [
        ...diff.added.map((t) => `new: ${t}`),
        ...diff.removed.map((t) => `gone: ${t}`),
        ...diff.changed.map((t) => `changed: ${t}`),
    ];
    for (const l of lines) log(`  ${l}`);
    log(`compare-additions: the scan's notice additions differ from ${config.additions}`);
    appendGitHub(env, 'GITHUB_STEP_SUMMARY', [
        '## Legattice: notice additions changed',
        '',
        `This scan adds other notices than the committed \`${config.additions}\`:`,
        '',
        ...lines.map((l) => `- ${escapeInline(l)}`),
        '',
    ].join('\n') + '\n');
}
// commandCompareAdditions END *********************************


const OPTIONS = {
    out: { type: 'string' },
    manager: { type: 'string' },
    'dry-run': { type: 'string' },
    list: { type: 'string' },
    'analyzer-dir': { type: 'string' },
    'scanner-dir': { type: 'string' },
    managers: { type: 'string' },
    timings: { type: 'string' },
    'max-shards': { type: 'string' },
    plan: { type: 'string' },
    index: { type: 'string' },
    'out-dir': { type: 'string' },
    today: { type: 'string' },
    ledger: { type: 'string' },
    'block-at': { type: 'string' },
    'product-repository': { type: 'string' },
    'product-ref': { type: 'string' },
    'legattice-commit': { type: 'string' },
    'ledger-commit': { type: 'string' },
    run: { type: 'string' },
    repository: { type: 'string' },
    drafts: { type: 'string' },
    'store-status': { type: 'string' },
    find: { type: 'string' },
    'store-dir': { type: 'string' },
    'ort-version': { type: 'string' },
    'ort-image': { type: 'string' },
    fresh: { type: 'boolean' },
    product: { type: 'string' },
    config: { type: 'string' },
    additions: { type: 'string' },
    check: { type: 'boolean' },
    block: { type: 'boolean' },
    targets: { type: 'string' },
    version: { type: 'string' },
    'npm-report': { type: 'string' },
    'cargo-report': { type: 'string' },
    scanned: { type: 'string' },
    include: { type: 'string' },
    appimage: { type: 'string' },
    unpacked: { type: 'string' },
    target: { type: 'string' },
};


//**************************************************************
// main
//**************************************************************
/**
 * Runs one command. `deps` replaces the outside world in tests: env,
 * log, the size probe, today's date, the clock and the GitHub API
 * (`github`: route -> JSON; null: the real one, see githubApi), the
 * artifact download (`download`, ghDownload) and where this Legattice
 * clone is (`legatticeDir`, for findLedger), `cargo metadata`
 * (`cargoMetadata`, for notices), the audit tools' execFile
 * (`auditExec`, for audit) and dpkg (`appImageProbes`, for appimage).
 */
export async function main(argv, {
    env = process.env,
    log = console.log,
    probe = probeSizes,
    today = new Date().toISOString().slice(0, 10),
    now = () => new Date().toISOString(),
    github = null,
    download = ghDownload,
    legatticeDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'),
    cargoMetadata = undefined,
    auditExec = undefined,
    appImageProbes = {},
} = {}) {
    let parsed;
    try {
        parsed = parseArgs({ args: argv, options: OPTIONS, allowPositionals: true, strict: true });
    } catch (e) {
        throw new UsageError(e.message);
    }
    const [command, ...extra] = parsed.positionals;
    if (extra.length > 0) throw new UsageError(`unexpected argument: ${extra[0]}`);
    const { values } = parsed;
    switch (command) {
        case 'config': return commandConfig(values);
        case 'managers': return commandManagers(values, log);
        case 'plan': return commandPlan(values, { env, log, probe });
        case 'shard': return commandShard(values, log);
        case 'skip-own': return commandSkipOwn(values, { env, log });
        case 'check': return commandCheck(values, log);
        case 'timings': return commandTimings(values, { env, log, today });
        case 'topics': return commandTopics(values, { env, log, today });
        case 'store-find': return commandStoreFind(values, { env, log, github });
        case 'store-use': return commandStoreUse(values, { env, log, now });
        case 'store-meta': return commandStoreMeta(values, { env, now });
        case 'fill-drafts': return commandFillDrafts(values, log);
        case 'drafts': return commandDrafts(values, { log, download, legatticeDir });
        case 'notices': return commandNotices(values, { env, log, today, cargoMetadata });
        case 'gate': return commandGate(values, { env, log });
        case 'sbom': return commandSbom(values, { log });
        case 'release-files': return commandReleaseFiles(values, { log });
        case 'audit': return commandAudit(values, { env, log, today, auditExec });
        case 'compare-additions': return commandCompareAdditions(values, { env, log });
        case 'appimage': return commandAppImage(values, { log, probes: appImageProbes });
        default: throw new UsageError(`unknown command: ${command ?? '(none)'} -- see the head of ${path.basename(fileURLToPath(import.meta.url))}`);
    }
}
// main END ****************************************************


if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    main(process.argv.slice(2)).catch((e) => {
        console.error(annotation('error', 'Legattice', e instanceof UsageError || e instanceof BlockedError ? e.message : e.stack));
        process.exitCode = 1;
    });
}
