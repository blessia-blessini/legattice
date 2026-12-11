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
// The check of a built Linux AppImage (appimage.mjs)
//
// A Linux AppImage carries shared libraries from the Ubuntu
// packages of the machine it was built on, which no lock file
// lists. The product reviews them once, per package, in its list
// of system packages (system-packages.mjs): the licence, and the
// SHA-256 of the package's Debian copyright file, so a changed
// file reopens the review. On the Ubuntu machine that built the
// AppImage, this checks it against that list (docs/notices.md, 8):
// every file must be the product's own ("own" globs of the list),
// written by the build ("generated"), a bundler part named in the
// extra components ("appImage.files"), or belong to a listed
// package (`dpkg -S`) that brought its copyright file; every listed
// copyright file must still hash the same, every licence text it
// points to in /usr/share/common-licenses must be carried too, and
// the runtime must be the reviewed type2-runtime commit. The exact
// package versions go into a CycloneDX SBOM (sbom.mjs).
//**************************************************************

import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/** Debian architecture of a target, by the CPU part of its triple; an AppImage exists for these only. */
export const DEBIAN_ARCHES = Object.freeze({ x86_64: 'amd64', aarch64: 'arm64' });
/** The distribution the AppImage is built on: its package URLs and source archive. */
export const DISTRIBUTION = 'ubuntu';
const SOURCE_ARCHIVE = 'https://launchpad.net/ubuntu/+source/';
/** Where Debian keeps the licence texts its copyright files point to; the AppImage carries a copy at the same path. */
const COMMON_LICENSES = 'usr/share/common-licenses';
/** A pointer to one of those texts; a sentence may end right after the name ("…/LGPL-2.1."). */
const COMMON_LICENSE_REF_RE = /\/usr\/share\/common-licenses\/([A-Za-z0-9][A-Za-z0-9.+_-]*)/g;
/** The licence files themselves, checked on their own rather than by owner. */
const LICENCE_FILE_RE = /^usr\/share\/(?:doc\/[^/]+\/copyright|common-licenses\/[^/]+)$/;
/** A system path in a library directory (/usr/lib/…, /lib64/…, /usr/lib/<triplet>/…). */
const LIB_DIR_RE = /\/lib(?:\/|64\/|32\/)/;
/** How the AppImage runtime names its own build: the type2-runtime commit. */
const RUNTIME_COMMIT_RE = /https:\/\/github\.com\/AppImage\/type2-runtime\/commit\/([0-9a-f]{7,40})/;
/** The runtime is about 1 MB; a larger section-header end means a misread header. */
const MAX_RUNTIME_BYTES = 16 * 1024 * 1024;

//**************************************************************
// copyrightPath
//**************************************************************
/** The Debian copyright file of `pkg` inside an unpacked AppImage. */
const copyrightPath = (root, pkg) => path.join(root, 'usr', 'share', 'doc', pkg, 'copyright');
// copyrightPath END *******************************************


//**************************************************************
// debianArch
//**************************************************************
/**
 * The Debian architecture of a target triple, or null when no AppImage
 * is built for it.
 * @param {string|null} triple e.g. x86_64-unknown-linux-gnu
 * @returns {string|null}
 */
export function debianArch(triple) {
    if (!triple || !/-linux-gnu$/.test(triple)) return null;
    return DEBIAN_ARCHES[triple.split('-')[0]] ?? null;
}
// debianArch END **********************************************


//**************************************************************
// validateBundleFiles
//**************************************************************
/**
 * Checks "own" and "generated" of the list file (non-empty lists of globs,
 * paths relative to the AppImage root) and compiles them.
 * @param {object} parsed the list file, parsed
 * @param {string} listFile its path, for messages
 * @returns {{own: RegExp[], generated: RegExp[]}}
 * @throws {Error}
 */
export function validateBundleFiles(parsed, listFile) {
    const out = {};
    for (const key of ['own', 'generated']) {
        const globs = parsed?.[key];
        if (!Array.isArray(globs) || !globs.length || !globs.every((g) => typeof g === 'string' && g && !g.startsWith('/'))) {
            throw new Error(`${listFile}: "${key}" must be a non-empty list of relative path globs`);
        }
        out[key] = globs.map(globToRegExp);
    }
    return out;
}
// validateBundleFiles END *************************************


