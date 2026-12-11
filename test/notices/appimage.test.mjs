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
// The AppImage check (src/notices/appimage.mjs): dpkg output,
// owners of flattened libraries, globs, the bundler parts and the
// runtime commit, every problem of an unpacked AppImage -- and the
// appimage command end to end on a fixture product, with dpkg
// replaced. dpkg itself only runs on the Ubuntu build machine.
//**************************************************************

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { BlockedError, main, UsageError } from '../../src/scan/cli.mjs';
import {
    bundlerParts, checkRuntime, classifyShippedFile, debianArch, followFileLinks, inventoryAppImage,
    listCopyrightFolders, listShippedFiles, parseDpkgSearch, readRuntimeCommit, referencedLicenceTexts, resolveOwners,
    runDpkgTool, validateBundleFiles,
} from '../../src/notices/appimage.mjs';
import { validateSystemPackages } from '../../src/notices/system-packages.mjs';

const sha = (text) => crypto.createHash('sha256').update(text).digest('hex');
const COPYRIGHT_A = 'Files: *\nLicense: LGPL-2.1+\n On Debian systems, the complete text can be found in /usr/share/common-licenses/LGPL-2.1.\n';
const COPYRIGHT_B = 'Files: *\nLicense: Expat\n';
const FILES = { list: 'foss/system.json', extra: 'foss/extra.json', data: 'foss/notices.json' };
const PLATFORMS = ['linux-x64', 'linux-arm64'];
const PACKAGES = [
    { package: 'liba1', source: 'a', license: 'LGPL-2.1-or-later', copyrightSha256: sha(COPYRIGHT_A) },
    { package: 'libb2', source: 'b', license: 'MIT', copyrightSha256: sha(COPYRIGHT_B) },
    { package: 'libx64only', source: 'x', license: 'MIT', copyrightSha256: 'a'.repeat(64), platforms: ['linux-x64'] },
];
const LIST = (packages = PACKAGES) => validateSystemPackages({ packages }, { list: FILES.list, platforms: PLATFORMS });
/** Policy results for `list` (as in notices.json "systemPackages"): all pass, except those in `failing`. */
const results = (list, failing = {}) => new Map(list.map((p) => [p.package, failing[p.package]
    ? { pass: false, category: 'denied', clarified: false, problems: [failing[p.package]] }
    : { pass: true, category: 'allowed', clarified: false, problems: [] }]));
const OWNERS = {
    'usr/lib/liba.so.1': ['liba1'],
    'usr/lib/gio/modules/libamod.so': ['liba1'],
    'usr/lib/libb.so.2.0.1': ['libb2'],
    'usr/share/glib-2.0/schemas/org.example.gschema.xml': ['liba1'],
};
const owners = (map = OWNERS) => (files) => new Map(files.map((f) => [f, new Set(map[f] ?? [])]));
const OWN_GLOBS = { own: ['usr/bin/demo'], generated: ['AppRun', 'usr/lib/**/*.cache'] };
const GLOBS = () => validateBundleFiles(OWN_GLOBS, FILES.list);
const BUNDLER = () => ({ files: new Map([['AppRun.wrapped', 'AppImageKit AppRun']]), runtimeCommit: 'fedfad5' });
const versions = (pkgs) => new Map(pkgs.map((p) => [p, { version: '1.0-1ubuntu1', source: `src-${p}`, sourceVersion: '1.0-1ubuntu1' }]));


//**************************************************************
// makeAppRoot (fixture builder)
//**************************************************************
/**
 * An unpacked AppImage with two packages: liba1 (two libraries, one in a
 * module folder, and a schema; its copyright file points to
 * common-licenses/LGPL-2.1) and libb2; plus the product's own binary, files
 * the build writes (AppRun, a module cache) and a bundler part (AppRun.wrapped).
 */
