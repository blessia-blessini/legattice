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

/// Rust crate inventory (cargo-inventory.mjs)
///
/// The crates that ship in a product for one target triple, read from
/// `cargo metadata --filter-platform <triple>` so platform-specific crates
/// (windows-sys, objc2, webkit2gtk, ndk ...) are counted exactly where they ship.
/// Without a triple, every platform's crates are read.
///
/// Linkage:
///   linked     reached from the app through normal dependencies only — its
///              code is in the binary.
///   build-time reached only through a build-dependency or a proc-macro —
///              runs during the build, not shipped.
/// Dev-dependencies are not followed.

import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

/** crates.io as Cargo names it in a package's `source` (git index or sparse index). */
const CRATES_IO_SOURCES = new Set([
    'registry+https://github.com/rust-lang/crates.io-index',
    'sparse+https://index.crates.io/',
]);


//**************************************************************
// runCargoMetadata
//**************************************************************
/**
 * Runs `cargo metadata` for one target. `--locked` makes a stale Cargo.lock an
 * error instead of silently resolving a different graph than the one built.
 * @param {string} manifestPath path to the Cargo.toml of the package that ships
 * @param {string|null} triple target triple; null: every platform
 * @returns {Promise<object>} parsed metadata
 */
export async function runCargoMetadata(manifestPath, triple) {
    const platform = triple ? ['--filter-platform', triple] : [];
    const { stdout } = await execFileAsync(
        'cargo',
        ['metadata', '--format-version', '1', '--locked', ...platform, '--manifest-path', manifestPath],
        { maxBuffer: 512 * 1024 * 1024 },
    );
    return JSON.parse(stdout);
}
// runCargoMetadata END ****************************************


//**************************************************************
// cargoSourceArchive
//**************************************************************
/**
 * Where the source of exactly this crate version can be downloaded: the
 * .crate archive for crates.io, the repository at the locked commit for a
 * git dependency. null for any other registry: its download URL is not in
 * the metadata.
 * @param {{name: string, version: string, source: string|null}} p cargo metadata package
 * @returns {string|null}
 */
export function cargoSourceArchive(p) {
    if (!p.source) return null;
    if (CRATES_IO_SOURCES.has(p.source)) {
        return `https://static.crates.io/crates/${p.name}/${p.name}-${p.version}.crate`;
    }
    const git = p.source.match(/^git\+([^?#]+)(?:\?[^#]*)?#([0-9a-f]{7,40})$/);
    if (git) return `${git[1].replace(/\.git$/, '')} at commit ${git[2]}`;
    return null;
}
// cargoSourceArchive END **************************************


//**************************************************************
// inventoryFromMetadata
//**************************************************************
/**
 * Turns one target's metadata into third-party components.
 *
 * Packages without a `source` (the workspace itself and local path crates)
 * are the product's own code and are left out.
 * @param {object} meta parsed `cargo metadata` output
 * @returns {object[]} components sorted by name, then version
 */
export function inventoryFromMetadata(meta) {
    if (!meta?.resolve?.root || !Array.isArray(meta.packages) || !Array.isArray(meta.resolve.nodes)) {
        throw new Error('cargo metadata: missing packages/resolve.root (was --no-deps used?)');
    }
    const pkgById = new Map(meta.packages.map((p) => [p.id, p]));
    const nodeById = new Map(meta.resolve.nodes.map((n) => [n.id, n]));
    const isProcMacro = (id) => (pkgById.get(id)?.targets ?? []).some((t) => t.kind.includes('proc-macro'));
    const edgeKinds = (dep) => new Set((dep.dep_kinds ?? [{ kind: null }]).map((k) => k.kind));

    // Pass 1: everything reachable without dev edges. Pass 2: the linked subset.
    const walk = (follow) => {
        const seen = new Set([meta.resolve.root]);
        const queue = [meta.resolve.root];
        while (queue.length) {
            const id = queue.shift();
            for (const dep of nodeById.get(id)?.deps ?? []) {
                if (!seen.has(dep.pkg) && follow(dep)) {
                    seen.add(dep.pkg);
                    queue.push(dep.pkg);
                }
            }
        }
        return seen;
    };
    const reachable = walk((dep) => {
        const kinds = edgeKinds(dep);
        return kinds.has(null) || kinds.has('build');
    });
    const linked = walk((dep) => edgeKinds(dep).has(null) && !isProcMacro(dep.pkg));

    const components = [];
    for (const id of reachable) {
        const p = pkgById.get(id);
        if (!p || !p.source) continue;
        components.push({
            ecosystem: 'cargo',
            name: p.name,
            version: p.version,
            license: p.license ?? null,
            licenseFile: p.license_file ?? null,
            authors: p.authors ?? [],
            repository: p.repository ?? null,
            homepage: p.homepage ?? null,
            dir: path.dirname(p.manifest_path),
            sourceArchive: cargoSourceArchive(p),
            linkage: linked.has(id) ? 'linked' : 'build-time',
        });
    }
    return components.sort((a, b) => a.name.localeCompare(b.name, 'en') || a.version.localeCompare(b.version, 'en'));
}
// inventoryFromMetadata END ***********************************
