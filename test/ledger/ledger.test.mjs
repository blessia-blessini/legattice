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

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
    applyLedger, blockingTopics, checkEntry, checkLedger, draftEntry, draftFileName, evidenceOf, fillDraft, isDate,
    LedgerError, OUTCOMES, PRIVATE_DECISION_FIELDS, publicDecision, publicView,
} from '../../src/ledger/ledger.mjs';
import { itemTopics, MAX_EVIDENCE } from '../../src/topics/topics.mjs';

/** The topics of one package, as the scan makes them. */
const topicsOf = (id, declared, findings = []) => itemTopics({
    kind: 'package', id, repository: null, declared,
    findings: findings.map(([licence, path]) => ({ licence, path, startLine: 1, endLine: 2, place: 'source' })),
}).topics;

const KHROMA = topicsOf('NPM::khroma:2.1.0', null, [['MIT', 'license']])[0];
const CSSPARSER = topicsOf('Crate::cssparser:0.37.0', 'MPL-2.0')[0];
const DBUS = topicsOf('Crate::libdbus-sys:0.2.7', 'Apache-2.0 OR MIT', [['GPL-2.0-only', 'vendor/dbus/a.c']])[0];

/** A ledger entry deciding `topic`, as a person would write it from the draft. */
function decided(topic, decision = {}) {
    return {
        ...draftEntry(topic),
        decision: {
            outcome: 'comply', licence: '', rationale: 'Reason in words.', decidedBy: 'A. Reviewer',
            date: '2026-10-27', expires: null, ...decision,
        },
    };
}

const ledgerOf = (...entries) => checkLedger(entries.map((entry) => ({ fileName: `${entry.id}.json`, entry })));

describe('isDate', () => {
    it('takes real days in YYYY-MM-DD only', () => {
        assert.equal(isDate('2026-10-27'), true);
        assert.equal(isDate('2028-02-29'), true);
        for (const bad of ['2026-02-30', '2026-13-01', '27.10.2026', '2026-10-27T00:00', '', null]) {
            assert.equal(isDate(bad), false, String(bad));
        }
    });
});

describe('checkEntry', () => {
    it('accepts a decision filled in from a draft, for each outcome', () => {
        assert.deepEqual(checkEntry(decided(KHROMA, { outcome: 'accept-as', licence: 'MIT' }), `${KHROMA.id}.json`), []);
        for (const outcome of Object.keys(OUTCOMES).filter((o) => o !== 'accept-as')) {
            assert.deepEqual(checkEntry(decided(CSSPARSER, { outcome }), `${CSSPARSER.id}.json`), [], outcome);
        }
    });

    it('takes an unsigned draft, filled in or not, checking only its shape', () => {
        const draft = draftEntry(KHROMA);
        assert.deepEqual(checkEntry(draft, `${KHROMA.id}.json`), []);
        draft.decision = { ...draft.decision, outcome: 'accept-as', rationale: 'half way' };
        assert.deepEqual(checkEntry(draft, `${KHROMA.id}.json`), []);
        assert.deepEqual(checkEntry({ ...draft, decision: { ...draft.decision, decison: 1 } }, `${KHROMA.id}.json`),
            ['decision: unknown field "decison"']);
    });

    it('checks a half-signed decision in full: person without day, or day without person', () => {
        const blank = draftEntry(KHROMA);
        const byOnly = checkEntry({ ...blank, decision: { ...blank.decision, decidedBy: 'A. Reviewer' } }, `${KHROMA.id}.json`);
        assert.ok(byOnly.some((p) => /"outcome" must be one of/.test(p)), byOnly.join('\n'));
        assert.ok(byOnly.some((p) => /"rationale" is missing/.test(p)));
        assert.ok(byOnly.some((p) => /"date" must be a day/.test(p)));
        assert.deepEqual(checkEntry(decided(KHROMA, { decidedBy: '' }), `${KHROMA.id}.json`),
            ['decision: "decidedBy" is missing (the person who decided)']);
    });

    it('ties the file name and the id to the key, so a copied decision closes nothing else', () => {
        const entry = decided(KHROMA);
        for (const name of [`${CSSPARSER.id}.json`, `2-medium.open.${CSSPARSER.id}.json`, `x${KHROMA.id}.json`, `.${KHROMA.id}.json`]) {
            assert.ok(checkEntry(entry, name).some((p) => /file name must end in/.test(p)), name);
        }
        const moved = { ...entry, key: CSSPARSER.key };
        assert.ok(checkEntry(moved, `${KHROMA.id}.json`).some((p) => /"id" must be LT-/.test(p)));
    });

    it('needs a well-formed licence for accept-as, and none for the other outcomes', () => {
        for (const licence of ['', 'MIT licence', 'MIT OR']) {
            assert.ok(checkEntry(decided(KHROMA, { outcome: 'accept-as', licence }), `${KHROMA.id}.json`)
                .some((p) => /needs "licence"/.test(p)), licence);
        }
        assert.ok(checkEntry(decided(CSSPARSER, { outcome: 'comply', licence: 'MPL-2.0' }), `${CSSPARSER.id}.json`)
            .some((p) => /belongs to "accept-as" only/.test(p)));
    });

    it('names unknown fields (typos) and checks the expiry day', () => {
        const typo = { ...decided(KHROMA), decison: {} };
        assert.ok(checkEntry(typo, `${KHROMA.id}.json`).includes('unknown field "decison"'));
        const early = decided(KHROMA, { expires: '2026-10-01' });
        assert.ok(checkEntry(early, `${KHROMA.id}.json`).some((p) => /"expires" must come after "date"/.test(p)));
        assert.deepEqual(checkEntry(['not', 'an', 'object'], 'x.json'), ['not a JSON object']);
    });
});