function makeAppRoot(root, { extraDoc = null, extraLib = null, extraFile = null, licenceTexts = true } = {}) {
    const write = (rel, text) => {
        fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
        fs.writeFileSync(path.join(root, rel), text);
    };
    write('usr/share/doc/liba1/copyright', COPYRIGHT_A);
    write('usr/share/doc/libb2/copyright', COPYRIGHT_B);
    write('usr/lib/liba.so.1', 'elf');
    write('usr/lib/gio/modules/libamod.so', 'elf');
    write('usr/lib/libb.so.2.0.1', 'elf');
    write('usr/share/glib-2.0/schemas/org.example.gschema.xml', '<schemalist/>');
    write('usr/bin/demo', 'elf');
    write('usr/lib/gio/modules/giomodule.cache', 'cache');
    write('AppRun', '#!/bin/sh');
    write('AppRun.wrapped', 'elf');
    if (licenceTexts) write('usr/share/common-licenses/LGPL-2.1', 'GNU LESSER GENERAL PUBLIC LICENSE\nVersion 2.1\n');
    if (extraDoc) write(`usr/share/doc/${extraDoc}/copyright`, 'Files: *\nLicense: GPL-2+\n');
    if (extraLib) write(`usr/lib/${extraLib}`, 'elf');
    if (extraFile) write(extraFile, 'data');
}
// makeAppRoot END *********************************************


//**************************************************************
// writeRuntime (fixture builder)
//**************************************************************
/**
 * A file that starts like an AppImage: a 64-bit little-endian ELF header whose
 * section headers end at byte 192, the runtime's commit URL inside those 192
 * bytes (unless null), then "squashfs" with a decoy URL of another commit.
 */
function writeRuntime(file, commit) {
    const runtime = Buffer.alloc(192);
    Buffer.from([0x7f, 0x45, 0x4c, 0x46, 2, 1]).copy(runtime, 0);
    runtime.writeBigUInt64LE(64n, 0x28);
    runtime.writeUInt16LE(64, 0x3a);
    runtime.writeUInt16LE(2, 0x3c);
    if (commit) runtime.write(`https://github.com/AppImage/type2-runtime/commit/${commit}`, 80, 'latin1');
    const squashfs = Buffer.from('hsqs https://github.com/AppImage/type2-runtime/commit/0000000 ', 'latin1');
    fs.writeFileSync(file, Buffer.concat([runtime, squashfs]));
}
// writeRuntime END ********************************************


describe('debianArch', () => {
    it('maps the Linux GNU triples an AppImage is built for, and nothing else', () => {
        assert.equal(debianArch('x86_64-unknown-linux-gnu'), 'amd64');
        assert.equal(debianArch('aarch64-unknown-linux-gnu'), 'arm64');
        assert.equal(debianArch('x86_64-pc-windows-msvc'), null);
        assert.equal(debianArch('aarch64-linux-android'), null);
        assert.equal(debianArch(null), null);
    });
});

describe('the list of system packages, with copyright hashes', () => {
    it('accepts a SHA-256 and rejects anything else', () => {
        assert.equal(LIST()[0].copyrightSha256, sha(COPYRIGHT_A));
        assert.throws(() => LIST([{ package: 'liba1', source: 's', license: 'MIT', copyrightSha256: 'abc' }]), /"copyrightSha256" must be a SHA-256/);
    });
});

describe('runDpkgTool', () => {
    const failing = (props) => () => { throw Object.assign(new Error('failed'), props); };

    it('returns stdout of a successful run', () => {
        assert.equal(runDpkgTool('dpkg-query', ['-W'], () => 'a\t1\n'), 'a\t1\n');
    });

    it('keeps what was found when exit status 1 only means one name was unknown', () => {
        assert.equal(runDpkgTool('dpkg-query', ['-W', 'a', 'gone'], failing({ status: 1, stdout: 'a\t1\n' })), 'a\t1\n');
    });

    it('throws when the tool is missing or fails otherwise', () => {
        assert.throws(() => runDpkgTool('dpkg-query', [], failing({ code: 'ENOENT' })), /failed/);
        assert.throws(() => runDpkgTool('dpkg-query', [], failing({ status: 2, stdout: '' })), /failed/);
    });
});

