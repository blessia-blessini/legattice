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
// A product's third-party notices (notices.mjs)
//
// From the product's lock files, its settings file and the notice
// additions its ledger decided (docs/notices.md):
//
//   THIRD-PARTY-NOTICES.md  per shipped component the licence used,
//                           its copyright lines, its full licence
//                           text, a ledger addition's licence and
//                           excerpts, and for a copyleft licence
//                           (MPL, LGPL, EPL ...) where the source of
//                           exactly that version is;
//   notices.json            the same as data, for a product's own
//                           checks (format: docs/notices.md).
//
// What ORT *detects* in a package never enters: a licence counts when
// the package declares it, the product's policy clarifies it, or the
// ledger decided it (notice additions). A licence the ledger decided
// to be a false positive is therefore never printed.
//
// Legattice is called, never imported: a product names this command
// (or the action at the repository root) when it wants its notices.
//**************************************************************

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { licenceClass } from '../topics/licence-classes.mjs';
import { attachAdditions, loadAdditions } from './apply-additions.mjs';
import { inventoryFromMetadata, runCargoMetadata } from './cargo-inventory.mjs';
import { embeddedOutputs, validateEmbeddedConfig } from './embedded.mjs';
import { leafKey, parseExpression, splitLeafKey } from './expression.mjs';
import { fallbackCopyright, findExhibitB, listLicenceFiles, selectTexts, shippedLicenceIds } from './licence-texts.mjs';
import { enrichFromManifest, inventoryFromLockfile } from './npm-inventory.mjs';
import { COPYLEFT_TYPES, evaluateComponent, licenceTypeMap, loadPolicy, obligationNote, unusedPolicyEntries } from './policy.mjs';
import { additionText, licenceBody, renderNotices, textKey } from './render.mjs';
import { collectSystemPackages, renderSystemSection, systemPackagesData, validateSystemPackagesConfig } from './system-packages.mjs';

export const CONFIG_FORMAT = 1;
export const DATA_FORMAT = 1;
/** The settings file a product keeps, relative to its root, unless --config names another. */
export const CONFIG_FILE = 'foss/notices-config.json';
/** Legattice's standard licence texts, one <SPDX id>.txt each. */
export const STANDARD_TEXTS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'licenses');
const DEFAULT_OUTPUT = Object.freeze({ notices: 'THIRD-PARTY-NOTICES.md', data: 'foss/notices.json' });
/** Licence classes of src/topics/licence-classes.mjs that are licence types of the notices. */
const CLASS_TYPES = new Set(['strong-copyleft', 'weak-copyleft', 'permissive']);
/** A product licence of the GPL family: MPL-2.0 Exhibit B code cannot be combined with it. */
const GPL_FAMILY_RE = /^(A?GPL|LGPL)-/i;
const isText = (v) => typeof v === 'string' && v.trim() !== '';


//**************************************************************
// validateConfig
//**************************************************************
/**
 * Checks a product's settings file (docs/notices.md, "The settings file")
 * and fills the defaults.
 * @param {unknown} config parsed JSON
 * @returns {object} the same object, defaults filled
 * @throws {Error} naming the first malformed field
 */
export function validateConfig(config) {
    const fail = (what) => { throw new Error(`notices settings: ${what}`); };
    if (!config || typeof config !== 'object' || Array.isArray(config)) fail('not an object');
    if (config.format !== CONFIG_FORMAT) fail(`"format" must be ${CONFIG_FORMAT}`);
    if (!isText(config.product?.name)) fail('"product.name" is required');
    if (config.product.licence !== undefined && !isText(config.product.licence)) fail('"product.licence" must be an SPDX expression');
    for (const key of ['intro', 'notes']) {
        if (config[key] !== undefined && !(Array.isArray(config[key]) && config[key].every(isText))) fail(`"${key}" must be a list of paragraphs`);
    }
    if (config.regenerate !== undefined && !(Array.isArray(config.regenerate) && config.regenerate.length && config.regenerate.every(isText))) {
        fail('"regenerate" must be a list of command lines');
    }
    for (const key of ['policy', 'licenceTexts', 'additions', 'extraComponents', 'extraSections', 'advisoryExceptions']) {
        if (config[key] !== undefined && !isText(config[key])) fail(`"${key}" must be a path`);
    }
    if (config.cargo !== undefined) {
        const { manifests, targets } = config.cargo;
        if (!Array.isArray(manifests) || !manifests.length || !manifests.every(isText)) fail('"cargo.manifests" must list at least one Cargo.toml');
        if (targets !== undefined && !(Array.isArray(targets) && targets.every((t) => isText(t?.triple) && isText(t?.label)))) {
            fail('"cargo.targets" must be a list of { "triple", "label" }');
        }
    }
    if (config.npm !== undefined && !(isText(config.npm?.lockfile) && isText(config.npm?.manifest))) {
        fail('"npm" needs "lockfile" (package-lock.json) and "manifest" (package.json)');
    }
    if (config.systemPackages !== undefined) validateSystemPackagesConfig(config.systemPackages, platformLabels(config));
    if (config.embedded !== undefined) config.embedded = validateEmbeddedConfig(config.embedded, { npm: config.npm !== undefined });
    if (!config.cargo && !config.npm && !config.extraComponents && !config.systemPackages) fail('nothing to list: give "cargo", "npm", "extraComponents" or "systemPackages"');
    config.output = { ...DEFAULT_OUTPUT, ...(config.output ?? {}) };
    if (!isText(config.output.notices) || !isText(config.output.data)) fail('"output.notices" and "output.data" must be paths');
    return config;
}
// validateConfig END ******************************************