//**************************************************************
// globToRegExp
//**************************************************************
/**
 * A path glob as a regular expression over a whole relative path:
 * `*` matches within one segment, `**` across segments (`a/**` everything
 * below a, `a/**\/b` b at any depth below a); everything else is literal.
 * @param {string} glob
 * @returns {RegExp}
 */
export function globToRegExp(glob) {
    let re = '';
    for (let i = 0; i < glob.length; i++) {
        if (glob[i] !== '*') {
            re += glob[i].replace(/[.+?^${}()|[\]\\]/g, '\\$&');
        } else if (glob[i + 1] !== '*') {
            re += '[^/]*';
        } else if (glob[i + 2] === '/') {
            re += '(?:.*/)?';
            i += 2;
        } else {
            re += '.*';
            i += 1;
        }
    }
    return new RegExp(`^${re}$`);
}
// globToRegExp END ********************************************


//**************************************************************
// bundlerParts
//**************************************************************
/**
 * What the extra components say about the AppImage itself: the paths its
 * bundler parts occupy (`appImage.files`) and the reviewed runtime commit
 * (`appImage.runtimeCommit`, exactly one component).
 * @param {object[]} components the "components" of the extra components file
 * @param {string} extraFile its path, for messages
 * @returns {{files: Map<string, string>, runtimeCommit: string}} path -> component name
 * @throws {Error} on a malformed "appImage" or not exactly one runtime commit
 */
export function bundlerParts(components, extraFile) {
    const files = new Map();
    const commits = [];
    for (const c of components ?? []) {
        if (c.appImage === undefined) continue;
        const a = c.appImage;
        const ok = a && typeof a === 'object'
            && (a.files === undefined || (Array.isArray(a.files) && a.files.every((f) => typeof f === 'string' && f && !f.startsWith('/'))))
            && (a.runtimeCommit === undefined || (typeof a.runtimeCommit === 'string' && /^[0-9a-f]{7,40}$/.test(a.runtimeCommit)));
        if (!ok) throw new Error(`${extraFile}: "${c.name}" has a malformed "appImage" (files: relative paths; runtimeCommit: a type2-runtime commit)`);
        for (const f of a.files ?? []) files.set(f, c.name);
        if (a.runtimeCommit) commits.push(a.runtimeCommit);
    }
    if (commits.length !== 1) throw new Error(`${extraFile}: exactly one component must carry "appImage.runtimeCommit" (found ${commits.length})`);
    return { files, runtimeCommit: commits[0] };
}
// bundlerParts END ********************************************


//**************************************************************
// readRuntimeCommit
//**************************************************************
/**
 * The type2-runtime commit an AppImage's runtime names, or null. The runtime
 * is the ELF executable at the start of the file, up to the end of its
 * section headers; only that part is searched, never the squashfs after it.
 * @param {string} file the AppImage
 * @returns {string|null}
 * @throws {Error} when the file does not start with a 64-bit little-endian ELF
 */
export function readRuntimeCommit(file) {
    const fd = fs.openSync(file, 'r');
    try {
        const head = Buffer.alloc(64);
        if (fs.readSync(fd, head, 0, 64, 0) < 64 || head.readUInt32BE(0) !== 0x7f454c46 || head[4] !== 2 || head[5] !== 1) {
            throw new Error(`${file}: does not start with a 64-bit little-endian ELF runtime`);
        }
        const size = Number(head.readBigUInt64LE(0x28)) + head.readUInt16LE(0x3a) * head.readUInt16LE(0x3c);
        if (size <= 64 || size > MAX_RUNTIME_BYTES) throw new Error(`${file}: implausible runtime size ${size}`);
        const runtime = Buffer.alloc(size);
        fs.readSync(fd, runtime, 0, size, 0);
        return runtime.toString('latin1').match(RUNTIME_COMMIT_RE)?.[1] ?? null;
    } finally {
        fs.closeSync(fd);
    }
}
// readRuntimeCommit END ***************************************


//**************************************************************
// listShippedFiles
//**************************************************************
/**
 * Every regular file of the unpacked AppImage, as paths relative to `root`.
 * Symlinks are not followed: one pointing inside the AppImage points at a
 * file listed here, one pointing outside ships nothing.
 * @param {string} root unpacked AppImage (squashfs-root)
 * @returns {string[]} sorted
 */
