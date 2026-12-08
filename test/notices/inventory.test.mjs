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
// The inventory — the notices must list every shipped
// component: the Rust graph per target (linked vs build-time) and the npm
// production closure, never dev-only packages.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { each } from './each.mjs';
import { cargoSourceArchive, inventoryFromMetadata } from '../../src/notices/cargo-inventory.mjs';
import { enrichFromManifest, inventoryFromLockfile, normalizeNpmLicense, resolvePackage } from '../../src/notices/npm-inventory.mjs';

//**************************************************************
// metadata (fixture builder)
//**************************************************************
/** Synthetic `cargo metadata` output; edges are [from, to, kind]. */
function metadata(pkgs, edges) {
    const id = (n) => (n === 'app' ? 'path+file:///app#app@0.1.0' : `registry+x#${n}@1.0.0`);
    return {
        packages: pkgs.map(([name, extra = {}]) => ({
            id: id(name),
            name,
            version: name === 'app' ? '0.1.0' : '1.0.0',
            source: name === 'app' ? null : 'registry+x',
            license: 'MIT',
            authors: [],
            manifest_path: `/reg/${name}/Cargo.toml`,
            targets: [{ kind: extra.procMacro ? ['proc-macro'] : ['lib'] }],
        })),
        resolve: {
            root: id('app'),
            nodes: pkgs.map(([name]) => ({
                id: id(name),
                deps: edges.filter(([from]) => from === name).map(([, to, kind]) => ({ pkg: id(to), dep_kinds: [{ kind, target: null }] })),
            })),
        },
    };
}
// metadata END ************************************************


describe('inventoryFromMetadata', () => {
    const meta = metadata(
        [['app'], ['serde'], ['serde_derive', { procMacro: true }], ['syn'], ['cc'], ['tempfile'], ['itoa']],
        [
            ['app', 'serde', null],
            ['serde', 'serde_derive', null],
            ['serde_derive', 'syn', null],
            ['app', 'cc', 'build'],
            ['app', 'tempfile', 'dev'],
            ['serde', 'itoa', null],
        ],
    );
    const byName = Object.fromEntries(inventoryFromMetadata(meta).map((c) => [c.name, c]));

    it('marks normal dependencies as linked', () => {
        assert.equal(byName.serde.linkage, 'linked');
        assert.equal(byName.itoa.linkage, 'linked');
    });

    it('marks proc-macros and what they use as build-time', () => {
        assert.equal(byName.serde_derive.linkage, 'build-time');
        assert.equal(byName.syn.linkage, 'build-time');
    });

    it('marks build-dependencies as build-time', () => {
        assert.equal(byName.cc.linkage, 'build-time');
    });

    it('leaves out dev-dependencies and the app itself', () => {
        assert.equal(byName.tempfile, undefined);
        assert.equal(byName.app, undefined);
    });

    it('records the package directory for licence files', () => {
        assert.equal(byName.serde.dir, path.dirname('/reg/serde/Cargo.toml'));
    });

    it('rejects metadata produced with --no-deps', () => {
        assert.throws(() => inventoryFromMetadata({ packages: [], resolve: null }), /no-deps/);
    });

    it('carries where the source of exactly this version is (null: an unknown registry)', () => {
        assert.equal(byName.serde.sourceArchive, null);
    });
});

describe('cargoSourceArchive', () => {
    it('gives the .crate archive of a crates.io package, from the git or the sparse index', () => {
        for (const source of ['registry+https://github.com/rust-lang/crates.io-index', 'sparse+https://index.crates.io/']) {
            assert.equal(cargoSourceArchive({ name: 'serialport', version: '4.8.1', source }),
                'https://static.crates.io/crates/serialport/serialport-4.8.1.crate');
        }
    });

    it('gives the repository at the locked commit of a git dependency', () => {
        const source = 'git+https://example.org/a/b.git?branch=main#0123456789abcdef0123456789abcdef01234567';
        assert.equal(cargoSourceArchive({ name: 'b', version: '1.0.0', source }),
            'https://example.org/a/b at commit 0123456789abcdef0123456789abcdef01234567');
    });

    it('knows none for another registry or a path dependency', () => {
        assert.equal(cargoSourceArchive({ name: 'x', version: '1.0.0', source: 'registry+https://registry.example.org/index' }), null);
        assert.equal(cargoSourceArchive({ name: 'x', version: '1.0.0', source: null }), null);
    });
});

