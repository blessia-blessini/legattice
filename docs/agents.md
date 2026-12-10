# Using Legattice from a product — notes for AI agents

For an AI agent working in a product that uses Legattice (the client). Short on purpose: the why is
in [requirements.md](requirements.md), the details in the pages it links.

## On disk

The three clones sit side by side, and the product calls Legattice by path from its own folder:
[On a developer's machine](requirements.md#on-a-developers-machine); the notices command and its
options: [notices.md](notices.md). In CI the product checks Legattice out at a version tag (`v1`), or calls `blessia-blessini/legattice/.github/workflows/scan.yml@v1`
and the notices action `blessia-blessini/legattice@v1` (a version tag, never a branch: LGT-REQ-16).

## Rules

1. **No FOSS logic in the product** (LGT-REQ-11). The product keeps configuration (`foss/`) and the
   calls, nothing else. What a product still keeps today, and must move, is listed in BL-12: do not
   add to it.
2. **A new case goes to Legattice, not into the product** (LGT-REQ-13). If the product needs something
   Legattice cannot do yet, stop and propose a generic change to Legattice, configured by the product.
   No copy in the product, no workaround "for now". Legattice's change reaches a release tag first (without
   write access to Legattice: as an issue or a pull request there); the product then switches to it
   and removes what it no longer needs.
3. **Loose coupling** (LGT-REQ-02). Call Legattice by path or by workflow reference at the moment it
   is needed. Never install it, add it as a dependency, vendor or copy its files, or import its
   modules into the product's code.
4. **The Legattice clone is used read-only — until a new case needs Legattice to grow**
   (LGT-REQ-15). When it does, the clone is where the new logic is written, on a branch of its own.
   Never leave uncommitted changes in the clone: the product's commands would run code that no other
   machine and no CI has.
5. **Decisions are a person's** (LGT-REQ-03). They are written into the ledger repository only. An agent
   may prepare a draft (`drafts` command) for a person to complete; it does not decide.
6. **Generated files are never edited by hand**: `THIRD-PARTY-NOTICES.md`, `notices.json` and the other
   outputs are regenerated with the command, then committed.
7. **No private data in public places.** The ledger repository may be private: do not name it in a
   public product, and never copy a decision's `rationale` or `decidedBy` into one (LGT-REQ-04).
8. **Every call has a time limit.** A workflow step that runs the notices action sets
   `timeout-minutes: 350` (the job maximum less a margin; never a short limit, see README section 1); a script that runs the command line passes a time limit to its process call
   (for example `timeout` of Node's `spawnSync`). The jobs of `scan.yml` set their own limits.
9. **Cheat sheets for people** (LGT-REQ-10). When a person must act, give the terminal, the folder and
   the exact command with real values.

## Where to read on

| Topic | Page |
|---|---|
| Attaching a product, the three repositories | [requirements.md](requirements.md) |
| The notices and `notices-config.json` | [notices.md](notices.md) |
| The scan | [scan.md](scan.md) |
| Topics, and what the ledger holds | [topics.md](topics.md), [ledger.md](ledger.md) |
