# Where the outputs are, and how they reach the product

<!-- Section numbers (keep them): every heading from ## to ###### carries its number, in order:
"## 1. Title", "### 1.1 Title", "#### 1.1.1 Title", up to "###### 1.1.1.1.1 Title". Whoever adds,
removes or moves a section, a person or an AI agent, renumbers the headings and updates every link to
their anchors (for example #2-bringing-them-into-the-product), in this file and in the files that link
here. test/docs/headings.test.mjs checks the numbering. -->

**Read this first:** [README, section 2](../README.md#2-concepts-and-setup) — the three repositories
(the product, Legattice, the ledger) and the three ways to call Legattice. This page assumes them.

**Legattice sends nothing back to a product, and keeps nothing.** It only writes where it was called:

- **in GitHub Actions**, into the run that called it — the job's checkout of the product, a folder a
  command is given, the job summary, or an artifact of that run;
- **on your machine**, into the product's folder or the folder a command is given.

What the product keeps of it — committed, attached to a release, or thrown away when the job ends — its
own workflow decides. This page says where each output is (section 1), the recommended way to bring
the ones a product keeps into its repository or its release (section 2), and how
[Lattice](https://github.com/blessia-blessini/lattice) does both (section 3).

Which input each output is made from: [requirements.md](requirements.md#5-which-output-comes-from-which-input).

## 1. Where each output is

| Output | Made by | Where it is | Gone when |
|---|---|---|---|
| the open topics — what a person must still decide: `topics/topics.md` (to read), `topics/topics.json` (for programs), and `topics/drafts/` (one decision file per topic, to complete and sign; [topics.md](topics.md)) | the scan (`scan.yml`) | the artifact named by the scan's output `results_artifact` (for example `ort-97.2.0-results`), of the calling run | the artifact expires (GitHub's retention, 90 days by default) |
| `topics/notice-additions.json` (only with a ledger): what the scan adds to the notices | the scan | the same artifact | the same |
| ORT's SBOM and web report, per package manager | the scan | the same artifact, `report/<manager>/` (for example `report/Cargo/`, `report/NPM/`); not the SBOM to ship (1.1) | the same |
| the store: the scan's results kept so the next scan rescans only what changed | the scan | the artifact `ort-store_<owner>_<name>` of the calling run | after 90 days; each later scan uploads its own, newer store |
| the open topics, and the **cheat sheet** — "What to do now", the commands to decide them with the run's values filled in ([README, 2.4](../README.md#24-local-on-your-machine)) | the scan | the summary of the calling run | never (the run's page) |
| the notices: `THIRD-PARTY-NOTICES.md`, `foss/notices.json`, and the notices files named in the setting `embedded`, which the product puts inside what it makes ([notices.md, 2.5](notices.md#25-notices-inside-what-the-product-makes)) | the notices action or command | the job's checkout of the product, at the paths `foss/notices-config.json` names | the job ends |
| the product's SBOMs (CycloneDX JSON, `<name>-<label>.cdx.json`), one per target — a build of the product, for example `windows-x64` ([notices.md, 6](notices.md#6-the-sbom)) | the command `sbom` | the folder `--out-dir` names | the job ends |
| the release files: `<name>_<version>_sbom.zip` (every target's SBOM, plus the SBOMs `--include` adds) and a copy of `THIRD-PARTY-NOTICES.md` ([notices.md, 6.1](notices.md#61-the-release-files-everything-a-release-attaches-in-one-step)) | the command `release-files` | the folder `--out-dir` names | the job ends, unless attached to the release (2.4) |
| the result of the [licence gate](notices.md#5-the-licence-gate) and of the [vulnerability audit](notices.md#7-the-vulnerability-audit) | the commands `gate`, `audit` | the job summary, and the step's exit code | never (the run's page) |
| whether a scan changed the notice additions ([notices.md, 4.4](notices.md#44-has-a-scan-changed-them)) | the command `compare-additions` | the step output `changed` (`true` / `false`) and the job summary | the job ends (the output); never (the summary, on the run's page) |

The commands are those of `node legattice/src/scan/cli.mjs <command>`; the scan is the reusable
workflow, the notices action is `uses: blessia-blessini/legattice@v1`
([README, 2.2](../README.md#22-three-ways-to-call-legattice)).

### 1.1 When an SBOM is produced

**Legattice produces the SBOM to ship ONLY when the product asks for it.** Neither the notices action
nor the scan writes it. It is written only when all of these hold:

1. **the command `sbom` or `release-files` runs** — a step in the product's workflow, or a person on
   their machine ([notices.md](notices.md#6-the-sbom));
2. **the notices exist**: `foss/notices.json` (or the path `output.data` in
   `foss/notices-config.json` names) is made earlier in that job, or committed — the command reads it,
   not the lock files;
3. **a version is known**: `version` in the product's `package.json`; without one — for example a
   product with only Cargo — the command needs `--version`.

It is then in the folder `--out-dir` names, and **gone when the job ends** unless the workflow uploads
it as an artifact or attaches it to a release. A product that wants its SBOMs on every release adds
two steps to its release job: `release-files`, then one that attaches its files to the release
(section 2.4), as Lattice does (section 3).

**The scan's SBOM is a different one, and not for shipping.** Every scan also writes an SBOM per
package manager into its results artifact (`report/<manager>/`). ORT writes it from what it finds in
the packages; it does not know the decisions a person made in the ledger. Where a package offers a
choice of licences (for example "MIT OR Apache-2.0"), it lists the choice, not the licence the product
took. It is there to look at, and it expires with the artifact. (Making it follow the ledger too is
backlog item [BL-7](requirements.md#7-backlog--possible-improvements).)

Legattice's own releases carry its SBOM the same way: its self-scan runs `release-files` for every
release tag and attaches the files to the release ([Versions](requirements.md#versions)).

## 2. Bringing them into the product

### 2.1 What a product commits, and what it attaches

| File | Committed in the product | Attached to each release |
|---|---|---|
| `foss/notice-additions.json` | yes: the notices read it on every run that has no scan | no |
| `THIRD-PARTY-NOTICES.md` | yes: a build checks it (`check: 'true'`) and ships it | yes (`release-files` copies it) |
| `foss/notices.json` | yes, like `THIRD-PARTY-NOTICES.md`; the SBOMs are made from it | no |
| the notices files of `embedded` | yes, like the notices | no (they are inside what the product makes) |
| the SBOMs | no: made again by every release build from the committed `notices.json` | yes, in one zip (`release-files`, 2.4) |
| the topics, the drafts | no: a person completes the drafts into the ledger with the command `drafts` ([README, 2.4](../README.md#24-local-on-your-machine)) | no |

### 2.2 The recommended way: on your machine

Make the notices on your machine and commit them yourself
([README, 2.4](../README.md#24-local-on-your-machine)); in CI, only check them (`check: 'true'`). Then
nothing in CI needs to write into the repository.

### 2.3 After a scan: a pull request opened by the product's own job

A scan that brings other notice additions makes the committed notices out of date. The product's
workflow then opens a pull request with them, **in a job of its own**:

1. **Only when something changed:** run `compare-additions` after the scan
   ([notices.md, 4.4](notices.md#44-has-a-scan-changed-them)) and open the pull request only when its
   output `changed` is `true`, not on every build. A release with changed additions should stop until
   the pull request is merged and a new tag is built (Lattice's release gate does that).
2. **Write rights only in that job:** `permissions: contents: write` (push the branch) and
   `pull-requests: write` (open the pull request). Every other job keeps `contents: read`.
3. **The repository setting:** *Settings → Actions → General → Workflow permissions → Allow GitHub
   Actions to create and approve pull requests.* Without it GitHub refuses the pull request; the job
   should say so and how to fix it.
4. **One pull request per built commit:** name the branch after the commit
   (`foss-notices-<short sha>`). Before opening one, look for a pull request of that branch in any state
   (open, merged or closed); if there is one, open none, so a re-run never opens a second one or
   overwrites one.
5. **Into which branch:** for a build of a tag, into the development branch; for a build of a branch,
   into that branch — a pull request from another branch would carry its other commits.
6. **No checks run on the pull request, and that is fine.** GitHub starts no workflows for a pull
   request opened with the job's `GITHUB_TOKEN`. The files were already checked by the run that made
   them; merging the pull request is the person's approval.

The files are the scan's `topics/notice-additions.json`, copied to `foss/notice-additions.json`, and
the notices made from it in the same job (action or command `notices` without `check`):
`THIRD-PARTY-NOTICES.md`, `foss/notices.json` and the notices files of `embedded`.

Legattice has no action for this step yet: each product writes it (BL-17 in
[requirements.md](requirements.md#7-backlog--possible-improvements)). The other way, without write rights
in CI: upload the files as an artifact and commit them by hand, as the example in
[README, 2.5](../README.md#25-the-first-run-step-by-step) does.

### 2.4 Attaching the SBOMs and notices to a release

A release job needs four steps: check out the product, check out Legattice beside it, make the release
files, attach them. The notices must already be in the product's checkout — committed (2.2), or made
earlier in the same job; the first Legattice step checks them, so a release never ships stale ones.

```yaml
release-files:
  runs-on: ubuntu-latest
  permissions:
    contents: write          # gh release upload
  steps:
    - uses: actions/checkout@v6
    - name: Check out Legattice (its commands)
      uses: actions/checkout@v6
      with:
        repository: blessia-blessini/legattice
        ref: v1
        path: legattice
    - name: Check the notices
      run: node legattice/src/scan/cli.mjs notices --product . --check
    - name: Release files (SBOMs and notices)
      run: node legattice/src/scan/cli.mjs release-files --product . --out-dir release-files
      # a product without "version" in package.json adds --version, e.g. --version "${GITHUB_REF_NAME#v}"
      # SBOMs the product made itself, e.g. of a bundle's system packages: --include a.cdx.json,b.cdx.json
    - name: Attach them to the release
      env:
        GH_TOKEN: ${{ github.token }}
      run: gh release upload "${{ github.ref_name }}" release-files/*
```

`actions/checkout` and `node` come with GitHub's `ubuntu-latest` runner (Node.js 24 or later is
needed; add `actions/setup-node` where the runner's is older). The job runs for a tag that already has
a release; to create it, use `gh release create` instead of `gh release upload`. Only that job gets
`contents: write`; Legattice's commands only write files into the job's folder.

## 3. Lattice as the example

Lattice calls Legattice from two workflows. Its steps are numbered in its workflow files; the numbers
below are those, to find them there.

| What | Where in Lattice | What happens |
|---|---|---|
| the scan | `buildAndTest.yml`, job `foss-scan` | `uses: …/scan.yml@v1` with `block_at`; the results artifact belongs to the build run |
| notices, gate, SBOM, audit | `foss-compliance.yml` (called as `foss-compliance-release`), steps 135a–145 | downloads the scan's results (135a), compares the additions (135c, output `changed`), regenerates the notices from them (138a) and uploads them as the artifact `release-notices` (138b), runs the gate (140), writes one SBOM per target into `foss-out/` (142) and uploads it as the artifact `FOSS` (143), runs the audit (145) |
| the SBOMs and the notices on the release | `buildAndTest.yml`, step 903.1 | today packs every `*.cdx.json` of `foss-out/` (the target SBOMs and its AppImage SBOMs) into `lattice_<version>_sbom.zip` itself and puts it, with `THIRD-PARTY-NOTICES.md`, among the release's downloads; once Lattice calls Legattice 1.0.0, that step is `release-files` with `--include` for the AppImage SBOMs (2.4) |
| the pull request | `buildAndTest.yml`, job `notices-to-dev`, step 954 | only when 135c found a change: copies the additions to `foss/`, commits them with the notices (`THIRD-PARTY-NOTICES.md`, `foss/notices.json` and its `embedded` file) to `foss-notices-<sha>`, opens the pull request (into `dev` for a tag) unless one of that branch exists, and explains the repository setting when GitHub refuses |
| a release with changed additions | `buildAndTest.yml`, job `release-gate` | is not published; the maintainer merges the pull request and builds a new tag |

Lattice calls the commands through a small wrapper, `scripts/foss/foss.mjs`, which runs Legattice from
a checkout of it (`legattice-tool`). The wrapper holds no licence logic of its own: everything it does
is a Legattice command, as Legattice asks of every product
([LGT-REQ-11](requirements.md#requirements-on-a-product-that-uses-legattice-the-client)).
