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

/// Licence policy (policy.mjs)
///
/// Loads a product's licence policy (its format: docs/notices.md) and
/// decides, per component, which licence of its declared expression the
/// product uses, and whether that licence may ship in the product. The
/// notices need the first; a product's licence gate may read the second
/// from notices.json. Without a policy (`null`) every licence is allowed:
/// the choice among OR options is then by shipped licence text alone.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { CATEGORY_RANK, evaluateExpression, formatExpression, parseExpression, splitLeafKey } from './expression.mjs';
import { readJson } from '../shared.mjs';

/** The licence types `types` in policy.json may use, copyleft first. */
export const LICENCE_TYPES = Object.freeze(['strong-copyleft', 'weak-copyleft', 'permissive', 'public-domain']);
/** The types whose components the notices name one by one. */
export const COPYLEFT_TYPES = Object.freeze(['strong-copyleft', 'weak-copyleft']);
/**
 * Linkages that are not part of the product's own executable or bundle, and the
 * policy section consulted first for them: a library the dynamic linker
 * loads as a separate file, and a program of its own (the AppImage runtime).
 */
export const LINKAGE_SECTIONS = Object.freeze({ 'shared-library': 'sharedLibrary', 'separate-program': 'separateProgram' });


//**************************************************************
// linkageKey
//**************************************************************
/** The key a linkage section uses for a leaf: the whole `ID WITH exception`, or the id. */
const linkageKey = (leaf) => (leaf.exception ? `${leaf.id} WITH ${leaf.exception}` : leaf.id);
// linkageKey END **********************************************


//**************************************************************
// validatePolicy
//**************************************************************
/**
 * Checks the shape of a parsed policy and fills defaults.
 * @param {object} policy parsed policy.json
 * @returns {object} the same policy, defaults filled
 * @throws {Error} naming the first malformed field
 */
export function validatePolicy(policy) {
    if (!policy || typeof policy !== 'object') throw new Error('policy: not an object');
    for (const key of ['allowed', 'denied', 'allowedExceptions', 'preference', 'clarifications', 'exceptions']) {
        policy[key] ??= [];
        if (!Array.isArray(policy[key])) throw new Error(`policy: "${key}" must be an array`);
    }
    policy.obligation ??= {};
    if (typeof policy.obligation !== 'object' || Array.isArray(policy.obligation)) {
        throw new Error('policy: "obligation" must be an object of licence id -> note');
    }
    policy.types ??= {};
    if (typeof policy.types !== 'object' || Array.isArray(policy.types)) {
        throw new Error('policy: "types" must be an object of type -> licence ids');
    }
    for (const [type, ids] of Object.entries(policy.types)) {
        if (!LICENCE_TYPES.includes(type)) {
            throw new Error(`policy: unknown licence type "${type}" (known: ${LICENCE_TYPES.join(', ')})`);
        }
        if (!Array.isArray(ids) || !ids.every((id) => typeof id === 'string')) {
            throw new Error(`policy: "types.${type}" must be an array of licence ids`);
        }
    }
    const sections = Object.values(LINKAGE_SECTIONS);
    for (const name of sections) {
        policy[name] ??= {};
        policy[name].allowed ??= [];
        policy[name].obligation ??= {};
        if (!Array.isArray(policy[name].allowed) || typeof policy[name].obligation !== 'object' || Array.isArray(policy[name].obligation)) {
            throw new Error(`policy: "${name}" needs "allowed" (array) and "obligation" (licence -> note)`);
        }
    }
    const typed = new Set(Object.values(policy.types).flat());
    const baseId = (key) => splitLeafKey(key).id;
    const untyped = [
        ...policy.allowed, ...Object.keys(policy.obligation),
        ...sections.flatMap((name) => [...policy[name].allowed, ...Object.keys(policy[name].obligation)]),
    ].map(baseId).filter((id) => !typed.has(id));
    if (untyped.length) throw new Error(`policy: no entry in "types" for ${untyped.join(', ')}`);
    // A version wildcard is only for Debian packages, which a product pins by
    // the hash of their copyright file instead of by version.
    const wildcardOk = (entry) => entry.version !== '*' || entry.ecosystem === 'debian';
    for (const c of policy.clarifications) {
        if (!c.ecosystem || !c.name || !c.version || !c.license || !c.evidence?.file || !c.evidence?.sha256 || !wildcardOk(c)) {
            throw new Error(`policy: clarification ${JSON.stringify(c)} needs ecosystem, name, version (no "*" except for ecosystem debian), license, evidence.file, evidence.sha256`);
        }
    }
    for (const e of policy.exceptions) {
        if (!e.ecosystem || !e.name || !e.version || !e.reason || !/^\d{4}-\d{2}-\d{2}$/.test(e.expires ?? '') || !wildcardOk(e)) {
            throw new Error(`policy: exception ${JSON.stringify(e)} needs ecosystem, name, version (no "*" except for ecosystem debian), reason, expires (YYYY-MM-DD)`);
        }
    }
    return policy;
}
// validatePolicy END ******************************************