describe('npm inventory', () => {
    const lock = {
        lockfileVersion: 3,
        packages: {
            '': { name: 'app' },
            'node_modules/a': { version: '1.0.0', license: 'MIT', dependencies: { b: '^1' } },
            'node_modules/b': { version: '1.0.0', license: 'ISC' },
            'node_modules/a/node_modules/c': { version: '2.0.0', license: 'MIT' },
            'node_modules/c': { version: '1.0.0', license: 'MIT', dev: true },
            'node_modules/d': { version: '1.0.0', license: { type: 'BSD-3-Clause' }, peerDependencies: { e: '*', f: '*' }, peerDependenciesMeta: { f: { optional: true } } },
            'node_modules/e': { version: '1.0.0', license: 'MIT' },
            'node_modules/vitest': { version: '4.0.0', license: 'MIT', dev: true },
        },
    };
    lock.packages['node_modules/a'].dependencies.c = '^2';

    it('resolves nested before hoisted, like Node', () => {
        assert.equal(resolvePackage(lock.packages, 'node_modules/a', 'c'), 'node_modules/a/node_modules/c');
        assert.equal(resolvePackage(lock.packages, 'node_modules/a', 'b'), 'node_modules/b');
        assert.equal(resolvePackage(lock.packages, '', 'missing'), null);
    });

    it('collects the production closure only', () => {
        const comps = inventoryFromLockfile(lock, { dependencies: { a: '^1', d: '^1' }, devDependencies: { vitest: '^4' } }, '/root');
        assert.deepEqual(comps.map((c) => `${c.name}@${c.version}`), ['a@1.0.0', 'b@1.0.0', 'c@2.0.0', 'd@1.0.0', 'e@1.0.0']);
        assert.equal(comps.find((c) => c.name === 'd').license, 'BSD-3-Clause');
    });

    it('fails on a required dependency missing from the lockfile', () => {
        assert.throws(() => inventoryFromLockfile(lock, { dependencies: { zzz: '1' } }, '/root'), /zzz/);
    });

    it('rejects lockfile version 1', () => {
        assert.throws(() => inventoryFromLockfile({ lockfileVersion: 1, dependencies: {} }, {}, '/root'), /lockfileVersion/);
    });

    each([
        ['MIT', 'MIT'],
        [{ type: 'ISC' }, 'ISC'],
        [[{ type: 'MIT' }, { type: 'Apache-2.0' }], '(MIT) OR (Apache-2.0)'],
        [undefined, null],
        ['', null],
    ])('normalises the npm license value %j', (input, expected) => {
        assert.equal(normalizeNpmLicense(input), expected);
    });

    describe('enrichFromManifest', () => {
        let dir;
        beforeEach(() => {
            dir = fs.mkdtempSync(path.join(os.tmpdir(), 'foss-npm-'));
        });
        afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

        it('reads authors and a browsable repository URL', () => {
            fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({
                author: 'Jane Doe <jane@example.org> (https://example.org)',
                contributors: [{ name: 'Max Muster' }, 'Jane Doe'],
                repository: { type: 'git', url: 'git+https://github.com/example/pkg.git' },
            }));
            const c = enrichFromManifest({ name: 'pkg', version: '1.0.0', dir });
            assert.deepEqual(c.authors, ['Jane Doe', 'Max Muster']);
            assert.equal(c.repository, 'https://github.com/example/pkg');
        });

        it('expands the GitHub shorthand', () => {
            fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ repository: 'example/pkg' }));
            assert.equal(enrichFromManifest({ name: 'pkg', version: '1.0.0', dir }).repository, 'https://github.com/example/pkg');
        });

        it('asks for npm ci when the package is not installed', () => {
            assert.throws(() => enrichFromManifest({ name: 'pkg', version: '1.0.0', dir: path.join(dir, 'absent') }), /npm ci/);
        });
    });
});
