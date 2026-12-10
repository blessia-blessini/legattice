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
// Notices inside what a product produces (embedded.mjs)
//
// A product may copy third-party material into a file it makes
// for its user: a stylesheet and fonts into an exported HTML
// document, say. Each copy must carry the material's notices.
// The product names, per such file, the packages it copies and
// the frame of the text (its first and last lines, the strings
// its container forbids); Legattice writes a plain-text file the
// product embeds, from the same data as THIRD-PARTY-NOTICES.md
// (docs/notices.md, "2.5 Notices inside what the product makes").
//
// Pure: data in, text out, LF line ends.
//**************************************************************

/** A package named in "embedded": an npm package by its package-lock.json key. */
const LOCK_KEY_PREFIX = 'node_modules/';
const TOPIC_RE = /^LT-[0-9a-f]{10}$/;
const isText = (v) => typeof v === 'string' && v.trim() !== '';
const isLines = (v) => Array.isArray(v) && v.every((l) => typeof l === 'string');

/** A notices file that cannot be made: the settings name what is not shipped or not decided. */
export class EmbeddedError extends Error {}


//**************************************************************
// validateEmbeddedConfig
//**************************************************************
/**
 * Checks the `embedded` settings and fills the defaults.
 * @param {unknown} list config.embedded
 * @param {{npm: boolean}} has which inputs the settings give
 * @returns {{output: string, header: string[], footer: string[], forbidden: string[], components: {lockKey: string, material: string, topics: string[]}[]}[]}
 * @throws {Error} naming the first malformed field
 */
export function validateEmbeddedConfig(list, has) {
    const fail = (what) => { throw new Error(`notices settings: "embedded": ${what}`); };
    if (!Array.isArray(list) || !list.length) fail('must be a non-empty list');
    if (!has.npm) fail('needs "npm": the packages are named by their package-lock.json key');
    const outputs = new Set();
    return list.map((e, i) => {
        const at = `[${i}]`;
        if (!e || typeof e !== 'object' || Array.isArray(e)) fail(`${at} is not an object`);
        if (!isText(e.output)) fail(`${at}: "output" must be a path`);
        if (outputs.has(e.output)) fail(`${at}: "${e.output}" is named twice`);
        outputs.add(e.output);
        for (const key of ['header', 'footer']) if (e[key] !== undefined && !isLines(e[key])) fail(`${at}: "${key}" must be a list of lines`);
        if (e.forbidden !== undefined && !(Array.isArray(e.forbidden) && e.forbidden.every(isText))) fail(`${at}: "forbidden" must be a list of strings`);
        if (!Array.isArray(e.components) || !e.components.length) fail(`${at}: "components" must be a non-empty list`);
        const components = e.components.map((c, j) => {
            const where = `${at}.components[${j}]`;
            if (!isText(c?.lockKey) || !c.lockKey.startsWith(LOCK_KEY_PREFIX) || !isText(c.material)) {
                fail(`${where}: needs "lockKey" (${LOCK_KEY_PREFIX}...) and "material"`);
            }
            if (c.topics !== undefined && !(Array.isArray(c.topics) && c.topics.every((t) => TOPIC_RE.test(t)))) {
                fail(`${where}: "topics" of ${c.lockKey} must be a list of ledger topic ids (LT-...)`);
            }
            return { lockKey: c.lockKey, material: c.material, topics: c.topics ?? [] };
        });
        return { output: e.output, header: e.header ?? [], footer: e.footer ?? [], forbidden: e.forbidden ?? [], components };
    });
}
// validateEmbeddedConfig END **********************************


//**************************************************************
// selectEmbedded
//**************************************************************
/**
 * Finds the component of each copied package in notices.json's
 * components, in the order of the list: the npm package the lock file
 * installs at `lockKey`, by name and the version the lock file names
 * (two installed copies of one package differ in version, or are one
 * component).
 * @param {object[]} components `components` of notices.json
 * @param {{lockKey: string, material: string, topics: string[]}[]} listed one entry's components
 * @param {object} lock package-lock.json
 * @param {string} output the entry's output, for the messages
 * @returns {{component: object, material: string, additions: object[]}[]}
 * @throws {EmbeddedError} when a package is not a shipped npm component, or a
 *   topic has no notice addition for it
 */