export function listShippedFiles(root) {
    const out = [];
    const walk = (dir) => {
        for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, e.name);
            if (e.isDirectory()) walk(full);
            else if (e.isFile()) out.push(path.relative(root, full).split(path.sep).join('/'));
        }
    };
    walk(root);
    return out.sort();
}
// listShippedFiles END ****************************************


//**************************************************************
// listCopyrightFolders
//**************************************************************
/**
 * The packages the AppImage carries a Debian copyright file for, with that
 * file's SHA-256.
 * @param {string} root unpacked AppImage
 * @returns {Map<string, string>} package -> sha256
 */
export function listCopyrightFolders(root) {
    const doc = path.join(root, 'usr', 'share', 'doc');
    const out = new Map();
    if (!fs.existsSync(doc)) return out;
    for (const name of fs.readdirSync(doc).sort()) {
        const file = copyrightPath(root, name);
        if (fs.existsSync(file)) out.set(name, crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'));
    }
    return out;
}
// listCopyrightFolders END ************************************


//**************************************************************
// referencedLicenceTexts
//**************************************************************
/**
 * The names of the /usr/share/common-licenses texts a Debian copyright file
 * points to ("…can be found in /usr/share/common-licenses/LGPL-2.1.").
 * @param {string} text copyright file contents
 * @returns {string[]} sorted, unique
 */
export function referencedLicenceTexts(text) {
    const names = new Set();
    for (const m of text.matchAll(COMMON_LICENSE_REF_RE)) names.add(m[1].replace(/\.+$/, ''));
    return [...names].sort();
}
// referencedLicenceTexts END **********************************


//**************************************************************
// parseDpkgSearch
//**************************************************************
/**
 * Parses `dpkg -S` output ("pkg[:arch][, pkg2]: /path") into one record per
 * file. Diversion lines ("diversion by ...") are skipped. With `arch`, a
 * package of another architecture (a multiarch `:i386` copy beside the
 * `:amd64` one) is dropped, and so is a record left without packages; a
 * package without suffix is architecture-independent and kept. The suffix
 * is not part of the returned name.
 * @param {string} text
 * @param {string|null} [arch] Debian architecture of the AppImage
 * @returns {{file: string, packages: string[]}[]}
 */
export function parseDpkgSearch(text, arch = null) {
    const out = [];
    for (const line of text.split('\n')) {
        if (line.startsWith('diversion')) continue;
        const m = line.match(/^([^:\s,]+(?::[a-z0-9-]+)?(?:, [^:\s,]+(?::[a-z0-9-]+)?)*): (\/\S+)$/);
        if (!m) continue;
        const packages = [];
        for (const token of m[1].split(', ')) {
            const [name, tokenArch] = token.split(':');
            if (!arch || !tokenArch || tokenArch === arch) packages.push(name);
        }
        if (packages.length) out.push({ file: m[2], packages });
    }
    return out;
}
// parseDpkgSearch END *****************************************


//**************************************************************
// resolveOwners
//**************************************************************
/**
 * AppImage file -> the packages that own the *real* system file behind it.
 *
 * Under `usr/lib/` linuxdeploy flattens the machine's library directories
 * (`/usr/lib/<triplet>/libfoo.so.1` becomes `usr/lib/libfoo.so.1`), so those
 * files are found by name in any library directory. Everything else (schemas,
 * other data) keeps its system path and is looked up there exactly.
 * linuxdeploy also dereferences symlinks, so the AppImage may hold a regular
 * `libgobject-2.0.so` whose system counterpart is a symlink owned by the -dev
 * package. Every system path found is therefore resolved to its real file,
 * and the owners of that file count.
 * @param {string[]} files paths relative to the AppImage root
 * @param {(patterns: string[]) => {file: string, packages: string[]}[]} search dpkg -S
 * @param {(file: string) => string|null} realpath null when the file is gone
 * @returns {Map<string, Set<string>>} every file, with an empty set when unowned
 */
export function resolveOwners(files, search, realpath) {
    const query = new Map(files.map((rel) => {
        if (!rel.startsWith('usr/lib/')) return [rel, { pattern: `/${rel}`, matches: (sys) => sys === `/${rel}` }];
        const name = path.posix.basename(rel);
        return [rel, { pattern: `*/${name}`, matches: (sys) => path.posix.basename(sys) === name && LIB_DIR_RE.test(sys) }];
    }));
    const patterns = [...new Set([...query.values()].map((q) => q.pattern))];
    const found = patterns.length ? search(patterns) : [];
    const real = new Map(found.map((r) => [r.file, realpath(r.file) ?? r.file]));
    const redirected = [...new Set([...real.values()].filter((p) => !found.some((r) => r.file === p)))];
    const records = [...found, ...(redirected.length ? search(redirected) : [])];
    const ownersOf = new Map(records.map((r) => [r.file, r.packages]));
    const out = new Map();
    for (const [rel, q] of query) {
        const owners = new Set();
        for (const r of found) {
            if (q.matches(r.file)) for (const p of ownersOf.get(real.get(r.file)) ?? []) owners.add(p);
        }
        out.set(rel, owners);
    }
    return out;
}
// resolveOwners END *******************************************


//**************************************************************
// dpkgSearch (build machine)
//**************************************************************
/**
 * Runs `dpkg -S` on the build machine. It exits 1 when one pattern matches
 * nothing but still prints the rest, so a non-zero exit is read, not thrown.
 * @param {string[]} patterns
 * @param {string|null} [arch] Debian architecture to keep (see parseDpkgSearch)
 * @returns {{file: string, packages: string[]}[]}
 */
export function dpkgSearch(patterns, arch = null) {
    if (!patterns.length) return [];
    return parseDpkgSearch(runDpkgTool('dpkg', ['-S', ...patterns]), arch);
}
// dpkgSearch END **********************************************


//**************************************************************
// runDpkgTool (build machine)
//**************************************************************
/**
 * Runs dpkg or dpkg-query and returns its stdout. Both exit 1 when one of
 * several queried names is unknown, yet print what they found for the rest;
 * that output is kept and the caller decides what a missing name means.
 * Anything else (tool missing, killed) throws.
 * @param {string} tool
 * @param {string[]} args
 * @param {typeof execFileSync} [exec] injectable for tests
 * @returns {string}
 */
export function runDpkgTool(tool, args, exec = execFileSync) {
    try {
        return exec(tool, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 });
    } catch (e) {
        if (e.status === 1 && typeof e.stdout === 'string') return e.stdout;
        throw e;
    }
}
// runDpkgTool END *********************************************


