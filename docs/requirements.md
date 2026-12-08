# Legattice — what it does, and how a product uses it

This page is the overview: what Legattice does, how a product ("the client") is attached to it, how
a scan is run, which output is made from which input, and what passes between the three
repositories involved. The details are in [scan.md](scan.md), [topics.md](topics.md),
[ledger.md](ledger.md) and [notices.md](notices.md).

*Legattice reports what tools find and what people decided. It gives no legal advice.*


## 1. What Legattice does

Three things, each usable on its own:

| # | Function | Started by | Result |
|---|---|---|---|
| 1 | **Scan**: run ORT and ScanCode over a product at a given commit | the workflow `scan.yml` | an SBOM, a web report, the raw scan results |
| 2 | **Topics and ledger**: list every finding a person must decide, and apply the decisions people wrote down | the merge job of the scan | `topics.md` / `topics.json`, a draft per undecided topic, `notice-additions.json`; optionally a failed job while topics are undecided |
| 3 | **Notices**: write the product's third-party notices from its lock files and the ledger's decisions | the action `notices`, or the command `notices` by hand | `THIRD-PARTY-NOTICES.md` and `notices.json` |

### Requirements

| Id | Requirement |
|---|---|
| LGT-REQ-01 | Legattice holds no product's data. Everything about a product comes from the product's repository, its ledger repository, or the call's inputs. |
| LGT-REQ-02 | A product is attached only by *calling* Legattice (a reusable workflow, an action, or the CLI by path). No product installs or imports Legattice, and Legattice imports nothing from a product. |
| LGT-REQ-03 | Every decision is written by a person into the ledger repository and nowhere else. Legattice only reads the ledger. |
| LGT-REQ-04 | No output of a scan carries *why* a topic was decided or *who* decided it (`rationale`, `decidedBy`), so a public product's run can use a private ledger. |
| LGT-REQ-05 | A decision holds only for the evidence it was made on. When that evidence changes, or the decision expires, the topic reopens by itself. |
| LGT-REQ-06 | The scan can fail the calling run while undecided topics reach a chosen severity (`block_at`). The reports are written first. |
| LGT-REQ-07 | The notices carry a licence only if the package declares it, the product's policy chooses it, or the ledger decided it. A licence ORT merely detects never enters them. |
| LGT-REQ-08 | The notices carry the full text of every licence used, the copyright lines the package ships, and, for a copyleft licence (weak: MPL, LGPL, EPL, …; strong: GPL, AGPL, …), a link to the source of exactly the version shipped. When no such link is known, they warn. |
| LGT-REQ-09 | The same inputs give the same output files, byte for byte, on every machine. |
| LGT-REQ-10 | Whenever a person must act, the run's job summary ends with a cheat sheet: terminal, folder, and the commands with the run's values filled in. |

### Requirements on a product that uses Legattice (the client)

| Id | Requirement |
|---|---|
| LGT-REQ-11 | All logic for a product's licence and FOSS obligations lives in Legattice: the third-party notices, the SPDX and SBOM data, the evaluation against the product's licence policy, the licence gate, the vulnerability audit, and notices the product must place inside what it produces (for example a file it exports). A product keeps only configuration and parameters (its `foss/` files) and the calls. |
| LGT-REQ-12 | The person responsible for a product does only two things: configure the product (its `foss/` files), and write decisions into the product's ledger repository (the glue). Nothing else needs to be written or changed for a product. |
| LGT-REQ-13 | A newly discovered FOSS case (a new obligation, a new kind of shipped part, a new place notices must appear) is implemented in Legattice, generically, and configured by the product. It is never implemented in the product, not even for a while. |
| LGT-REQ-14 | Every command, including a scan, also works offline on a developer's machine, given two clones in the same parent folder as the product: Legattice, and the product's ledger repository. In normal use the Legattice clone is only read; it is written only to add the logic for a new case (LGT-REQ-13), on a branch of its own that is reviewed, pushed and merged in Legattice before the product relies on it. |

