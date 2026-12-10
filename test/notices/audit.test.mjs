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
// Tests of the vulnerability audit: src/notices/audit.mjs and the
// audit command of src/scan/cli.mjs.
//**************************************************************

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { BlockedError, main, UsageError } from '../../src/scan/cli.mjs';
import {
    ADVISORY_ID_RE, evaluateFindings, findingLabel, parseCargoAudit, parseNpmAudit, renderAuditSummary, validateAdvisoryExceptions,
} from '../../src/notices/audit.mjs';

const TODAY = '2026-10-25';
const FILE = 'foss/advisory-exceptions.json';

//**************************************************************
// report fixtures
//**************************************************************
const advisory = (name, ghsa, extra = {}) => ({
    source: 1242767, name, dependency: name, title: `${name} advisory`, url: `https://github.com/advisories/${ghsa}`,
    severity: 'moderate', range: '<9', ...extra,
});

/** npm audit: katex shipped twice (hoisted + nested), vitest only through a dependency. */
const NPM_REPORT = {
    auditReportVersion: 2,
    vulnerabilities: {
        katex: { name: 'katex', severity: 'moderate', via: [advisory('katex', 'GHSA-238p-pmpm-9mq7')], nodes: ['node_modules/katex', 'node_modules/rehype-katex/node_modules/katex'] },
        vitest: { name: 'vitest', severity: 'moderate', via: ['@vitest/mocker'], nodes: ['node_modules/vitest'] },
        '@vitest/mocker': { name: '@vitest/mocker', severity: 'moderate', via: [advisory('@vitest/mocker', 'GHSA-qxg6-89mg-rqv8'), advisory('@vitest/mocker', 'GHSA-xp26-3454-mjgp')], nodes: ['node_modules/@vitest/mocker'] },
    },
    metadata: { vulnerabilities: { moderate: 3, total: 3 } },
};
const LOCK = {
    lockfileVersion: 3,
    packages: {
        '': {},
        'node_modules/katex': { version: '0.18.1' },
        'node_modules/rehype-katex/node_modules/katex': { version: '0.16.47' },
        'node_modules/vitest': { version: '4.1.11', dev: true },
        'node_modules/@vitest/mocker': { version: '4.1.11', dev: true },
    },
};

const rustsec = (id, title, extra = {}) => ({ id, package: 'x', title, aliases: [], informational: null, ...extra });
/** cargo audit: one vulnerability, one unsound, one yanked (no advisory). */
const CARGO_REPORT = {
    database: { 'advisory-count': 1352 },
    vulnerabilities: {
        found: true, count: 1,
        list: [{ advisory: rustsec('RUSTSEC-2026-0001', 'Out-of-bounds read', { aliases: ['GHSA-2222-3333-4444', 'CVE-2026-1234'] }), package: { name: 'democrate', version: '0.1.0' } }],
    },
    warnings: {
        unsound: [{ kind: 'unsound', advisory: rustsec('RUSTSEC-2024-0429', 'Unsoundness in VariantStrIter', { informational: 'unsound' }), package: { name: 'glib', version: '0.18.5' } }],
        yanked: [{ kind: 'yanked', advisory: null, package: { name: 'oldcrate', version: '1.0.0' } }],
    },
};
// report fixtures END *****************************************


