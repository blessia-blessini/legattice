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
// System packages a product bundles (system-packages.mjs)
//
// A product that bundles Debian or Ubuntu packages (for example
// the system libraries inside a Linux AppImage)
// lists them itself: no lock file names them. Each entry gives the
// package, its source package and the licence a person read from
// its copyright file. Legattice judges each one with the product's
// policy and writes their own section of THIRD-PARTY-NOTICES.md:
// the product's heading and paragraphs (what the bundle carries,
// the written offer), then one row per package (docs/notices.md,
// "2.4 System packages").
//
// A package is pinned by its copyright file, not by its version,
// which changes with the build image: it is evaluated as version
// "*", the only version the policy allows a wildcard for.
//**************************************************************

import fs from 'node:fs';
import path from 'node:path';

import { evaluateComponent } from './policy.mjs';
import { escapeInline } from './render.mjs';

/** Linkages a system package may have; most are libraries loaded at run time. */
export const SYSTEM_LINKAGES = Object.freeze(['shared-library', 'separate-program', 'linked']);
/** The ecosystem of every system package: the policy allows version "*" for it alone. */
export const SYSTEM_ECOSYSTEM = 'debian';
const DEFAULT_LINKAGE = 'shared-library';
const PACKAGE_NAME_RE = /^[a-z0-9][a-z0-9.+-]+$/;
const isText = (v) => typeof v === 'string' && v.trim() !== '';


//**************************************************************
// validateSystemPackagesConfig
//**************************************************************
/**
 * Checks the `systemPackages` settings and fills the defaults.
 * @param {unknown} settings config.systemPackages
 * @param {string[]} labels the product's platform labels
 * @returns {{list: string, heading: string, intro: string[], platforms: string[], linkage: string}}
 * @throws {Error} naming the first malformed field
 */
export function validateSystemPackagesConfig(settings, labels) {
    const fail = (what) => { throw new Error(`notices settings: "systemPackages": ${what}`); };
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) fail('not an object');
    if (!isText(settings.list)) fail('"list" must be a path');
    if (!isText(settings.heading)) fail('"heading" is required');
    if (settings.intro !== undefined && !(Array.isArray(settings.intro) && settings.intro.every(isText))) fail('"intro" must be a list of paragraphs');
    if (settings.linkage !== undefined && !SYSTEM_LINKAGES.includes(settings.linkage)) fail(`"linkage" must be one of ${SYSTEM_LINKAGES.join(', ')}`);
    const platforms = settings.platforms ?? labels;
    if (!Array.isArray(platforms) || !platforms.length || !platforms.every(isText)) fail('"platforms" must be a list of platform labels');
    const unknown = platforms.filter((l) => !labels.includes(l));
    if (unknown.length) fail(`unknown platform label(s) ${unknown.join(', ')}; the product's are ${labels.join(', ')}`);
    // In the product's order, each once: "all" in the table compares counts.
    return { linkage: DEFAULT_LINKAGE, intro: [], ...settings, platforms: labels.filter((l) => platforms.includes(l)) };
}
// validateSystemPackagesConfig END ****************************


//**************************************************************
// validateSystemPackages
//**************************************************************
/**
 * Checks the list file and fills each entry's platforms.
 * @param {unknown} parsed the list file, parsed
 * @param {{list: string, platforms: string[]}} settings validated settings
 * @returns {object[]} the packages, sorted by name
 * @throws {Error} naming the first malformed entry
 */