describe('referencedLicenceTexts', () => {
    it('finds each common-licenses text once, without a sentence-ending dot', () => {
        const text = [
            'License: LGPL-2.1+',
            ' can be found in /usr/share/common-licenses/LGPL-2.1.',
            'License: GPL-2+',
            ' see `/usr/share/common-licenses/GPL-2\' and /usr/share/common-licenses/LGPL-2.1,',
            ' or /usr/share/common-licenses/GPL for the latest version.',
        ].join('\n');
        assert.deepEqual(referencedLicenceTexts(text), ['GPL', 'GPL-2', 'LGPL-2.1']);
    });

    it('returns nothing for a file with the licence text inline', () => {
        assert.deepEqual(referencedLicenceTexts('License: Expat\n Permission is hereby granted, free of charge, …\n'), []);
    });
});

describe('parseDpkgSearch', () => {
    const text = [
        'libglib2.0-0t64:amd64: /usr/lib/x86_64-linux-gnu/libgobject-2.0.so.0',
        'libglib2.0-dev:amd64, libglib2.0-dev-bin: /usr/lib/x86_64-linux-gnu/libgobject-2.0.so',
        'diversion by foo from: /usr/lib/x86_64-linux-gnu/libz.so.1',
        'gsettings-desktop-schemas: /usr/share/glib-2.0/schemas/org.gnome.desktop.interface.gschema.xml',
        'libfoo1:i386: /usr/lib/i386-linux-gnu/libfoo.so.1',
        '',
    ].join('\n');

    it('reads owners of every path, drops the architecture suffix and skips diversions', () => {
        assert.deepEqual(parseDpkgSearch(text), [
            { file: '/usr/lib/x86_64-linux-gnu/libgobject-2.0.so.0', packages: ['libglib2.0-0t64'] },
            { file: '/usr/lib/x86_64-linux-gnu/libgobject-2.0.so', packages: ['libglib2.0-dev', 'libglib2.0-dev-bin'] },
            { file: '/usr/share/glib-2.0/schemas/org.gnome.desktop.interface.gschema.xml', packages: ['gsettings-desktop-schemas'] },
            { file: '/usr/lib/i386-linux-gnu/libfoo.so.1', packages: ['libfoo1'] },
        ]);
    });

    it('with an architecture, drops packages of another one and keeps those without suffix', () => {
        assert.deepEqual(parseDpkgSearch(text, 'amd64').map((r) => r.file), [
            '/usr/lib/x86_64-linux-gnu/libgobject-2.0.so.0',
            '/usr/lib/x86_64-linux-gnu/libgobject-2.0.so',
            '/usr/share/glib-2.0/schemas/org.gnome.desktop.interface.gschema.xml',
        ]);
    });
});

describe('resolveOwners', () => {
    // dpkg as a table: file -> owners; the -dev package owns the symlink.
    const DB = {
        '/usr/lib/x86_64-linux-gnu/libgobject-2.0.so': ['libglib2.0-dev'],
        '/usr/lib/x86_64-linux-gnu/libgobject-2.0.so.0.8000.0': ['libglib2.0-0t64'],
        '/usr/lib/x86_64-linux-gnu/libz.so.1': ['zlib1g'],
        '/usr/share/doc/zlib1g/libz.so.1': ['zlib1g-doc'],
        '/usr/share/glib-2.0/schemas/org.gtk.Settings.gschema.xml': ['libgtk-3-common'],
        '/usr/share/other/org.gtk.Settings.gschema.xml': ['decoy'],
    };
    const LINKS = { '/usr/lib/x86_64-linux-gnu/libgobject-2.0.so': '/usr/lib/x86_64-linux-gnu/libgobject-2.0.so.0.8000.0' };
    const search = (patterns) => Object.entries(DB)
        .filter(([file]) => patterns.some((p) => (p.startsWith('*/') ? file.endsWith(p.slice(1)) : file === p)))
        .map(([file, packages]) => ({ file, packages }));
    const ownersOf = (files, realpath = (f) => f) => resolveOwners(files, search, realpath);

    it('credits the package that owns the real file, not the -dev package that owns the symlink', () => {
        const out = ownersOf(['usr/lib/libgobject-2.0.so'], (f) => LINKS[f] ?? f);
        assert.deepEqual([...out.get('usr/lib/libgobject-2.0.so')], ['libglib2.0-0t64']);
    });

    it('finds a usr/lib file by name in library directories only, and reports an unknown one as unowned', () => {
        const out = ownersOf(['usr/lib/libz.so.1', 'usr/lib/libnone.so']);
        assert.deepEqual([...out.get('usr/lib/libz.so.1')], ['zlib1g']);
        assert.deepEqual([...out.get('usr/lib/libnone.so')], []);
    });

    it('finds any other file at its exact system path', () => {
        const out = ownersOf(['usr/share/glib-2.0/schemas/org.gtk.Settings.gschema.xml', 'usr/share/glib-2.0/schemas/missing.xml']);
        assert.deepEqual([...out.get('usr/share/glib-2.0/schemas/org.gtk.Settings.gschema.xml')], ['libgtk-3-common']);
        assert.deepEqual([...out.get('usr/share/glib-2.0/schemas/missing.xml')], []);
    });

    it('does not match a longer name that merely ends the same way', () => {
        assert.deepEqual([...ownersOf(['usr/lib/z.so.1']).get('usr/lib/z.so.1')], []);
    });
});