//**************************************************************
// outputFiles
//**************************************************************
/** Every file the notices command writes for these settings: notices, notices.json, embedded files. */
export function outputFiles(config) {
    return [config.output.notices, config.output.data, ...(config.embedded ?? []).map((e) => e.output)];
}
// outputFiles END *********************************************


//**************************************************************
// platformTargets, platformLabels
//**************************************************************
/** The product's build targets, or one target "all" when it does not tell them apart. */
export function platformTargets(config) {
    return config.cargo?.targets?.length ? config.cargo.targets : [{ triple: null, label: 'all' }];
}

/** The labels of platformTargets. */
export function platformLabels(config) {
    return platformTargets(config).map((t) => t.label);
}
// platformTargets, platformLabels END ************************


//**************************************************************
// validateExtraComponents
//**************************************************************
/** The linkages a component no lock file lists may have (docs/notices.md, 2.2). */
export const EXTRA_LINKAGES = Object.freeze(['linked', 'build-time', 'shared-library', 'separate-program']);

/**
 * Checks the file `extraComponents` names (docs/notices.md, 2.2): what a
 * lock file cannot tell must at least be complete, or the notices would
 * show "undefined" where a name, version or linkage belongs.
 * @param {unknown} extra parsed JSON
 * @param {string[]} labels the product's platform labels
 * @returns {object[]} its components
 * @throws {Error} naming the first malformed entry and field
 */
export function validateExtraComponents(extra, labels) {
    const fail = (what) => { throw new Error(`extraComponents: ${what}`); };
    if (!extra || typeof extra !== 'object' || !Array.isArray(extra.components)) fail('needs "components": [ ... ]');
    extra.components.forEach((c, i) => {
        const at = `components[${i}]${isText(c?.name) ? ` (${c.name})` : ''}`;
        if (!c || typeof c !== 'object') fail(`${at} is not an object`);
        for (const key of ['name', 'version', 'license']) if (!isText(c[key])) fail(`${at}: "${key}" is required`);
        if (!EXTRA_LINKAGES.includes(c.linkage)) fail(`${at}: "linkage" must be one of ${EXTRA_LINKAGES.join(', ')}`);
        if (c.copyrights !== undefined && !(Array.isArray(c.copyrights) && c.copyrights.every(isText))) {
            fail(`${at}: "copyrights" must be a list of lines`);
        }
        for (const key of ['repository', 'sourceArchive']) {
            if (c[key] !== undefined && c[key] !== null && !isText(c[key])) fail(`${at}: "${key}" must be text`);
        }
        if (c.platforms !== undefined && c.platforms !== 'all') {
            if (!Array.isArray(c.platforms) || !c.platforms.length || !c.platforms.every(isText)) {
                fail(`${at}: "platforms" must be "all" or a list of platform labels`);
            }
            const unknown = c.platforms.filter((l) => !labels.includes(l));
            if (unknown.length) fail(`${at}: unknown platform label(s) ${unknown.join(', ')}; the product's are ${labels.join(', ')}`);
        }
    });
    return extra.components;
}
// validateExtraComponents END *********************************


//**************************************************************
// loadStandardTexts
//**************************************************************
/**
 * <id>.txt of each folder as an id -> normalised text map; a later folder
 * wins (the product's own texts over Legattice's).
 * @param {string[]} dirs
 * @returns {Record<string, string>}
 */
