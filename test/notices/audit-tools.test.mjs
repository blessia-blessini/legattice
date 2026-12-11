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
// Running the audit tools (src/notices/audit-tools.mjs): which
// tools on which lock files, the time limit (also with a process
// tree holding the pipes), what counts as a report -- and the
// audit command running them when no report is given.
//**************************************************************

import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

import { main } from '../../src/scan/cli.mjs';
import { AUDIT_TIMEOUT_MS, auditTools, findCargoLock, runAuditTool, runAuditTools } from '../../src/notices/audit-tools.mjs';

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'notices', 'audit-tools.mjs');
const NPM = { ecosystem: 'npm', label: 'npm audit', file: 'npm audit --json --package-lock-only', args: [], shell: true, cwd: '/repo' };
const CARGO = { ecosystem: 'cargo', label: 'cargo audit (Cargo.lock)', file: 'cargo', args: ['audit', '--json', '--file', 'Cargo.lock'], shell: false, cwd: '/repo' };


describe('auditTools', () => {
    let root;
    beforeEach(() => {
        root = fs.mkdtempSync(path.join(os.tmpdir(), 'legattice-audit-tools-'));
    });
    afterEach(() => fs.rmSync(root, { recursive: true, force: true }));
    const touch = (rel) => {
        fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
        fs.writeFileSync(path.join(root, rel), '');
    };

    it('runs npm audit in the lock file folder through the shell, cargo audit once per Cargo.lock', () => {
        touch('app/Cargo.lock');
        touch('app/Cargo.toml');
        touch('app/member/Cargo.toml');
        const config = { npm: { lockfile: 'web/package-lock.json', manifest: 'web/package.json' }, cargo: { manifests: ['app/Cargo.toml', 'app/member/Cargo.toml'] } };
        const { tools, errors } = auditTools(config, root);
        assert.deepEqual(errors, []);
        assert.deepEqual(tools.map((t) => [t.label, t.file, t.args, t.shell, t.cwd]), [
            ['npm audit', 'npm audit --json --package-lock-only', [], true, path.join(root, 'web')],
            ['cargo audit (app/Cargo.lock)', 'cargo', ['audit', '--json', '--file', 'app/Cargo.lock'], false, root],
        ]);
    });

    it('names a cargo manifest without a lock file, and stops looking at the root', () => {
        touch('crate/Cargo.toml');
        const { tools, errors } = auditTools({ cargo: { manifests: ['crate/Cargo.toml'] } }, root);
        assert.deepEqual(tools, []);
        assert.deepEqual(errors, ['cargo audit: no Cargo.lock for crate/Cargo.toml']);
        assert.equal(findCargoLock(path.join(root, 'crate'), 'Cargo.toml'), null);
    });

    it('never reads a lock file outside the root, not even in a sibling named like it', () => {
        touch('app/Cargo.toml');
        touch('app-other/Cargo.lock');
        touch('app-other/Cargo.toml');
        touch('Cargo.lock');
        const appRoot = path.join(root, 'app');
        assert.equal(findCargoLock(appRoot, '../app-other/Cargo.toml'), null);
        assert.equal(findCargoLock(appRoot, 'Cargo.toml'), null);
    });
});


