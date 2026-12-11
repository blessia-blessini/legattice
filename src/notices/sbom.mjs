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
// The product's SBOM, one per build target (sbom.mjs)
//
// One CycloneDX 1.6 JSON document per target of the settings,
// from notices.json: the components shipped on that target, each
// with its licence. Where the ledger decided that a component
// carries more than its declared licence (a notice addition),
// the SBOM gives the concluded expression -- declared AND added
// -- and names the topics (BL-7; docs/notices.md, "6. The SBOM").
//
// Deterministic: the serial number is derived from the content,
// and no timestamp is written, so the same commit gives the same
// file.
//**************************************************************

import crypto from 'node:crypto';

/** Prefix of the SBOM's own properties. */
const PROPERTY = 'legattice';


//**************************************************************
// purlFor
//**************************************************************
/**
 * Package URL (https://github.com/package-url/purl-spec) of a component.
 * @param {{ecosystem: string, name: string, version: string}} c
 * @returns {string|null} null for components no package manager knows
 */
export function purlFor(c) {
    if (c.ecosystem === 'cargo') return `pkg:cargo/${encodeURIComponent(c.name)}@${encodeURIComponent(c.version)}`;
    if (c.ecosystem === 'npm') {
        const [scope, name] = c.name.startsWith('@') ? c.name.split('/') : [null, c.name];
        const ns = scope ? `${encodeURIComponent(scope)}/` : '';
        return `pkg:npm/${ns}${encodeURIComponent(name)}@${encodeURIComponent(c.version)}`;
    }
    if (c.ecosystem === 'debian' && c.version !== '*') {
        const arch = c.arch ? `?arch=${encodeURIComponent(c.arch)}` : '';
        return `pkg:deb/${encodeURIComponent(c.distribution ?? 'debian')}/${encodeURIComponent(c.name)}@${encodeURIComponent(c.version)}${arch}`;
    }
    return null;
}
// purlFor END *************************************************


//**************************************************************
// concludedExpression
//**************************************************************
/**
 * The licence of a component after the ledger's decisions: its declared
 * expression, AND every licence a notice addition adds that it does not
 * already name. Null when it declares none and nothing was added.
 * @param {{declared: string|null, additions?: {licences: string[]}[]}} c a component of notices.json
 * @returns {{expression: string|null, concluded: boolean}}
 */
export function concludedExpression(c) {
    const added = [...new Set((c.additions ?? []).flatMap((a) => a.licences))]
        .filter((id) => !(c.declared ?? '').split(/[\s()]+/).includes(id))
        .sort();
    if (!added.length) return { expression: c.declared ?? null, concluded: false };
    const declared = c.declared ? (/\s(OR|AND|WITH)\s/.test(c.declared) ? `(${c.declared})` : c.declared) : null;
    return { expression: [declared, ...added].filter(Boolean).join(' AND '), concluded: true };
}
// concludedExpression END *************************************


//**************************************************************
// buildSbom
//**************************************************************
/**
 * One target's SBOM.
 * @param {object} input
 * @param {{name: string, version: string, licence: string|null}} input.product
 * @param {{triple: string|null, label: string}} input.target
 * @param {object[]} input.components components of notices.json shipped on this target
 * @param {string|null} input.policyFile the settings' policy path, named for a clarified licence
 * @returns {object} CycloneDX 1.6 BOM
 */
export function buildSbom({ product, target, components, policyFile }) {
    const list = components
        .map((c) => {
            const purl = purlFor(c);
            const out = {
                type: 'library',
                'bom-ref': purl ?? `other:${c.name}@${c.version}`,
                name: c.name,
                version: c.version,
                scope: c.linkage === 'build-time' ? 'excluded' : 'required',
            };
            if (purl) out.purl = purl;
            const { expression, concluded } = concludedExpression(c);
            if (expression) out.licenses = [{ expression, acknowledgement: concluded ? 'concluded' : 'declared' }];
            if (c.repository) out.externalReferences = [{ type: 'vcs', url: c.repository }];
            out.properties = [{ name: `${PROPERTY}:linkage`, value: c.linkage }];
            if (concluded && c.declared) out.properties.push({ name: `${PROPERTY}:declared-licence`, value: c.declared });
            for (const a of c.additions ?? []) out.properties.push({ name: `${PROPERTY}:ledger-topic`, value: a.topic });
            if (c.evaluation?.clarified) out.properties.push({ name: `${PROPERTY}:licence-clarified`, value: policyFile ?? 'policy' });
            return out;
        })
        .sort((a, b) => a['bom-ref'].localeCompare(b['bom-ref'], 'en'));

    const bom = {
        bomFormat: 'CycloneDX',
        specVersion: '1.6',
        serialNumber: '',
        version: 1,
        metadata: {
            component: {
                type: 'application',
                'bom-ref': `pkg:generic/${product.name}@${product.version}`,
                name: product.name,
                version: product.version,
                ...(product.licence ? { licenses: [{ expression: product.licence }] } : {}),
            },
            properties: [{ name: `${PROPERTY}:target`, value: target.triple ?? target.label }],
        },
        components: list,
    };
    const digest = crypto.createHash('sha256').update(JSON.stringify(bom)).digest('hex');
    bom.serialNumber = `urn:uuid:${digest.slice(0, 8)}-${digest.slice(8, 12)}-5${digest.slice(13, 16)}-${((parseInt(digest[16], 16) & 0x3) | 0x8).toString(16)}${digest.slice(17, 20)}-${digest.slice(20, 32)}`;
    return bom;
}
// buildSbom END ***********************************************


//**************************************************************
// sbomFiles
//**************************************************************
/**
 * Every SBOM of the product, as [file name, text] pairs: one per target,
 * `<name>-<label>.cdx.json`, with the components shipped on that target
 * (a component of every platform, "all", ships on each).
 * @param {object} input
 * @param {{name: string, version: string, licence: string|null}} input.product
 * @param {{triple: string|null, label: string}[]} input.targets
 * @param {object[]} input.components components of notices.json
 * @param {string|null} input.policyFile
 * @returns {[string, string, number][]} file name, text, number of components
 */
export function sbomFiles({ product, targets, components, policyFile }) {
    return targets.map((target) => {
        const onTarget = components.filter((c) => (c.platforms ?? []).includes(target.label) || (c.platforms ?? []).includes('all'));
        const bom = buildSbom({ product, target, components: onTarget, policyFile });
        return [`${product.name}-${target.label}.cdx.json`, JSON.stringify(bom, null, 2) + '\n', onTarget.length];
    });
}
// sbomFiles END ***********************************************