describe('followFileLinks (symlinks need a POSIX file system)', { skip: process.platform === 'win32' }, () => {
    let dir;
    beforeEach(() => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), 'legattice-follow-'));
        fs.writeFileSync(path.join(dir, 'libx.so.1.2'), 'elf');
        fs.symlinkSync('libx.so.1.2', path.join(dir, 'libx.so.1'));
        fs.symlinkSync('libx.so.1', path.join(dir, 'libx.so'));
        fs.mkdirSync(path.join(dir, 'real'));
        fs.writeFileSync(path.join(dir, 'real', 'liby.so'), 'elf');
        fs.symlinkSync('real', path.join(dir, 'linkdir'));
    });
    afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

    it('follows a chain of file links to the real file', () => {
        assert.equal(followFileLinks(path.join(dir, 'libx.so')), path.join(dir, 'libx.so.1.2'));
    });

    it('leaves a directory link in the path alone (merged /usr)', () => {
        assert.equal(followFileLinks(path.join(dir, 'linkdir', 'liby.so')), path.join(dir, 'linkdir', 'liby.so'));
    });

    it('returns null for a missing file or a dangling link', () => {
        fs.symlinkSync('nowhere', path.join(dir, 'dangling.so'));
        assert.equal(followFileLinks(path.join(dir, 'missing.so')), null);
        assert.equal(followFileLinks(path.join(dir, 'dangling.so')), null);
    });
});

describe('path globs', () => {
    it('requires non-empty lists of relative globs', () => {
        assert.throws(() => validateBundleFiles({ own: [], generated: ['x'] }, FILES.list), /foss\/system\.json: "own" must be a non-empty list/);
        assert.throws(() => validateBundleFiles({ own: ['x'], generated: ['/abs'] }, FILES.list), /"generated"/);
    });
});

describe('bundlerParts', () => {
    it('collects the paths of the bundler parts and the one reviewed runtime commit', () => {
        const parts = bundlerParts([
            { name: 'Rust standard library' },
            { name: 'runtime', appImage: { runtimeCommit: 'fedfad5' } },
            { name: 'AppRun', appImage: { files: ['AppRun.wrapped'] } },
        ], FILES.extra);
        assert.deepEqual(parts, { files: new Map([['AppRun.wrapped', 'AppRun']]), runtimeCommit: 'fedfad5' });
    });

    it('requires exactly one runtime commit and well-formed entries', () => {
        assert.throws(() => bundlerParts([{ name: 'a', appImage: { files: ['x'] } }], FILES.extra), /foss\/extra\.json: exactly one .* \(found 0\)/);
        assert.throws(() => bundlerParts([{ name: 'a', appImage: { runtimeCommit: 'fedfad5' } }, { name: 'b', appImage: { runtimeCommit: 'abcdef0' } }], FILES.extra), /found 2/);
        assert.throws(() => bundlerParts([{ name: 'a', appImage: { runtimeCommit: 'main' } }], FILES.extra), /"a" has a malformed "appImage"/);
        assert.throws(() => bundlerParts([{ name: 'a', appImage: { files: ['/AppRun'] } }], FILES.extra), /malformed/);
    });
});