describe('checkLedger', () => {
    it('takes a draft name with its label as it is', () => {
        const entry = decided(KHROMA);
        const name = draftFileName({ ...KHROMA, status: 'open' });
        assert.equal(name, `2-medium.open.${KHROMA.id}.json`);
        assert.deepEqual([...checkLedger([{ fileName: name, entry }]).decisions.keys()], [KHROMA.key]);
    });

    it('takes one decision and one draft per topic, and refuses two of either, naming both', () => {
        const open = `2-medium.open.${KHROMA.id}.json`;
        const reopened = `2-medium.reopened.${KHROMA.id}.json`;
        const both = checkLedger([{ fileName: open, entry: decided(KHROMA) }, { fileName: reopened, entry: draftEntry(KHROMA) }]);
        assert.deepEqual([both.decisions.size, both.drafts.size], [1, 1]);
        assert.throws(() => checkLedger([
            { fileName: open, entry: decided(KHROMA) },
            { fileName: reopened, entry: decided(KHROMA, { date: '2026-11-02' }) },
        ]), /2-medium\.reopened\.LT-[0-9a-f]{10}\.json: 2-medium\.open\.LT-[0-9a-f]{10}\.json is a signed decision for the same topic too/);
        assert.throws(() => checkLedger([
            { fileName: open, entry: draftEntry(KHROMA) },
            { fileName: reopened, entry: draftEntry(KHROMA) },
        ]), /is an unsigned draft for the same topic too/);
    });

    it('lists every problem of every file in one error', () => {
        const files = [
            { fileName: 'LT-0000000000.json', error: 'Unexpected token' },
            { fileName: `${KHROMA.id}.json`, entry: decided(KHROMA, { outcome: '', rationale: '', date: '' }) },
            { fileName: `${CSSPARSER.id}.json`, entry: decided(CSSPARSER) },
        ];
        assert.throws(() => checkLedger(files), (e) => e instanceof LedgerError
            && /LT-0000000000\.json: not readable JSON/.test(e.message)
            && e.problems.filter((p) => p.startsWith(`${KHROMA.id}.json:`)).length === 3
            && !e.message.includes(`${CSSPARSER.id}.json`));
    });
});