//**************************************************************
// dpkgOwners (build machine)
//**************************************************************
/**
 * `resolveOwners` against the build machine's dpkg and file system, keeping
 * only packages of the AppImage's architecture.
 * @param {string[]} files paths relative to the AppImage root
 * @param {string} arch Debian architecture
 * @returns {Map<string, Set<string>>}
 */
export function dpkgOwners(files, arch) {
    return files.length ? resolveOwners(files, (patterns) => dpkgSearch(patterns, arch), followFileLinks) : new Map();
}
// dpkgOwners END **********************************************


//**************************************************************
// followFileLinks
//**************************************************************
/**
 * Follows symlinks of the file itself — not of its directories, because dpkg
 * records some files under /lib, which on a merged-/usr system is itself a
 * link to /usr/lib, and a full realpath would no longer match the record.
 * @param {string} file absolute path
 * @param {number} [hops] guard against link cycles
 * @returns {string|null} the final path, null if it does not exist
 */
export function followFileLinks(file, hops = 16) {
    let current = file;
    for (let i = 0; i < hops; i++) {
        let stat;
        try {
            stat = fs.lstatSync(current);
        } catch {
            return null;
        }
        if (!stat.isSymbolicLink()) return current;
        current = path.posix.resolve(path.posix.dirname(current), fs.readlinkSync(current));
    }
    return null;
}
// followFileLinks END *****************************************


//**************************************************************
// dpkgVersions (build machine)
//**************************************************************
/**
 * Installed version and source package of each package, from dpkg-query.
 * A package dpkg-query does not know is simply absent from the result.
 * @param {string[]} packages
 * @returns {Map<string, {version: string, source: string, sourceVersion: string}>}
 */