describe('readRuntimeCommit', () => {
    let dir;
    beforeEach(() => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), 'legattice-runtime-'));
    });
    afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

    it('reads the commit inside the runtime and never the squashfs behind it', () => {
        writeRuntime(path.join(dir, 'a.AppImage'), 'fedfad5');
        assert.equal(readRuntimeCommit(path.join(dir, 'a.AppImage')), 'fedfad5');
        writeRuntime(path.join(dir, 'b.AppImage'), null);
        assert.equal(readRuntimeCommit(path.join(dir, 'b.AppImage')), null);
    });

    it('refuses a file that does not start with a 64-bit little-endian ELF', () => {
        fs.writeFileSync(path.join(dir, 'x'), 'not an elf file, but long enough to hold a header of sixty-four bytes......');
        assert.throws(() => readRuntimeCommit(path.join(dir, 'x')), /64-bit little-endian ELF/);
    });
});

describe('checkRuntime', () => {
    let root;
    beforeEach(() => {
        root = fs.mkdtempSync(path.join(os.tmpdir(), 'legattice-appimage-root-'));
        makeAppRoot(root);
    });
    afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

    it('accepts the reviewed commit, also when one side gives the full hash', () => {
        assert.deepEqual(checkRuntime(root, BUNDLER(), 'fedfad5', FILES.extra), { problems: [], warnings: [] });
        assert.deepEqual(checkRuntime(root, BUNDLER(), 'fedfad51acc2860b2916a1eef32ba4a500ff31ef', FILES.extra).problems, []);
    });

    it('fails for another commit or none, and warns about a bundler part that is absent', () => {
        const [other] = checkRuntime(root, BUNDLER(), '8f39b89', FILES.extra).problems;
        assert.match(other, /^the AppImage runtime is type2-runtime 8f39b89, reviewed is fedfad5: check src\/runtime\/Makefile.*update the runtime components in foss\/extra\.json$/);
        assert.match(checkRuntime(root, BUNDLER(), null, FILES.extra).problems[0], /names no type2-runtime commit/);
        fs.rmSync(path.join(root, 'AppRun.wrapped'));
        assert.deepEqual(checkRuntime(root, BUNDLER(), 'fedfad5', FILES.extra).warnings, ['AppRun.wrapped (AppImageKit AppRun): named in foss/extra.json but not in this AppImage']);
    });
});

