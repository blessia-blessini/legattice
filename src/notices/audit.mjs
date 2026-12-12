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
// The vulnerability audit (audit.mjs)
//
// Reads the reports of `npm audit --json` and `cargo audit --json`,
// which Legattice runs itself (audit-tools.mjs) unless the product
// hands in reports of its own (--npm-report, --cargo-report), and sorts
// every finding against what the product ships (notices.json) and
// its dated exceptions (settings "advisoryExceptions"):
//
//   blocking       a shipped component, vulnerable, no valid exception
//   excepted       the same, with an exception not yet expired
//   development    vulnerable, but the version does not ship
//   informational  unmaintained, unsound, yanked (cargo audit warnings)
//
// docs/notices.md, "7. The vulnerability audit"; LGT-REQ-22.
//**************************************************************

import { escapeInline } from './render.mjs';
import { isText } from '../shared.mjs';

export const ADVISORY_ID_RE = /^(GHSA(-[23456789cfghjmpqrvwx]{4}){3}|RUSTSEC-\d{4}-\d{4}|CVE-\d{4}-\d{4,})$/;
export const AUDIT_ECOSYSTEMS = Object.freeze(['npm', 'cargo']);
const STATUS_ORDER = Object.freeze(['blocking', 'excepted', 'development', 'informational']);


//**************************************************************
// parseNpmAudit
//**************************************************************
/**
 * Findings of an `npm audit --json` report (auditReportVersion 2), one per
 * installed copy and advisory. An entry whose `via` holds only package names
 * is vulnerable through a dependency; that dependency is reported itself.
 * @param {object} report
 * @param {object} lock package-lock.json (versions of the installed copies)
 * @returns {object[]} findings
 * @throws {Error} on an error report or an unknown format
 */
export function parseNpmAudit(report, lock) {
    if (report?.error) throw new Error(`npm audit: ${report.error.summary || report.error.code || 'error'}`);
    if (report?.auditReportVersion !== 2 || typeof report.vulnerabilities !== 'object' || report.vulnerabilities === null) {
        throw new Error('npm audit: unknown report format (auditReportVersion 2 expected)');
    }
    const findings = new Map();
    for (const [name, entry] of Object.entries(report.vulnerabilities)) {
        const advisories = (entry.via ?? []).filter((v) => v && typeof v === 'object' && (v.name ?? name) === name);
        for (const node of entry.nodes ?? []) {
            const version = lock?.packages?.[node]?.version ?? null;
            for (const a of advisories) {
                const advisory = /\/(GHSA-[\w-]+)$/.exec(a.url ?? '')?.[1] ?? `npm-${a.source}`;
                findings.set(`${name}@${version}|${advisory}`, {
                    ecosystem: 'npm', name, version, kind: 'vulnerability', advisory, aliases: [],
                    title: a.title ?? '', severity: a.severity ?? null, url: a.url ?? null,
                });
            }
        }
    }
    return [...findings.values()];
}
// parseNpmAudit END *******************************************


//**************************************************************
// parseCargoAudit
//**************************************************************
/**
 * Findings of a `cargo audit --json` report: its vulnerabilities, and its
 * warnings (unmaintained, unsound, yanked, notice) as informational.
 * @param {object} report
 * @returns {object[]} findings
 * @throws {Error} on an unknown format
 */
export function parseCargoAudit(report) {
    if (!Array.isArray(report?.vulnerabilities?.list) || typeof report.warnings !== 'object' || report.warnings === null) {
        throw new Error('cargo audit: unknown report format (vulnerabilities.list and warnings expected)');
    }
    const finding = (item, kind) => {
        const a = item.advisory;
        return {
            ecosystem: 'cargo', name: item.package?.name, version: item.package?.version ?? null, kind,
            advisory: a?.id ?? null, aliases: a?.aliases ?? [],
            title: a?.title ?? (kind === 'yanked' ? 'version yanked from crates.io' : kind),
            severity: null, url: a?.id ? `https://rustsec.org/advisories/${a.id}.html` : null,
        };
    };
    const findings = report.vulnerabilities.list.map((v) => finding(v, 'vulnerability'));
    for (const [kind, list] of Object.entries(report.warnings)) {
        if (!Array.isArray(list)) continue; // a count or other metadata in a later format, not findings
        for (const w of list) findings.push(finding(w, w.kind ?? kind));
    }
    return findings;
}
// parseCargoAudit END *****************************************


//**************************************************************
// validateAdvisoryExceptions
//**************************************************************
/**
 * Every exception names one advisory for one package, why it is accepted,
 * and when that must be looked at again. A cargo advisory may be named by
 * its RUSTSEC id or an alias (GHSA, CVE); an npm advisory only by its GHSA
 * id, because npm audit reports no aliases -- a CVE could never match.
 * @param {object} data parsed file
 * @param {string} file its path, for messages
 * @returns {object[]}
 * @throws {Error} naming the first bad entry
 */
export function validateAdvisoryExceptions(data, file) {
    if (!Array.isArray(data?.exceptions)) throw new Error(`${file}: "exceptions" must be a list`);
    for (const e of data.exceptions) {
        if (!AUDIT_ECOSYSTEMS.includes(e?.ecosystem) || typeof e.package !== 'string' || !e.package
            || !ADVISORY_ID_RE.test(e.advisory ?? '') || !isText(e.reason)
            || !/^\d{4}-\d{2}-\d{2}$/.test(e.expires ?? '')) {
            throw new Error(`${file}: exception ${JSON.stringify(e)} needs ecosystem (npm | cargo), package, advisory (GHSA-…, RUSTSEC-…, CVE-…), reason, expires (YYYY-MM-DD)`);
        }
        if (e.ecosystem === 'npm' && !e.advisory.startsWith('GHSA-')) {
            throw new Error(`${file}: exception ${JSON.stringify(e)}: an npm advisory must be named by its GHSA id (npm audit reports no aliases)`);
        }
    }
    return data.exceptions;
}
// validateAdvisoryExceptions END ******************************


