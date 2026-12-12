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

// Tests of .github/scripts/release-version.mjs, the version check of
// release.yml step 120 (LGT-REQ-26), with package.json / package-lock.json
// contents as fixtures.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { checkReleaseVersion } from '../.github/scripts/release-version.mjs';

const SCRIPT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '.github', 'scripts', 'release-version.mjs');
const lock = (version, root) => ({ version, packages: root === undefined ? {} : { '': { version: root } } });

describe('checkReleaseVersion (release.yml step 120)', () => {
    it('returns the version when all three agree', () => {
        assert.equal(checkReleaseVersion({ version: '1.2.3' }, lock('1.2.3', '1.2.3')), '1.2.3');
    });

    it('accepts a lockfile without a root package entry', () => {
        assert.equal(checkReleaseVersion({ version: '1.2.3' }, { version: '1.2.3' }), '1.2.3');
    });

    it('rejects a version that is not X.Y.Z, missing, or has a space', () => {
        for (const version of ['1.2', 'v1.2.3', '1.2.3-rc1', '1.2.3 1.2.3', '', undefined, 7]) {
            assert.throws(() => checkReleaseVersion({ version }, lock(version, version)), /is not X\.Y\.Z/);
        }
    });

    it('rejects a lockfile version or root package version that differs or is missing', () => {
        assert.throws(() => checkReleaseVersion({ version: '1.2.3' }, lock('1.2.2', '1.2.3')),
            /package-lock\.json says "1\.2\.2" \(root package: "1\.2\.3"\)/);
        assert.throws(() => checkReleaseVersion({ version: '1.2.3' }, lock('1.2.3', '1.2.2')), /root package: "1\.2\.2"/);
        assert.throws(() => checkReleaseVersion({ version: '1.2.3' }, { packages: { '': { version: '1.2.3' } } }),
            /package-lock\.json says none/);
        assert.throws(() => checkReleaseVersion({ version: '1.2.3' }, { version: '1.2.2' }), /root package: none/);
        assert.throws(() => checkReleaseVersion({ version: '1.2.3' }, { version: '1.2.3', packages: { '': {} } }),
            /root package: none/);
        for (const root of [false, 0, '', null]) {
            assert.throws(() => checkReleaseVersion({ version: '1.2.3' }, { version: '1.2.3', packages: { '': root } }),
                /root package/);
        }
    });

    it('rejects JSON that is not an object', () => {
        for (const [pkg, lck] of [[null, {}], ['1.2.3', {}], [[], {}], [{ version: '1.2.3' }, null], [{ version: '1.2.3' }, '1.2.3']]) {
            assert.throws(() => checkReleaseVersion(pkg, lck), Error);
        }
    });

    it('as a command: prints the version, or an error annotation with exit code 1', () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'release-version-'));
        try {
            const run = (pkg, lck) => {
                fs.writeFileSync(path.join(dir, 'package.json'), pkg);
                fs.writeFileSync(path.join(dir, 'package-lock.json'), lck);
                return spawnSync(process.execPath, [SCRIPT], { cwd: dir, encoding: 'utf8' });
            };
            const ok = run('{"version":"2.0.1"}', '{"version":"2.0.1"}');
            assert.equal(ok.status, 0);
            assert.equal(ok.stdout, '2.0.1');
            const bad = run('{"version":"2.0.1"}', '{"version":"2.0.0"}');
            assert.equal(bad.status, 1);
            assert.match(bad.stdout, /^::error title=release-version::package\.json says "2\.0\.1", package-lock\.json says "2\.0\.0"/);
            const broken = run('{ not json', '{}');
            assert.equal(broken.status, 1);
            assert.match(broken.stdout, /^::error title=release-version::/);
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    });
});