describe('an unpacked AppImage', () => {
    let root;
    beforeEach(() => {
        root = fs.mkdtempSync(path.join(os.tmpdir(), 'legattice-appimage-root-'));
    });
    afterEach(() => fs.rmSync(root, { recursive: true, force: true }));
    const ARCH = { 'linux-x64': 'amd64', 'linux-arm64': 'arm64' };
    const inventory = (overrides = {}) => inventoryAppImage({
        root, label: 'linux-x64', arch: ARCH[overrides.label ?? 'linux-x64'], list: LIST(), globs: GLOBS(), bundler: BUNDLER(), runtimeCommit: 'fedfad5',
        evaluations: results(LIST()), files: FILES, owners: owners(), versions, ...overrides,
    });
    const run = (label = 'linux-x64', ownerMap = OWNERS, list = LIST(), failing = {}) => inventory({ label, list, owners: owners(ownerMap), evaluations: results(list, failing) });

    it('lists every regular file and the copyright folders with their hashes', () => {
        makeAppRoot(root);
        assert.deepEqual(listShippedFiles(root), [
            'AppRun', 'AppRun.wrapped', 'usr/bin/demo', 'usr/lib/gio/modules/giomodule.cache', 'usr/lib/gio/modules/libamod.so',
            'usr/lib/liba.so.1', 'usr/lib/libb.so.2.0.1', 'usr/share/common-licenses/LGPL-2.1', 'usr/share/doc/liba1/copyright',
            'usr/share/doc/libb2/copyright', 'usr/share/glib-2.0/schemas/org.example.gschema.xml',
        ]);
        assert.deepEqual(listCopyrightFolders(root), new Map([['liba1', sha(COPYRIGHT_A)], ['libb2', sha(COPYRIGHT_B)]]));
    });

    it("sorts each file into licence, the product's own, generated, bundler part or package", () => {
        const kind = (rel) => classifyShippedFile(rel, GLOBS(), BUNDLER().files);
        const files = ['usr/share/doc/liba1/copyright', 'usr/share/common-licenses/LGPL-2.1', 'usr/bin/demo', 'AppRun', 'usr/lib/gio/modules/giomodule.cache', 'AppRun.wrapped', 'usr/lib/liba.so.1', 'usr/share/doc/liba1/changelog.gz'];
        assert.deepEqual(files.map(kind), ['licence', 'licence', 'own', 'generated', 'generated', 'bundler', 'package', 'package']);
    });

    it('passes when every file is accounted for; warns about a listed package that is absent', () => {
        makeAppRoot(root);
        const r = run();
        assert.deepEqual(r.problems, []);
        assert.deepEqual(r.warnings, ['libx64only: listed but not in this AppImage']);
        assert.deepEqual(r.components.map((c) => [c.name, c.version, c.arch, c.declared, c.files]), [
            ['liba1', '1.0-1ubuntu1', 'amd64', 'LGPL-2.1-or-later', ['usr/lib/gio/modules/libamod.so', 'usr/lib/liba.so.1', 'usr/share/glib-2.0/schemas/org.example.gschema.xml']],
            ['libb2', '1.0-1ubuntu1', 'amd64', 'MIT', ['usr/lib/libb.so.2.0.1']],
        ]);
        assert.equal(r.components[0].repository, 'https://launchpad.net/ubuntu/+source/src-liba1/1.0-1ubuntu1');
    });

    it("asks the owner lookup for the AppImage's architecture", () => {
        makeAppRoot(root);
        const asked = [];
        inventory({ label: 'linux-arm64', owners: (files, arch) => { asked.push(arch); return owners()(files); } });
        assert.deepEqual(asked, ['arm64']);
    });

    it('does not warn on arm64 about a package listed for x64 only', () => {
        makeAppRoot(root);
        assert.deepEqual(inventory({ label: 'linux-arm64' }).warnings, []);
    });

    it('fails for a package nobody reviewed — the libjbig case', () => {
        makeAppRoot(root, { extraDoc: 'libjbig0' });
        const problems = run().problems;
        assert.equal(problems.length, 1);
        assert.match(problems[0], /^libjbig0: not in foss\/system\.json \(copyright sha256 [0-9a-f]{64}\)/);
    });

    it('fails when a reviewed copyright file changed, or the list has no hash for it', () => {
        makeAppRoot(root);
        fs.writeFileSync(path.join(root, 'usr/share/doc/libb2/copyright'), 'Files: *\nLicense: GPL-2+\n');
        assert.match(run().problems[0], /^libb2: copyright file changed/);
        const list = LIST(PACKAGES.map(({ copyrightSha256, ...p }) => (p.package === 'liba1' ? p : { ...p, copyrightSha256 })));
        assert.match(run('linux-x64', OWNERS, list).problems[0], /^liba1: no "copyrightSha256" in foss\/system\.json/);
    });

    it("fails for a carried package the build machine's dpkg-query does not know, instead of guessing a version", () => {
        makeAppRoot(root);
        const partial = (pkgs) => new Map([...versions(pkgs)].filter(([p]) => p !== 'libb2'));
        const r = inventory({ versions: partial });
        assert.deepEqual(r.problems, ['libb2: dpkg-query does not know this package on the build machine, so its version cannot be recorded']);
        assert.deepEqual(r.components.map((c) => c.name), ['liba1']);
    });

    it('fails when a copyright file points to a common-licenses text the AppImage does not carry', () => {
        makeAppRoot(root, { licenceTexts: false });
        assert.deepEqual(run().problems, ['liba1: its copyright file refers to /usr/share/common-licenses/LGPL-2.1, which the AppImage does not carry']);
    });

    it('fails for a package carried on a platform it is not listed for', () => {
        makeAppRoot(root);
        const list = LIST([
            { package: 'liba1', source: 'a', license: 'LGPL-2.1-or-later', copyrightSha256: sha(COPYRIGHT_A), platforms: ['linux-x64'] },
            { package: 'libb2', source: 'b', license: 'MIT', copyrightSha256: sha(COPYRIGHT_B) },
        ]);
        assert.deepEqual(inventory({ label: 'linux-arm64', list, evaluations: results(list) }).problems, ['liba1: listed for linux-x64 only, but the linux-arm64 AppImage carries it']);
    });

    it('fails for a listed package whose licence the policy rejects', () => {
        makeAppRoot(root);
        assert.deepEqual(run('linux-x64', OWNERS, LIST(), { liba1: 'licence "GPL-2.0-or-later" is denied' }).problems, ['liba1: licence "GPL-2.0-or-later" is denied']);
    });

    it('fails for a carried package notices.json has no result for: stale notices are not a pass', () => {
        makeAppRoot(root);
        const evaluations = results(LIST());
        evaluations.delete('libb2');
        assert.match(inventory({ evaluations }).problems[0], /^libb2: foss\/notices\.json has no policy result for it; make the notices again/);
    });

    it('fails for a file no package owns, and for one whose owner brought no copyright folder — the typelib case', () => {
        makeAppRoot(root, { extraLib: 'libghost.so.3', extraFile: 'usr/lib/girepository-1.0/Gtk-3.0.typelib' });
        assert.deepEqual(run('linux-x64', { ...OWNERS, 'usr/lib/girepository-1.0/Gtk-3.0.typelib': ['gir1.2-gtk-3.0'] }).problems, [
            'usr/lib/girepository-1.0/Gtk-3.0.typelib: owned by gir1.2-gtk-3.0, which has no copyright folder in the AppImage',
            "usr/lib/libghost.so.3: no installed package owns this file, and it is not the product's own, generated or a bundler part",
        ]);
    });

    it('fails for a runtime of another commit than the reviewed one', () => {
        makeAppRoot(root);
        assert.match(inventory({ runtimeCommit: '8f39b89' }).problems[0], /^the AppImage runtime is type2-runtime 8f39b89/);
    });
});