export function loadStandardTexts(dirs) {
    const texts = {};
    for (const dir of dirs) {
        for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.txt'))) {
            texts[file.slice(0, -4)] = fs.readFileSync(path.join(dir, file), 'utf8').replace(/\r\n?/g, '\n').trim();
        }
    }
    return texts;
}
// loadStandardTexts END ***************************************


//**************************************************************
// mergeComponent
//**************************************************************
/**
 * Adds a component seen on one target to the union over all targets.
 * "linked" on any target wins over "build-time".
 */
function mergeComponent(merged, component, label) {
    const key = `${component.ecosystem}:${component.name}@${component.version}`;
    const existing = merged.get(key);
    if (!existing) {
        merged.set(key, { component: { ...component }, platforms: new Set([label]) });
        return;
    }
    existing.platforms.add(label);
    if (component.linkage === 'linked') existing.component.linkage = 'linked';
}
// mergeComponent END ******************************************


//**************************************************************
// licenceTypes
//**************************************************************
/**
 * id -> licence type for the "Licences by type" summary and the source
 * offers: the policy's "types" first, then Legattice's licence classes,
 * so a product without a policy still sees MPL-2.0 as weak copyleft.
 * Keyed by the licence without its exception ("GPL-3.0-or-later" for
 * "GPL-3.0-or-later WITH GCC-exception-3.1"), as every reader looks it up.
 * @param {object|null} policy
 * @param {string[]} ids every licence key in use, exceptions included
 * @returns {Record<string, string>}
 */
export function licenceTypes(policy, ids) {
    const types = licenceTypeMap(policy);
    for (const key of ids) {
        const { id } = splitLeafKey(key);
        if (types[id]) continue;
        const cls = licenceClass(id);
        if (CLASS_TYPES.has(cls)) types[id] = cls;
    }
    return types;
}
// licenceTypes END ********************************************


//**************************************************************
// productIsGplFamily
//**************************************************************
/** True when some licence of the product's own expression is GPL, LGPL or AGPL. */
export function productIsGplFamily(licence) {
    if (!isText(licence)) return false;
    try {
        const leaves = [];
        const walk = (n) => (n.type === 'license' ? leaves.push(n.id) : n.args.forEach(walk));
        walk(parseExpression(licence));
        return leaves.some((id) => GPL_FAMILY_RE.test(id));
    } catch {
        return false;
    }
}
// productIsGplFamily END **************************************


//**************************************************************
// collect
//**************************************************************
/**
 * Builds the evaluated inventory of a product.
 * @param {object} options
 * @param {string} options.root the product's root folder
 * @param {object} options.config validated settings
 * @param {string|null} options.additionsFile notice-additions.json to apply (null: none)
 * @param {string} options.today YYYY-MM-DD
 * @param {(manifest: string, triple: string|null) => Promise<object>} [options.cargoMetadata] injectable for tests
 * @returns {Promise<{policy: object|null, targets: object[], entries: object[], standardTexts: Record<string,string>,
 *   additions: {source: object|null, problems: string[], unused: string[]}, warnings: string[],
 *   system: {settings: object, packages: object[]}|null}>}
 */
