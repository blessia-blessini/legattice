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
| 3 | **Notices**: write the product's third-party notices from its lock files and the ledger's decisions | the notices action (`blessia-blessini/legattice@v1`), or the command `notices` by hand | `THIRD-PARTY-NOTICES.md` and `notices.json` |

### Requirements

| Id | Requirement |
|---|---|
| LGT-REQ-01 | Legattice holds no product's data. Everything about a product comes from the product's repository, its ledger repository, or the call's inputs. |
| LGT-REQ-02 | A product is attached only by *calling* Legattice (a reusable workflow, an action, or the CLI by path). No product installs or imports Legattice, and Legattice imports nothing from a product. |
| LGT-REQ-03 | Every decision is written by a person into the ledger repository and nowhere else. Legattice never commits to the ledger repository or pushes to it: `drafts` and `fill-drafts` only put unsigned drafts into a local clone, for a person to complete, sign and commit. |
| LGT-REQ-04 | No output of a scan carries *why* a topic was decided or *who* decided it (`rationale`, `decidedBy`), so a public product's run can use a private ledger. |
| LGT-REQ-05 | A decision holds only for the evidence it was made on. When that evidence changes, or the decision expires, the topic reopens by itself. |
| LGT-REQ-06 | The scan can fail the calling run while undecided topics reach a chosen severity (`block_at`). The reports are written first. |
| LGT-REQ-07 | The notices carry a licence only if the package declares it, the product's policy chooses it, or a closed ledger decision added it. A licence that the scanning tools (ORT, ScanCode) only find somewhere in a package's files is never put into them. |
| LGT-REQ-08 | The notices carry the full text of every licence used, the copyright lines the package ships, and, for a copyleft licence (weak: MPL, LGPL, EPL, …; strong: GPL, AGPL, …), a link to the source of exactly the version shipped. When no such link is known, they warn. |
| LGT-REQ-09 | The same inputs give the same output files, byte for byte, on every machine. |
| LGT-REQ-10 | Whenever a person must act, the run's job summary ends with a cheat sheet: terminal, folder, and the commands with the run's values filled in. |
| LGT-REQ-16 | A product calls a released version of Legattice: `scan.yml` and the actions by a version tag (`@v1`), never by a branch. Every job of one scan, and a re-run of it, runs Legattice's code from the commit of the workflow the product called. A change that breaks a product's call gets a new major tag; the old one keeps working ([Versions](#versions)). |
| LGT-REQ-17 | The `notices` command (and so the notices action) writes its result and every warning and error it reports into the run's job summary, under a heading of its own, as well as annotations: a warning that does not fail the run must still be seen on the run's page. |
| LGT-REQ-18 | A product that bundles Debian or Ubuntu packages lists them (package, source package, licence) and gives the section's heading and paragraphs; the notices judge each with the product's policy, as version `*`, and write them in a section of their own, and `notices.json` carries each with its evaluation ([notices.md, 2.4](notices.md#24-system-packages)). |
| LGT-REQ-19 | The `gate` command, the licence gate, fails when a component or system package of the product's `notices.json` does not pass the policy, when a notice addition cannot be applied (for a release, `--block`: also one for a version no longer shipped), or when the notices are older than the product's list of system packages. It reads `notices.json` only, reports each kind of finding apart, with what to do, as annotations and in the job summary ([notices.md, 5](notices.md#5-the-licence-gate)). |
| LGT-REQ-20 | A product that copies third-party material into a file it makes for its user (for example an exported document) names, per notices file, the npm packages copied (by lock-file key), the ledger topics that concern the material, and the frame of the text (first and last lines, strings its container forbids). The `notices` command writes each such file from the same data as the notices, `--check` compares it, and the run fails without writing when a package is not shipped, a topic has no notice addition, or the text holds a forbidden string ([notices.md, 2.5](notices.md#25-notices-inside-what-the-product-makes)). |
| LGT-REQ-21 | The `sbom` command writes one CycloneDX SBOM per build target of the product, from its `notices.json`, with the components shipped on that target. A component's licence is the one the notices use: where a closed ledger decision added licences, the concluded expression (declared AND added), with the declared one and the ledger topics kept beside it ([notices.md, 6](notices.md#6-the-sbom)). |
| LGT-REQ-22 | The `audit` command runs `npm audit` and `cargo audit` on the lock files of the product's settings, each with a time limit (or reads their JSON reports, when the product ran them), and gives each finding a status against the product's `notices.json` and its dated exceptions: blocking (a shipped version, no valid exception), excepted, development (not shipped) or informational (RustSec warnings). It only reports, unless `--block` (a release): then a blocking finding, or a report missing for a package manager of the settings, fails the run ([notices.md, 7](notices.md#7-the-vulnerability-audit)). |
| LGT-REQ-23 | The `compare-additions` command tells whether a scan's `notice-additions.json` adds what the product's committed one adds, by content (not by `source` or key order); it names the topics new, gone or changed and writes the GitHub output `changed`. It does not fail on a difference ([notices.md, 4.4](notices.md#44-has-a-scan-changed-them)). |
| LGT-REQ-24 | The `release-files` command writes what a product's release attaches, in one step: `<name>_<version>_sbom.zip` with one SBOM per target (as LGT-REQ-21) and every CycloneDX file the product names (`--include`, e.g. its bundle's system packages), and a copy of the notices. The same inputs give the same bytes (LGT-REQ-09). Legattice attaches nothing itself; the product's release job uploads the files ([notices.md, 6.1](notices.md#61-the-release-files-everything-a-release-attaches-in-one-step)). |
| LGT-REQ-25 | The `appimage` command checks a built Linux AppImage, on the Ubuntu machine that built it, against the product's system packages (LGT-REQ-18): every file is the product's own, written by its build, a bundler part the extra components name, or a file of a listed package that brought its copyright folder; every carried package is listed for that target with an unchanged copyright file and a passing policy result, and the licence texts its copyright file names are carried; the runtime is the reviewed type2-runtime commit. It writes the AppImage's SBOM with the exact package versions, then fails on any problem ([notices.md, 8](notices.md#8-the-check-of-a-built-linux-appimage)). |
| LGT-REQ-26 | A push to `main` whose `package.json` names a version that has no tag yet releases that version after one approval by the maintainer (GitHub environment `release`): the tests and the notices check pass first; then the commit is tagged `v<version>`, the major tag (`v1`) is moved to it, and the self-scan of the tag publishes the release with its files. A push that keeps the version releases nothing. The run's summary says how to withdraw the release ([Versions](#versions)). |

### Requirements on a product that uses Legattice (the client)

These are **targets**. Where the products do not meet them yet, the column *Today* says so and the
[backlog](#7-backlog--possible-improvements) tracks the work (BL-12, BL-13). *Kind* says how a requirement is checked: **test** by a test or
a command; **rule** in review, because it is about how people and agents work.

| Id | Kind | Requirement | Today |
|---|---|---|---|
| LGT-REQ-11 | test | All logic for a product's licence and FOSS obligations lives in Legattice: the third-party notices, the SPDX and SBOM data, the evaluation against the product's licence policy, the licence gate, the vulnerability audit, and notices the product must place inside what it produces (for example a file it exports). A product keeps only configuration and parameters (its `foss/` files) and the calls. Checked: the product's repository holds no code that reads lock files, evaluates licences or writes notices. | Met for the notices, the licence gate, the notices inside an export, the SBOM per target, the release files and the vulnerability audit; the rest is still in the products (BL-12). |
| LGT-REQ-12 | rule | Once a product is attached (section 3: the ledger repository, its `ort.yml`, the deploy key, the secrets, the workflow call), the person responsible for it does only two kinds of work: configuring the product (its `foss/` files, and `ort.yml` in the ledger repository), and writing decisions into the ledger repository. Committing what Legattice generates is part of running it, not extra work. | Met for the notices. |
| LGT-REQ-13 | rule | A newly discovered FOSS case (a new obligation, a new kind of shipped part, a new place notices must appear) is implemented in Legattice, generically, and configured by the product. It is never implemented in the product, not even for a while. A product's maintainer who cannot merge into Legattice opens an issue or a pull request there, and the product waits for it. | — |
| LGT-REQ-14 | test | Every command that does not by its nature talk to GitHub (`drafts` and the internal workflow command `store-find` do) runs on a developer's machine without GitHub Actions, given Legattice and the product's ledger repository cloned in the same parent folder as the product; and without network once the product's packages are on the machine: in the local cache (`cargo`), installed in `node_modules` (`npm`), and the same for every package manager Legattice supports later. It writes nothing into the Legattice clone. | Not met: there is no local scan command, `plan` probes package registries for packages not yet in `timings.json`, and `notices` runs `cargo metadata` without `--offline` (BL-13). |
| LGT-REQ-15 | rule | The Legattice clone is only read in normal use. It is written only to add the logic for a new case (LGT-REQ-13): on a branch of its own, with tests and docs, reviewed and merged in Legattice before the product relies on it. A maintainer without write access to Legattice proposes the branch as a pull request. | — |

How an AI agent working in a product uses Legattice, and the rules it keeps: [agents.md](agents.md).


## 2. The three repositories

```text
 product repository            Legattice repository          ledger repository
 (the client)                  (public)                      (one per product; may be private)
 ─────────────────────         ─────────────────────         ─────────────────────────────
 its code and lock files       scan.yml   (workflow)         ledger/   one file per decision
 its build workflow  ──calls──► action.yml (notices)         ort.yml   what the product does
 secrets:                      actions/ledger                           not ship (ORT excludes)
   LEGATTICE_LEDGER_REPOSITORY src/ (the commands)
   LEGATTICE_LEDGER_KEY        licenses/ (standard texts)    deploy key: read-only,
 foss/  (see section 6)                                      its private half is the
                                                             product's secret
```

| Repository | Who writes it | What Legattice does with it |
|---|---|---|
| **product** | its maintainers; its CI opens pull requests for `foss/` | reads it at the scanned commit, from its public URL (a private product: BL-9) |
| **Legattice** | Legattice's maintainers | runs from the version tag the product calls (`v1`); see [Versions](#versions) |
| **ledger** (the glue) | only the people who decide | reads its default branch with the read-only deploy key; never commits or pushes (LGT-REQ-03) |

The ledger repository is the glue between a product and Legattice: it ties one product to its
decisions and its ORT configuration, while Legattice itself stays the same for every product. It is
kept apart so that it can be private while the product and its scans are public.

### On a developer's machine

For local and offline use (LGT-REQ-14) the three repositories are cloned side by side:

```text
<parent folder>/
  <product>/               the client: its code, lock files, foss/ configuration
  legattice/               this repository: read-only in normal use,
                           written only to add a new case (LGT-REQ-15)
  <ledger repository>/     the product's decisions (may be private)
```

The product's commands call Legattice by path from the product's folder, for example
`node ../legattice/src/scan/cli.mjs notices --product .` ([notices.md](notices.md)). Today `drafts`
takes the ledger from `--ledger <ledger clone>/ledger`, or else finds the one folder next to the
Legattice clone that holds a `ledger/` folder (`ort.yml` is optional); `fill-drafts` needs
`--ledger`; `topics` runs without a ledger when none is given (BL-15). On GitHub Actions the
workflow checks the ledger repository out with the product's secrets (section 3) and passes the
folder to the command as `--ledger`: the same parameter a person uses locally.


## 3. Attaching a product

Once per product:

1. **Make the ledger repository.** It holds an empty folder `ledger/` (a `README.md` in it is enough)
   and an `ort.yml`, which may be empty, or list what the product does not ship (see ORT's
   documentation of the repository configuration).
2. **Give the product read access to it.** Create a read-only deploy key on the ledger repository and
   put its private half into the product's secret `LEGATTICE_LEDGER_KEY`. Put the ledger repository's
   `owner/name` into the secret `LEGATTICE_LEDGER_REPOSITORY`. The commands are in
   [ledger.md](ledger.md#the-ledger-repository).
3. **Call the scan from the product's workflow** (YAML in [scan.md](scan.md#5-called-from-a-products-build)).
   It needs `permissions:` `contents: read` and `actions: read`, the inputs `repository` and `ref`, and the two secrets. The
   call names `blessia-blessini/legattice/.github/workflows/scan.yml@v1`.
4. **For notices:** add `foss/notices-config.json` to the product, and call the action
   `blessia-blessini/legattice@v1` (the action at the repository root; [notices.md](notices.md)).

Nothing is installed in the product, and nothing in Legattice changes for a new product.

### Versions

A product calls Legattice by a **major tag** (`v1`), never by `main` (LGT-REQ-16): a change on `main`
reaches products only when it is released, and one bad merge no longer breaks every product at once.

- **`v1.2.3`** — one tag per release, never moved. A product that wants no change at all pins this.
- **`v1`** — moved to the newest `v1.x.y` at each release. Products pin this and get fixes and
  additions without editing their workflow.
- **`v2`** — only for a change that breaks a call: an input or secret added as required; an
  input, secret or output removed or renamed; a permission the caller must grant added; an input's default changed; a file a
  product or ledger keeps (`notices-config.json`, `ort.yml`, a decision) read differently; or an
  output a product reads (`notices.json`, `topics/notice-additions.json` in `results_artifact`)
  changed incompatibly. `v1` keeps working; products move when they are ready.

Inside a called scan, every job checks out Legattice's code at `job.workflow_sha`, the commit the
called tag named when the run started; the notices action runs from the copy GitHub fetched for
the tag. A tag moved during a run changes nothing in a running job, nor in a re-run of a called scan.

**Releasing** (LGT-REQ-26). Set `version` in `package.json` and `package-lock.json` (both, e.g.
`1.1.2`) in the change itself and push it to `main`. The workflow `release.yml` then:

1. **plan** — finds that `v1.1.2` has no tag yet, and runs the tests and the notices check;
2. **approve** — waits for the maintainer's click: the run shows **Review deployments**; tick
   `release` and **Approve and deploy** (GitHub waits at most 30 days);
3. **tag** — tags the commit `v1.1.2`, moves `v1` to it, and starts the self-scan of `v1.1.2`.

When the scan passes, its job `release-files` **publishes** the release with Legattice's release
files, made by the `release-files` command: `THIRD-PARTY-NOTICES.md` and `legattice_1.1.2_sbom.zip`
with the SBOM `legattice-all.cdx.json` (with the ledger's decisions). A scan with an undecided topic
fails (`block_at: low`) and publishes nothing: decide the topics, then **Re-run failed jobs**. A push
that keeps the version releases nothing.

A tag pushed with the run's own token starts no workflow (GitHub's rule); `release.yml` therefore
starts the self-scan itself (`workflow_dispatch`). A tag pushed by a person still starts it as before.

**Withdrawing a bad release**: the summary of the job `tag` ends with a cheat sheet that moves `v1`
back to the previous release and deletes the bad one — every product's next run gets the good
version again. The commit stays on `main`; the fix comes as the next version, released the same way.
GitHub's *immutable releases* must stay off for this (it is off).

**On GitHub Marketplace** (optional): a release made by a run is not listed there by itself. To list
a version, open its release, **Edit**, tick **Publish this Action to the GitHub Marketplace**, and
**Update release** (once, before the first listing: accept the Marketplace Developer Agreement;
GitHub asks for two-factor authentication). Marketplace lists the notices action at the repository
root; `scan.yml` is a reusable workflow, which it does not list, so the action's page (the README)
shows how to call the scan too. Products do not depend on the listing: they call `@v1`.

Should tags ever be protected by a ruleset, protect `v*.*.*` against force-pushes, not `v*`, or
moving `v1` is refused after `v1.0.0` is already pushed.


## 4. Running a scan

| Way | Where | Command or click |
|---|---|---|
| **From the product's build** (the usual way) | the product's repository | whatever starts the product's workflow that calls `scan.yml`: a tag, a manual run, a schedule. Example: `gh workflow run buildAndTest.yml -R blessia-blessini/lattice -f platform=linux-desktop -f use_legattice=true` |
| **By hand in Legattice** | Legattice's **Actions → Scan (ORT)** | `gh workflow run scan.yml -R blessia-blessini/legattice -f repository=blessia-blessini/lattice -f ref=v0.3.62`. It reads the ledger named by *Legattice's own* secrets `LEGATTICE_LEDGER_REPOSITORY` / `LEGATTICE_LEDGER_KEY`, so it suits only the product whose ledger those name. |
| **Trial run** | Legattice's **Actions → Trial run (ORT)** | ORT's analyzer, and optionally ScanCode, on one repository; no topics; reads only `ort.yml` from the ledger repository |

What a run does, in order:

1. **broker** (1 job): asks ORT which package managers the product uses, lists every package, guesses
   how long each takes, and shares the work out.
2. **shards** (up to 18 jobs): ScanCode over their share of the packages.
3. **merge** (1 job): one ORT scan per package manager from the stored results, scanning whatever is
   missing; then the topics, the drafts and the notice additions; then the reports.

A product's first scan takes hours. Later scans take up the stored results of the run before and scan
only what is new. Details and timings: [scan.md](scan.md).

**After a scan, if topics are open:** the merge job's summary ends with a cheat sheet. In short:

1. In PowerShell 7 or bash, from the folder that holds the clones of `legattice` and of the ledger repository
   side by side, run the `drafts` command the cheat sheet prints. It downloads the run's drafts into
   `ledger/`.
2. Fill in each decision, sign it (`decidedBy`, `date`), commit, and push to the ledger repository.
3. Re-run the stopped jobs (`gh run rerun <run id> --failed`, also printed with its values). The scan
   reads the new decisions.

**Notices by hand**, in any terminal, from the product's folder, with Legattice cloned next to it:
`node ../legattice/src/scan/cli.mjs notices --product .`. Add `--check` to only compare with the
committed files. It needs `cargo` on the PATH (`cargo metadata` downloads what it reads) and, for an
npm product, the packages installed (`npm ci --ignore-scripts`).


## 5. Which output comes from which input

**The scan** (`scan.yml`, one run):

| Output | Made from | Where |
|---|---|---|
| package managers, package list | product at `ref`; `ort.yml` (ledger repository) | broker, `out/analyzer/` |
| scan plan | package list; package sizes (asked from the registries); timings from the earlier store | broker, `out/plan.json` |
| shard results | scan plan; package sources (downloaded by ORT); earlier store | shards |
| scan result per package manager | package list; shard results; earlier store | merge, `out/scanner/<manager>/scan-result.json` |
| new store (stored results, timings, `store.json`) | earlier store + everything scanned in this run | artifact `ort-store_<owner>_<name>` (the scanned product) of the calling run |
| `topics.json`, `topics.md`, job summary | scan result; ledger folder; today's date (for expiries) | `out/topics/` |
| `drafts/` (one file per undecided topic) | topics; earlier decisions of reopened topics, without rationale or decider | `out/topics/drafts/` |
| `notice-additions.json` (only with a ledger) | closed topics whose decision adds a licence (`accept-as`, `comply`); the found files' SHA-1 and lines; their copyright lines | `out/topics/notice-additions.json` |
| SBOM (CycloneDX), web report | scan result (the analyzer result when the scan failed) | `out/report/<manager>/` |
| pass or fail of the run | undecided topics against `block_at`; any ScanCode error | the merge job |

The contents of `out/` are uploaded as the artifact named by the output `results_artifact` (for
example `ort-97.2.0-results`), belonging to the *calling* run — so inside the downloaded artifact,
paths start with `topics/`, `analyzer/`, and `report/` (without an `out/` prefix).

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
 product CI ──(1) call scan.yml@v1, secrets────► Legattice workflow
                                                   │ (2) checks out: Legattice at v1,
                                                   │     product at ref (public URL),
                                                   │     ledger repository (deploy key)
                                                   ▼
 product run ◄──(3) artifacts: results, store──── scan jobs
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
| 1 | product → Legattice | inputs (`repository`, `ref`, `block_at`, …) and the two secrets | `uses: …/scan.yml@v1` |
| 2 | Legattice → product, ledger | read only: the product at `ref`, the ledger's default branch | public clone; deploy key |
| 3 | Legattice → product | the store (`ort-store_<owner>_<name>`) and the results artifact | artifacts of the calling run; nothing is kept in Legattice |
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
| BL-1 | **Version Legattice for its callers**: a tag (`v1`) for `scan.yml` and the actions, which products pin instead of `@main`. *Done* with release 1.0.0: LGT-REQ-16 and [Versions](#versions), the tags `v1.0.0` and `v1`; `scan.yml` checks its own code out at `job.workflow_sha`, not `main`; Lattice calls `@v1`. Still open: psuctl switching to `@v1`. | Every product follows `main` at once. Removing ORT's notices (issue #1) stopped a product's job that still copied them, with no warning. | Products must move to a new tag themselves; a fix reaches them only then. |
| BL-2 | *Done*: `.github/workflows/test.yml` runs `node --test` on every push to a branch and every pull request (limit: 10 minutes). | | |
| BL-3 | **Move the product's `policy.json` to the ledger repository** (product files that need not be public) | A policy's exceptions carry a `reason` (a legal assessment), the kind of text the ledger keeps private. The notices command would read it from the ledger clone. | Regenerating notices then needs the ledger clone, or its deploy key in CI. |
| BL-4 | **Read `notice-additions.json` from the ledger repository, not from a copy in the product** | The product would no longer keep a copy of ledger output (topic ids, outcomes, dates, quoted lines) in its public tree, nor the pull request that refreshes it. The notices show only what they must. | The same as BL-3; and the additions must then be written into the ledger repository, which today is never written by a machine. |
| BL-5 | **Notices as an optional step of the scan** (input naming the product's `notices-config.json`) | One call instead of two; the notices always match the scan's fresh additions. | The scan becomes slower to re-run for a notices change, and needs the product's build tools (`cargo`, `npm`). |
| BL-6 | **Choose the ledger for a manual run in Legattice** (for example one GitHub environment per product, each with its own two secrets) | Today a manual run can only read the one ledger Legattice's own secrets name. | One environment to set up per product. |
| BL-7 | **The SBOM takes the ledger's decisions** | *Done for the product's SBOM per target*: the `sbom` command gives the concluded licence (LGT-REQ-21). Still open: the scan's own SBOM (`scan.yml`, `out/report/<manager>/`) lists what ORT detected, as the old notices did. | A second ORT report step, or Legattice rewriting the CycloneDX file. |
| BL-8 | **Copyright holders named only in source files** | They reach the notices only when a person adds them through the ledger ([topics.md](topics.md#known-limits)). | Many more topics to decide. |
| BL-9 | **Private products**: credentials for the product checkout | The scan clones the product from its public URL. | One more secret per product. |
| BL-10 | `parseStrict` accepts an operator as the exception after `WITH` (`MIT WITH OR`); `licence-classes.mjs` counts `GFDL-*` as permissive | *Done*: `src/topics/spdx.mjs` rejects an operator after `WITH`; `src/topics/licence-classes.mjs` counts `GFDL-*` as weak copyleft. | None. |
| BL-11 | *Done*: the comment above `workflow_call` in `scan.yml` now says that the defaults of `repository_config` and `ledger` are paths in the ledger repository, or in Legattice when no ledger repository is given. | | |
| BL-12 | **Move the FOSS logic still kept in products into Legattice** (LGT-REQ-11, 13). **Lattice** (`scripts/foss/`): `policy.mjs` and `spdx-expr.mjs` (copies of `src/notices/policy.mjs` and `expression.mjs`, kept to evaluate the AppImage's Debian packages, which no lock file lists), the licence gate, `cyclonedx.mjs` (SBOM per target), `audit.mjs` (vulnerability audit with expiring exceptions), `export-notices.mjs` (notices inside an exported HTML file), the evaluation and notices part of `appimage.mjs`, the licence-related reasons of the release gate (the gate itself stays in the product). *Done*: the Debian packages are an input of the notices (LGT-REQ-18), and Lattice uses it; the licence gate is the `gate` command (LGT-REQ-19); the notices inside an exported file are the setting `embedded` (LGT-REQ-20); the SBOM per target is the `sbom` command (LGT-REQ-21); the vulnerability audit is the `audit` command (LGT-REQ-22), which since 1.1.0 also runs the two tools; whether a scan changed the notice additions is the `compare-additions` command (LGT-REQ-23), while the release gate itself (build kind, job results) stays in the product. The check of a built AppImage against its package list is the `appimage` command (LGT-REQ-25, 1.1.0), with its SBOM through Legattice's own writer; Lattice calls every command directly and keeps no wrapper. **Lattice: done** with 1.1.0. **psuctl**: *done*, it makes its notices with the notices action (issue #1); still open: its scan job compares the notice additions and ORT's SBOM with `jq`, which the commands `compare-additions` and `sbom` replace, and it has no licence gate or vulnerability audit yet. | Each product carries its own copy of logic that every product needs; a fix reaches one product only. Until a product lists its Debian packages for Legattice, they also cause the false warning "unused policy entry debian:…". | More of each product's CI depends on Legattice, which needs a checkout of it in more jobs. A two-repository change each time: Legattice reaches a release tag first. |
| BL-13 | **Local and offline use, checked** (LGT-REQ-14): a test per command that it runs with Legattice and the ledger repository cloned beside the product, without GitHub Actions and without network once the package caches are filled. Needed for that: a local scan command (today the scan is the workflow `scan.yml` only), and `notices` passing `--offline` to `cargo metadata` when asked (`src/notices/cargo-inventory.mjs`). | Today internal workflow commands (`config`, `managers`, `shard`, `check`, `timings`, `topics`, `store-use`, `store-meta`) and `fill-drafts` only read and write local files. `plan` probes package registries for packages not yet in `timings.json`; `notices` runs `cargo metadata`, which may reach the network; `drafts` (`gh run download`) and `store-find` (GitHub API) talk to GitHub by their nature. | ORT and ScanCode must be installed locally for a local scan; the first run downloads the packages' sources. |
| BL-14 | **Legattice scans itself**: Legattice attached as a product of its own, with its own ledger repository, its own `notices-config.json` and its own notices and SBOM in every release. What it ships: its code (no npm dependencies), and the standard texts in `licenses/`. The GitHub Actions its workflows call are referenced, not copied. ORT and ScanCode are run, not shipped; they are listed in its notices as `separate-program` (`foss/extra-components.json`), to credit them. ORT's SBOM cannot list them: the scan starts them with `docker run`, which no definition file records. Its ledger is **private**, like every product's: its decisions may hold legal assessments, and LGT-REQ-04 already keeps rationale and decider out of every output, so the notices, SBOM and topic list can be public while the reasons stay private. *Done*: `.github/workflows/self-scan.yml` scans the commit it runs on (by hand, and on every tag `v*.*.*`, failing on any undecided topic: `block_at: low`, the strictest setting) with the ledger named by the secrets `SELF_LEDGER_REPOSITORY` and `SELF_LEDGER_KEY`; `package-lock.json` records that Legattice has no npm dependencies; `foss/notices-config.json` makes its `THIRD-PARTY-NOTICES.md` and `foss/notices.json`, which the tests workflow checks on every push. With release 1.0.0, the job `release-files` of `self-scan.yml` attaches the notices and the SBOM (`legattice-all.cdx.json`, with the ledger's decisions) to every release tag, after a passing scan ([Versions](#versions)). | A buyer of the commercial licence, and any user, needs Legattice's own notices and SBOM. It is also the first test of a product with no third-party packages (npm, an empty lock file), and of the classic false positive: the licence texts in `licenses/` are data, not licences of Legattice (an ORT exclude in its `ort.yml`, or one ledger decision). | A ledger repository and two secrets more. A manual run in Legattice reads only the ledger its own secrets name (BL-6): the self-scan therefore has its own secrets, `SELF_LEDGER_REPOSITORY` and `SELF_LEDGER_KEY`. A public ledger would show buyers every decision, but also every reason. |
| BL-15 | **One way to find the ledger, locally and on GitHub**: a single function in Legattice resolves the ledger for every command that reads one (`topics`, `drafts`, `fill-drafts`), in this order: (1) `--ledger <folder>`; (2) a local settings file `<parent folder>/<product>.legattice-settings.txt`, next to the clones and outside every repository, holding one line `ledger = <folder of the ledger clone>` relative to `<parent folder>`; (3) the search for the one folder next to the Legattice clone that holds `ledger/` (`ort.yml` optional). For `topics` only step (1) applies, so a run without a ledger stays possible; `drafts` and `fill-drafts` use all three and, when none gives a ledger, stop with a cheat sheet that shows the file to write. `--ledger` names the `ledger/` folder, as today; `ledger =` in the file names the clone's root, from which Legattice reads `<root>/ledger` (and `<root>/ort.yml` for a future local scan). `<product>` in the file's name is a **name**, not a folder that must exist: the last part of `--product <folder>` when given (resolved first, so `--product .` gives the current folder's name), otherwise, in `drafts`, the repository name in `--repository` (the part after `/`). On GitHub Actions the workflow checks the ledger repository out with the product's secrets (section 3) and passes the folder as `--ledger` to `topics` (step 138 of `scan.yml`): step (1) of the same function, so both environments use one rule; the secrets stay in the workflow, the commands never see them. Neither the file nor Legattice ever stores, prints or logs the ledger repository's `owner/name`. Today: only `drafts` searches; `fill-drafts` needs `--ledger`; `topics` reads `--ledger` or none. | One rule in one place for both environments, instead of each command deciding for itself; several products' ledgers in one parent folder work without typing `--ledger`. | The settings file is matched by the product's name: a product checked out under another folder name needs `--product` or a file of that name. No repository backs the file up. |
| BL-16 | **Finer scan scoping**: splitting the product's own repository by folder across shards ([scan.md](scan.md#8-limits)), telling shipped files apart from uncompiled package files automatically, and filtering Cargo crates by the product's build targets ([topics.md](topics.md#known-limits)). | Avoids one long shard on repositories with copied-in C/C++ and reduces `not-shipped` topics for uncompiled files or unused target crates. | Depends on build-graph and packaging information beyond ORT's static lock-file analysis. |
| BL-17 | *Not confirmed — an option only.* **An action that brings a scan's notices back into the product by pull request** (`blessia-blessini/legattice/notices-pr@v1`): when `compare-additions` finds a change, it copies the scan's `notice-additions.json` into `foss/`, makes the notices from it, commits them to a branch named after the built commit and opens a pull request — reusing one that exists in any state, and saying how to allow pull requests when GitHub refuses ([outputs.md](outputs.md#23-after-a-scan-a-pull-request-opened-by-the-products-own-job)). Lattice does this today in its own job (`notices-to-dev`, about 60 lines). | Every product with a scan needs the same step; each now writes its own, and a fix reaches one product only (LGT-REQ-11). One `uses:` line instead. | **Against, and the main reason:** the rights it needs. It must run with `contents: write` and `pull-requests: write` in the product's repository, and the product must allow GitHub Actions to create pull requests. Legattice's code would then, for the first time, run with write access to a product — whatever the moving tag `v1` names, without the product reviewing it — and the "Legattice only reads" line (section 6) would no longer hold. Also: the branch names, base branches and commit texts each product wants differ, so the action needs many inputs. Without it, a product keeps the step in its own workflow, where its maintainers see what runs with write rights. |
| BL-18 | *Done* with release 1.0.0: **the release's SBOMs and notices in one step** — the `release-files` command (LGT-REQ-24, [notices.md, 6.1](notices.md#61-the-release-files-everything-a-release-attaches-in-one-step)) writes `<name>_<version>_sbom.zip` with every target's SBOM (each combining every package manager and the extra components, with the ledger's decisions) and the CycloneDX files the product adds with `--include`, and a copy of the notices. The system packages inside a bundle come in as their own SBOM (`--include`): the one the `appimage` command writes (LGT-REQ-25, since 1.1.0). Attaching stays one line in the product's release job (`gh release upload`). Legattice's own `self-scan.yml` uses it. | A product gets everything a release attaches from one call; no product writes its own zip or naming, and every product's release looks the same. | Attaching inside Legattice would need `contents: write` in the product (the objection to BL-17), so the product keeps that line. The zip writer is code of Legattice's own (Node built-ins, no dependency). |
| BL-19 | **Check that every shipped package carries the notices**: a command (for example `bundled --product . --package <file>…`) that unpacks each installer the way its platform does — NSIS silent install, MSIX and other zips, `.deb` (`dpkg-deb -x`), AppImage (`--appimage-extract`), `.dmg` (`hdiutil`, read-only) — and checks that the product's licence file and `THIRD-PARTY-NOTICES.md` are inside and byte-identical to the product's copies. Today Lattice does this itself (`scripts/foss/assert-bundled.sh`, its CI step 390, after BL-12 the last FOSS check kept in Lattice). | Every product that ships installers must prove its notices reach the user (Lattice REQ-LTTCE-FOS-00001); one implementation instead of one per product (LGT-REQ-11). | Unpacking depends on the platform: the command must run on the product's Windows, macOS and Linux build machines, and Legattice's own tests run on Linux only today — it needs a test matrix of its own first. An NSIS silent install registers an uninstall entry, so it stays a CI-only step. |
