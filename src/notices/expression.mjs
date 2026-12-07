// LEGAL NOTE:
// LEGATTICE (tm) - FOSS scans and the ledger of what they leave open
// Copyright (C) 2026 Owner of blessini.com (a.k.a Blessia)
// email: blessia AT blessini.com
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

/// Licence expressions of the notices (expression.mjs)
///
/// Parses the licence expressions found in Cargo.toml `license` fields and
/// npm `license` fields, and evaluates them against a per-licence category.
///
/// The grammar is that of src/topics/spdx.mjs (SPDX 2.3 Annex D,
/// precedence WITH > AND > OR):
///   or   := and ("OR" and)*
///   and  := with ("AND" with)*
///   with := atom ("WITH" id)?
///   atom := "(" or ")" | id
///
/// Legacy crates write `MIT/Apache-2.0`; the slash is read as OR, which is
/// what crates.io itself does.


import { parseStrict } from '../topics/spdx.mjs';

/** Category ranks, best first. A component's category is its worst AND part. */
export const CATEGORY_RANK = Object.freeze({
    allowed: 0,
    obligation: 1,
    review: 2,
    denied: 3,
});


//**************************************************************
// toNoticeTree
//**************************************************************
/**
 * Turns a tree of src/topics/spdx.mjs (leaf ids keep "X WITH Y") into
 * the form the notices evaluate: leaves `{ type: 'license', id, exception }`,
 * nested nodes of the same type flattened ((A OR B) OR C == A OR B OR C).
 */
function toNoticeTree(node) {
    if (node.type === 'leaf') {
        const [id, exception] = node.id.split(/\s+WITH\s+/i);
        return { type: 'license', id, exception: exception ?? null };
    }
    const args = node.args.map(toNoticeTree);
    return { type: node.type, args: args.flatMap((a) => (a.type === node.type ? a.args : [a])) };
}
// toNoticeTree END ********************************************


//**************************************************************
// parseExpression
//**************************************************************
/**
 * Parses a declared licence into an AST, with the grammar of
 * src/topics/spdx.mjs (one parser in Legattice). The legacy slash
 * (`MIT/Apache-2.0`) is read as OR first, as crates.io does.
 *
 * Leaves are `{ type: 'license', id, exception }`; inner nodes are
 * `{ type: 'and' | 'or', args: [...] }`.
 * @param {string} expression
 * @returns {object} the AST
 * @throws {Error} on an empty or malformed expression
 */
export function parseExpression(expression) {
    if (typeof expression !== 'string' || expression.trim() === '') {
        throw new Error('empty licence expression');
    }
    try {
        return toNoticeTree(parseStrict(expression.replace(/\s*\/\s*/g, ' OR ').trim()));
    } catch (e) {
        throw new Error(`${e.message} in "${expression}"`);
    }
}
// parseExpression END *****************************************


//**************************************************************
// leafKey
//**************************************************************
/**
 * The display form of one licence leaf, e.g. `Apache-2.0 WITH LLVM-exception`.
 * @param {{id: string, exception: string|null}} leaf
 * @returns {string}
 */
export function leafKey(leaf) {
    return leaf.exception ? `${leaf.id} WITH ${leaf.exception}` : leaf.id;
}
// leafKey END *************************************************


//**************************************************************
// formatExpression
//**************************************************************
/**
 * Prints an AST back as a canonical SPDX expression (legacy "/" becomes OR).
 * @param {object} ast
 * @returns {string}
 */
export function formatExpression(ast) {
    if (ast.type === 'license') return leafKey(ast);
    const op = ast.type === 'and' ? ' AND ' : ' OR ';
    return ast.args
        .map((a) => (a.type !== 'license' && a.type !== ast.type ? `(${formatExpression(a)})` : formatExpression(a)))
        .join(op);
}
// formatExpression END ****************************************


//**************************************************************
// evaluateExpression
//**************************************************************
/**
 * Decides which licence(s) of an expression the product uses, and how good that is.
 *
 * - leaf: its category from `classifyLeaf`.
 * - AND:  every part applies; the category is the worst part's.
 * - OR:   the best option is chosen; ties go to the option whose first leaf
 *         has the lowest `rankLeaf`, then to the earlier option.
 *
 * @param {object} ast from parseExpression
 * @param {(leaf: object) => keyof CATEGORY_RANK} classifyLeaf
 * @param {(leaf: object) => number} rankLeaf tie-break among equal categories, lower wins
 * @returns {{category: string, chosen: object[]}} chosen = the leaves in use
 */
export function evaluateExpression(ast, classifyLeaf, rankLeaf = () => 0) {
    if (ast.type === 'license') {
        return { category: classifyLeaf(ast), chosen: [ast] };
    }
    const results = ast.args.map((a) => evaluateExpression(a, classifyLeaf, rankLeaf));
    if (ast.type === 'and') {
        const worst = results.reduce((w, r) => (CATEGORY_RANK[r.category] > CATEGORY_RANK[w] ? r.category : w), 'allowed');
        return { category: worst, chosen: results.flatMap((r) => r.chosen) };
    }
    let best = results[0];
    for (const r of results.slice(1)) {
        const byCategory = CATEGORY_RANK[r.category] - CATEGORY_RANK[best.category];
        if (byCategory < 0 || (byCategory === 0 && rankLeaf(r.chosen[0]) < rankLeaf(best.chosen[0]))) best = r;
    }
    return best;
}
// evaluateExpression END **************************************