export async function collect({ root, config, additionsFile, today, cargoMetadata = runCargoMetadata }) {
    const at = (rel) => path.resolve(root, rel);
    const policy = config.policy ? loadPolicy(at(config.policy)) : null;
    const standardTexts = loadStandardTexts([STANDARD_TEXTS_DIR, ...(config.licenceTexts ? [at(config.licenceTexts)] : [])]);
    const targets = platformTargets(config);
    const labels = targets.map((t) => t.label);
    const merged = new Map();

    for (const manifest of config.cargo?.manifests ?? []) {
        const metas = await Promise.all(targets.map((t) => cargoMetadata(at(manifest), t.triple)));
        metas.forEach((meta, i) => {
            for (const c of inventoryFromMetadata(meta)) mergeComponent(merged, c, targets[i].label);
        });
    }
    if (config.npm) {
        const readJson = (rel) => JSON.parse(fs.readFileSync(at(rel), 'utf8'));
        const npmRoot = path.dirname(at(config.npm.lockfile));
        for (const c of inventoryFromLockfile(readJson(config.npm.lockfile), readJson(config.npm.manifest), npmRoot)) {
            enrichFromManifest(c);
            for (const label of labels) mergeComponent(merged, c, label);
        }
    }
    if (config.extraComponents) {
        const extra = JSON.parse(fs.readFileSync(at(config.extraComponents), 'utf8'));
        for (const x of validateExtraComponents(extra, labels)) {
            const component = { ecosystem: 'other', licenseFile: null, authors: [], homepage: null, dir: null, sourceArchive: null, ...x };
            const on = x.platforms === 'all' || x.platforms === undefined ? labels : labels.filter((l) => x.platforms.includes(l));
            for (const label of on) mergeComponent(merged, component, label);
        }
    }

    const gplProduct = productIsGplFamily(config.product.licence);
    const entries = [];
    for (const { component, platforms } of merged.values()) {
        const files = listLicenceFiles(component.dir);
        const evaluation = evaluateComponent(component, policy, today, shippedLicenceIds(files));
        const selection = selectTexts(evaluation.chosen.map(leafKey), files);
        if (Array.isArray(component.copyrights) && component.copyrights.length) selection.copyrights = component.copyrights;
        if (!selection.copyrights.length) selection.copyrights = [fallbackCopyright(component)];

        const obligations = evaluation.chosen.map((l) => obligationNote(l, policy, component.linkage)).filter(Boolean);
        if (gplProduct && evaluation.chosen.some((l) => l.id === 'MPL-2.0') && component.dir) {
            const hits = findExhibitB(component.dir);
            if (hits.length) {
                evaluation.pass = false;
                evaluation.problems.push(`MPL-2.0 Exhibit B ("Incompatible With Secondary Licenses") in ${hits.slice(0, 3).join(', ')}: cannot be combined with ${config.product.licence} code`);
            }
        }
        entries.push({
            component,
            evaluation,
            selection,
            platforms: labels.filter((l) => platforms.has(l)),
            obligation: obligations.length ? [...new Set(obligations)].join(' ') : null,
        });
    }

    const additionsData = additionsFile ? loadAdditions(additionsFile) : null;
    const { problems, unused } = attachAdditions(entries, additionsData, policy, standardTexts);

    // A copyleft licence (declared, chosen or added by the ledger) asks that the source of the
    // version shipped stays available (MPL-2.0 section 3.2(a), LGPL section 6, EPL-2.0 section 3):
    // the notices say where it is.
    const used = (e) => [...e.evaluation.chosen.map(leafKey), ...e.additions.flatMap((a) => a.licences)];
    const types = licenceTypes(policy, entries.flatMap(used));
    const warnings = [];
    for (const e of entries) {
        const copyleft = used(e).some((key) => COPYLEFT_TYPES.includes(types[splitLeafKey(key).id]));
        e.sourceOffer = copyleft ? e.component.sourceArchive ?? null : null;
        if (copyleft && !e.sourceOffer) {
            warnings.push(`${e.component.ecosystem}:${e.component.name}@${e.component.version}: copyleft licence, but no source location of exactly this version is known; give "sourceArchive" for it`);
        }
    }
    const system = config.systemPackages ? collectSystemPackages({ root, settings: config.systemPackages, labels, policy, today }) : null;
    const judged = [...entries.map((e) => e.component), ...(system?.packages ?? []).map((p) => p.component)];
    for (const line of unusedPolicyEntries(policy, judged)) warnings.push(`unused policy entry ${line}`);
    return { policy, targets, entries, standardTexts, licenceTypes: types, additions: { source: additionsData?.source ?? null, problems, unused }, warnings, system };
}
// collect END *************************************************


//**************************************************************
// introParagraphs
//**************************************************************
/**
 * The paragraphs after the title: the product's own (or the default
 * two), then which inputs made the file. The inputs are named as the
 * settings give them, so the file is the same on every machine.
 */
export function introParagraphs(config, additionsName) {
    const name = config.product.name;
    const own = config.intro ?? [
        ...(config.product.licence ? [`${name} is licensed under ${config.product.licence}.`] : []),
        `${name} includes the third-party components listed below. Each is used under the licence shown, and its copyright notices and licence text are reproduced here as that licence requires.`,
    ];
    const inputs = [
        ...(config.cargo ? ['Cargo.lock'] : []),
        ...(config.npm ? [path.posix.basename(config.npm.lockfile)] : []),
        ...(config.extraComponents ? [config.extraComponents] : []),
        ...(config.systemPackages ? [config.systemPackages.list] : []),
        ...(additionsName ? [additionsName] : []),
    ];
    const list = inputs.length > 1 ? `${inputs.slice(0, -1).join(', ')} and ${inputs.at(-1)}` : inputs[0];
    return [...own, `This file is generated by Legattice (command \`notices\`) from ${list}. Do not edit it by hand.`];
}
// introParagraphs END *****************************************