export function dpkgVersions(packages) {
    if (!packages.length) return new Map();
    const text = runDpkgTool('dpkg-query', ['-W', '-f', '${Package}\t${Version}\t${source:Package}\t${source:Version}\n', ...packages]);
    const out = new Map();
    for (const line of text.trim().split('\n')) {
        const [pkg, version, source, sourceVersion] = line.split('\t');
        if (pkg) out.set(pkg, { version, source, sourceVersion });
    }
    return out;
}
// dpkgVersions END ********************************************


//**************************************************************
// classifyShippedFile
//**************************************************************
/**
 * What a shipped file is, by path: a licence file, one of the product's
 * own, one the build wrote, a bundler part — or 'package' when a Debian
 * package must own it.
 * @param {string} rel path relative to the AppImage root
 * @param {{own: RegExp[], generated: RegExp[]}} globs from validateBundleFiles
 * @param {Map<string, string>} bundled from bundlerParts().files
 * @returns {'licence'|'own'|'generated'|'bundler'|'package'}
 */
export function classifyShippedFile(rel, globs, bundled) {
    if (LICENCE_FILE_RE.test(rel)) return 'licence';
    if (globs.own.some((re) => re.test(rel))) return 'own';
    if (globs.generated.some((re) => re.test(rel))) return 'generated';
    if (bundled.has(rel)) return 'bundler';
    return 'package';
}
// classifyShippedFile END *************************************


//**************************************************************
// checkRuntime
//**************************************************************
/**
 * Problems with the AppImage's bundler parts: a runtime from another
 * type2-runtime commit than the reviewed one (its build recipe decides which
 * libraries are linked into it); warnings for a listed part that is absent.
 * @param {string} root unpacked AppImage
 * @param {{files: Map<string, string>, runtimeCommit: string}} bundler from bundlerParts
 * @param {string|null} runtimeCommit from readRuntimeCommit
 * @param {string} extraFile the extra components file, for messages
 * @returns {{problems: string[], warnings: string[]}}
 */
export function checkRuntime(root, bundler, runtimeCommit, extraFile) {
    const problems = [];
    const warnings = [];
    const reviewed = bundler.runtimeCommit;
    if (!runtimeCommit) {
        problems.push('the AppImage runtime names no type2-runtime commit; cannot tell which libraries are linked into it');
    } else if (!runtimeCommit.startsWith(reviewed) && !reviewed.startsWith(runtimeCommit)) {
        problems.push(`the AppImage runtime is type2-runtime ${runtimeCommit}, reviewed is ${reviewed}: check src/runtime/Makefile (LIBS) and scripts/common/install-dependencies.sh at that commit, then update the runtime components in ${extraFile}`);
    }
    for (const [rel, name] of bundler.files) {
        if (!fs.existsSync(path.join(root, rel))) warnings.push(`${rel} (${name}): named in ${extraFile} but not in this AppImage`);
    }
    return { problems, warnings };
}
// checkRuntime END ********************************************


//**************************************************************
// inventoryAppImage
//**************************************************************
/**
 * Checks a built AppImage against the reviewed list.
 *
 * Problems (the check fails): a copyright folder for a package the list
 * does not name, or names only for other platforms; a listed package
 * without a copyright hash, or whose copyright file hashes differently; a
 * copyright file pointing to a licence text in /usr/share/common-licenses
 * that the AppImage does not carry; a listed licence the policy rejects
 * (its result in notices.json), or a listed package notices.json has no
 * result for; a file that is not the product's own, generated or a bundler
 * part, and that no package owns, or whose owner has no copyright folder in
 * the AppImage; a carried package the build machine's dpkg-query does not
 * know; a runtime of another commit than the reviewed one.
 * Warnings: a package or bundler part listed for this platform but absent.
 *
 * @param {object} input
 * @param {string} input.root unpacked AppImage
 * @param {string} input.label target label
 * @param {string} input.arch Debian architecture of the target
 * @param {object[]} input.list the packages, from validateSystemPackages
 * @param {{own: RegExp[], generated: RegExp[]}} input.globs from validateBundleFiles
 * @param {{files: Map<string, string>, runtimeCommit: string}} input.bundler from bundlerParts
 * @param {string|null} input.runtimeCommit from readRuntimeCommit on the AppImage file
 * @param {Map<string, object>} input.evaluations package -> its evaluation
 *   (`systemPackages` of notices.json)
 * @param {{list: string, extra: string, data: string}} input.files the settings' file names, for messages
 * @param {(files: string[], arch: string) => Map<string, Set<string>>} [input.owners] injectable for tests
 * @param {(pkgs: string[]) => Map<string, object>} [input.versions] injectable for tests
 * @returns {{problems: string[], warnings: string[], components: object[]}} components in
 *   the shape sbom.mjs takes, one per package carried
 */