describe('applyLedger', () => {
    const TODAY = '2026-10-27';

    it('leaves a topic without a decision open, and closes one with the same evidence', () => {
        const { topics, statusCounts } = applyLedger([KHROMA, CSSPARSER], ledgerOf(decided(CSSPARSER)), TODAY);
        assert.deepEqual(topics.map((t) => [t.name, t.status]), [['khroma', 'open'], ['cssparser', 'closed']]);
        assert.equal(topics[1].decision.decidedBy, 'A. Reviewer');
        assert.deepEqual(statusCounts, { reopened: 0, 'pending-removal': 0, open: 1, closed: 1, drafting: 0 });
    });

    it('reopens a topic when its package is updated, saying what changed', () => {
        const newer = topicsOf('Crate::libdbus-sys:0.2.8', 'Apache-2.0 OR MIT', [['GPL-2.0-only', 'vendor/dbus/a.c'], ['GPL-2.0-only', 'vendor/dbus/b.c']])[0];
        assert.equal(newer.key, DBUS.key);
        const [t] = applyLedger([newer], ledgerOf(decided(DBUS, { outcome: 'not-shipped' })), TODAY).topics;
        assert.equal(t.status, 'reopened');
        assert.match(t.reasons[0], /Crate::libdbus-sys:0\.2\.7 -> Crate::libdbus-sys:0\.2\.8/);
        assert.match(t.reasons[0], /1 new finding\(s\)/);
    });

    it('notices a change beyond the evidence lines a ledger file keeps', () => {
        const many = (extra) => topicsOf('Crate::x:1', 'MIT', [
            ...Array.from({ length: MAX_EVIDENCE + 1 }, (_, i) => ['GPL-2.0-only', `src/f${String(i).padStart(2, '0')}.c`]),
            ['GPL-2.0-only', extra],
        ])[0];
        const before = many('src/zz-old.c');
        const after = many('src/zz-new.c');
        assert.deepEqual(evidenceOf(before).lines, evidenceOf(after).lines);
        const [t] = applyLedger([after], ledgerOf(decided(before)), TODAY).topics;
        assert.equal(t.status, 'reopened');
        assert.match(t.reasons[0], /beyond the first 20/);
    });

    it('reopens a decision on the day it expires', () => {
        const entry = decided(CSSPARSER, { date: '2026-01-15', expires: TODAY });
        const [t] = applyLedger([CSSPARSER], ledgerOf(entry), TODAY).topics;
        assert.deepEqual([t.status, t.reasons], ['reopened', [`decision expired on ${TODAY}`]]);
        assert.equal(applyLedger([CSSPARSER], ledgerOf(entry), '2026-10-26').topics[0].status, 'closed');
    });

    it('keeps a "remove" decision pending while the component is still found, and reports it gone after', () => {
        const entries = ledgerOf(decided(DBUS, { outcome: 'remove' }));
        assert.equal(applyLedger([DBUS], entries, TODAY).topics[0].status, 'pending-removal');
        const { topics, gone } = applyLedger([], entries, TODAY);
        assert.deepEqual(topics, []);
        assert.deepEqual(gone.map((g) => [g.id, g.decision.outcome]), [[DBUS.id, 'remove']]);
    });

    it('marks a topic with an unsigned draft, closing nothing; an old decision still counts beside it', () => {
        const fileOf = (entry, label) => ({ fileName: `${label}.${entry.id}.json`, entry });
        const draftNow = draftEntry({ ...KHROMA, decision: null });
        const newer = topicsOf('Crate::libdbus-sys:0.2.8', 'Apache-2.0 OR MIT', [['GPL-2.0-only', 'vendor/dbus/a.c']])[0];
        const ledger = checkLedger([
            fileOf(draftNow, '2-medium.open'),
            fileOf(decided(DBUS, { outcome: 'not-shipped' }), '1-high.open'),
            fileOf(draftEntry({ ...DBUS, decision: null }), '1-high.reopened'), // made on 0.2.7, before the update
        ]);
        const { topics, statusCounts } = applyLedger([KHROMA, newer], ledger, TODAY);
        assert.deepEqual(topics.map((t) => [t.name, t.status, t.drafting]),
            [['khroma', 'open', 'current'], ['libdbus-sys', 'reopened', 'outdated']]);
        assert.equal(statusCounts.drafting, 2);
        assert.equal(blockingTopics(topics, 'medium').length, 2);
    });

    it('reports a draft whose topic is gone, as unsigned', () => {
        const ledger = checkLedger([{ fileName: `${KHROMA.id}.json`, entry: draftEntry(KHROMA) }]);
        assert.deepEqual(applyLedger([], ledger, TODAY).gone.map((g) => [g.id, g.signed]), [[KHROMA.id, false]]);
    });
});

describe('draftFileName', () => {
    it('numbers the severity so names sort high, medium, low, then names the status', () => {
        const names = [
            { ...KHROMA, severity: 'low', status: 'open' },
            { ...DBUS, status: 'reopened' },
            { ...CSSPARSER, status: 'pending-removal' },
        ].map(draftFileName);
        assert.deepEqual(names, [`3-low.open.${KHROMA.id}.json`, `1-high.reopened.${DBUS.id}.json`, `2-medium.pending-removal.${CSSPARSER.id}.json`]);
        assert.deepEqual([...names].sort().map((n) => n.split('.')[0]), ['1-high', '2-medium', '3-low']);
    });
});