export function selectEmbedded(components, listed, lock, output) {
    return listed.map(({ lockKey, material, topics }) => {
        const name = lockKey.slice(lockKey.lastIndexOf(LOCK_KEY_PREFIX) + LOCK_KEY_PREFIX.length);
        const version = lock?.packages?.[lockKey]?.version;
        const component = components.find((c) => c.ecosystem === 'npm' && c.name === name && c.version === version);
        if (!component) throw new EmbeddedError(`${output}: "${lockKey}" is not a shipped npm package (check the lock file)`);
        const additions = topics.map((topic) => {
            const found = (component.additions ?? []).find((a) => a.topic === topic);
            if (!found) throw new EmbeddedError(`${output}: topic ${topic} of "${lockKey}" has no notice addition for that package (scan, decide it in the ledger, take the scan's notice-additions.json)`);
            return found;
        });
        return { component, material, additions };
    });
}
// selectEmbedded END ******************************************


//**************************************************************
// renderEmbedded
//**************************************************************
/**
 * The notices text of one file the product makes: the header lines, one
 * entry per copied package (licences, copyright lines, source, and each
 * notice addition the product named), the footer lines, then every licence
 * text and quoted excerpt once, with the packages that use it.
 * @param {{component: object, material: string, additions: object[]}[]} selected from selectEmbedded
 * @param {Record<string, string>} texts `texts` of notices.json: key -> text
 * @param {{output: string, header: string[], footer: string[], forbidden: string[]}} entry validated settings entry
 * @returns {string} LF line ends, trailing newline
 * @throws {EmbeddedError} on an unknown text key, or when the text holds a forbidden string
 */
export function renderEmbedded(selected, texts, { output, header, footer, forbidden }) {
    const lines = [...header];
    const textOf = (key) => {
        if (typeof texts?.[key] !== 'string') throw new EmbeddedError(`${output}: notices.json has no text "${key}"`);
        return texts[key];
    };
    // body -> {ids, users, kind}: "licence text", or "as found in the code" for an excerpt
    const bodies = new Map();
    const addText = (body, ids, user, kind = 'licence text') => {
        const key = body.replace(/\r\n?/g, '\n').trim();
        if (!bodies.has(key)) bodies.set(key, { ids: new Set(), users: new Set(), kind });
        for (const id of ids) bodies.get(key).ids.add(id);
        bodies.get(key).users.add(user);
    };
    for (const { component: c, material, additions } of selected) {
        lines.push(`- ${c.name} ${c.version} (${material}): ${c.used.join(' AND ')}`);
        for (const line of c.copyrights) lines.push(`  ${line}`);
        if (c.repository) lines.push(`  Source: ${c.repository}`);
        for (const t of c.texts) addText(textOf(t.key), [t.id], c.name);
        // Material inside the package under a licence of its own (a notice addition).
        for (const a of additions) {
            lines.push(`  Also: ${a.licences.join(' AND ')}`);
            for (const line of a.copyrights) lines.push(`    ${line}`);
            for (const t of a.texts) addText(textOf(t.key), [t.id], c.name);
            for (const q of a.quotes) addText(textOf(q.key), a.licences, c.name, 'as found in the code');
        }
    }
    lines.push(...footer);
    for (const [body, { ids, users, kind }] of bodies) {
        lines.push('', `---- ${[...ids].sort().join(', ')} ${kind} (${[...users].join(', ')}) ----`, '', body);
    }
    const text = lines.join('\n') + '\n';
    const hit = forbidden.find((s) => text.toLowerCase().includes(s.toLowerCase()));
    if (hit !== undefined) throw new EmbeddedError(`${output}: the notices contain "${hit}", which its container forbids`);
    return text;
}
// renderEmbedded END ******************************************


//**************************************************************
// embeddedOutputs
//**************************************************************
/**
 * Every embedded notices file, as [relative path, text] pairs.
 * @param {ReturnType<typeof validateEmbeddedConfig>} entries
 * @param {{components: object[], texts: Record<string, string>}} data notices.json, as an object
 * @param {object} lock package-lock.json
 * @returns {[string, string][]}
 */
export function embeddedOutputs(entries, data, lock) {
    return entries.map((e) => [e.output, renderEmbedded(selectEmbedded(data.components, e.components, lock, e.output), data.texts, e)]);
}
// embeddedOutputs END *****************************************