describe('parseNpmAudit', () => {
    it('reports one finding per installed copy and advisory, with the copy version from the lock file', () => {
        const found = parseNpmAudit(NPM_REPORT, LOCK);
        assert.deepEqual(found.map((f) => `${f.name}@${f.version} ${f.advisory}`).sort(), [
            '@vitest/mocker@4.1.11 GHSA-qxg6-89mg-rqv8',
            '@vitest/mocker@4.1.11 GHSA-xp26-3454-mjgp',
            'katex@0.16.47 GHSA-238p-pmpm-9mq7',
            'katex@0.18.1 GHSA-238p-pmpm-9mq7',
        ]);
        assert.ok(found.every((f) => f.ecosystem === 'npm' && f.kind === 'vulnerability' && f.severity === 'moderate'));
        assert.equal(found.some((f) => f.name === 'vitest'), false, 'vulnerable only through a dependency');
    });

    it('keeps an advisory without a GHSA url under its npm source id, and ignores one naming another package', () => {
        const report = { auditReportVersion: 2, vulnerabilities: { a: { via: [{ source: 77, name: 'a', title: 't' }], nodes: ['node_modules/a'] } } };
        const [f] = parseNpmAudit(report, { packages: {} });
        assert.deepEqual([f.advisory, f.version, f.url], ['npm-77', null, null]);
        const other = { auditReportVersion: 2, vulnerabilities: { a: { via: [advisory('b', 'GHSA-2222-3333-4444')], nodes: ['node_modules/a'] } } };
        assert.deepEqual(parseNpmAudit(other, LOCK), []);
    });

    it('rejects an error report and an unknown format', () => {
        assert.throws(() => parseNpmAudit({ error: { code: 'ENOAUDIT', summary: 'audit endpoint returned an error' } }, LOCK), /audit endpoint returned an error/);
        for (const report of [{ auditReportVersion: 1, advisories: {} }, null]) assert.throws(() => parseNpmAudit(report, LOCK), /unknown report format/);
    });
});


describe('parseCargoAudit', () => {
    it('reports vulnerabilities, and warnings as informational kinds', () => {
        const found = parseCargoAudit(CARGO_REPORT);
        assert.deepEqual(found.map((f) => [f.name, f.kind, f.advisory]), [
            ['democrate', 'vulnerability', 'RUSTSEC-2026-0001'],
            ['glib', 'unsound', 'RUSTSEC-2024-0429'],
            ['oldcrate', 'yanked', null],
        ]);
        assert.deepEqual(found[0].aliases, ['GHSA-2222-3333-4444', 'CVE-2026-1234']);
        assert.equal(found[0].url, 'https://rustsec.org/advisories/RUSTSEC-2026-0001.html');
        assert.deepEqual([found[2].title, found[2].url], ['version yanked from crates.io', null]);
    });

    it('accepts a clean report, skips a warnings entry that is not a list, and rejects an unknown format', () => {
        assert.deepEqual(parseCargoAudit({ vulnerabilities: { found: false, count: 0, list: [] }, warnings: {} }), []);
        const extra = { ...CARGO_REPORT, warnings: { ...CARGO_REPORT.warnings, count: 2, note: 'x', none: null } };
        assert.deepEqual(parseCargoAudit(extra).map((f) => f.name), ['democrate', 'glib', 'oldcrate']);
        for (const report of [{}, { vulnerabilities: { list: [] } }, null]) assert.throws(() => parseCargoAudit(report), /unknown report format/);
    });
});


describe('validateAdvisoryExceptions', () => {
    const ok = { ecosystem: 'npm', package: 'katex', advisory: 'GHSA-238p-pmpm-9mq7', reason: 'not reachable', expires: '2027-01-01' };

    it('accepts GHSA, RUSTSEC and CVE ids', () => {
        for (const id of ['GHSA-238p-pmpm-9mq7', 'RUSTSEC-2024-0429', 'CVE-2026-12345']) assert.ok(ADVISORY_ID_RE.test(id), id);
        assert.deepEqual(validateAdvisoryExceptions({ exceptions: [ok] }, FILE), [ok]);
    });

    it('rejects an incomplete entry, naming the file, and a file without a list', () => {
        for (const entry of [{ ...ok, ecosystem: 'pip' }, { ...ok, package: '' }, { ...ok, advisory: 'GHSA-238P-PMPM-9MQ7' }, { ...ok, advisory: 'RUSTSEC-24-1' },
            { ...ok, reason: '  ' }, { ...ok, expires: '2027-1-1' }, { ...ok, expires: undefined }]) {
            assert.throws(() => validateAdvisoryExceptions({ exceptions: [entry] }, FILE), /^Error: foss\/advisory-exceptions\.json: exception .* needs ecosystem/);
        }
        assert.throws(() => validateAdvisoryExceptions({}, FILE), /must be a list/);
    });

    it('names an npm advisory by its GHSA id only; cargo by any id', () => {
        // npm audit reports no aliases, so a CVE or RUSTSEC id for npm could never match.
        for (const id of ['CVE-2026-12345', 'RUSTSEC-2024-0429']) {
            assert.throws(() => validateAdvisoryExceptions({ exceptions: [{ ...ok, advisory: id }] }, FILE), /npm advisory must be named by its GHSA id/);
        }
        const cargo = { ...ok, ecosystem: 'cargo', package: 'democrate', advisory: 'CVE-2026-12345' };
        assert.deepEqual(validateAdvisoryExceptions({ exceptions: [cargo] }, FILE), [cargo]);
    });
});


