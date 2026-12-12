# legattice

<!-- Section numbers (keep them): every heading from ## to ###### carries its number, in order:
"## 1. Title", "### 1.1 Title", "#### 1.1.1 Title", up to "###### 1.1.1.1.1 Title". Whoever adds,
removes or moves a section, a person or an AI agent, renumbers the headings and updates every link to
their anchors (for example #4-licensing), in this file and in the files that link here.
test/docs/headings.test.mjs checks the numbering. -->

Third-party Free and Open Source Software (FOSS) notices and package scans — **shallow notices**
from lock files alone, or **deep scans** with human decisions tracked in a ledger.

A product that ships open-source packages must pass on their licences and copyright lines (its
third-party notices). Give Legattice a product (its Git repository, at a tag, branch or commit) and
it produces those notices, a Software Bill of Materials (SBOM: a machine-readable list of the
product's packages, versions and licences, in the standard CycloneDX format; only when the product's
workflow asks for it: [when](docs/outputs.md#11-when-an-sbom-is-produced)), and a list of
**open topics**: the findings a machine cannot settle — a package that declares no licence, a
declared licence that is not permissive, or a licence found in a package's files that the package
does not declare ([which and why](docs/topics.md)). A person closes each topic with a written
decision, kept in a Git repository of the product's own (its **ledger repository**) and approved like
any other change. A closed topic reopens on its own when the evidence it was decided on changes, or
when its decision expires.

**Two modes:**

- **Shallow notices** (`blessia-blessini/legattice@v1` or the local `notices` command): builds
  `THIRD-PARTY-NOTICES.md` and `foss/notices.json` from lock files (`Cargo.lock`,
  `package-lock.json`), an optional [licence policy](docs/notices.md#21-the-policy-file), and
  [`extraComponents`](docs/notices.md#22-components-no-lock-file-lists) for what no lock file lists — no scan, no ledger repository, no
  secrets. Only [section 1](#1-use-it) (and `foss/notices-config.json`) is needed.
- **Deep scan and notices** (the reusable workflow `scan.yml@v1` + ledger repository + `notices`): runs ORT and ScanCode
  over every package file, tracks undecided findings (**open topics**) in your **ledger repository**,
  and feeds human decisions back into **deep notices** via `notice-additions.json`, a file the scan writes. Sections 2.1 to
  2.5 set it up.

The scanning itself is done by two existing open-source tools, run as separate programs: the
[OSS Review Toolkit (ORT)](https://github.com/oss-review-toolkit/ort), which finds a product's
packages, and [ScanCode](https://github.com/aboutcode-org/scancode-toolkit), which searches their
files for licences and copyrights. Legattice adds the part around them: the product definition, the
ledger of decisions, the notices, and the follow-up.

Legattice grew out of the FOSS compliance tooling of
[Lattice](https://github.com/blessia-blessini/lattice), a desktop Markdown editor whose Rust and npm
build is Legattice's first user and where most examples in these docs come from.

**Where do I start?**

- **Shallow notices (from the lock files only):** [section 1](#1-use-it), then
  [docs/notices.md](docs/notices.md), sections 1 and 2, to write the settings file.
- **Deep scan and notices (the full setup):** [section 2](#2-concepts-and-setup), from 2.1 to 2.5 in
  order; then [docs/scan.md](docs/scan.md) (how a scan runs), and when the first scan lists open
  topics, [docs/topics.md](docs/topics.md) and [docs/ledger.md](docs/ledger.md).
- **Where the outputs are, and how they get into my repository** (notices, SBOM, the pull request
  after a scan, with Lattice as the example): [docs/outputs.md](docs/outputs.md).
- **The big picture** (what depends on what): [docs/requirements.md](docs/requirements.md), sections
  1 to 3. For an AI agent working in a product that uses Legattice: [docs/agents.md](docs/agents.md).

## 1. Use it

In a product's GitHub workflow, after checking the product out (and, for npm, installing its packages
with `npm ci --ignore-scripts` — Legattice only reads the installed files, so no package's install
script needs to run), to write or check its third-party notices:

```yaml
- uses: blessia-blessini/legattice@v1
  timeout-minutes: 350   # see below
  # with:
  #   check: 'true'   # in Continuous Integration (CI): write nothing, fail when committed notices are out of date
```

- **Package managers:** Cargo (`Cargo.lock`) and npm (`package-lock.json`); anything no lock file
  lists goes into a JSON file the settings name (`extraComponents`).
- **Needs:** a settings file `foss/notices-config.json` in the product — its name, its licence and
  which lock files to read ([how to write it](docs/notices.md#2-the-settings-file)); for Cargo,
  `cargo` on the PATH; for npm, the packages installed.
- **Writes:** `THIRD-PARTY-NOTICES.md` (the Markdown file for users) and `foss/notices.json`
  (machine-readable JSON for downstream policy checks; see [docs/notices.md](docs/notices.md#3-noticesjson)),
  at paths set in the settings file, into the job's checkout of the product. They are gone when the
  job ends, unless the workflow commits them, opens a pull request with them, or uploads them
  ([how](docs/outputs.md#2-bringing-them-into-the-product)). The
  usual way: make them on your machine ([section 2.4](#24-local-on-your-machine)), commit them, and
  run the action in Continuous Integration (CI) with `check: 'true'`, which writes nothing and fails
  the build when the committed files are out of date.
- **Shallow notices need no secrets** and no ledger repository. Without a deep scan, though, the
  notices miss licences found only inside packages ([section 2.5](#25-the-first-run-step-by-step)).
- **Time limit:** 350 minutes, the longest a GitHub job may run (360) less a margin. The notices
  themselves usually need minutes, but on a runner without a cache `cargo metadata` first downloads
  every crate source a large product ships; a limit must fit the slowest real run, never cut it short.

The deep scan is the reusable workflow `scan.yml` (**Scan (ORT)** in GitHub Actions), called as a job
of its own: `uses: blessia-blessini/legattice/.github/workflows/scan.yml@v1`. Its inputs, the secrets
and a full example: [scan.md](docs/scan.md#5-called-from-a-products-build). Versions:
[docs/requirements.md](docs/requirements.md#versions).

>**Status:** version 1.0.0, the first release, for products whose package managers are Cargo and
> npm. Legattice scans itself on every release. Still to come: more package managers, a checked local
> and offline use, private products, and the scan's own SBOM taking the ledger's decisions (backlog in
> [docs/requirements.md](docs/requirements.md#7-backlog--possible-improvements)). Nothing
> to install: a product calls Legattice. The workflow **Scan (ORT)** finds a product's package
> managers by itself and spreads the ScanCode work over many jobs at once ([how it works](docs/scan.md)),
> then lists the **open topics** — the findings a person must decide ([which and why](docs/topics.md)) —
> and checks them against the **ledger**, the decisions people wrote down ([how](docs/ledger.md)).
> The action **Legattice third-party notices** (command `notices`) writes a product's third-party
> notices from its lock files and those decisions ([how](docs/notices.md)); the command `gate`, the
> **licence gate**, fails a product's build when something it ships does not pass its policy
> ([how](docs/notices.md#5-the-licence-gate)); the command `sbom` writes an SBOM per build target with
> those decisions ([how](docs/notices.md#6-the-sbom)), `release-files` puts them with the notices into one
> zip for a release ([how](docs/notices.md#61-the-release-files-everything-a-release-attaches-in-one-step)), `audit` runs the audit tools and sorts a product's known
> vulnerabilities by what blocks a release ([how](docs/notices.md#7-the-vulnerability-audit)), and `appimage` checks a built
> Linux AppImage against the system packages the product reviewed ([how](docs/notices.md#8-the-check-of-a-built-linux-appimage)).
>
> Legattice reports what the tools find and what people decided. It does not give legal advice;
> licence decisions stay with a qualified person.


## 2. Concepts and setup

This section sets up the second of the [two modes](#legattice) described at the top of this page,
**deep scan and notices**; shallow notices need only section 1.

### 2.1 Three repositories

| Repository | Holds | Visibility |
| :--- | :--- | :--- |
| the **product** | its code, lock files, and its settings in `foss/` (`notices-config.json`) | any for shallow notices; public for the deep scan today (private products are not yet supported) |
| **Legattice** (this one) | the scan workflow, the notices action, the commands in `src/` | public; never copied into the product |
| the **ledger repository** | one per product: `ledger/` (one file per decision a person made) and `ort.yml` (what the product does not ship, in [ORT's format](docs/ledger.md#the-ledger-repository)) | may be private |

Why a repository of its own for the decisions: why a topic was decided, and who decided, may be worth
keeping private while the product and its scan are public. Keep private reasons only in
`ledger/*.json` (`rationale`, `decidedBy`; see [a decision](docs/ledger.md#a-decision)), never in `ort.yml`: ORT copies the whole `ort.yml`,
comments included, into the scan's results, which a public product's run lets anyone download
([PRIVACY.md](PRIVACY.md#where-scan-data-stays-at-rest)). To start,
`ledger/` holds only a `README.md` (Git keeps no empty folder). A product that excludes nothing from
the scan leaves `ort.yml` out and calls the scan workflow with input `repository_config: ''`
(otherwise the scan stops when looking for `ort.yml`; see
[scan.md](docs/scan.md#5-called-from-a-products-build)).



### 2.2 Three ways to call Legattice

| Way | What it does | Runs where | The call |
| :--- | :--- | :--- | :--- |
| **Notices action** | writes or checks the product's third-party notices | a step in one of the product's jobs | `uses: blessia-blessini/legattice@v1` |
| **Commands, local** | the same `notices` command, the `gate` licence check, plus `drafts` and `fill-drafts`, which put a scan's open topics into your ledger clone as files to decide | PowerShell 7 or bash on your machine, in the product's folder, with Legattice cloned beside it ([2.4](#24-local-on-your-machine)) | `node ../legattice/src/scan/cli.mjs notices --product .` (the action's `notices`, run locally) |
| **Scan (ORT)** (reusable workflow) | ORT and ScanCode over the product, the open topics, checked against the ledger | a job of its own in the product's workflow, spread over many GitHub jobs | `uses: blessia-blessini/legattice/.github/workflows/scan.yml@v1` |

A workflow or action call always names a version tag (`@v1`), never `@main`
([versions](docs/requirements.md#versions)). For the same reason, a local clone checks out the tag:
`git clone --branch v1 https://github.com/blessia-blessini/legattice.git`.

### 2.3 What to set up, and where

| What | Where | Needed for |
| :--- | :--- | :--- |
| `foss/notices-config.json` | the product | shallow and deep notices ([settings](docs/notices.md#2-the-settings-file)) |
| `ledger/` and `ort.yml` | the ledger repository | the deep scan ([ledger](docs/ledger.md#the-ledger-repository)) |
| a read-only **deploy key** (public half) | the ledger repository → Settings → Deploy keys | the deep scan |
| two secrets: the ledger repository's `owner/name` and the deploy key's private half ([section 3](#3-secrets-to-set)) | the product → Settings → Secrets → Actions | the deep scan |
| `permissions:` `contents: read` and `actions: read` on the calling job (a `permissions:` block sets every scope it does not list to none) | the product's workflow | the deep scan (it checks the product out and reuses earlier results) |
| nothing | Legattice | — no GitHub environments, no repository variables, nothing installed (section 3's last row, and the environment `release` that Legattice's own release asks to approve, are for Legattice's own maintainers, or a fork) |

Shallow notices need only the first line. The step-by-step order for the full setup:
[attaching a product](docs/requirements.md#3-attaching-a-product).

### 2.4 Local, on your machine

Needs **Node.js 24** or later; nothing else is installed. Clone the three repositories side by side
(Legattice at its tag, section 2.2), then work in the product's folder, in PowerShell 7 or bash
(`notices` runs in any terminal; `drafts` prints a `cd '...' && ...` line that cmd and Windows
PowerShell 5.1 cannot run). The commands below are written for the product's folder. A scan's
**cheat sheet** — the "What to do now" section at the end of its job summary on GitHub, with the run's
values filled in (section 2.5) — prints them for the parent folder (`node legattice/src/...`, without
`../`), and says so:

```text
<parent folder>/
  <product>/              cd here
  legattice/              called by path, never changed
  <ledger repository>/    the product's decisions
```

- `node ../legattice/src/scan/cli.mjs notices --product .` — the notices, as the action writes them.
  Offline for npm once `node_modules` is installed. For Cargo it runs `cargo metadata`, which may still
  reach the network today; to keep it offline set `CARGO_NET_OFFLINE` to `true` (bash: `export CARGO_NET_OFFLINE=true`,
  PowerShell 7: `$env:CARGO_NET_OFFLINE = 'true'`).
- `node ../legattice/src/scan/cli.mjs gate --product .` — the licence gate over the notices just written: it fails
  on a component the policy does not allow ([notices.md, 5](docs/notices.md#5-the-licence-gate)).
- `node ../legattice/src/scan/cli.mjs drafts --run <run id> --repository <owner>/<product repository>`
  — downloads a scan run's open topics into your ledger clone, one file per topic to decide (needs
  `gh`, logged in, and the network). `--repository` is the repository the scan ran in: the product's.
  The ledger clone is found by itself as the one folder beside `legattice` that holds a `ledger/`
  folder (`ort.yml` is optional); with several ledger clones, add `--ledger <ledger clone>/ledger`.
  The cheat sheet prints this line with its values filled in; typed by hand, the run id is the number
  at the end of the run's address (`…/actions/runs/<run id>`).
  `node ../legattice/src/scan/cli.mjs fill-drafts --drafts <downloaded drafts> --ledger <ledger clone>/ledger --out-dir <ledger clone>/ledger`
  does the same from a drafts folder already downloaded (for example `./results/topics/drafts`;
  `--ledger` reads earlier decisions and `--out-dir` sets where the completed drafts are written).
  Deciding, committing and re-running: [ledger.md](docs/ledger.md#how-a-topic-is-closed).
- The scan itself runs only on GitHub Actions today; a local scan is a possible future addition,
  not yet built.

### 2.5 The first run, step by step

**For deep notices: scan first, then make the notices.** If you want **shallow notices** only (from
the lock files, with no scan), [section 1 (`## 1. Use it`)](#1-use-it) is all you need — skip the
steps below. Without a deep scan, though, notices miss what only ScanCode finds *inside* packages —
code or fonts under a licence the package does not declare. Those reach **deep notices** only after a
person decides them in the ledger ([notice additions](docs/notices.md#4-notice-additions)). Deep
notices for a release therefore come after the first scan:

1. **Set up** what [section 2.3](#23-what-to-set-up-and-where) lists, and add the scan job to the
   product's workflow (YAML in [scan.md](docs/scan.md#5-called-from-a-products-build)). To be able to
   start it by hand, that workflow needs `workflow_dispatch:` among its `on:` triggers.
2. **Run the first scan**: start that workflow — from its page on GitHub (**Actions** → the workflow →
   **Run workflow**), or with `gh workflow run <workflow file> -R <owner>/<product repository>` in any
   terminal. The first scan scans every package and can take hours (for one desktop app with Rust
   and npm packages, about 170 minutes of scanning, spread over 16 parallel jobs); later scans reuse
   its results and scan only what changed.
3. **Decide the open topics.** When topics are open, the **merge** job's summary (the final job of
   the scan, [scan.md](docs/scan.md#1-the-three-kinds-of-job)) lists them and ends with the **cheat
   sheet**: the `drafts` command with the run's values filled in. `drafts` puts one file per topic
   into your ledger clone and prints the line to commit and push them once decided
   ([ledger.md](docs/ledger.md#how-a-topic-is-closed)). With the scan input `block_at` set (`high`,
   `medium` or `low`; [severities](docs/topics.md#how-urgent)), the scan's last job **fails on
   purpose** while an undecided topic reaches that severity — after writing the topic list and the
   cheat sheet.
4. **Re-run the failed jobs** (the cheat sheet's last line). The scan reads the new decisions and
   passes when no undecided topic reaches the severity set by `block_at`. (When `block_at` is `none`,
   the run does not fail, so start a fresh scan after committing your decisions instead.)
5. **Make deep notices with the decisions**, once, in a job that runs after the scan job
   (`needs: foss-scan`, matching the scan job id in your workflow):

   ```yaml
   foss-notices:
     needs: foss-scan
     runs-on: ubuntu-latest
     timeout-minutes: 350
     steps:
     - uses: actions/checkout@v6
     # For an npm product, also install production dependencies:
     # - run: npm ci --ignore-scripts
     - uses: actions/download-artifact@v8
       with:
         name: ${{ needs.foss-scan.outputs.results_artifact }}
         path: results
     - uses: blessia-blessini/legattice@v1
       timeout-minutes: 350
       with:
         additions: results/topics/notice-additions.json
     - name: Copy notice additions into foss/
       run: cp results/topics/notice-additions.json foss/notice-additions.json
     # Upload the three updated files so you can commit them (or open a pull request instead):
     - uses: actions/upload-artifact@v7
       with:
         name: notices-update
         path: |
           foss/notice-additions.json
           THIRD-PARTY-NOTICES.md
           foss/notices.json
   ```

   Only pass the `additions` input in a job that downloaded the scan's results (the file must exist).
   Commit the three files (`foss/notice-additions.json`, `THIRD-PARTY-NOTICES.md`, and
   `foss/notices.json`, or the paths your settings name) into the product's repository — either from
   the uploaded artifact or via a pull request the job opens.

   Every other run of the action — on your machine, or in CI with `check: 'true'` — leaves out the
   `additions` input: it then reads the committed `foss/notice-additions.json`
   ([notices](docs/notices.md#4-notice-additions)).

Each later scan repeats step 2; steps 3 and 4 only when new or changed findings open topics; and
step 5.


## 3. Secrets to set

Only for the deep scan (`scan.yml`, and **Scan (ORT)** or the maintainer **Trial run** started by
hand — see [docs/requirements.md](docs/requirements.md#4-running-a-scan)). A product's ledger lives
in a repository of its own, which may be private
([the ledger repository](docs/ledger.md#the-ledger-repository)); the scan reads it with a read-only
deploy key.

| Repository | What to set | Why |
| :--- | :--- | :--- |
| the **ledger repository** | a **deploy key**, read-only (the public half of the key pair) | lets the scan read the ledger and `ort.yml`, and nothing else |
| the **product** (calling the scan from its build) | secret `LEGATTICE_LEDGER_REPOSITORY` — the ledger repository, `owner/name` | passed to `scan.yml` as `ledger_repository`; a secret so a public log shows `***` |
| the **product** | secret `LEGATTICE_LEDGER_KEY` — the private half of the deploy key | passed to `scan.yml` as `ledger_key` |
| **Legattice** — only for its own maintainers, or in a fork; a product calling the scan skips this row | `LEGATTICE_LEDGER_REPOSITORY` and `LEGATTICE_LEDGER_KEY` (for manual **Scan (ORT)** / **Trial run**); `SELF_LEDGER_REPOSITORY` and `SELF_LEDGER_KEY` (for **Self-scan**) | read directly by those workflows |

The product may name its two secrets as it likes; it maps them onto `ledger_repository` and
`ledger_key` in its call ([how](docs/scan.md#5-called-from-a-products-build)). Without them the scan
has no ledger repository to read: with the default `repository_config: ort.yml` it stops at its step "Check out the ledger" and says so. The
commands to create the key and set both secrets, for PowerShell 7 and bash, are in
[docs/ledger.md](docs/ledger.md#the-ledger-repository).


## 4. LICENSING

Legattice is dual-licensed. Its copyright holder, Blessia Blessini, owner of blessini.com — called
**the publisher** in this README and in [PRIVACY.md](PRIVACY.md), **the Maintainer** in the
[Contributor Licence Agreement](CLA.md), and "Owner of blessini.com (a.k.a Blessia)" in the source
files' copyright lines — offers it under your choice of:

1. **The GNU Affero General Public License, version 3 or (at your option) any later version**
   (AGPL-3.0-or-later, see [LICENSE](LICENSE)) — free of charge, for any purpose: personal,
   open-source **and commercial** use, in an organisation of any size. In return, the AGPL's
   conditions apply. In short: if you distribute Legattice or a modified version of it, you pass on
   the same freedoms and make the corresponding source code available; if you modify Legattice and
   let others use your version over a network, you offer them its source code. The
   [LICENSE](LICENSE) text is binding; this summary is not.

2. **A commercial licence** — for anyone who wants to use, modify, embed or distribute Legattice
   without the AGPL's conditions, for example inside a proprietary product, on the terms below.
   Contact `blessia AT blessini.com`.

### 4.1 COMMERCIAL LICENCE — TERMS

The commercial licence only frees its holder from the AGPL's obligations. **Using Legattice under the
AGPL never needs it**, for an organisation of any size: whoever keeps the AGPL's conditions uses
Legattice free of charge, for as long as they like, and keeps everything it produced.

| Who may hold the commercial licence | Fee |
|---|---|
| The person or organisation maintaining an **open-source project**, for that project only | none |
| A **small organisation** | none |
| Any other **organisation** | a yearly fee, stated in the offer |

**How is a commercial licence granted?** Every commercial licence, a free one too, is granted by a written agreement. For an
offer and the agreement, contact `blessia AT blessini.com`. The agreement, not this summary, is
binding. A commercial licence belongs to its holder alone: it cannot be transferred or sublicensed.
Whether the holder may embed Legattice in its own product and pass that product on is stated in the
agreement. A free commercial licence never allows passing Legattice on. A free commercial licence
runs for one year and is renewed on request while its holder still qualifies. The reports Legattice
produced under a commercial licence (notices, SBOMs, topic lists) may be kept and used after it ends.

**Can an organisation try the commercial licence first?** An organisation may try the commercial licence free of charge for 3 months, from the
day the agreement for the evaluation starts. The reports Legattice produced in that time may be kept
and used, also after the evaluation ends. An evaluation is open only to an organisation that has not
held a commercial licence, nor started an evaluation, in the 3 years before. Using Legattice under
the AGPL does not count as either.

**What does the commercial licence not include?** The commercial licence comes without warranty and without liability, as far as the
law allows, and includes no support; support is offered separately.

**What do the terms below mean?**

- **Open-source project**: a product **all** of whose source code is published, for anyone to read,
  under licences approved by the Open Source Initiative (for example MIT, Apache-2.0, GPL), on GitHub
  or anywhere else. A product with closed parts (for example an open core with closed extensions) is
  not one.
- **Organisation**: a company, an individual, a non-profit, a university or a public body, together
  with every entity that directly or indirectly controls it, is controlled by it, or is under common
  control with it. *Control* means more than half of the shares or the votes, or the power to direct
  its management.
- **Small organisation**: an organisation with fewer than 100 people, counted over the whole
  organisation as defined above: its employees and the people working for it under another contract
  (for example contractors), counted as full-time equivalents and averaged over the 12 months before
  the agreement is made or renewed, or since the organisation was formed, if that is shorter. An
  individual counts as one.
- **Running Legattice for someone else** (for example a consultancy for a client's product): a licence
  free of charge needs the organisation running Legattice to be a small organisation, and the product
  to be an open-source project or owned by a small organisation. Otherwise the agreement states who
  needs a paid licence. The person or organisation maintaining an open-source project is covered by
  the first row of the table for that project, whatever its size.

The tools Legattice runs (ORT, ScanCode and their dependencies) are separate programs under their
own licences; Legattice does not include them.

### 4.2 YOUR REPORTS

The AGPL covers Legattice itself, not the reports it produces for your product.

**Additional permission under section 7 of the AGPL — generated reports.** When Legattice produces
a report for a product (for example a third-party notices document, a bill of materials or a list
of open topics), it may copy parts of its own templates or other code into that report. As a special
exception, the copyright holder gives you permission to use, copy, modify and distribute those
copied parts, as part of the generated report, under terms of your choice; the AGPL's conditions do
not apply to the report because of them. This exception does not apply to Legattice itself or to
any modified version of Legattice. If you modify Legattice, you may extend this exception to your
version, but you are not obliged to do so; if you do not wish to, delete this exception statement
from your version.

**The reports are yours.** The publisher claims no rights in the reports Legattice produces for your
product — notices, bills of materials, topic lists, audit results and the other files it writes —
whether you use Legattice under the AGPL or under the commercial licence, and also after a commercial
licence has ended. What a report reproduces from the components it describes — their licence texts
and copyright notices — stays under those components' licences, and that is the reason a report
reproduces it.


### 4.3 TRADEMARKS

LEGATTICE (tm) is a trademark of the owner of blessini.com. Neither the AGPL nor the commercial
licence grants any right to use it (for the AGPL: an additional term under its section 7(e)). Saying
truthfully that a product uses Legattice, or that a version is based on it, needs no such right.

Whoever distributes a modified version of Legattice, or lets others use one over a network, must mark
it as different from the original and must not present it as Legattice (for the AGPL: an additional
term under its section 7(c)). A private clone or fork that is not distributed and not offered to
others over a network, and a public fork used only to propose changes to Legattice, are not affected.

An **unmodified copy** is not a modified version: a fork kept only so that your workflows call a
version that cannot change under them may keep the name and needs no marking, as long as nothing in it
is changed. A public fork is still a distribution under the AGPL: keep its `LICENSE` and the headers.
To call a fixed version without any copy, a workflow can also name a commit
(`blessia-blessini/legattice/.github/workflows/scan.yml@<commit SHA>`): unlike a tag, a commit cannot be
moved.

### 4.4 PRIVACY

Legattice runs in your own workflows or on your own machine; its publisher receives nothing from your
runs. What a run processes, where the scan's stored results (the ORT store `ort-store_<owner>_<name>`
and other workflow artifacts) stay at rest on GitHub, which services a run talks to, and what happens
to the data of contributors and of people who write to the publisher:
[PRIVACY.md](PRIVACY.md#where-scan-data-stays-at-rest). The publisher is named at the start of
section 4.

### 4.5 CONTRIBUTING

Because Legattice is offered under two licences, contributions can only be accepted under terms
that allow them to be offered under both: the [Contributor Licence Agreement](CLA.md). You keep the
copyright in your contribution. Please open an issue before preparing a pull request; the steps are
in [CONTRIBUTING.md](CONTRIBUTING.md).


## 5. Acknowledgements

Legattice builds on the work of these open-source projects and services (run as separate programs or
referenced by workflow, never bundled into Legattice's source code except for standard licence texts
in `licenses/`):

- [OSS Review Toolkit (ORT)](https://github.com/oss-review-toolkit/ort) (Apache-2.0) — package
  discovery, scanning orchestration, and CycloneDX / WebApp reporting.
- [ScanCode Toolkit](https://github.com/aboutcode-org/scancode-toolkit) (Apache-2.0 for code,
  CC-BY-4.0 for licence data) and [ScanCode LicenseDB](https://scancode-licensedb.aboutcode.org/) —
  file-level licence and copyright scanning and licence text references.
- [SPDX License List](https://spdx.org/licenses/) — the standard licence texts kept in `licenses/`,
  except the `LicenseRef-scancode-*` ones.
- [ScanCode LicenseDB](https://scancode-licensedb.aboutcode.org/) (CC-BY-4.0, by nexB) — the source
  of `licenses/LicenseRef-scancode-alliance-open-media-patent-1.0.txt`, which Legattice ships; it is
  also listed in Legattice's own [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
- [Node.js](https://nodejs.org/) — runtime for Legattice's own commands (built-in modules only).
- The official GitHub Actions used by the workflows: `actions/checkout`, `actions/setup-node`,
  `actions/upload-artifact`, `actions/download-artifact`, and `actions/cache`.