describe('draftEntry', () => {
    it('drafts a new topic blank, and a reopened one from its decision, unsigned', () => {
        const fresh = draftEntry({ ...KHROMA, decision: null });
        assert.deepEqual(fresh.decision, { outcome: '', licence: '', rationale: '', decidedBy: '', date: '', expires: null });
        assert.equal(fresh.evidence.hash, KHROMA.evidenceHash);
        const again = draftEntry({ ...KHROMA, decision: decided(KHROMA, { outcome: 'accept-as', licence: 'MIT' }).decision });
        assert.deepEqual([again.decision.outcome, again.decision.licence, again.decision.decidedBy, again.decision.date],
            ['accept-as', 'MIT', '', '']);
    });

    it('drafts a reopened topic from the public view without its rationale, still a sound draft', () => {
        const changed = { ...KHROMA, evidenceHash: 'newer-evidence' };
        const [reopened] = publicView(applyLedger([changed], ledgerOf(decided(KHROMA, { outcome: 'accept-as', licence: 'MIT' })),
            '2026-10-27')).topics;
        const draft = draftEntry(reopened);
        assert.deepEqual(draft.decision, { outcome: 'accept-as', licence: 'MIT', rationale: '', decidedBy: '', date: '', expires: null });
        assert.deepEqual(checkEntry(draft, `${draft.id}.json`), []);
    });
});

describe('publicDecision and publicView', () => {
    it('names rationale and decidedBy as the private fields', () => {
        assert.deepEqual([...PRIVATE_DECISION_FIELDS], ['rationale', 'decidedBy']);
    });

    it('leaves out the private fields and keeps the rest; null stays null', () => {
        const { decision } = decided(KHROMA, { outcome: 'accept-as', licence: 'MIT', expires: '2027-01-01' });
        assert.deepEqual(publicDecision(decision), { outcome: 'accept-as', licence: 'MIT', date: '2026-10-27', expires: '2027-01-01' });
        assert.equal(decision.rationale, 'Reason in words.'); // the ledger's own entry is not changed
        assert.equal(publicDecision(null), null);
    });

    it('covers the decisions of every topic and of every gone entry, signed or not', () => {
        const gone = topicsOf('NPM::left:1.0.0', 'MPL-2.0')[0];
        const draft = { ...draftEntry(CSSPARSER), decision: { ...draftEntry(CSSPARSER).decision, rationale: 'half written' } };
        const applied = applyLedger([KHROMA, DBUS], { ...ledgerOf(decided(DBUS), decided(gone)), drafts: new Map([[draft.key, draft]]) },
            '2026-10-27');
        const view = publicView(applied);
        const text = JSON.stringify(view);
        assert.doesNotMatch(text, /Reason in words|A\. Reviewer|half written|rationale|decidedBy/);
        assert.equal(view.topics.find((t) => t.key === DBUS.key).status, 'closed');
        assert.deepEqual(view.gone.map((g) => g.id).sort(), [CSSPARSER.id, gone.id].sort());
        assert.deepEqual(view.statusCounts, applied.statusCounts);
    });
});

describe('fillDraft', () => {
    it('gives a reopened draft its earlier decision in full, unsigned', () => {
        const ledger = ledgerOf(decided(KHROMA, { outcome: 'accept-as', licence: 'MIT' }));
        const draft = draftEntry({ ...KHROMA, decision: { outcome: 'accept-as', licence: 'MIT' } }); // as a public run writes it
        const filled = fillDraft(draft, ledger);
        assert.deepEqual(filled.decision,
            { outcome: 'accept-as', licence: 'MIT', rationale: 'Reason in words.', decidedBy: '', date: '', expires: null });
        assert.deepEqual([filled.id, filled.evidence], [draft.id, draft.evidence]);
        assert.deepEqual(checkEntry(filled, `${filled.id}.json`), []);
    });

    it('returns a draft without an earlier decision unchanged', () => {
        const draft = draftEntry(CSSPARSER);
        assert.equal(fillDraft(draft, ledgerOf(decided(KHROMA))), draft);
    });
});

describe('blockingTopics', () => {
    const topics = applyLedger([KHROMA, CSSPARSER, DBUS], ledgerOf(decided(DBUS)), '2026-10-27').topics;

    it('blocks on undecided topics at or above the level, never on closed ones', () => {
        assert.deepEqual(blockingTopics(topics, 'none'), []);
        assert.deepEqual(blockingTopics(topics, 'high'), []); // DBUS (high) is closed
        assert.deepEqual(blockingTopics(topics, 'medium').map((t) => t.name).sort(), ['cssparser', 'khroma']);
        assert.throws(() => blockingTopics(topics, 'urgent'), RangeError);
    });
});