export function inventoryAppImage({ root, label, arch, list, globs, bundler, runtimeCommit, evaluations, files, owners = dpkgOwners, versions = dpkgVersions }) {
    const problems = [];
    const warnings = [];
    const byName = new Map(list.map((p) => [p.package, p]));

    const carried = listCopyrightFolders(root);
    for (const [pkg, sha] of carried) {
        const item = byName.get(pkg);
        if (!item) {
            problems.push(`${pkg}: not in ${files.list} (copyright sha256 ${sha}); review its licence and add it`);
            continue;
        }
        if (!item.platforms.includes(label)) problems.push(`${pkg}: listed for ${item.platforms.join(', ')} only, but the ${label} AppImage carries it`);
        if (item.copyrightSha256 === undefined) problems.push(`${pkg}: no "copyrightSha256" in ${files.list} (copyright sha256 ${sha}); review the licence and add it`);
        else if (item.copyrightSha256 !== sha) problems.push(`${pkg}: copyright file changed (sha256 ${sha}); re-check the licence and update ${files.list}`);
        for (const name of referencedLicenceTexts(fs.readFileSync(copyrightPath(root, pkg), 'utf8'))) {
            const text = path.join(root, COMMON_LICENSES, name);
            if (!fs.existsSync(text) || !fs.statSync(text).isFile()) problems.push(`${pkg}: its copyright file refers to /${COMMON_LICENSES}/${name}, which the AppImage does not carry`);
        }
        const ev = evaluations.get(pkg);
        if (!ev) problems.push(`${pkg}: ${files.data} has no policy result for it; make the notices again (docs/notices.md, 1) and commit them`);
        else if (!ev.pass) problems.push(`${pkg}: ${ev.problems.join('; ')}`);
    }
    for (const item of list) {
        if (item.platforms.includes(label) && !carried.has(item.package)) warnings.push(`${item.package}: listed but not in this AppImage`);
    }

    const runtime = checkRuntime(root, bundler, runtimeCommit, files.extra);
    problems.push(...runtime.problems);
    warnings.push(...runtime.warnings);

    const packaged = listShippedFiles(root).filter((rel) => classifyShippedFile(rel, globs, bundler.files) === 'package');
    const owned = owners(packaged, arch);
    const filesOf = new Map();
    for (const rel of packaged) {
        const pkgs = owned.get(rel);
        if (!pkgs || !pkgs.size) {
            problems.push(`${rel}: no installed package owns this file, and it is not the product's own, generated or a bundler part`);
            continue;
        }
        const withFolder = [...pkgs].filter((p) => carried.has(p));
        if (!withFolder.length) {
            problems.push(`${rel}: owned by ${[...pkgs].join(', ')}, which has no copyright folder in the AppImage`);
            continue;
        }
        for (const p of withFolder) {
            if (!filesOf.has(p)) filesOf.set(p, []);
            filesOf.get(p).push(rel);
        }
    }

    const installed = versions([...carried.keys()].filter((p) => byName.has(p)));
    const components = [];
    for (const pkg of carried.keys()) {
        const item = byName.get(pkg);
        if (!item) continue;
        const v = installed.get(pkg);
        if (!v) {
            problems.push(`${pkg}: dpkg-query does not know this package on the build machine, so its version cannot be recorded`);
            continue;
        }
        components.push({
            ecosystem: 'debian', distribution: DISTRIBUTION, name: pkg, version: v.version, arch,
            linkage: 'shared-library', declared: item.license, repository: `${SOURCE_ARCHIVE}${v.source}/${v.sourceVersion}`,
            files: filesOf.get(pkg) ?? [], evaluation: { clarified: evaluations.get(pkg)?.clarified ?? false },
        });
    }
    return { problems, warnings, components };
}
// inventoryAppImage END ***************************************
