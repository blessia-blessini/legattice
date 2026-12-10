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
// The licence gate (gate.mjs)
//
// A build step that fails when something the product ships may
// not ship. It reads only what the notices command recorded in
// notices.json (each component's and system package's
// evaluation, the notice additions that could not be applied),
// so it needs no lock file, no package source and no network
// (docs/notices.md, "5. The licence gate").
//
// Three kinds of failure, reported apart because each is fixed
// differently: a component outside the policy (fix the policy or
// drop it), a notice addition that cannot be applied (scan
// again), notices out of date (make them again).
//**************************************************************

import { DATA_FORMAT } from './notices.mjs';
import { escapeInline, remakeSteps } from './render.mjs';

/** The default steps to make the notices again: Legattice cloned beside the product (docs/notices.md, 1). */
export const DEFAULT_REGENERATE = Object.freeze(['node ../legattice/src/scan/cli.mjs notices --product .']);


//**************************************************************
// checkNoticesData
//**************************************************************
/**
 * notices.json as the notices command writes it (docs/notices.md, 3).
 * @param {unknown} data notices.json, parsed
 * @param {string} file its path, for the message
 * @returns {object} data
 * @throws {Error} when it is not that format
 */
export function checkNoticesData(data, file) {
    if (data?.format !== DATA_FORMAT || !Array.isArray(data.components)) {
        throw new Error(`${file}: not notices.json format ${DATA_FORMAT} with "components": make the notices again`);
    }
    return data;
}
// checkNoticesData END ****************************************


//**************************************************************
// gateFindings
//**************************************************************
/**
 * What the gate reports, from notices.json and the product's current
 * list of system packages.
 * @param {object} input
 * @param {object} input.data notices.json, checked
 * @param {string[]|null} input.listed the packages the list file names now; null: no systemPackages setting
 * @param {string} input.dataFile notices.json's path, for the messages
 * @param {string|null} input.listFile the list file's path, for the messages
 * @param {boolean} input.block a release: unused additions fail too
 * @returns {{counts: object, failed: string[], additions: string[], stale: string[], warnings: string[], unused: string[]}}
 */
export function gateFindings({ data, listed, dataFile, listFile, block }) {
    const system = data.systemPackages ?? [];
    const problems = (e) => (e.evaluation?.problems ?? []).join('; ') || 'no evaluation';
    const fails = (e) => e.evaluation?.pass !== true;
    const failed = [
        ...data.components.filter(fails).map((c) => `${c.ecosystem}:${c.name}@${c.version} (${c.linkage}): ${problems(c)}`),
        ...system.filter(fails).map((p) => `${p.ecosystem}:${p.name} (${p.linkage}): ${problems(p)}`),
    ];
    // Out of date: the list changed after the notices were made. A listed package
    // without a result must not pass unjudged; one judged but no longer listed would
    // stay in the notices of a product that does not ship it.
    const judged = new Set(system.map((p) => p.name));
    const stale = listed === null ? [] : [
        ...listed.filter((n) => !judged.has(n)).map((n) => `debian:${n}: listed in ${listFile}, but ${dataFile} has no policy result for it`),
        ...[...judged].filter((n) => !listed.includes(n)).map((n) => `debian:${n}: in ${dataFile}, but no longer listed in ${listFile}`),
    ];
    const unused = data.unusedAdditions ?? [];
    const byEcosystem = {};
    for (const c of data.components) byEcosystem[c.ecosystem] = (byEcosystem[c.ecosystem] ?? 0) + 1;
    return {
        counts: { components: data.components.length, byEcosystem, systemPackages: system.length },
        failed,
        additions: [...(data.problems ?? []), ...(block ? unused : [])],
        stale,
        warnings: data.warnings ?? [],
        unused: block ? [] : unused,
    };
}
// gateFindings END ********************************************


//**************************************************************
// renderGateSummary
//**************************************************************
/**
 * The gate's section of the job summary: the result, then per kind of
 * failure what failed and what to do (LGT-REQ-10, 17).
 * @param {object} findings from gateFindings
 * @param {object} context
 * @param {string} context.product the product's name
 * @param {string|null} context.licence the product's licence, when the settings give one
 * @param {string|null} context.policyFile the settings' policy path
 * @param {string|null} context.additionsFile the settings' additions path
 * @param {string[]} context.regenerate the commands that make the notices again
 * @param {string[]} context.outputs the files those commands write
 * @returns {string} Markdown
 */
export function renderGateSummary(findings, { product, licence, policyFile, additionsFile, regenerate, outputs }) {
    const code = (s) => `\`${String(s).replace(/`/g, "'")}\``;
    const items = (lines) => lines.map((l) => `- ${code(l)}`);
    const { failed, additions, stale, warnings, unused } = findings;
    const lines = ['## Legattice licence gate', ''];
    const failing = failed.length + additions.length + stale.length;
    lines.push(failing ? `**Failed:** ${failing} finding(s) below.` : `**Passed:** everything ${escapeInline(product)} ships fits its policy.`, '');
    if (failed.length) {
        lines.push('### Components outside the policy', '',
            `${failed.length} component(s) do not pass the policy${licence ? ` for ${escapeInline(licence)}` : ''}:`, '', ...items(failed), '',
            `Review each licence; then record the outcome in ${policyFile ? code(policyFile) : 'the policy file'} (a clarification with evidence, or a dated exception), or drop the dependency.`, '');
    }
    if (additions.length) {
        lines.push('### Notice additions cannot be applied', '',
            `${additions.length} decision(s)${additionsFile ? ` of ${code(additionsFile)}` : ''} do not match what is shipped:`, '', ...items(additions), '',
            `Run the Legattice scan on this tree, decide what it reopens, and copy its notice-additions.json over ${additionsFile ? code(additionsFile) : 'the product\'s notice-additions.json'}.`, '');
    }
    if (stale.length) {
        lines.push('### Notices out of date', '', ...items(stale), '', ...remakeSteps({ commands: regenerate, files: outputs }));
    }
    if (unused.length) {
        lines.push('### Notice additions not applied', '', ...unused.map((l) => `- ${escapeInline(l)}`), '',
            'A release (`gate --block`) fails on these: scan the new version.', '');
    }
    if (warnings.length) lines.push('### Warnings', '', 'The gate does not fail on these.', '', ...warnings.map((l) => `- ${escapeInline(l)}`), '');
    return lines.join('\n');
}
// renderGateSummary END ***************************************