describe('runAuditTool', () => {
    it('passes the tool, its folder and the shell setting to execFile', async () => {
        const calls = [];
        const exec = async (file, args, options) => {
            calls.push({ file, args, cwd: options.cwd, shell: options.shell });
            return { stdout: '{}' };
        };
        await runAuditTool(NPM, exec);
        await runAuditTool(CARGO, exec);
        assert.deepEqual(calls, [
            { file: NPM.file, args: [], cwd: '/repo', shell: true },
            { file: 'cargo', args: CARGO.args, cwd: '/repo', shell: false },
        ]);
    });

    it('has a 10-minute limit per tool', () => {
        // every wait has a limit
        assert.equal(AUDIT_TIMEOUT_MS, 10 * 60 * 1000);
    });

    it('settles a run that never ends at the limit and stops the child', async () => {
        const kill = mock.fn();
        const hanging = () => Object.assign(new Promise(() => {}), { child: { kill } });
        await assert.rejects(runAuditTool(CARGO, hanging, 20), { message: 'cargo audit (Cargo.lock) failed: did not finish within 0.02 seconds' });
        assert.equal(kill.mock.callCount(), 1);
    });

    // A grandchild that holds the output pipes must neither keep runAuditTool waiting nor keep
    // the process alive afterwards (the CLI exits by draining the event loop). The whole case
    // runs in a Node process of its own, which must exit long before the grandchild would; a
    // marker file proves the grandchild was running.
    it('settles at the limit and lets the process exit while a grandchild keeps the pipes open', { timeout: 20000 }, async () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'legattice-audit-tree-'));
        const marker = path.join(dir, 'grandchild.pid');
        let grandchildPid = null;
        try {
            fs.writeFileSync(path.join(dir, 'grandchild.cjs'), "require('fs').writeFileSync(process.argv[2], String(process.pid)); setTimeout(() => {}, 20000);\n");
            fs.writeFileSync(path.join(dir, 'child.cjs'), "require('child_process').spawn(process.execPath, [require('path').join(__dirname, 'grandchild.cjs'), process.argv[2]], { stdio: 'inherit' }); setTimeout(() => {}, 20000);\n");
            fs.writeFileSync(path.join(dir, 'outer.mjs'), [
                `import { runAuditTool } from ${JSON.stringify(pathToFileURL(SRC).href)};`,
                `const tool = { label: 'tree', file: process.execPath, args: [${JSON.stringify(path.join(dir, 'child.cjs'))}, ${JSON.stringify(marker)}], shell: false, cwd: process.cwd() };`,
                'try { await runAuditTool(tool, undefined, 1500); } catch (e) { console.log(e.message); }',
                '',
            ].join('\n'));
            const started = Date.now();
            const { stdout } = await promisify(execFile)(process.execPath, [path.join(dir, 'outer.mjs')], { timeout: 15000 });
            assert.equal(stdout.trim(), 'tree failed: did not finish within 1.5 seconds');
            assert.ok(Date.now() - started < 10000, 'the outer process exits long before the grandchild (20 s)');
            grandchildPid = Number(fs.readFileSync(marker, 'utf8'));
            assert.ok(grandchildPid > 0);
        } finally {
            if (grandchildPid) {
                try { process.kill(grandchildPid); } catch { /* already gone */ }
            }
            fs.rmSync(dir, { recursive: true, force: true });
        }
    });

    it('fails a run stopped at the time limit, even with partial output', async () => {
        const stopped = async () => { throw Object.assign(new Error('timeout'), { killed: true, signal: 'SIGTERM', stdout: '{"partial', stderr: '' }); };
        await assert.rejects(runAuditTool(CARGO, stopped), { message: 'cargo audit (Cargo.lock) failed: did not finish within 600 seconds' });
    });

    it('fails a run stopped by an outside signal, even with partial output', async () => {
        const oom = async () => { throw Object.assign(new Error('killed'), { killed: false, signal: 'SIGKILL', stdout: '{"partial', stderr: '' }); };
        await assert.rejects(runAuditTool(NPM, oom), { message: 'npm audit failed: stopped by SIGKILL' });
    });

    it('accepts a report from a tool that exits 1 because it found something', async () => {
        const exec = async () => { throw Object.assign(new Error('exit 1'), { stdout: '{"ok":1}', stderr: '' }); };
        assert.equal(await runAuditTool(NPM, exec), '{"ok":1}');
    });

    it('fails with the error line of stderr when the tool cannot run, else its last line, and on no output', async () => {
        // The real cargo output when cargo-audit is not installed.
        const missing = async () => { throw Object.assign(new Error('spawn'), { stdout: '', stderr: 'error: no such command: `audit`\n\n\thelp: find a package to install `audit` with `cargo search cargo-audit`\n' }); };
        await assert.rejects(runAuditTool(CARGO, missing), { message: 'cargo audit (Cargo.lock) failed: error: no such command: `audit`' });
        const other = async () => { throw Object.assign(new Error('spawn'), { stdout: '', stderr: 'Fetching advisory database\nnetwork unreachable\n' }); };
        await assert.rejects(runAuditTool(CARGO, other), { message: 'cargo audit (Cargo.lock) failed: network unreachable' });
        await assert.rejects(runAuditTool(NPM, async () => ({ stdout: '  ' })), { message: 'npm audit failed: no output' });
        const blank = async () => { throw Object.assign(new Error('spawn npm ENOENT'), { stdout: '', stderr: '\n' }); };
        await assert.rejects(runAuditTool(NPM, blank), { message: 'npm audit failed: spawn npm ENOENT' });
    });
});


