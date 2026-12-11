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

// Numbered sections: in the files below every heading from ## to ######
// carries its number in order (## 1., ### 1.1, ... ###### 1.1.1.1.1),
// and every link into them names an anchor that exists.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/\r\n/g, '\n');

/** The documents whose sections are numbered (repository-relative). */
const NUMBERED = ['README.md', 'docs/notices.md', 'docs/outputs.md', 'docs/scan.md'];


//**************************************************************
// proseLines
//**************************************************************
/**
 * The lines of a markdown text outside code fences and HTML comments,
 * as CommonMark reads them where it matters here: a fence opens with
 * 0-3 spaces and 3+ backticks or tildes (a backtick fence's info string
 * holds no backtick) and closes only with the same character, at least
 * as long, and nothing after it. Comment text is removed from a line;
 * a fence line is yielded as `null`, so a caller sees the break.
 */
function* proseLines(markdown) {
    let fence = null;         // { char, length } while inside a code fence
    let comment = false;      // inside an HTML comment that spans lines
    for (const raw of markdown.split('\n')) {
        if (fence) {
            const close = raw.match(/^ {0,3}(`{3,}|~{3,})[ \t]*$/);
            if (close && close[1][0] === fence.char && close[1].length >= fence.length) fence = null;
            continue;
        }
        let line = raw;
        if (comment) {
            const end = line.indexOf('-->');
            if (end < 0) continue;
            comment = false;
            line = line.slice(end + 3);
        }
        line = line.replace(/<!--[\s\S]*?-->/g, '');
        const open = line.indexOf('<!--');
        if (open >= 0) { comment = true; line = line.slice(0, open); }

        const opener = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
        if (opener && !(opener[1][0] === '`' && opener[2].includes('`'))) {
            fence = { char: opener[1][0], length: opener[1].length };
            yield null;
            continue;
        }
        yield line;
    }
}
// proseLines END **********************************************


//**************************************************************
// headings
//**************************************************************
/**
 * The headings of a markdown text, outside code fences and HTML
 * comments (proseLines): [{ level, text, setext }], level 1 for `#` up
 * to 6 for `######`. An ATX heading has 0-3 spaces before its `#`s, a
 * space or tab after them, and loses a closing `#` run only when a blank
 * precedes it. A setext heading (a line of `=` or `-` under a paragraph
 * line) is returned with `setext: true`.
 */
function headings(markdown) {
    const found = [];
    let paragraph = null;     // the previous line, when it could start a setext heading
    for (const line of proseLines(markdown)) {
        if (line === null) { paragraph = null; continue; }
        const atx = line.match(/^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/);
        if (atx) {
            found.push({ level: atx[1].length, text: atx[2] ?? '', setext: false });
            paragraph = null;
            continue;
        }
        const underline = line.match(/^ {0,3}(=+|-+)[ \t]*$/);
        if (underline && paragraph !== null) {
            found.push({ level: underline[1][0] === '=' ? 1 : 2, text: paragraph.trim(), setext: true });
            paragraph = null;
            continue;
        }
        paragraph = line.trim() === '' ? null : line;
    }
    return found;
}
// headings END ************************************************



//**************************************************************
// numberingErrors
//**************************************************************
/**
 * What is wrong with the numbering of `list` (from headings()): each
 * heading of level 2..6 must carry the next number at its depth,
 * "1." at level 2, "1.1" at level 3, and so on; a level may not be
 * skipped, and a setext heading (no `#`) is not allowed. Returns a
 * message per wrong heading, empty when all are right.
 */
function numberingErrors(list) {
    const errors = [];
    const counters = [];
    for (const { level, text, setext } of list) {
        if (setext) {
            errors.push(`"${text}": write it as a # heading, not underlined`);
            continue;
        }
        if (level === 1) continue;
        const depth = level - 1;
        if (depth > counters.length + 1) {
            errors.push(`"${text}": level ${level} without a parent at level ${level - 1}`);
            continue;
        }
        counters.length = depth;
        counters[depth - 1] = (counters[depth - 1] ?? 0) + 1;
        const expected = depth === 1 ? `${counters[0]}.` : counters.join('.');
        if (!text.startsWith(`${expected} `)) errors.push(`"${text}": expected the number ${expected}`);
    }
    return errors;
}
// numberingErrors END *****************************************


//**************************************************************
// anchors
//**************************************************************
/**
 * GitHub's anchors for the headings of a markdown text: inline links
 * and images reduced to their text, HTML tags dropped, then lower case,
 * every character but letters, digits, blanks, `_` and `-` removed,
 * blanks to `-`; a repeated anchor gets `-1`, `-2`, ...
 */
function anchors(markdown) {
    const seen = new Map();
    const result = new Set();
    for (const { text } of headings(markdown)) {
        const base = text
            .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
            .replace(/<[^>]+>/g, '')
            .toLowerCase()
            .replace(/[^\p{L}\p{N}\s_-]/gu, '')
            .replace(/\s/g, '-');
        const count = seen.get(base) ?? 0;
        seen.set(base, count + 1);
        result.add(count === 0 ? base : `${base}-${count}`);
    }
    return result;
}
// anchors END *************************************************


//**************************************************************
// markdownFiles
//**************************************************************
/** Every .md file of the repository, repository-relative with `/`; .git and node_modules skipped. */
function markdownFiles(dir = '') {
    const files = [];
    for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
        if (entry.name === '.git' || entry.name === 'node_modules') continue;
        const rel = dir === '' ? entry.name : `${dir}/${entry.name}`;
        if (entry.isDirectory()) files.push(...markdownFiles(rel));
        else if (entry.name.endsWith('.md')) files.push(rel);
    }
    return files;
}
// markdownFiles END *******************************************


/** The repository's address on GitHub, for links written as full URLs. */
const REPOSITORY_URL = 'https://github.com/blessia-blessini/legattice/';

/**
 * Links with an anchor in a markdown text, outside code fences and HTML
 * comments (proseLines): [{ target, hash }]; target '' is the same file.
 */
function anchorLinks(markdown) {
    const prose = [...proseLines(markdown)].map((line) => line ?? '').join('\n');
    const links = [];
    for (const [, target, hash] of prose.matchAll(/\]\(<?([^)#\s>]*)#([^)\s>]+)>?(?:\s+"[^"]*")?\)/g)) links.push({ target, hash });
    for (const [, target, hash] of prose.matchAll(/^ {0,3}\[[^\]]+\]:[ \t]*<?([^\s#>]*)#([^\s>]+)>?/gm)) links.push({ target, hash });
    return links;
}

/** A link's anchor as GitHub compares it: percent-decoded, or as written when not valid percent-encoding. */
function decodedHash(hash) {
    try { return decodeURIComponent(hash); } catch { return hash; }
}


describe('numberingErrors', () => {
    const h = (level, text, setext = false) => ({ level, text, setext });

    it('accepts numbers in order, deeper levels restarting under each parent', () => {
        assert.deepEqual(numberingErrors([h(1, 'T'), h(2, '1. A'), h(3, '1.1 B'), h(4, '1.1.1 C'),
            h(5, '1.1.1.1 D'), h(6, '1.1.1.1.1 E'), h(3, '1.2 F'), h(2, '2. G'), h(3, '2.1 H')]), []);
    });

    it('reports a missing, wrong or repeated number, a skipped level, and an underlined heading', () => {
        assert.equal(numberingErrors([h(2, 'A')]).length, 1);
        assert.equal(numberingErrors([h(2, '1. A'), h(2, '3. B')]).length, 1);
        assert.equal(numberingErrors([h(2, '1. A'), h(3, '1.1 B'), h(3, '1.1 C')]).length, 1);
        assert.equal(numberingErrors([h(2, '1. A'), h(4, '1.1.1 B')]).length, 1);
        assert.equal(numberingErrors([h(2, '1. A', true)]).length, 1);
    });
});


describe('headings', () => {
    const texts = (md) => headings(md).map((x) => `${x.level}:${x.text}${x.setext ? ':setext' : ''}`);

    it('skips code fences and HTML comments, also a comment opener inside a fence', () => {
        assert.deepEqual(texts('# T\n<!--\n## not one\n-->\n```sh\n# a shell comment\n<!-- not closed\n```\n## 1. A\n'),
            ['1:T', '2:1. A']);
    });

    it('closes a fence only with the same character, at least as long, and nothing after it', () => {
        assert.deepEqual(texts('````\n```\n## in\n````\n## 1. A\n'), ['2:1. A']);
        assert.deepEqual(texts('~~~\n```\n## in\n~~~\n## 1. A\n'), ['2:1. A']);
        assert.deepEqual(texts('```\n``` x\n## in\n```\n## 1. A\n'), ['2:1. A']);
    });

    it('does not take inline code at the start of a line for a fence', () => {
        assert.deepEqual(texts('```x``` is code\n## 1. A\n'), ['2:1. A']);
    });

    it('reads ATX headings as CommonMark does', () => {
        assert.deepEqual(texts('   ## 1. A\n##\t2. B\n## 3. C# ##\n    ## indented code\n#no\n'),
            ['2:1. A', '2:2. B', '2:3. C#']);
    });

    it('reports setext headings', () => {
        assert.deepEqual(texts('Title\n=====\n\nSection\n---\n\n---\n'), ['1:Title:setext', '2:Section:setext']);
    });
});


describe('anchors', () => {
    it('follows GitHub: punctuation dropped, links reduced to their text, repeats numbered', () => {
        assert.deepEqual([...anchors('## 3.1 COMMERCIAL LICENCE — TERMS\n## 1. [Use](x.md) it\n## A\n## A\n')],
            ['31-commercial-licence--terms', '1-use-it', 'a', 'a-1']);
    });
});


describe('numbered documents', () => {
    for (const file of NUMBERED) {
        it(`${file}: every section heading carries its number, in order`, () => {
            const list = headings(read(file));
            assert.ok(list.some((x) => x.level >= 2), 'no sections');
            assert.deepEqual(numberingErrors(list), []);
        });

        it(`${file}: says in a comment how the numbering is kept`, () => {
            assert.match(read(file), /<!-- Section numbers \(keep them\):[\s\S]*?test\/docs\/headings\.test\.mjs[\s\S]*?-->/);
        });
    }
});


describe('links with an anchor, in every markdown file of the repository', () => {
    it('finds inline, reference-style and full-URL links', () => {
        const md = '[a](x.md#one) [b](#two) [c](<y.md#three> "t")\n[d]: z.md#four\n'
            + `[e](${REPOSITORY_URL}blob/main/README.md#five)\n`;
        assert.deepEqual(anchorLinks(md).map((l) => l.hash).sort(), ['five', 'four', 'one', 'three', 'two']);
    });

    it('skips links in code fences and HTML comments, and survives a stray %', () => {
        assert.deepEqual(anchorLinks('```md\n[a](x.md#no)\n```\n<!-- [b](y.md#no) -->\n[c](z.md#yes)\n').map((l) => l.hash), ['yes']);
        assert.equal(decodedHash('100%'), '100%');
        assert.equal(decodedHash('a%20b'), 'a b');
    });

    it('name an anchor that exists in the file they point to', () => {
        const files = markdownFiles();
        const anchorsOf = new Map(files.map((file) => [file, anchors(read(file))]));
        const broken = [];
        for (const from of files) {
            for (const { target, hash } of anchorLinks(read(from))) {
                let file;
                if (target === '') file = from;
                else if (target.startsWith(REPOSITORY_URL)) file = target.slice(REPOSITORY_URL.length).replace(/^(?:blob|tree)\/[^/]+\//, '');
                else if (/^[a-z]+:/i.test(target)) continue;   // another site
                else file = path.posix.normalize(path.posix.join(path.posix.dirname(from), target));
                if (anchorsOf.has(file)) {
                    if (!anchorsOf.get(file).has(decodedHash(hash))) broken.push(`${from} -> ${file}#${hash}`);
                } else if (file.endsWith('.md')) {
                    broken.push(`${from} -> ${file}: no such file`);
                }
            }
        }
        assert.deepEqual(broken, []);
    });
});