describe('evaluateFindings', () => {
    const shipped = [
        { ecosystem: 'npm', name: 'katex', version: '0.18.1' },
        { ecosystem: 'npm', name: 'katex', version: '0.16.47' },
        { ecosystem: 'cargo', name: 'democrate', version: '0.1.0' },
        { ecosystem: 'cargo', name: 'glib', version: '0.18.5' },
    ];
    const findings = [...parseNpmAudit(NPM_REPORT, LOCK), ...parseCargoAudit(CARGO_REPORT)];
    const statusOf = (result) => Object.fromEntries(result.findings.map((f) => [`${f.name}@${f.version} ${f.advisory}`, f.status]));

    it('blocks shipped vulnerabilities, not development tools or RustSec warnings, sorted blocking first', () => {
        const result = evaluateFindings({ findings, shipped, exceptions: [], today: TODAY });
        assert.deepEqual(statusOf(result), {
            'katex@0.18.1 GHSA-238p-pmpm-9mq7': 'blocking',
            'katex@0.16.47 GHSA-238p-pmpm-9mq7': 'blocking',
            'democrate@0.1.0 RUSTSEC-2026-0001': 'blocking',
            '@vitest/mocker@4.1.11 GHSA-qxg6-89mg-rqv8': 'development',
            '@vitest/mocker@4.1.11 GHSA-xp26-3454-mjgp': 'development',
            'glib@0.18.5 RUSTSEC-2024-0429': 'informational',
            'oldcrate@1.0.0 null': 'informational',
        });
        assert.deepEqual(result.findings.map((f) => f.status), ['blocking', 'blocking', 'blocking', 'development', 'development', 'informational', 'informational']);
    });

    it('excepts a shipped vulnerability until its exception expires, matched by id or alias', () => {
        const exceptions = [
            { ecosystem: 'npm', package: 'katex', advisory: 'GHSA-238p-pmpm-9mq7', reason: 'trust is off', expires: TODAY },
            { ecosystem: 'cargo', package: 'democrate', advisory: 'CVE-2026-1234', reason: 'not called', expires: '2026-10-24' },
        ];
        const result = evaluateFindings({ findings, shipped, exceptions, today: TODAY });
        const katex = result.findings.filter((f) => f.name === 'katex');
        assert.deepEqual(katex.map((f) => f.status), ['excepted', 'excepted']);
        assert.equal(katex[0].note, `excepted until ${TODAY}: trust is off`);
        const democrate = result.findings.find((f) => f.name === 'democrate');
        assert.deepEqual([democrate.status, democrate.note], ['blocking', 'exception expired on 2026-10-24']);
        assert.deepEqual(result.unused, []);
    });

    it('needs ecosystem and package to match; an exception for a development package is unused', () => {
        const wrong = [{ ecosystem: 'cargo', package: 'katex', advisory: 'GHSA-238p-pmpm-9mq7', reason: 'r', expires: '2099-01-01' }];
        const a = evaluateFindings({ findings, shipped, exceptions: wrong, today: TODAY });
        assert.ok(a.findings.filter((f) => f.name === 'katex').every((f) => f.status === 'blocking'));
        assert.deepEqual(a.unused, wrong);
        const dev = [{ ecosystem: 'npm', package: '@vitest/mocker', advisory: 'GHSA-qxg6-89mg-rqv8', reason: 'test only', expires: '2099-01-01' }];
        const b = evaluateFindings({ findings, shipped, exceptions: dev, today: TODAY });
        assert.equal(b.findings.find((f) => f.advisory === 'GHSA-qxg6-89mg-rqv8').status, 'development');
        assert.deepEqual(b.unused, dev);
    });

    it('treats a copy without a version as shipped when any version of it ships', () => {
        const f = { ecosystem: 'npm', name: 'katex', version: null, kind: 'vulnerability', advisory: 'GHSA-2222-3333-4444', aliases: [], title: 't' };
        assert.equal(evaluateFindings({ findings: [f], shipped, exceptions: [], today: TODAY }).findings[0].status, 'blocking');
        assert.equal(evaluateFindings({ findings: [{ ...f, name: 'other' }], shipped, exceptions: [], today: TODAY }).findings[0].status, 'development');
    });
});