//**************************************************************
// loadPolicy
//**************************************************************
/**
 * Reads and validates a policy file.
 * @param {string} file path to policy.json
 * @returns {object}
 */
export function loadPolicy(file) {
    return validatePolicy(readJson(file));
}
// loadPolicy END **********************************************


/** The lists of a product without a policy: no clarification, exception or preference. */
const EMPTY_POLICY = Object.freeze(validatePolicy({}));


//**************************************************************
// classifyLeaf
//**************************************************************
/**
 * The category of a single licence leaf under the policy.
 * A `WITH` exception keeps the base licence's category only when the
 * exception is listed in `allowedExceptions`; otherwise it needs review.
 * For a component outside the product's own executable and bundle (a linkage in
 * `LINKAGE_SECTIONS`), that linkage's section is consulted first — by the
 * whole leaf, `ID WITH exception` included — and wins over the general lists.
 * @param {{id: string, exception: string|null}} leaf
 * @param {object} policy
 * @param {string} [linkage] the component's linkage
 * @returns {'allowed'|'obligation'|'review'|'denied'}
 */
export function classifyLeaf(leaf, policy, linkage) {
    if (!policy) return 'allowed';
    const section = policy[LINKAGE_SECTIONS[linkage]];
    if (section) {
        const key = linkageKey(leaf);
        if (section.allowed.includes(key)) return 'allowed';
        if (Object.hasOwn(section.obligation, key)) return 'obligation';
    }
    let base = 'review';
    if (policy.denied.includes(leaf.id)) base = 'denied';
    else if (policy.allowed.includes(leaf.id)) base = 'allowed';
    else if (Object.hasOwn(policy.obligation, leaf.id)) base = 'obligation';
    if (leaf.exception && base !== 'denied' && !policy.allowedExceptions.includes(leaf.exception)) {
        return 'review';
    }
    return base;
}
// classifyLeaf END ********************************************


//**************************************************************
// obligationNote
//**************************************************************
/**
 * The obligation note for a licence leaf a component is used under, or null.
 * Same lookup order as `classifyLeaf`: the linkage's section first, then
 * the general `obligation` list.
 * @param {{id: string, exception: string|null}} leaf
 * @param {object} policy
 * @param {string} [linkage]
 * @returns {string|null}
 */
export function obligationNote(leaf, policy, linkage) {
    if (!policy) return null;
    const note = policy[LINKAGE_SECTIONS[linkage]]?.obligation[linkageKey(leaf)];
    if (note) return note;
    return policy.obligation[leaf.id] ?? null;
}
// obligationNote END ******************************************


//**************************************************************
// sameComponent
//**************************************************************
/**
 * True when a policy entry names this component version. Version "*" matches
 * any version; `validatePolicy` admits it for ecosystem "debian" only.
 */
function sameComponent(entry, component) {
    return entry.ecosystem === component.ecosystem && entry.name === component.name
        && (entry.version === component.version || entry.version === '*');
}
// sameComponent END *******************************************


