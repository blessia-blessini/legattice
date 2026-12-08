# The ledger

The scan lists **open topics**: findings a person has to decide ([topics.md](topics.md)). The
ledger is where those decisions are written down — one file per decided topic, in the `ledger/`
folder of the product's **ledger repository**, committed to Git like any other change. It is the
only place a person writes; everything else is computed from the scan and the ledger.

*Legattice records decisions; it does not make them. A decision is a person's, and not legal advice
from this tool.*

## The ledger repository

Each product has a repository of its own for its ledger, next to its ORT repository configuration:

```text
ledger/          the decisions, one file per topic
ort.yml          what the product does not ship (the scan's repository_config)
```

It can be **private** while the product and its scan are public. Why a topic was decided and who
decided are the part worth keeping private; the scan's outputs never carry them (below).

The scan reads the repository with a **read-only SSH deploy key**. Its name and the key are passed as
secrets, so a public run's log shows `***` for both:

| Where the scan runs | Secrets |
|---|---|
| called from the product's workflow | `ledger_repository` (owner/name) and `ledger_key` (the private half of the deploy key), passed by the caller |
| started here (**Actions → Scan (ORT)**) | repository secrets `LEGATTICE_LEDGER_REPOSITORY` and `LEGATTICE_LEDGER_KEY` |

Create the key once and give the private half only to the secrets, never to anyone:

```powershell
ssh-keygen -t ed25519 -N "" -C "ledger read" -f $env:TEMP\ledger_ro
gh repo deploy-key add $env:TEMP\ledger_ro.pub -R <owner>/<ledger repository> -t "scan (read-only)"
Get-Content -Raw $env:TEMP\ledger_ro | gh secret set LEGATTICE_LEDGER_KEY -R <owner>/<repository>
Remove-Item $env:TEMP\ledger_ro, $env:TEMP\ledger_ro.pub
```

Without `--allow-write` the key can only read: a leaked key can read the ledger, never change a
decision. Write access stays with the people who decide. Without a ledger repository the scan reads
the `ledger` and `repository_config` paths from Legattice's own checkout, as before ledgers moved
out. The defaults (`ledger`, `ort.yml`), of a manual run and of a call from a product alike, are paths
in the ledger repository. Legattice holds no product's ledger any more: started here without
`LEGATTICE_LEDGER_REPOSITORY`, a run finds no repository configuration and stops at "Check out the
ledger", saying that no ledger repository was given. When the ledger repository lacks the repository
configuration (`ort.yml`), the run stops at the same step and says so, with the branch and commit it
read — typically a file committed but not yet pushed to the default branch. A key without a
repository, or a repository without a key, stops the run at once with an error naming the missing
secret.

### What a scan publishes

The scan's outputs — `topics.json`, `topics.md`, the job summary, `notice-additions.json` and the
drafts — leave out `rationale` and `decidedBy` (`PRIVATE_DECISION_FIELDS` in `src/ledger/ledger.mjs`).
They keep the outcome, the licence and the dates: the outcome is what the product's notices carry
anyway. A decided topic, its package and its findings stay visible; they come from public packages.

## A decision

`ledger/2-medium.decided.LT-c95612b6e3.json`:

```json
{
  "format": 1,
  "id": "LT-c95612b6e3",
  "key": "no-declared-licence|NPM:khroma|",
  "title": "khroma 2.1.0 declares no licence; its files say: MIT",
  "evidence": {
    "package": "NPM::khroma:2.1.0",
    "declared": null,
    "hash": "986854e11ebc96ed",
    "count": 2,
    "lines": ["license:1-1 MIT", "license:5-21 MIT"]
  },
  "decision": {
    "outcome": "accept-as",
    "licence": "MIT",
    "rationale": "The package declares no licence; its license file is the full MIT text.",
    "decidedBy": "<the person who decided>",
    "date": "2026-10-27",
    "expires": null
  }
}
```

The top part — `id`, `key`, `title`, `evidence` — is written by the scan and is not edited. The
`decision` is the person's:

| Field | What |
|---|---|
| `outcome` | one of the four below |
| `licence` | only for `accept-as`: the licence the finding is settled as, an SPDX expression (`MIT`, `MIT OR Apache-2.0`) |
| `rationale` | why, in words — what someone reading this in two years needs |
| `decidedBy` | the person who decided |
| `date` | the day, `YYYY-MM-DD` |
| `expires` | optional: a day after `date` when the decision must be looked at again; `null` for never |

### Outcomes

| Outcome | Means | Where it can fit |
|---|---|---|
| `accept-as` | the finding is settled as the licence in `licence` | a package that declares no licence while its files carry one |
| `comply` | the licence applies, and the product meets its conditions (the rationale says how) | an MPL-2.0 package used unchanged, its source available |
| `not-shipped` | the files with the finding are not part of the product | sources in a `vendor/` folder that is never compiled |
| `remove` | the component must leave the product | a licence the product cannot accept |

The last column only shows where an outcome *can* fit; whether it fits a topic is the person's
decision. The khroma file above is an example of the format, not a decision.

## How a topic is closed

**The scan's job summary ends with a cheat sheet** ("What to do now") whenever something is left to
decide: the terminal, the folder and every command below with that run's values filled in, ready to
copy. The steps:

1. Run the scan (**Actions → Scan (ORT)**, or the product's build). The merge job's summary lists the
   topics; the results artifact holds `topics/drafts/`: one file to fill in for every topic still to
   decide (names below).
2. Put the drafts into the ledger with **one command** — in PowerShell 7 or bash (not cmd, not Windows PowerShell 5.1), in
   the folder that holds your `legattice` clone (its parent folder; your ledger clone sits there
   too); it needs `node` and `gh` (logged in). It ends by listing each new file with its full path
   and printing the commit-and-push line of step 3 with your ledger clone's folder filled in, so that
   step works from any folder:

   ```powershell
   node legattice/src/scan/cli.mjs drafts --run <run id> --repository <owner>/<repository the run belongs to>
   ```

   It downloads the run's drafts, gives the draft of a reopened topic its earlier decision in full,
   `rationale` included (which the public run left out), and writes each into `ledger/` with its
   name as it is — never over a file already there. It finds the ledger as the one folder next to
   the Legattice clone that holds `ledger/` and `ort.yml`; with several, give `--ledger <folder>`.
   (`fill-drafts` completes drafts already downloaded; it needs `--ledger <folder>` and does not
   search.) A draft counts only once it is
   **signed** (below).
3. Fill in `decision`, then sign it: `decidedBy` and `date`. Rename the label in the middle of the
   file name to `decided` (below), and delete the older `decided` file of a reopened topic. Commit
   and push. A decision can go through a pull request so a second person sees it before it counts.
4. Re-run the stopped jobs (`gh run rerun <run id> --failed -R <owner>/<repository>`); the scan
   shows the topic as **closed**.

### Signed or not

| `decidedBy` and `date` | The file is | The scan |
|---|---|---|
| both empty | an **unsigned draft**: work in progress | closes nothing; the topic stays open and is marked **(draft)** in the report |
| both written | a **decision** | checks it in full; the topic is closed |
| only one written | half-signed | refuses it and fails, naming what is missing |

So everything else in a draft can be filled in bit by bit, and committed in between; the topic
stays open until the person signs. A signed file that is not filled in completely is refused, and
the scan fails naming the file and every problem in it — a half-written decision never closes a
topic silently.

The report also marks **(draft, older evidence)**: a draft made before the evidence changed. Signed
as it is, it would reopen at once; take the newer draft from the scan.

### File names

A draft is named `<severity>.<status>.<topic id>.json`:

| Draft | Means |
|---|---|
| `1-high.open.LT-0e42d9a186.json` | high, never decided |
| `2-medium.reopened.LT-c40e4954e2.json` | medium, decided before; the evidence changed or the decision expired |
| `3-low.pending-removal.LT-….json` | low, decided `remove`, still in the product |

The number in front makes the names sort high, medium, low in any file list.

When you sign a draft, rename its label to `decided`: `2-medium.open.LT-c95612b6e3.json` becomes
`2-medium.decided.LT-c95612b6e3.json`. Then the folder shows at a glance which files are signed and
which are still drafts. `decided` says that a person decided, not that the topic is closed today — a
new version of the package can reopen it; the report has the status now. Nothing renames files for
you, and the scan does not check the label: in the ledger only the id at the end counts, so
`LT-c95612b6e3.json`, `2-medium.open.LT-c95612b6e3.json` and `2-medium.decided.LT-c95612b6e3.json`
are the same decision.

When a topic reopens, its new draft (`reopened`) and the decision already in the ledger (`decided`)
may stay side by side while you work: per topic, one signed decision and one unsigned draft. Once
you sign the new one, delete the old and give the new one the `decided` label — two signed files (or
two unsigned ones) for one topic are refused, naming both.

A product may keep a list of reason codes for its rationales next to its ledger, for example
`ledger/reasons.md` in its ledger repository; the scan reads only the `.json` files in the folder.

## Statuses

| Status | When | Needs a person |
|---|---|---|
| open | no decision | yes |
| reopened | decided, but the evidence changed, or the decision expired | yes |
| pending removal | decided `remove`, and the component is still there | yes |
| closed | decided, same evidence, not expired | no |

A decision holds for the evidence it was made on. The evidence hash covers the package version,
its declared licence and every finding (file, lines, licence). When any of that changes, the topic
**reopens** and the report says what changed:
`evidence changed: NPM::mermaid:11.17.1 -> NPM::mermaid:11.17.2, 1 new finding(s)`. A new version of
a package therefore reopens its topics, even when nothing else changed: a new version can change
its licence, and only a person can say it did not.

The draft of a reopened topic carries the earlier decision as a starting point, but without
`decidedBy` and `date` — unsigned: it counts again only when a person has looked and signs it again.
From the scan it carries only the outcome and the licence; `fill-drafts` adds the earlier rationale
from the ledger.

A decision or draft whose topic the scan no longer finds is listed under **decisions not found** — the
component left the product, or the scan did not cover it (for example, a run limited to one package
manager). Delete the file once the topic is certainly gone; Git keeps its history.

## Checks that make a file count

Every file, signed or not:

- `id` belongs to `key`, and the file name ends in `<id>.json` — a decision copied into the wrong
  file cannot close another topic. Per topic one decision and at most one draft.
- No unknown fields — a misspelt `"decison"` is reported, not ignored.

A signed file, besides:

- `outcome` is one of the four; `licence` is a well-formed expression for `accept-as`, and empty
  otherwise.
- `rationale` and `decidedBy` are written; `date` and `expires` are real days, `expires` after `date`.

Other files in the ledger folder (a `README.md`) are ignored.

## Blocking

The workflow input `block_at` (`none`, `high`, `medium`, `low`) fails the run when topics still to
decide reach that severity. The reports and drafts are written first, so a failed run still shows
what is left. A product release can require `block_at: high` to pass.

## Why JSON

Node, which runs Legattice's own steps, reads JSON without anything installed; YAML would need a
library. The cost: JSON has no comments, so everything worth saying goes into `rationale`.

## Code

`src/ledger/ledger.mjs` (checks, statuses, drafts, blocking), `src/ledger/report.mjs` (the Markdown
report), `src/ledger/additions.mjs` (notice additions); the `topics` command in `src/scan/cli.mjs`
reads the folder and writes the files (and the cheat sheet, `src/ledger/cheatsheet.mjs`), the `drafts` and `fill-drafts` commands complete drafts where the ledger
is. `.github/actions/ledger` checks out the ledger repository for the workflows.

## Not yet

- **Notices from the ledger.** A decision that adds a licence to a package is exported as a notice
  addition ([notices.md](notices.md)); the product's notices tool reads it. The SBOM does not take
  it yet.
- **Who may decide.** Git records who committed a decision; requiring a named reviewer's approval
  (CODEOWNERS plus branch protection) is left to the repository's settings.
