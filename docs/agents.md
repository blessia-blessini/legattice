# Using Legattice from a product — notes for AI agents

For an AI agent working in a product that uses Legattice (the client). Short on purpose: the why is
in [requirements.md](requirements.md), the details in the pages it links.

## On disk

The three clones sit side by side: [On a developer's machine](requirements.md#on-a-developers-machine).
The product calls Legattice by path from its own folder, for example:

```text
node ../legattice/src/scan/cli.mjs notices --product .           # writes the notices
node ../legattice/src/scan/cli.mjs notices --product . --check   # only compares
```

In CI the product checks Legattice out, or calls `blessia-blessini/legattice/.github/workflows/scan.yml@main`
and `blessia-blessini/legattice/.github/actions/notices@main`.

## Rules

1. **No FOSS logic in the product.** Licences, notices, SPDX and SBOM data, the licence policy and its
   gate, the vulnerability audit, notices inside a file the product produces: all of that is
   Legattice's (LGT-REQ-11). The product keeps configuration (`foss/`) and the calls, nothing else.
2. **A new case goes to Legattice, not into the product** (LGT-REQ-13). If the product needs something
   Legattice cannot do yet, stop and propose a generic change to Legattice, configured by the product.
   No copy in the product, no workaround "for now". Legattice's change reaches `main` first; the
   product then switches to it and removes what it no longer needs.
3. **Loose coupling** (LGT-REQ-02). Call Legattice by path or by workflow reference at the moment it
   is needed. Never install it, add it as a dependency, vendor or copy its files, or import its
   modules into the product's code.
4. **The Legattice clone is used read-only — until a new case needs Legattice to grow.** For normal
   use (configuring, generating, checking) nothing in the clone is changed. When a new FOSS case is
   found (rule 2), the clone is exactly where the new logic is written: on a branch of its own in
   the clone, with its tests and docs, committed, pushed and reviewed in Legattice, and merged to
   `main` before the product uses it. Never leave uncommitted changes in the clone: the product's
   commands would run code that no other machine and no CI has.
5. **Decisions are a person's** (LGT-REQ-03). They are written into the ledger repository only. An agent
   may prepare a draft (`drafts` command) for a person to complete; it does not decide.
6. **Generated files are never edited by hand**: `THIRD-PARTY-NOTICES.md`, `notices.json` and the other
   outputs are regenerated with the command, then committed.
7. **No private data in public places.** The ledger repository may be private: do not name it in a
   public product, and never copy a decision's `rationale` or `decidedBy` into one (LGT-REQ-04).
8. **Every call has a time limit.** A product calling Legattice sets a timeout; a wait never blocks
   forever.
9. **Cheat sheets for people** (LGT-REQ-10). When a person must act, give the terminal, the folder and
   the exact command with real values.

## Where to read on

| Topic | Page |
|---|---|
| Attaching a product, the three repositories | [requirements.md](requirements.md) |
| The notices and `notices-config.json` | [notices.md](notices.md) |
| The scan | [scan.md](scan.md) |
| Topics, and what the ledger holds | [topics.md](topics.md), [ledger.md](ledger.md) |