//**************************************************************
// evaluateComponent
//**************************************************************
/**
 * Applies the policy to one component.
 *
 * Order: a clarification replaces the declared licence (its evidence file
 * must still hash to the recorded value); a missing licence is denied; the
 * expression is evaluated; a 'review' result passes only with an unexpired
 * exception. 'denied' cannot be excepted.
 *
 * @param {object} component {ecosystem, name, version, license, dir}
 * @param {object} policy validated policy
 * @param {string} today YYYY-MM-DD, injected so tests are not date-dependent
 * @param {Set<string>} [shippedIds] licences whose text the package ships;
 *   among equally good OR options, one of these wins over `preference`, so
 *   the component's own text can be reproduced instead of a template
 * @returns {{pass: boolean, category: string, expression: string|null, chosen: object[], problems: string[], clarified: boolean}}
 */
export function evaluateComponent(component, policy, today, shippedIds = new Set()) {
    const problems = [];
    let declared = component.license;
    let clarified = false;

    const lists = policy ?? EMPTY_POLICY;
    const clarification = lists.clarifications.find((c) => sameComponent(c, component));
    if (clarification) {
        const evidencePath = path.join(component.dir ?? '', clarification.evidence.file);
        let actual = null;
        try {
            actual = crypto.createHash('sha256').update(fs.readFileSync(evidencePath)).digest('hex');
        } catch {
            problems.push(`clarification evidence "${clarification.evidence.file}" is missing`);
        }
        if (actual !== null && actual !== clarification.evidence.sha256) {
            problems.push(`clarification evidence "${clarification.evidence.file}" changed (sha256 ${actual}); re-check the licence and update the policy file`);
        }
        declared = clarification.license;
        clarified = true;
    }

    if (!declared) {
        return { pass: false, category: 'denied', expression: null, chosen: [], clarified, problems: [...problems, 'no licence declared; add a clarification to the policy file if the package ships a licence file'] };
    }

    let ast;
    try {
        ast = parseExpression(declared);
    } catch (e) {
        return { pass: false, category: 'review', expression: declared, chosen: [], clarified, problems: [...problems, `unparsable licence "${declared}": ${e.message}`] };
    }

    const rankLeaf = (leaf) => {
        const i = lists.preference.indexOf(leaf.id);
        return (shippedIds.has(leaf.id) ? 0 : 1000) + (i < 0 ? lists.preference.length : i);
    };
    const { category, chosen } = evaluateExpression(ast, (leaf) => classifyLeaf(leaf, policy, component.linkage), rankLeaf);
    const expression = formatExpression(ast);

    if (category === 'denied') {
        problems.push(`licence "${expression}" is denied by policy`);
    } else if (category === 'review') {
        const exception = lists.exceptions.find((e) => sameComponent(e, component));
        if (!exception) problems.push(`licence "${expression}" needs review: classify it in the policy file or add an exception`);
        else if (exception.expires < today) problems.push(`exception for "${expression}" expired on ${exception.expires}`);
    }

    return { pass: problems.length === 0 && CATEGORY_RANK[category] <= CATEGORY_RANK.review, category, expression, chosen, clarified, problems };
}
// evaluateComponent END ***************************************


//**************************************************************
// unusedPolicyEntries
//**************************************************************
/**
 * Clarifications and exceptions that match no shipped component — usually
 * left behind by a dependency bump. Reported as warnings, not failures.
 * @param {object} policy
 * @param {object[]} components
 * @returns {string[]} human-readable descriptions
 */
export function unusedPolicyEntries(policy, components) {
    if (!policy) return [];
    const unused = [];
    for (const kind of ['clarifications', 'exceptions']) {
        for (const entry of policy[kind]) {
            if (!components.some((c) => sameComponent(entry, c))) {
                unused.push(`${kind}: ${entry.ecosystem}:${entry.name}@${entry.version}`);
            }
        }
    }
    return unused;
}
// unusedPolicyEntries END *************************************


//**************************************************************
// licenceTypeMap
//**************************************************************
/**
 * The policy's "types" as a licence id -> type lookup.
 * @param {object} policy validated policy
 * @returns {Record<string, string>}
 */
export function licenceTypeMap(policy) {
    const map = {};
    for (const [type, ids] of Object.entries(policy?.types ?? {})) {
        for (const id of ids) map[id] = type;
    }
    return map;
}
// licenceTypeMap END ******************************************