describe('appimage command', () => {
    let base;
    let product;
    let app;
    let image;
    let out;
    let logged;
    const write = (rel, value) => {
        fs.mkdirSync(path.dirname(path.join(product, rel)), { recursive: true });
        fs.writeFileSync(path.join(product, rel), JSON.stringify(value));
    };
    beforeEach(() => {
        base = fs.mkdtempSync(path.join(os.tmpdir(), 'legattice-appimage-cmd-'));
        product = path.join(base, 'product');
        app = path.join(base, 'squashfs-root');
        image = path.join(base, 'demo.AppImage');
        out = path.join(base, 'out');
        logged = [];
        write('foss/notices-config.json', {
            format: 1, product: { name: 'demo', licence: 'MIT' },
            cargo: { manifests: ['Cargo.toml'], targets: [
                { triple: 'x86_64-pc-windows-msvc', label: 'win-x64' },
                { triple: 'x86_64-unknown-linux-gnu', label: 'linux-x64' },
                { triple: 'aarch64-unknown-linux-gnu', label: 'linux-arm64' },
            ] },
            extraComponents: FILES.extra,
            systemPackages: { list: FILES.list, heading: 'Linux AppImage system libraries', platforms: PLATFORMS },
        });
        write(FILES.list, { ...OWN_GLOBS, packages: PACKAGES });
        write(FILES.extra, { components: [
            { name: 'AppImage runtime', appImage: { runtimeCommit: 'fedfad5' } },
            { name: 'AppImageKit AppRun', appImage: { files: ['AppRun.wrapped', 'apprun-hooks/linuxdeploy-plugin-gtk.sh'] } },
        ] });
        write('foss/notices.json', { format: 1, components: [], systemPackages: [...results(LIST())].map(([name, evaluation]) => ({ ecosystem: 'debian', name, evaluation })) });
        makeAppRoot(app);
        writeRuntime(image, 'fedfad5');
    });
    afterEach(() => fs.rmSync(base, { recursive: true, force: true }));
    const appimage = (target, probes = { owners: owners(), versions }, ...extra) => main(
        ['appimage', '--product', product, '--appimage', image, '--unpacked', app, '--target', target, '--out-dir', out, '--version', '9.9.9', ...extra],
        { env: {}, log: (l) => logged.push(l), appImageProbes: probes },
    );

    it('writes the AppImage SBOM with deb purls and passes, warning about the hook this AppImage lacks', async () => {
        await appimage('linux-arm64');
        assert.ok(logged.includes('::warning title=AppImage check::apprun-hooks/linuxdeploy-plugin-gtk.sh (AppImageKit AppRun): named in foss/extra.json but not in this AppImage'));
        const bom = JSON.parse(fs.readFileSync(path.join(out, 'demo-linux-arm64-appimage.cdx.json'), 'utf8'));
        assert.equal(bom.metadata.component.name, 'demo');
        assert.equal(bom.metadata.component.version, '9.9.9');
        assert.deepEqual(bom.metadata.properties, [{ name: 'legattice:target', value: 'aarch64-unknown-linux-gnu' }]);
        assert.deepEqual(bom.components.map((c) => [c.purl, c.scope]), [
            ['pkg:deb/ubuntu/liba1@1.0-1ubuntu1?arch=arm64', 'required'],
            ['pkg:deb/ubuntu/libb2@1.0-1ubuntu1?arch=arm64', 'required'],
        ]);
        assert.deepEqual(bom.components[0].licenses, [{ expression: 'LGPL-2.1-or-later', acknowledgement: 'declared' }]);
        assert.deepEqual(bom.components[0].externalReferences, [{ type: 'vcs', url: 'https://launchpad.net/ubuntu/+source/src-liba1/1.0-1ubuntu1' }]);
    });

    it('fails and still writes the SBOM when the AppImage fails the check', async () => {
        await assert.rejects(appimage('linux-x64', { owners: owners({}), versions }), (e) => e instanceof BlockedError && /4 problem\(s\); fix foss\/system\.json or the build/.test(e.message));
        assert.ok(fs.existsSync(path.join(out, 'demo-linux-x64-appimage.cdx.json')));
    });

    it('fails when the AppImage runtime is another commit', async () => {
        writeRuntime(image, '0123456');
        await assert.rejects(appimage('linux-x64'), BlockedError);
        assert.ok(logged.some((l) => /^::error title=AppImage check::the AppImage runtime is type2-runtime 0123456, reviewed is fedfad5/.test(l)));
    });

    it('refuses a target without an AppImage, an unknown one, and settings without system packages', async () => {
        await assert.rejects(appimage('win-x64'), (e) => e instanceof UsageError && /no AppImage is built for x86_64-pc-windows-msvc/.test(e.message));
        await assert.rejects(appimage('mars'), (e) => e instanceof UsageError && /unknown label mars/.test(e.message));
        write('foss/notices-config.json', { format: 1, product: { name: 'demo' }, extraComponents: FILES.extra });
        await assert.rejects(appimage('linux-x64'), /settings name no "systemPackages"/);
    });

    it('refuses a missing unpacked folder, an extra-components file without components, and an unreadable npm manifest', async () => {
        fs.rmSync(app, { recursive: true, force: true });
        await assert.rejects(appimage('linux-x64'), (e) => e instanceof UsageError && /is not a folder: give the unpacked AppImage folder \(--unpacked\)/.test(e.message));
        makeAppRoot(app);
        fs.writeFileSync(path.join(product, FILES.extra), 'null');
        await assert.rejects(appimage('linux-x64'), UsageError);
        write(FILES.extra, { components: [] });
        write('foss/notices-config.json', {
            format: 1, product: { name: 'demo' }, npm: { manifest: 'package.json', lockfile: 'package-lock.json' },
            cargo: { manifests: ['Cargo.toml'], targets: [{ triple: 'x86_64-unknown-linux-gnu', label: 'linux-x64' }] },
            extraComponents: FILES.extra,
            systemPackages: { list: FILES.list, heading: 'Linux AppImage system libraries', platforms: ['linux-x64'] },
        });
        await assert.rejects(appimage('linux-x64'), (e) => e instanceof UsageError && /^npm manifest: /.test(e.message));
    });
});
