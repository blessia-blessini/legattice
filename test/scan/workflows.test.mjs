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

// LGT-REQ-16: a product calls a version tag, and a called scan runs
// Legattice's code from the commit of the workflow the product called.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

import { LEGATTICE_ROOT } from '../../src/shared.mjs';

const ROOT = LEGATTICE_ROOT;
const read = (...parts) => fs.readFileSync(path.join(ROOT, ...parts), 'utf8').replace(/\r\n/g, '\n');

/**
 * The steps of a workflow file, as text: split at each list item at
 * step indentation (4 spaces) that starts with a key (`- name:`,
 * `- uses:`, ...), so a step without a name is a block of its own and
 * a deeper list (a `with:` value, a script line) never splits a step.
 */
const steps = (yaml) => yaml.split(/\n {4}- (?=[a-z_-]+:)/).slice(1);

/**
 * `key: value` on a line of its own, trailing blanks and a comment
 * allowed; also as the first or last line of a step's text.
 */
const keyLine = (key, value) => new RegExp(`(?:^|\\n)\\s*${key}: ${value}[ \\t]*(?:#.*)?(?:\\n|$)`);

/** Every file a product reads to learn how to call Legattice. */
// the one call that reads and checks Legattice's own version in a workflow
const VERSION_CALL = 'VERSION=$(node .github/scripts/release-version.mjs) || { echo "$VERSION"; exit 1; }';

const CALLER_DOCS = [
    ['README.md'],
    ['docs', 'agents.md'], ['docs', 'ledger.md'], ['docs', 'notices.md'],
    ['docs', 'requirements.md'], ['docs', 'scan.md'], ['docs', 'topics.md'],
    ['action.yml'],
];


describe('scan.yml', () => {
    const checkouts = steps(read('.github', 'workflows', 'scan.yml'))
        .filter((step) => keyLine('path', 'legattice').test(step));

    it('checks Legattice out in every job', () => {
        assert.equal(checkouts.length, 3);
    });

    it('checks out the repository and commit of the called workflow, never a branch', () => {
        for (const step of checkouts) {
            assert.match(step, keyLine('repository', '\\$\\{\\{ job\\.workflow_repository \\}\\}'), step);
            assert.match(step, keyLine('ref', '\\$\\{\\{ job\\.workflow_sha \\}\\}'), step);
        }
    });
});


