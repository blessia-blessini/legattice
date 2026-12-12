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


import { annotation } from '../../src/scan/store.mjs';
import { isMainModule, readJson } from '../../src/shared.mjs';

//**************************************************************
// checkReleaseVersion
//**************************************************************
/**
 * The version release.yml (step 120) may release: package.json's version,
 * which must be X.Y.Z and equal package-lock.json's version and, when the
 * lockfile has one, its root package entry (packages[""]).
 * @param {object} pkg  parsed package.json
 * @param {object} lock parsed package-lock.json
 * @returns {string} the version
 * @throws {Error} with the message for the person releasing
 */
export function checkReleaseVersion(pkg, lock) {
    const version = pkg?.version;
    const lockVersion = lock?.version;
    const packages = lock?.packages;
    const hasRoot = packages !== null && typeof packages === 'object' && Object.hasOwn(packages, '');
    const root = hasRoot ? packages[''] : undefined;
    const rootVersion = root?.version;
    const shown = (v) => (v === undefined ? 'none' : JSON.stringify(v));
    if (typeof version !== 'string' || !/^[0-9]+\.[0-9]+\.[0-9]+$/.test(version)) {
        throw new Error(`package.json version ${shown(version)} is not X.Y.Z`);
    }
    if (lockVersion !== version || (hasRoot && rootVersion !== version)) {
        throw new Error(`package.json says ${shown(version)}, package-lock.json says ${shown(lockVersion)} `
            + `(root package: ${hasRoot ? shown(rootVersion) : 'none'}): set all`);
    }
    return version;
}
// checkReleaseVersion END *************************************


//**************************************************************
// main
//**************************************************************
/**
 * Command line: reads package.json and package-lock.json in the current folder
 * and prints the version on stdout - or, on a fault, a GitHub error annotation
 * with the reason on stdout and exits with 1. The one call in every workflow:
 *   VERSION=$(node .github/scripts/release-version.mjs) || { echo "$VERSION"; exit 1; }
 * Only stdout is captured, so a Node warning on stderr never gets into it.
 */
function main() {
    try {
        process.stdout.write(checkReleaseVersion(readJson('package.json'), readJson('package-lock.json')));
    } catch (err) {
        process.stdout.write(`${annotation('error', 'release-version', err.message)}\n`);
        process.exitCode = 1;
    }
}
// main END ****************************************************


if (isMainModule(import.meta.url)) main();
