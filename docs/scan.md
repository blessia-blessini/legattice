# How a scan runs

<!-- Section numbers (keep them): every heading from ## to ###### carries its number, in order:
"## 1. Title", "### 1.1 Title", "#### 1.1.1 Title", up to "###### 1.1.1.1.1 Title". Whoever adds,
removes or moves a section, a person or an AI agent, renumbers the headings and updates every link to
their anchors (for example #5-called-from-a-products-build), in this file and in the files that link
here. test/docs/headings.test.mjs checks the numbering. -->

The workflow **Scan (ORT)** (`.github/workflows/scan.yml`) finds out what a product is made of and
which licences each part carries. It uses the
[OSS Review Toolkit (ORT)](https://github.com/oss-review-toolkit/ort), a separate program, and
[ScanCode](https://github.com/aboutcode-org/scancode-toolkit) inside it, which reads every file of
every package for licence and copyright texts.

ScanCode is slow: in [Lattice](https://github.com/blessia-blessini/lattice) (a desktop Markdown
editor with Rust and npm packages, the first product to use Legattice and the source of the examples
below), npm packages alone took 74 minutes in one job. So the scan is cut into pieces that run side
by side, up to 18 jobs at once.

## 1. The three kinds of job

```
 broker (1 job)                         what is there, and who scans what
   │  1. ask ORT which package managers the product uses
   │  2. let ORT list every package, once per package manager
   │  3. guess how long each piece takes
   │  4. share the pieces out: N lists of about equal length
   │
   ├──► shard 1 ─┐
   ├──► shard 2 ─┤                      N jobs at once, each scans its list
   ├──►  ...    ─┤
   └──► shard N ─┘
                 │
 merge (1 job)  ◄┘                      put it together
      5. one ORT scan per package manager, from the stored results
      6. scan whatever a shard did not deliver
      7. write down how long everything took (for the next guess)
      8. list the open topics: what a person must decide (docs/topics.md),
         after the decisions already made (docs/ledger.md)
      9. write the reports, per package manager: an SBOM and a web page, to look
         at, not to ship (the SBOM to ship: docs/outputs.md, 1.1)
         (third-party notices are generated separately: docs/notices.md)
```

**Nothing is assumed about the product.** The broker does not know beforehand whether it scans
Rust, JavaScript or C++: ORT looks for the files that define packages (`Cargo.toml`,
`package.json`, `conanfile.txt`, …) and names the package managers it found. Files that no package
manager owns — for example C or C++ sources copied into the repository — belong to a project ORT
calls *Unmanaged*, and are scanned with the product's own files.

## 2. The pieces

A piece ("work unit") is one of:

- **a package** — one npm package, one Rust crate, one Conan package, … ORT can be told to scan any
  selection of packages, so packages can go to any shard;
- **the product's own repository** — everything that is not a package: the product's own code,
  and copied-in C/C++ that nobody declared. ORT scans it as one block; it cannot be split today.

A workflow that calls the product's own workflows or actions (`uses: ./…`) makes ORT list the
product's own repository at the scanned commit as a package too. It is not scanned as one (`skip-own`
in the merge job; the plan leaves it out): its code is already the piece above, and ORT may look for it
at a folder of the job instead of the repository (Legattice's own `./legattice/.github/actions/ledger`)
and fail. The merge job's summary names it.

C/C++ that comes through Conan or Bazel, or that is declared in an SPDX document file, is a package
and is spread like any other.

## 3. How long will a piece take?

The broker guesses, best guess first:

| What it knows                                                                    | Guess                                                                                                                                                      |
| -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| scanned in an earlier run, result still stored                                   | a lookup: 2 seconds                                                                                                                                        |
| the size of the package's source archive                                         | seconds per MB, measured on earlier runs of the same package type (until there are 20 measurements: 5 s + 43 s per MB, measured on Lattice's npm packages) |
| the product's repository, scanned before at another version                      | as long as last time                                                                                                                                       |
| nothing (for example a Git repository, whose size is unknown until it is cloned) | 5 minutes                                                                                                                                                  |

The sizes are asked from the registries before scanning (a request for the first byte only; the
answer names the whole size).

Then the longest piece goes to the emptiest shard, again and again ("longest first"). The result
is close to the best possible split. No shard can finish sooner than the single longest piece —
for Lattice that is `mermaid`, about 13 minutes.

The broker opens fewer shards than allowed when there is little to do: a shard costs 2–3 minutes
just to start ORT, so it gets at least 5 minutes of work. Looking up a stored result is not work:
a run where everything is stored gets one shard.

**A wrong guess costs time, never results.** The merge job scans the whole product again, reading
every result the shards stored, and scans by itself anything that is missing — a shard that failed,
or ran out of time. Its job summary says how many pieces that were.

**An incomplete scan fails.** ScanCode may spend 10 minutes on one file. If a file still runs out of
time, or ScanCode reports any other error, the merge job fails and its results are not kept.

## 4. What is kept between runs

Every clean scan leaves one artifact behind, the **store** `ort-store_<owner>_<name>` of the scanned
product (e.g. `ort-store_blessia-blessini_lattice`), and the next scan of the same product in the same
repository takes it up — from any branch or tag. A repository that scans several products (Legattice:
a manual run for a product, and its self-scan) keeps one store per product, so none takes up or hides
another's. (A GitHub cache would not do: it belongs to the
branch or tag that saved it, so every new release tag started empty.)

| In the store                                                    | For                                                  |
| --------------------------------------------------------------- | ---------------------------------------------------- |
| `cache/`: scan results, file lists, licence-file archive, package origins | a piece scanned once is never scanned again |
| `timings/`: how long each piece took, and its size              | better guesses next time                             |
| `store.json`: the ORT version and ScanCode options that made it, and the run | deciding whether the results still fit  |

The store holds everything its run knew: the store it started from plus what it scanned itself. A
re-run of the same run replaces its store. GitHub keeps an artifact 90 days at most; timings not seen
for 180 days are dropped.

**Which store is used.** The broker asks GitHub for the newest store of the product in the repository and
takes it only from a run of that repository started by a push, by hand or by schedule — never from a
fork or a pull request, whose author could put anything in it. It checks at most the 10 newest. The
shards and the merge job then download that same store, so all jobs work from one snapshot.

### 4.1 When everything is scanned again

When no store can be used, the scan is much longer. The broker then puts a warning on the run
("Full scan") and a section **Earlier scan results** in its job summary, naming the reason:

| Reason                                    | What happened                                                                 |
| ----------------------------------------- | ----------------------------------------------------------------------------- |
| no earlier scan results were found        | the repository's first scan, or none was kept                                 |
| a scan of everything was asked for by this run | input `fresh` (a product's workflow may expose this under its own name): no store is looked for (on purpose); the new results are kept as usual |
| the earlier scan results have expired     | no scan for more than 90 days                                                 |
| … come from runs that are not trusted     | only stores of forks or pull requests, or none among the 10 newest from a trusted run |
| … could not be looked up                  | the GitHub API failed; for a calling workflow, usually `actions: read` not granted |
| … could not be downloaded                 | the store was found, but the download failed                                  |
| … carry no `store.json` this version can read | a store of an older or newer format                                       |
| … were made with ORT X                    | ORT was updated: its findings may differ, so nothing is reused (on purpose)   |
| … were made with other ScanCode options   | an option that changes the findings was changed: nothing is reused (on purpose) |

Short of that, the scan plan says **Most of this scan is new work** when a store was used yet more
than half the pieces are new (for example many updated dependencies). The merge job's summary then
says how many results this run scanned and how many came from earlier runs.

A failed lookup or download never fails the scan: it only makes it slower.

## 5. Called from a product's build

A product can run the scan inside its own build, so a release waits for it. The workflow is a
reusable one:

```yaml
foss-scan:
  permissions:
    contents: read
    actions: read   # find and download the store of earlier results
  uses: blessia-blessini/legattice/.github/workflows/scan.yml@v1   # a version tag, never a branch (requirements.md#versions)
  with:
    repository: ${{ github.repository }}   # the product itself
    ref: ${{ github.sha }}
    repository_config: ort.yml   # paths in the ledger repository
    ledger: ledger
    block_at: medium
  secrets:
    ledger_repository: ${{ secrets.LEGATTICE_LEDGER_REPOSITORY }}   # owner/name, masked in the log
    ledger_key: ${{ secrets.LEGATTICE_LEDGER_KEY }}                 # read-only deploy key
```

The ledger and the repository configuration come from the product's ledger repository, which may be
private ([ledger.md](ledger.md#the-ledger-repository)). The paths `ledger` and `repository_config`
(by default `ledger` and `ort.yml`) are inside that repository. Without the two secrets both are read
from Legattice's own checkout, at the paths given; Legattice holds no product's ledger any more.

**The caller must grant `contents: read` and `actions: read`.** A called workflow cannot have more permissions than its
caller; GitHub does not start it otherwise.

| Input | Default | What |
|---|---|---|
| `repository` | (required) | the product's public repository, `owner/name` |
| `ref` | (required) | the tag, branch or commit to scan |
| `repository_config` | `ort.yml` | ORT's repository configuration (what the product does not ship), a path in the ledger repository; `''` for none |
| `ledger` | `ledger` | the folder of decisions in the ledger repository; `''` for none |
| `block_at` | `none` | `high`, `medium` or `low`: the scan fails while an undecided topic reaches that severity (the reports are still written) |
| `package_managers` | `''` | empty: ORT finds them; or a list of ORT's names such as `Cargo,NPM`; a run with `''` writes the ones it found to `managers.txt` in its `plan` artifact |
| `shards` | `16` | the most scan jobs running at once, 1 to 18 |
| `scan` | `true` | `false`: no ScanCode, only the package list and reports |
| `fresh` | `false` | `true`: scan everything again, without the results of earlier runs |

`results_artifact` (output) names the artifact with the
results, among them `topics/topics.md` and `topics/notice-additions.json`; it belongs to the calling
run. With `block_at`, the job fails while undecided topics reach that severity; decide them in the
ledger and use **Re-run failed jobs** on the calling run. Re-running failed jobs reuses the scan
plan and shards' results for 7 days (their retention in `scan.yml`); after that, start a fresh scan
instead, which takes up the store saved before `block_at` failed.

Differences from a manual run started in Legattice's own repository (**Actions → Scan (ORT)**):

- **Legattice's code comes from the commit the called tag (`v1`) names when the run starts**, the
  same commit in every job and in a re-run. (Run here, it is the commit the run was started on.) **The ledger comes from its repository's default branch**, checked out
  when each job starts, so a re-run reads the decisions made in between.
- **The store is the caller's**: the store artifact belongs to the calling run, so a product's
  first call finds none and scans everything (with 16 shards for Lattice, about 170 minutes of
  scanning spread over them). Each later call takes up the store of the one before, also across
  release tags.

## 6. Scanner versions and pinning

- **ORT `97.2.0`** — run directly from the container image `ghcr.io/oss-review-toolkit/ort`, pinned
  by its immutable `@sha256:…` digest in `.github/workflows/scan.yml` (Legattice invokes the ORT
  container image via `docker run`, not `ort-ci-github-action`).
- **ScanCode Toolkit `32.5.0`** — bundled inside that ORT container image.
- **Node.js `24`** — runs Legattice's own steps (`src/scan/`, built-in modules only, no npm
  dependencies).
- **Third-party GitHub Actions** (`actions/checkout`, `actions/setup-node`, `actions/upload-artifact`,
  `actions/download-artifact`, `actions/cache`) — pinned by full commit SHA with a version comment
  in `.github/workflows/` and the local actions.

## 7. Code

| File                      | What it does                                                                                                                                                   |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/scan/ort-result.mjs` | reads ORT's files: the package managers of the dry run, the pieces of an analyzer result, the times in a scan result; hides the packages a shard must not scan |
| `src/scan/plan.mjs`       | the guesses, the sharing out, the timings file                                                                                                                 |
| `src/scan/sizes.mjs`      | asks the registries for archive sizes                                                                                                                          |
| `src/scan/ort-config.mjs` | ORT's configuration, the same for every job                                                                                                                    |
| `src/scan/store.mjs`      | the store of earlier results: its name per product, which store is trusted, whether it fits the scan, and the reason when everything is scanned again |
| `src/scan/cli.mjs`        | the commands the workflow calls                                                                                                                                |

Node 24, nothing installed besides it. Tests: `npm test` (or `node --test`).

## 8. Limits

- The product's own repository is one piece. A repository with a lot of copied-in C/C++ makes one
  long shard; splitting it by folder is a possible future improvement (BL-16), not yet built.
- Each package manager is analyzed one after the other in the broker. ORT keys scopes by project
  name and version without the package manager, so two projects sharing a name and version across
  managers (such as Lattice's Cargo and npm `lattice` projects) collide if analyzed together;
  Legattice therefore analyzes one package manager at a time.
- GitHub runs at most 20 jobs at once for a public repository on the free plan. `shards` goes up
  to 18, which leaves room for the broker or merge job of a second run.
- The scan reads the product's repository from its public URL; private products are not yet
  supported (BL-9).