describe('how products are told to call Legattice', () => {
    it('names a version tag, never @main', () => {
        for (const parts of CALLER_DOCS) {
            const text = read(...parts);
            assert.doesNotMatch(text, /legattice(?:\/\.github\/[^\s`]+)?@main\b/, parts.join('/'));
            // Shorthand such as `uses: …/scan.yml@main` too.
            assert.doesNotMatch(text, /scan\.yml@main\b/, parts.join('/'));
        }
    });

    it('names @v1 for the workflow and the notices action at the root', () => {
        const text = CALLER_DOCS.map((parts) => read(...parts)).join('\n');
        assert.match(text, /blessia-blessini\/legattice\/\.github\/workflows\/scan\.yml@v1\b/);
        assert.match(text, /blessia-blessini\/legattice@v1\b/);
        assert.doesNotMatch(text, /\.github\/actions\/notices/, 'the notices action moved to the root');
    });
});


// GitHub Marketplace lists only the action at the repository root
// (docs/requirements.md#versions).
describe('action.yml at the repository root', () => {
    const yaml = read('action.yml');

    it('has what a Marketplace listing needs: name, description, branding', () => {
        assert.match(yaml, /^name: \S.*$/m);
        const description = yaml.match(/^description: (.+)$/m)?.[1] ?? '';
        assert.ok(description.length > 0 && description.length <= 125, description);
        assert.match(yaml, /^branding:\n {2}icon: [a-z-]+\n {2}color: [a-z]+$/m);
    });

    it('runs the CLI of its own copy, which exists at that path', () => {
        assert.match(yaml, /\$\{\{ github\.action_path \}\}\/src\/scan\/cli\.mjs/);
        assert.ok(fs.existsSync(path.join(ROOT, 'src', 'scan', 'cli.mjs')));
    });

    it('is the only action metadata file at the root', () => {
        assert.ok(!fs.existsSync(path.join(ROOT, 'action.yaml')));
    });
});

describe('Legattice\'s own notices (BL-14)', () => {
    it('name the ORT version the scan runs, so the two cannot drift apart', () => {
        const ortVersion = read('.github', 'workflows', 'scan.yml').match(/\n {2}ORT_VERSION: '([^']+)'/)[1];
        const extra = JSON.parse(read('foss', 'extra-components.json'));
        assert.equal(extra.components.find((c) => /\(ORT\)/.test(c.name)).version, ortVersion);
    });

    it('are checked in CI', () => {
        assert.ok(steps(read('.github', 'workflows', 'test.yml')).some((s) => s.includes('notices --product . --check')));
    });
});


describe('release.yml (LGT-REQ-26)', () => {
    const yaml = read('.github', 'workflows', 'release.yml');
    const job = (name) => yaml.split(/\n {2}(?=[a-z_-]+:\n)/).find((j) => j.startsWith(`${name}:`));

    it('runs on a push to main', () => {
        assert.match(yaml, /\non:\n {2}push:\n {4}branches: \[main\]\n/);
    });

    it('asks for the approval in environment "release" before anything is tagged', () => {
        assert.match(job('approve'), keyLine('environment', 'release'));
        assert.match(job('tag'), keyLine('needs', '\\[plan, approve\\]'));
        assert.doesNotMatch(job('plan'), /git tag|git push/);
    });

    it('releases only a version that has no tag yet, after the tests', () => {
        const plan = job('plan');
        assert.match(plan, /EXISTING=\$\(timeout 60 git ls-remote --tags origin "refs\/tags\/v\$VERSION"\)/);
        assert.doesNotMatch(yaml, /ls-remote --exit-code/);
        assert.match(plan, /if \[ "\$GITHUB_REF" != "refs\/heads\/main" \]; then\n\s+RELEASE=false/);
        assert.match(steps(plan).find((s) => s.startsWith('name: 130.')), /if: steps\.plan\.outputs\.release == 'true'/);
        assert.match(plan, /node --test/);
        assert.match(plan, /notices --product \. --check/);
        assert.match(job('approve'), /if: needs\.plan\.outputs\.release == 'true'/);
    });

    it('takes the version from release-version.mjs, the one version check of every workflow', () => {
        for (const file of ['release.yml', 'self-scan.yml']) {
            const yaml = read('.github', 'workflows', file);
            assert.ok(yaml.includes(VERSION_CALL), `${file} does not call release-version.mjs`);
            assert.doesNotMatch(yaml, /require\('\.\/package\.json'\)\.version|release-version\.mjs 2>/, `${file} reads the version its own way`);
        }
    });

    it('tags v<version>, moves the major tag, and starts the self-scan of the tag', () => {
        const tag = job('tag');
        assert.match(tag, /git tag -a "\$TAG"/);
        assert.match(tag, /git tag -f -a "\$MAJOR"/);
        assert.match(tag, /MAJOR="v\$\{VERSION%%\.\*\}"/);
        assert.match(tag, /gh workflow run self-scan\.yml --ref "\$TAG"/);
    });

    it('tags as the repository owner, never as a bot', () => {
        assert.match(job('tag'), /git config user\.name "Blessia Blessini"/);
        assert.doesNotMatch(yaml, /github-actions\[bot\]/);
    });

    it('ends its summary with the cheat sheet to withdraw the release, tag included', () => {
        const tag = job('tag');
        assert.match(tag, /What to do now — cheat sheet/);
        assert.match(tag, /gh release delete \$TAG --yes/);
        assert.match(tag, /git push origin --delete refs\/tags\/\$TAG/);
        assert.match(tag, /git push origin --delete refs\/tags\/\$MAJOR/);
    });

    it('on a re-run, keeps a tag already on this commit and moves the major tag again', () => {
        const tag = job('tag');
        assert.match(tag, /\$TAG exists on another commit/);
        assert.match(tag, /if \[ -z "\$TAG_SHA" \]; then\n\s+git tag -a "\$TAG"/);
        assert.match(tag, /if \[ "\$PREV_TAG" = "\$TAG" \]; then\n.*\n\s+PREV_TAG=\$\(git tag -l "\$MAJOR\.\*" \| newest_release "\$TAG"\)/);
    });

    it('passes values into run: through env, never as ${{ }} inside the script', () => {
        const scripts = runScripts(yaml);
        assert.ok(scripts.length >= 4, 'scripts of release.yml not found');
        for (const script of scripts) assert.doesNotMatch(script, /\$\{\{/);
    });

    it('has a time limit on every job', () => {
        for (const name of ['plan', 'approve', 'tag']) assert.match(job(name), /timeout-minutes: \d+/);
    });
});

describe('self-scan.yml publishes the release (LGT-REQ-26)', () => {
    it('creates a published release, not a draft', () => {
        const yaml = read('.github', 'workflows', 'self-scan.yml');
        assert.match(yaml, /gh release create "\$TAG"/);
        assert.doesNotMatch(yaml, /--draft/);
    });
});

//**************************************************************
// runScripts
//**************************************************************
/**
 * The shell scripts of a workflow or action file: the value of every key
 * `run` (plain, "run" or 'run'). Supported YAML, which is all the files here
 * use: a one-line value (`run: cmd`), a plain value on the next lines
 * (`run:` then a deeper indented `cmd`), and a block scalar (`|` or `>`, with
 * chomping `-`/`+`, an indentation digit, a comment). A block ends at the first
 * line not indented deeper than its key. Lines inside the block scalar of any
 * other key (a multi-line `description:`, an input `script: |`) are skipped,
 * and so is a line starting with `run:` inside a script: neither is a key.
 * A folded block (`>`) has its lines joined with one space, as YAML folds them.
 * Not supported: flow style (`{ run: cmd }`) - the test refuses it.
 */
function runScripts(yaml) {
    const scripts = [];
    const lines = yaml.split('\n');
    const BLOCK = /^[|>][-+0-9]*\s*(?:#.*)?$/;
    for (let i = 0; i < lines.length; i++) {
        const m = /^(\s*(?:- )?)(?:"([^"]+)"|'([^']+)'|([A-Za-z0-9_-]+)):(?:\s+(.*))?$/.exec(lines[i]);
        if (!m) continue;
        const [, lead, dq, sq, plain, rest = ''] = m;
        const key = dq ?? sq ?? plain;
        const value = rest.trim();
        const isBlock = BLOCK.test(value);
        if (!isBlock && value !== '') {
            if (key === 'run') scripts.push(value);
            continue;
        }
        // a key without a value on its line opens a map (env:, with:) unless it
        // is run: its keys are read on the next turns of the loop
        if (!isBlock && key !== 'run') continue;
        const keyColumn = lead.length;
        const body = [];
        let indent = null;
        let j = i + 1;
        for (; j < lines.length; j++) {
            const line = lines[j];
            if (line.trim() === '') { body.push(''); continue; }
            const col = /^\s*/.exec(line)[0].length;
            if (col <= keyColumn) break;
            if (indent === null) indent = col;
            body.push(line.slice(Math.min(indent, col)));
        }
        i = j - 1;
        if (key !== 'run') continue;
        while (body.length && body[body.length - 1] === '') body.pop();
        scripts.push(isBlock && value.startsWith('|') ? body.join('\n') : body.join(' '));
    }
    return scripts;
}
// runScripts END **********************************************


const hasBash = spawnSync('bash', ['-c', 'true']).status === 0;
const ACTION_FILES = [
    ...fs.readdirSync(path.join(ROOT, '.github', 'workflows')).map((f) => path.join('.github', 'workflows', f)),
    'action.yml',
    ...fs.readdirSync(path.join(ROOT, '.github', 'actions')).map((d) => path.join('.github', 'actions', d, 'action.yml'))
        .filter((f) => fs.existsSync(path.join(ROOT, f))),
];

describe('workflow shell scripts', () => {
    it('cuts scripts by the column of the key run, not of the step', () => {
        const yaml = '    - run: |\n        echo a\n      env:\n        X: 1\n    - name: b\n      run: echo b\n';
        assert.deepEqual(runScripts(yaml), ['echo a', 'echo b']);
    });

    it('skips run: inside other block scalars and inside a script', () => {
        const yaml = [
            'description: |',
            '  run: not a key',
            'runs:',
            '  steps:',
            '    - name: a',
            '      with:',
            '        script: |',
            '          run: not a key either',
            '      run: |-',
            '        cat <<X',
            '        run: text in the script',
            '        X',
            '    - runner: x',
            '      run: >',
            '        echo  "a  b"',
            '        c',
            '    - "run":',
            '        echo next line',
            "    - 'run': echo quoted",
        ].join('\n');
        assert.deepEqual(runScripts(yaml), ['cat <<X\nrun: text in the script\nX', 'echo  "a  b" c', 'echo next line', 'echo quoted']);
    });

    for (const file of ACTION_FILES) {
        // on CI a missing bash fails the test; only a developer machine may skip it
        it(`every script of ${file} parses as bash`, { skip: !hasBash && !process.env.CI && 'bash not found' }, () => {
            const yaml = read(file);
            const scripts = runScripts(yaml);
            if (/^\s*steps:/m.test(yaml)) assert.ok(scripts.length > 0, `${file}: steps, but no script cut out`);
            assert.doesNotMatch(yaml, /\{[^}\n]*(?:\brun|"run"|'run')\s*:/, `${file}: run: in flow style ({ run: ... }) is not read by runScripts`);
            scripts.forEach((script, n) => {
                const r = spawnSync('bash', ['-n'], { input: script, encoding: 'utf8' });
                assert.equal(r.status, 0, `${file}, script ${n + 1}: ${r.stderr}`);
            });
        });
    }
});