export function validateSystemPackages(parsed, settings) {
    const fail = (what) => { throw new Error(`${settings.list}: ${what}`); };
    const list = parsed?.packages;
    if (!Array.isArray(list) || !list.length) fail('"packages" must be a non-empty list');
    const seen = new Set();
    const packages = list.map((p, i) => {
        const at = `packages[${i}]${isText(p?.package) ? ` (${p.package})` : ''}`;
        if (!p || typeof p !== 'object') fail(`${at} is not an object`);
        if (!(isText(p.package) && PACKAGE_NAME_RE.test(p.package))) fail(`${at}: "package" must be a package name`);
        for (const key of ['source', 'license']) if (!isText(p[key])) fail(`${at}: "${key}" is required`);
        if (p.note !== undefined && typeof p.note !== 'string') fail(`${at}: "note" must be text`);
        if (p.copyrightSha256 !== undefined && !(typeof p.copyrightSha256 === 'string' && /^[0-9a-f]{64}$/.test(p.copyrightSha256))) {
            fail(`${at}: "copyrightSha256" must be a SHA-256 in hex`);
        }
        if (p.platforms !== undefined) {
            if (!Array.isArray(p.platforms) || !p.platforms.length || !p.platforms.every((l) => settings.platforms.includes(l))) {
                fail(`${at}: "platforms" must list labels from ${settings.platforms.join(', ')}`);
            }
        }
        if (seen.has(p.package)) fail(`"${p.package}" is listed twice`);
        seen.add(p.package);
        // In the section's order, each once: a repeated label must not make it "all".
        return { ...p, platforms: p.platforms ? settings.platforms.filter((l) => p.platforms.includes(l)) : settings.platforms };
    });
    return packages.sort((a, b) => a.package.localeCompare(b.package, 'en'));
}
// validateSystemPackages END **********************************


//**************************************************************
// collectSystemPackages
//**************************************************************
/**
 * Reads, checks and evaluates a product's system packages.
 * @param {object} input
 * @param {string} input.root the product's root folder
 * @param {object} input.settings config.systemPackages, as written
 * @param {string[]} input.labels the product's platform labels
 * @param {object|null} input.policy validated policy
 * @param {string} input.today YYYY-MM-DD
 * @returns {{settings: object, packages: {item: object, component: object, evaluation: object}[]}}
 */
export function collectSystemPackages({ root, settings, labels, policy, today }) {
    const valid = validateSystemPackagesConfig(settings, labels);
    const parsed = JSON.parse(fs.readFileSync(path.resolve(root, valid.list), 'utf8'));
    const packages = validateSystemPackages(parsed, valid).map((item) => {
        const component = { ecosystem: SYSTEM_ECOSYSTEM, name: item.package, version: '*', license: item.license, linkage: valid.linkage, dir: null };
        return { item, component, evaluation: evaluateComponent(component, policy, today) };
    });
    return { settings: valid, packages };
}
// collectSystemPackages END ***********************************


//**************************************************************
// renderSystemSection
//**************************************************************
/**
 * The product's section for its system packages: heading, its own
 * paragraphs, one row per package. "all" when a package ships on every
 * platform of the section.
 * @param {{settings: object, packages: object[]}} system from collectSystemPackages
 * @returns {string[]} Markdown lines, ending with an empty line
 */
export function renderSystemSection({ settings, packages }) {
    const lines = [`## ${settings.heading}`, ''];
    for (const paragraph of settings.intro) lines.push(paragraph, '');
    lines.push('| Package | Source package | Licence | Platforms | Note |', '| --- | --- | --- | --- | --- |');
    for (const { item } of packages) {
        const platforms = item.platforms.length === settings.platforms.length ? 'all' : item.platforms.join(', ');
        lines.push(`| ${escapeInline(item.package)} | ${escapeInline(item.source)} | ${escapeInline(item.license)} | ${platforms} | ${escapeInline(item.note ?? '')} |`);
    }
    lines.push('');
    return lines;
}
// renderSystemSection END *************************************


//**************************************************************
// systemPackagesData
//**************************************************************
/** The `systemPackages` part of notices.json (docs/notices.md, 3). */
export function systemPackagesData({ settings, packages }) {
    return packages.map(({ item, evaluation }) => ({
        ecosystem: SYSTEM_ECOSYSTEM,
        name: item.package,
        source: item.source,
        license: item.license,
        linkage: settings.linkage,
        platforms: item.platforms,
        note: item.note ?? null,
        evaluation: { pass: evaluation.pass, category: evaluation.category, clarified: evaluation.clarified, problems: evaluation.problems },
    }));
}
// systemPackagesData END **************************************