//**************************************************************
// noticesData
//**************************************************************
/**
 * notices.json: what THIRD-PARTY-NOTICES.md says, as data (docs/notices.md).
 * Texts are keyed like the anchors of the Markdown file.
 */
export function noticesData(config, { entries, standardTexts, additions, warnings, system = null }) {
    const texts = {};
    const keyOf = (body) => {
        const key = textKey(body);
        texts[key] = body;
        return key;
    };
    const components = [...entries]
        .sort((a, b) => a.component.name.localeCompare(b.component.name, 'en') || a.component.version.localeCompare(b.component.version, 'en')
            || a.component.ecosystem.localeCompare(b.component.ecosystem, 'en'))
        .map((e) => ({
            ecosystem: e.component.ecosystem,
            name: e.component.name,
            version: e.component.version,
            declared: e.evaluation.expression,
            used: e.evaluation.chosen.map(leafKey),
            linkage: e.component.linkage,
            platforms: e.platforms,
            repository: e.component.repository ?? e.component.homepage ?? null,
            sourceOffer: e.sourceOffer,
            copyrights: e.selection.copyrights,
            texts: e.selection.texts.map((t) => ({ id: t.id, source: t.source, ...(t.file ? { file: t.file } : {}), key: keyOf(licenceBody(t, standardTexts)) })),
            noticeFiles: e.selection.notices.map((n) => ({ name: n.name, key: keyOf(n.text) })),
            additions: e.additions.map((a) => ({
                topic: a.topic, licences: a.licences, copyrights: a.copyrights,
                texts: a.licences.flatMap((id) => {
                    const body = additionText(id, standardTexts);
                    return body ? [{ id, key: keyOf(body) }] : [];
                }),
                quotes: a.quotes.map((q) => ({ files: q.files, key: keyOf(q.text) })),
                unquoted: a.unquoted,
            })),
            obligation: e.obligation,
            evaluation: { pass: e.evaluation.pass, category: e.evaluation.category, clarified: e.evaluation.clarified, problems: e.evaluation.problems },
        }));
    return {
        format: DATA_FORMAT,
        product: { name: config.product.name, ...(config.product.licence ? { licence: config.product.licence } : {}) },
        additionsSource: additions.source,
        components,
        ...(system ? { systemPackages: systemPackagesData(system) } : {}),
        texts: Object.fromEntries(Object.entries(texts).sort(([a], [b]) => a.localeCompare(b, 'en'))),
        problems: additions.problems,
        unusedAdditions: additions.unused,
        warnings,
    };
}
// noticesData END *********************************************


//**************************************************************
// renderOutputs
//**************************************************************
/**
 * The two files, as [relative path, text] pairs.
 * @param {object} config validated settings
 * @param {object} inventory from collect
 * @param {{root: string, additionsName: string|null}} options
 * @returns {[string, string][]}
 */
export function renderOutputs(config, inventory, { root, additionsName }) {
    const name = config.product.name;
    const extraSections = [
        ...(inventory.system ? renderSystemSection(inventory.system) : []),
        ...(config.extraSections
            ? fs.readFileSync(path.resolve(root, config.extraSections), 'utf8').replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n').concat('')
            : []),
    ];
    const markdown = renderNotices({
        entries: inventory.entries,
        standardTexts: inventory.standardTexts,
        targets: inventory.targets,
        intro: introParagraphs(config, additionsName),
        notes: config.notes ?? [`Use: "linked" means the component is part of the shipped program; "build-time" means it only runs while ${name} is built and is listed for completeness.`],
        licenceTypes: inventory.licenceTypes,
        extraSections,
        additionsSource: inventory.additions.source,
        additionsFile: additionsName ?? undefined,
    });
    const data = noticesData(config, inventory);
    // Notices inside what the product makes (2.5), from the same data.
    const embedded = config.embedded
        ? embeddedOutputs(config.embedded, data, JSON.parse(fs.readFileSync(path.resolve(root, config.npm.lockfile), 'utf8')))
        : [];
    return [[config.output.notices, markdown], [config.output.data, JSON.stringify(data, null, 2) + '\n'], ...embedded];
}
// renderOutputs END *******************************************