How the products stand against LGT-REQ-11 to 14 is tracked in BL-12 and BL-13 ([backlog](#7-backlog--possible-improvements)).
How an AI agent working in a product uses Legattice, and the rules it keeps: [agents.md](agents.md).


## 2. The three repositories

```text
 product repository            Legattice repository          ledger repository
 (the client; public)          (public)                      (one per product; may be private)
 ─────────────────────         ─────────────────────         ─────────────────────────────
 its code and lock files       scan.yml   (workflow)         ledger/   one file per decision
 its build workflow  ──calls──► actions/notices               ort.yml   what the product does
 secrets:                      actions/ledger                           not ship (ORT excludes)
   LEGATTICE_LEDGER_REPOSITORY src/ (the commands)
   LEGATTICE_LEDGER_KEY        licenses/ (standard texts)    deploy key: read-only,
 foss/  (see section 6)                                      its private half is the
                                                             product's secret
```

| Repository | Who writes it | What Legattice does with it |
|---|---|---|
| **product** | its maintainers; its CI opens pull requests for `foss/` | reads it at the scanned commit, from its public URL |
| **Legattice** | Legattice's maintainers | runs from `main`: a product's call always gets the newest `main` |
| **ledger** (the glue) | only the people who decide | reads its default branch with the read-only deploy key; never writes |

The ledger repository is the glue between a product and Legattice: it ties one product to its
decisions and its ORT configuration, while Legattice itself stays the same for every product. It is
kept apart so that it can be private while the product and its scans are public.

### On a developer's machine

For offline use (LGT-REQ-14) the three repositories are cloned side by side:

```text
<parent folder>/
  <product>/                            the client: its code, lock files, foss/ configuration
  legattice/                            this repository: read-only in normal use,
                                        written only to add a new case (LGT-REQ-13)
  <ledger repository>/                  the product's decisions (may be private)
  <product>.legattice-settings.txt      planned (BL-15): where the two clones above are
```

The product's commands call Legattice by path from the product's folder, for example
`node ../legattice/src/scan/cli.mjs notices --product .` ([notices.md](notices.md)).


## 3. Attaching a product

Once per product:

1. **Make the ledger repository.** It holds an empty folder `ledger/` (a `README.md` in it is enough)
   and an `ort.yml`, which may be empty, or list what the product does not ship (see ORT's
   documentation of the repository configuration).
2. **Give the product read access to it.** Create a read-only deploy key on the ledger repository and
   put its private half into the product's secret `LEGATTICE_LEDGER_KEY`. Put the ledger repository's
   `owner/name` into the secret `LEGATTICE_LEDGER_REPOSITORY`. The commands are in
   [ledger.md](ledger.md#the-ledger-repository).
3. **Call the scan from the product's workflow** (YAML in [scan.md](scan.md#called-from-a-products-build)).
   It needs `permissions: actions: read`, the inputs `repository` and `ref`, and the two secrets. The
   call names `blessia-blessini/legattice/.github/workflows/scan.yml@main`.
4. **For notices:** add `foss/notices-config.json` to the product, and call the action
   `blessia-blessini/legattice/.github/actions/notices@main` ([notices.md](notices.md)).

Nothing is installed in the product, and nothing in Legattice changes for a new product.


## 4. Running a scan

| Way | Where | Command or click |
|---|---|---|
| **From the product's build** (the usual way) | the product's repository | whatever starts the product's workflow that calls `scan.yml`: a tag, a manual run, a schedule. Example: `gh workflow run buildAndTest.yml -R blessia-blessini/lattice -f platform=linux-desktop -f use_legattice=true` |
| **By hand in Legattice** | Legattice's **Actions → Scan (ORT)** | `gh workflow run scan.yml -R blessia-blessini/legattice -f repository=blessia-blessini/lattice -f ref=v0.3.62`. It reads the ledger named by *Legattice's own* secrets `LEGATTICE_LEDGER_REPOSITORY` / `LEGATTICE_LEDGER_KEY`, so it suits only the product whose ledger those name. |
| **Trial run** (phase 0) | Legattice's **Actions → Trial run (ORT)** | ORT's analyzer, and optionally ScanCode, on one repository; no topics; reads only `ort.yml` from the ledger repository |

What a run does, in order:

1. **broker** (1 job): asks ORT which package managers the product uses, lists every package, guesses
   how long each takes, and shares the work out.
2. **shards** (up to 18 jobs): ScanCode over their share of the packages.
3. **merge** (1 job): one ORT scan per package manager from the stored results, scanning whatever is
   missing; then the topics, the drafts and the notice additions; then the reports.

A product's first scan takes hours. Later scans take up the stored results of the run before and scan
only what is new. Details and timings: [scan.md](scan.md).

**After a scan, if topics are open:** the merge job's summary ends with a cheat sheet. In short:

1. In PowerShell 7, from the folder that holds the clones of `legattice` and of the ledger repository
   side by side, run the `drafts` command the cheat sheet prints. It downloads the run's drafts into
   `ledger/`.
2. Fill in each decision, sign it (`decidedBy`, `date`), commit, and push to the ledger repository.
3. Re-run the stopped jobs (`gh run rerun <run id> --failed`, also printed with its values). The scan
   reads the new decisions.

**Notices by hand**, in PowerShell 7, from the product's folder, with Legattice cloned next to it:
`node ..\legattice\src\scan\cli.mjs notices --product .`. Add `--check` to only compare with the
committed files. It needs `cargo` on the PATH (`cargo metadata` downloads what it reads) and, for an
npm product, the packages installed (`npm ci --ignore-scripts`).


## 5. Which output comes from which input

**The scan** (`scan.yml`, one run):

| Output | Made from | Where |
|---|---|---|
| package managers, package list | product at `ref`; `ort.yml` (ledger repository) | broker, `out/analyzer/` |
| scan plan | package list; package sizes (asked from the registries); timings from the earlier `ort-store` | broker, `out/plan.json` |
| shard results | scan plan; package sources (downloaded by ORT); earlier `ort-store` | shards |
| scan result per package manager | package list; shard results; earlier `ort-store` | merge, `out/scanner/<manager>/scan-result.json` |
| new `ort-store` (stored results, timings, `store.json`) | earlier `ort-store` + everything scanned in this run | artifact `ort-store` of the calling run |
| `topics.json`, `topics.md`, job summary | scan result; ledger folder; today's date (for expiries) | `out/topics/` |
| `drafts/` (one file per undecided topic) | topics; earlier decisions of reopened topics, without rationale or decider | `out/topics/drafts/` |
| `notice-additions.json` (only with a ledger) | closed topics whose decision adds a licence (`accept-as`, `comply`); the found files' SHA-1 and lines; their copyright lines | `out/topics/notice-additions.json` |
| SBOM (CycloneDX), web report | scan result (the analyzer result when the scan failed) | `out/report/<manager>/` |
| pass or fail of the run | undecided topics against `block_at`; any ScanCode error | the merge job |

All of `out/` is the artifact named by the output `results_artifact` (for example
`ort-97.2.0-results`), and it belongs to the *calling* run.

**The notices** (action or command `notices`, in the product's folder):

| Output | Made from |
|---|---|
| the list of components | `cargo metadata` of each manifest and target in `notices-config.json` (from `Cargo.lock`); `package-lock.json`; extra components |
| licence used per component | the declared licence (`Cargo.toml` / `package.json` of the package); the product's policy, if any; the ledger's notice additions |
| licence texts | the package's own licence files for per-copy licences (MIT, BSD, ISC, …); otherwise the standard text from Legattice's `licenses/` or the product's own texts |
| copyright lines | the package's licence and notice files; else its declared authors; plus those of the notice additions |
| source link (copyleft only) | the crate's registry or git source, the npm `resolved` URL, or `sourceArchive` of an extra component |
| `THIRD-PARTY-NOTICES.md`, `notices.json` | all of the above, plus the intro and notes of `notices-config.json` and any extra sections |

**The notices do not read the scan's ORT results.** What the scan contributes reaches them only through
`notice-additions.json`, that is, only after a person decided. The two can therefore run at
different times: the scan when a release is prepared, the notices whenever the lock files change.


## 6. What passes between the repositories

```text
 product CI ──(1) call scan.yml@main, secrets──► Legattice workflow
                                                   │ (2) checks out: Legattice main,
                                                   │     product at ref (public URL),
                                                   │     ledger repository (deploy key)
                                                   ▼
 product run ◄──(3) artifacts: results, ort-store── scan jobs
     │
     ├─(4) person: "drafts" command ──► ledger clone ──(5) commit, push──► ledger repository
     │      (downloads the drafts)                                              │
     ├─(6) re-run failed jobs: the scan reads the new decisions ◄───────────────┘
     │
     └─(7) product CI: notice-additions.json ──► pull request into the product's foss/
           (8) product CI or a person: notices action/command ──► THIRD-PARTY-NOTICES
```

| Step | From → to | What | How |
|---|---|---|---|
| 1 | product → Legattice | inputs (`repository`, `ref`, `block_at`, …) and the two secrets | `uses: …/scan.yml@main` |
| 2 | Legattice → product, ledger | read only: the product at `ref`, the ledger's default branch | public clone; deploy key |
| 3 | Legattice → product | `ort-store` and the results artifact | artifacts of the calling run; nothing is kept in Legattice |
| 4–5 | person → ledger | decisions | `drafts` command, then Git |
| 6 | ledger → Legattice | the new decisions | re-run of the failed jobs |
| 7 | product run → product | `notice-additions.json` (and, today, other files) | the product's own job opens a pull request |
| 8 | Legattice → product | `THIRD-PARTY-NOTICES.md`, `notices.json` | the action writes them in the product's checkout; the product decides what to commit |

What each product keeps in its `foss/` folder today is the product's choice; Legattice reads only
`notices-config.json`, the files it names, and `notice-additions.json`.


## 7. Backlog — possible improvements

Not planned or promised; listed so they are not forgotten.

| # | Improvement | Why | Drawback |
|---|---|---|---|
| BL-1 | **Version Legattice for its callers**: a tag (`v1`) for `scan.yml` and the actions, which products pin instead of `@main` | Every product follows `main` at once. Removing ORT's notices (issue #1) stopped a product's job that still copied them, with no warning. | Products must move to a new tag themselves; a fix reaches them only then. |
| BL-2 | **Run Legattice's own tests in CI** (`node --test` on every push and pull request) | Today the tests run only on a developer's machine; nothing checks a pull request before `main` changes for every product. | A few minutes of runner time per push. |
| BL-3 | **Move the product's `policy.json` to the ledger repository** (product files that need not be public) | A policy's exceptions carry a `reason` (a legal assessment), the kind of text the ledger keeps private. The notices command would read it from the ledger clone. | Regenerating notices then needs the ledger clone, or its deploy key in CI. |
| BL-4 | **Read `notice-additions.json` from the ledger repository, not from a copy in the product** | The product would no longer keep a copy of ledger output (topic ids, outcomes, dates, quoted lines) in its public tree, nor the pull request that refreshes it. The notices show only what they must. | The same as BL-3; and the additions must then be written into the ledger repository, which today is never written by a machine. |
| BL-5 | **Notices as an optional step of the scan** (input naming the product's `notices-config.json`) | One call instead of two; the notices always match the scan's fresh additions. | The scan becomes slower to re-run for a notices change, and needs the product's build tools (`cargo`, `npm`). |
| BL-6 | **Choose the ledger for a manual run in Legattice** (for example one GitHub environment per product, each with its own two secrets) | Today a manual run can only read the one ledger Legattice's own secrets name. | One environment to set up per product. |
| BL-7 | **The SBOM takes the ledger's decisions** | Today it lists what ORT detected, as the old notices did ([ledger.md](ledger.md#not-yet)). | A second ORT report step, or Legattice rewriting the CycloneDX file. |
| BL-8 | **Copyright holders named only in source files** | They reach the notices only when a person adds them through the ledger ([topics.md](topics.md#known-limits)). | Many more topics to decide. |
| BL-9 | **Private products**: credentials for the product checkout | The scan clones the product from its public URL. | One more secret per product. |
| BL-10 | `parseStrict` accepts an operator as the exception after `WITH` (`MIT WITH OR`); `licence-classes.mjs` counts `GFDL-*` as permissive | Found in review, not yet changed. | None. |
| BL-11 | The comment above `workflow_call` in `scan.yml` still says the defaults of `repository_config` and `ledger` are paths in Legattice; they are paths in the ledger repository | Misleading for a reader of the workflow. | None. |
| BL-12 | **Move the FOSS logic still kept in products into Legattice** (LGT-REQ-11, 13). **Lattice** (`scripts/foss/`): `policy.mjs` and `spdx-expr.mjs` (copies of `src/notices/policy.mjs` and `expression.mjs`, kept to evaluate the AppImage's Debian packages, which no lock file lists), the licence gate, `cyclonedx.mjs` (SBOM per target), `audit.mjs` (vulnerability audit with expiring exceptions), `export-notices.mjs` (notices inside an exported HTML file), the evaluation and notices part of `appimage.mjs`, the release plan. **psuctl**: its scan job still copies ORT's notices, which Legattice no longer writes (issue #1); it must call the action `notices`. | Each product carries its own copy of logic that every product needs; a fix reaches one product only. The Debian packages Legattice never sees also cause the false warning "unused policy entry debian:…". | More of each product's CI depends on Legattice, which needs a checkout of it in more jobs. A two-repository change each time: Legattice reaches `main` first. |
| BL-13 | **Offline use, checked** (LGT-REQ-14): document and test every command with Legattice and the ledger repository cloned beside the product, without network | Today only `notices` is known to work offline (from a local Legattice clone and the copy of `notice-additions.json` in the product, BL-4); the scan runs only on GitHub. | ORT and ScanCode must be installed locally; the scan's first run downloads the packages' sources. |
| BL-14 | **Legattice scans itself**: Legattice attached as a product of its own, with its own ledger repository, its own `notices-config.json` and its own notices and SBOM in every release. What it ships: its code (no npm dependencies), and the standard texts in `licenses/`. The GitHub Actions its workflows call are referenced, not copied, and ORT and ScanCode are run, not shipped: listed in the SBOM as used, not in the notices. Its ledger is **private**, like every product's: its decisions may hold legal assessments, and LGT-REQ-04 already keeps rationale and decider out of every output, so the notices, SBOM and topic list can be public while the reasons stay private. | A buyer of the commercial licence, and any user, needs Legattice's own notices and SBOM. It is also the first test of a product with no package manager, and of the classic false positive: the licence texts in `licenses/` are data, not licences of Legattice (an ORT exclude in its `ort.yml`, or one ledger decision). | A ledger repository and two secrets more. A manual run in Legattice reads only the ledger its own secrets name (BL-6): the self-scan needs either those secrets for its own ledger or BL-6 first. A public ledger would show buyers every decision, but also every reason. |
| BL-15 | **A settings file for offline use**: `<parent folder>/<product>.legattice-settings.txt`, beside the clones ([on a developer's machine](#on-a-developers-machine)). Every offline command looks for it and reads: the path of the Legattice clone and the path of the ledger repository clone, both relative to `<parent folder>`; and the ledger repository's `owner/name`, with a comment on where it is recorded: the product repository's secret `LEGATTICE_LEDGER_REPOSITORY` (GitHub → the product → Settings → Secrets and variables → Actions). Plain `key = value` lines with `#` comments, read without any npm package. A missing file or path ends the command with a cheat sheet that shows the file to write. | One place for what is today a default (`../legattice`) or a command option, so a person or an agent finds both clones without guessing. The ledger's name stays out of the product: the file lies outside every repository. | GitHub never shows a secret's value again, so the secret only tells *where* the name was set; the name itself must be known from whoever set it up, or from the list of the owner's repositories. A file outside the repositories is not backed up by any of them. |