describe('runAuditTools', () => {
    it('keeps every report, and the error of a tool that could not report', async () => {
        const exec = async (file) => {
            if (file === 'cargo') throw Object.assign(new Error('spawn'), { stdout: '', stderr: 'error: no such command: `audit`\n' });
            return { stdout: '{"auditReportVersion":2}' };
        };
        const { reports, errors } = await runAuditTools([NPM, CARGO], exec);
        assert.deepEqual(reports, [{ ecosystem: 'npm', label: 'npm audit', text: '{"auditReportVersion":2}' }]);
        assert.deepEqual(errors, ['cargo audit (Cargo.lock) failed: error: no such command: `audit`']);
    });
});


describe('audit command without reports', () => {
    let product;
    let logged;
    const write = (rel, value) => {
        fs.mkdirSync(path.dirname(path.join(product, rel)), { recursive: true });
        fs.writeFileSync(path.join(product, rel), typeof value === 'string' ? value : JSON.stringify(value));
    };
    beforeEach(() => {
        product = fs.mkdtempSync(path.join(os.tmpdir(), 'legattice-audit-run-'));
        logged = [];
        write('foss/notices-config.json', { format: 1, product: { name: 'Demo' }, npm: { lockfile: 'package-lock.json', manifest: 'package.json' }, cargo: { manifests: ['Cargo.toml'] } });
        write('package-lock.json', { lockfileVersion: 3, packages: { '': {} } });
        write('Cargo.toml', '');
        write('Cargo.lock', '');
        write('foss/notices.json', { format: 1, components: [] });
    });
    afterEach(() => fs.rmSync(product, { recursive: true, force: true }));

    it('runs both tools on the settings\' lock files and audits their reports', async () => {
        const calls = [];
        const auditExec = async (file, args, options) => {
            calls.push([file, args, options.cwd]);
            return { stdout: file === 'cargo' ? '{"vulnerabilities":{"list":[]},"warnings":{}}' : '{"auditReportVersion":2,"vulnerabilities":{}}' };
        };
        await main(['audit', '--product', product, '--today', '2026-12-11'], { env: {}, log: (l) => logged.push(l), auditExec });
        assert.deepEqual(calls, [
            ['npm audit --json --package-lock-only', [], product],
            ['cargo', ['audit', '--json', '--file', 'Cargo.lock'], product],
        ]);
        assert.equal(logged[0], 'audit: 0 blocking, 0 excepted, 0 development only, 0 informational (report only, no --block)');
    });

    it('reports a tool that could not run as not audited, which blocks with --block', async () => {
        const auditExec = async (file) => {
            if (file === 'cargo') throw Object.assign(new Error('spawn'), { stdout: '', stderr: 'error: no such command: `audit`\n' });
            return { stdout: '{"auditReportVersion":2,"vulnerabilities":{}}' };
        };
        await assert.rejects(
            main(['audit', '--product', product, '--today', '2026-12-11', '--block'], { env: {}, log: (l) => logged.push(l), auditExec }),
            /1 report\(s\) missing or unreadable/,
        );
        assert.ok(logged.includes('::error title=Vulnerability audit incomplete::cargo audit (Cargo.lock) failed: error: no such command: `audit`'));
    });
});