//**************************************************************
// evaluateFindings
//**************************************************************
/**
 * Gives every finding its status (see the module header) and lists the
 * exceptions that match no vulnerability any more.
 * @param {object} options
 * @param {object[]} options.findings from the parsers
 * @param {{ecosystem: string, name: string, version: string}[]} options.shipped components of notices.json
 * @param {object[]} options.exceptions validated advisory exceptions
 * @param {string} options.today YYYY-MM-DD
 * @returns {{findings: object[], unused: object[]}} findings sorted by status, then component
 */
export function evaluateFindings({ findings, shipped, exceptions, today }) {
    const keys = new Set(shipped.map((c) => `${c.ecosystem}:${c.name}@${c.version}`));
    const names = new Set(shipped.map((c) => `${c.ecosystem}:${c.name}`));
    // No version (an npm copy missing from the lockfile): assume it ships.
    const isShipped = (f) => (f.version === null ? names.has(`${f.ecosystem}:${f.name}`) : keys.has(`${f.ecosystem}:${f.name}@${f.version}`));
    const matches = (e, f) => e.ecosystem === f.ecosystem && e.package === f.name && (e.advisory === f.advisory || f.aliases.includes(e.advisory));
    const used = new Set();

    const out = findings.map((f) => {
        if (f.kind !== 'vulnerability') return { ...f, status: 'informational', note: null };
        if (!isShipped(f)) return { ...f, status: 'development', note: null };
        // Only a shipped finding uses an exception: one for a development
        // package changes nothing and is reported as unused.
        const exception = exceptions.find((e) => matches(e, f)) ?? null;
        if (exception) used.add(exception);
        if (exception && exception.expires >= today) return { ...f, status: 'excepted', note: `excepted until ${exception.expires}: ${exception.reason}` };
        return { ...f, status: 'blocking', note: exception ? `exception expired on ${exception.expires}` : null };
    });
    out.sort((a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status)
        || `${a.ecosystem}:${a.name}`.localeCompare(`${b.ecosystem}:${b.name}`, 'en')
        || String(a.advisory).localeCompare(String(b.advisory), 'en'));
    return { findings: out, unused: exceptions.filter((e) => !used.has(e)) };
}
// evaluateFindings END ****************************************


//**************************************************************
// findingLabel
//**************************************************************
/** One line naming a finding: `npm:katex@0.16.47 GHSA-… (moderate) title`. */
export function findingLabel(f) {
    const severity = f.severity ? ` (${f.severity})` : '';
    return `${f.ecosystem}:${f.name}@${f.version ?? '?'} ${f.advisory ?? f.kind}${severity} ${f.title}`.trim();
}
// findingLabel END ********************************************


//**************************************************************
// renderAuditSummary
//**************************************************************
/**
 * The job-summary Markdown of one audit.
 * @param {object} options
 * @param {object[]} options.findings evaluated
 * @param {object[]} options.unused exceptions matching nothing
 * @param {string[]} options.errors reports that could not be read
 * @param {boolean} options.block release mode
 * @param {string|null} options.exceptionsFile the settings' "advisoryExceptions"
 * @returns {string[]} lines
 */
export function renderAuditSummary({ findings, unused, errors, block, exceptionsFile }) {
    // A line break would end the table row or list item: one line per value.
    const cell = (s) => escapeInline(String(s).replace(/\s*[\r\n]+\s*/g, ' '));
    const count = (s) => findings.filter((f) => f.status === s).length;
    const blocking = count('blocking');
    const failed = block && (blocking > 0 || errors.length > 0);
    const lines = [
        `## Legattice vulnerability audit${failed ? ' — release blocked' : ''}`,
        '',
        `${blocking} vulnerable shipped component(s) without exception, ${count('excepted')} excepted, `
            + `${count('development')} in development tools only, ${count('informational')} informational (unmaintained, unsound, yanked).`
            + (block ? '' : ' Without --block (outside a release) this check only reports.'),
        '',
    ];
    for (const e of errors) lines.push(`- **Not audited:** ${cell(e)}`);
    if (errors.length) lines.push('');
    if (findings.length) {
        lines.push('| Status | Component | Advisory | Severity | Title |', '|---|---|---|---|---|');
        for (const f of findings) {
            const advisory = f.advisory ? (f.url ? `[${f.advisory}](${f.url})` : f.advisory) : '–';
            const title = cell(f.title) + (f.note ? ` — ${cell(f.note)}` : '');
            lines.push(`| ${f.status} | ${cell(`${f.ecosystem}:${f.name}@${f.version ?? '?'}`)} | ${advisory} | ${f.severity ?? '–'} | ${title} |`);
        }
        lines.push('');
    }
    for (const e of unused) lines.push(`- Unused exception: ${cell(`${e.ecosystem}:${e.package} ${e.advisory}`)} — remove it from \`${exceptionsFile}\`.`);
    if (unused.length) lines.push('');
    if (blocking) {
        const where = exceptionsFile ? `\`${exceptionsFile}\`` : 'the file the settings name as "advisoryExceptions"';
        lines.push(`A release is blocked while a shipped component has a known vulnerability: update it, or record a reasoned, dated exception in ${where}.`);
    }
    return lines;
}
// renderAuditSummary END **************************************