describe('renderAuditSummary', () => {
    const evaluated = evaluateFindings({ findings: parseNpmAudit(NPM_REPORT, LOCK), shipped: [{ ecosystem: 'npm', name: 'katex', version: '0.18.1' }], exceptions: [], today: TODAY });
    const render = (options) => renderAuditSummary({ findings: [], unused: [], errors: [], block: false, exceptionsFile: FILE, ...options });

    it('labels a finding on one line, and says a release is blocked only with --block', () => {
        assert.equal(findingLabel(evaluated.findings[0]), 'npm:katex@0.18.1 GHSA-238p-pmpm-9mq7 (moderate) katex advisory');
        const release = render({ ...evaluated, block: true }).join('\n');
        assert.match(release, /^## Legattice vulnerability audit — release blocked/);
        assert.match(release, /\| blocking \| npm:katex@0\.18\.1 \| \[GHSA-238p-pmpm-9mq7\]\(https:\/\/github\.com\/advisories\/GHSA-238p-pmpm-9mq7\) \| moderate \|/);
        assert.match(release, /exception in `foss\/advisory-exceptions\.json`/);
        const pr = render({ ...evaluated }).join('\n');
        assert.match(pr, /^## Legattice vulnerability audit\n/);
        assert.match(pr, /only reports/);
    });

    it('lists reports that could not be read and unused exceptions; says so when there is nothing', () => {
        const unused = [{ ecosystem: 'cargo', package: 'gone', advisory: 'RUSTSEC-2020-0001' }];
        const report = render({ unused, errors: ['cargo audit: no report given (--cargo-report)'], block: true }).join('\n');
        assert.match(report, /release blocked/);
        assert.match(report, /\*\*Not audited:\*\* cargo audit: no report given/);
        assert.match(report, /Unused exception: cargo:gone RUSTSEC-2020-0001 — remove it from `foss\/advisory-exceptions\.json`/);
        assert.match(render({}).join('\n'), /^## Legattice vulnerability audit\n\n0 vulnerable shipped component\(s\)/);
    });

    it('escapes table cells and keeps each row and list item on one line', () => {
        const f = { ...evaluated.findings[0], title: 'a | b\r\n  second', note: 'excepted until 2099-01-01: line one\nline two' };
        const lines = render({ findings: [f], errors: ['npm audit:\nnetwork'] });
        assert.ok(lines.includes('- **Not audited:** npm audit: network'));
        assert.match(lines.find((l) => l.startsWith('| blocking |')), /\| a \\\| b second — excepted until 2099-01-01: line one line two \|$/);
        assert.equal(lines.some((l) => /^(second|line two)/.test(l)), false);
    });
});


describe('audit command', () => {
    let base;
    let product;
    let logged;
    let summary;
    const write = (file, value) => {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, JSON.stringify(value));
        return file;
    };
    const audit = (...args) => main(['audit', '--product', product, '--today', TODAY, ...args], { env: { GITHUB_STEP_SUMMARY: summary }, log: (l) => logged.push(l) });
    const component = (ecosystem, name, version) => ({ ecosystem, name, version, declared: 'MIT', linkage: 'linked', platforms: ['all'], additions: [], evaluation: { pass: true } });
    let npmReport;
    let cargoReport;

    beforeEach(() => {
        base = fs.mkdtempSync(path.join(os.tmpdir(), 'legattice-audit-'));
        product = path.join(base, 'product');
        summary = path.join(base, 'summary.md');
        logged = [];
        write(path.join(product, 'foss', 'notices-config.json'), {
            format: 1, product: { name: 'Demo' }, npm: { lockfile: 'package-lock.json', manifest: 'package.json' },
            cargo: { manifests: ['Cargo.toml'] }, advisoryExceptions: FILE,
        });
        write(path.join(product, 'package-lock.json'), LOCK);
        write(path.join(product, 'foss', 'notices.json'), { format: 1, components: [component('npm', 'katex', '0.18.1'), component('cargo', 'glib', '0.18.5')] });
        write(path.join(product, FILE), { exceptions: [] });
        npmReport = write(path.join(base, 'npm.json'), NPM_REPORT);
        cargoReport = write(path.join(base, 'cargo.json'), CARGO_REPORT);
    });
    afterEach(() => fs.rmSync(base, { recursive: true, force: true }));

    it('only reports without --block: warnings for what would block, and the job summary', async () => {
        await audit('--npm-report', npmReport, '--cargo-report', cargoReport);
        assert.equal(logged[0], 'audit: 1 blocking, 0 excepted, 4 development only, 2 informational (report only, no --block)');
        assert.ok(logged.includes('::warning title=Vulnerable shipped component::npm:katex@0.18.1 GHSA-238p-pmpm-9mq7 (moderate) katex advisory'));
        assert.match(fs.readFileSync(summary, 'utf8'), /^## Legattice vulnerability audit\n/);
    });

    it('with --block fails on a vulnerable shipped component, and passes once it is excepted', async () => {
        await assert.rejects(audit('--npm-report', npmReport, '--cargo-report', cargoReport, '--block'), (e) => e instanceof BlockedError && /1 vulnerable shipped/.test(e.message));
        write(path.join(product, FILE), { exceptions: [{ ecosystem: 'npm', package: 'katex', advisory: 'GHSA-238p-pmpm-9mq7', reason: 'not reachable', expires: '2099-01-01' }] });
        await audit('--npm-report', npmReport, '--cargo-report', cargoReport, '--block');
        assert.match(logged.at(-1), /\[INFORMATIONAL\]/);
    });

    it('reports a missing or unreadable report as not audited, which blocks only with --block', async () => {
        fs.writeFileSync(cargoReport, '');
        await audit('--cargo-report', cargoReport);
        assert.ok(logged.includes('::warning title=Vulnerability audit incomplete::npm audit: no report given (--npm-report)'));
        assert.ok(logged.some((l) => /^::warning title=Vulnerability audit incomplete::cargo audit: .*cargo\.json holds no JSON report/.test(l)));
        await assert.rejects(audit('--cargo-report', cargoReport, '--block'), /2 report\(s\) missing or unreadable/);
    });

    it('refuses a bad exceptions file, a bad --today and a missing notices.json', async () => {
        write(path.join(product, FILE), { exceptions: [{ ecosystem: 'npm' }] });
        await assert.rejects(audit(), (e) => e instanceof UsageError && /advisory-exceptions\.json: exception/.test(e.message));
        await assert.rejects(main(['audit', '--product', product, '--today', 'soon'], { env: {}, log: () => {} }), /--today must be YYYY-MM-DD/);
        fs.rmSync(path.join(product, 'foss', 'notices.json'));
        await assert.rejects(audit(), /notices\.json not found/);
    });
});
