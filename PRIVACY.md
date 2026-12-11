# Privacy Statement — Legattice

**Publisher:** Blessia Blessini, owner of blessini.com\
**Contact:** blessia AT blessini.com\
**Effective date:** 2026-12-10

---

## The short version

Legattice is a tool **you run yourself**: in your own GitHub Actions workflows, or on your own
machine. Its publisher runs no server for it and receives nothing from your runs. Legattice has no
telemetry, no analytics, no accounts and no cookies.

Personal data reaches the publisher in two cases only: when you **contribute** to Legattice on GitHub,
and when you **write** to ask for a commercial licence or support. Both are described below.

---

## What a Legattice run processes — in your environment only

Everything below stays in the GitHub account or on the machine where you run Legattice. The publisher
does not see it.

| What | Where it comes from | Where it goes |
|:--- | :--- | :--- |
| Your product's source code and lock files, at the scanned commit | your product repository | the runner of your workflow, or your machine |
| Your ledger: the decisions (`ledger/`), `ort.yml` | your ledger repository, read with its read-only deploy key | the same runner or machine; the decisions' `rationale` and `decidedBy` never leave it. `ort.yml` does: ORT copies its whole content into its results (below) |
| The scan's results, reports and notices | made by the run | artifacts of **your** workflow run (kept 7 or 90 days, or the repository's default retention, as below), and the files you commit |

**Names of people in the ledger.** A decision carries the name of the person who made it (`decidedBy`)
and the reasons (`rationale`). Both stay in your ledger repository: no output of a scan carries them
(requirement LGT-REQ-04 in [docs/requirements.md](docs/requirements.md)), so a public product's run
can use a private ledger. What *does* cross into public outputs (`notice-additions.json` and
`THIRD-PARTY-NOTICES.md`) is the private ledger repository's **commit SHA** (`source.ledger`, never
its repository name), together with each closed decision's outcome, licence, and date.

**`ort.yml` is public wherever the scan's results are.** `scan.yml` does not print `ort.yml` to the
job log and keeps the file itself out of the uploaded folder, but ORT copies the **whole** repository
configuration into its results (`repository.config` in `analyzer-result.json` and the later results,
and the WebApp report): every exclude, curation, resolution and licence choice, with its `reason` and
`comment`. Those results are in the `plan` and `ort-<ORT_VERSION>-results` artifacts (table below),
which anyone signed in to GitHub can download from a public product's run. So put nothing private
in `ort.yml`, its comments included. Private reasons belong only in `ledger/*.json` (`rationale`,
`decidedBy`), which no output carries.

**Names in third-party notices.** The notices and the SBOM reproduce the copyright lines and authors
that the packages your product ships declare themselves. They are already public with those packages;
Legattice repeats them because their licences require it.

### Where scan data stays at rest

Every workflow artifact and cache below belongs to the GitHub repository where the workflow runs (the
calling product's repository for a called scan, or Legattice's repository for a manual or self-scan).
On a **public** GitHub repository, workflow artifacts can be downloaded by any signed-in GitHub user;
see GitHub's documentation on
[managing workflow artifacts](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manage-workflow-artifacts)
and [dependency caching](https://docs.github.com/en/actions/concepts/caching).

| Store / artifact | Where it lives | What it holds | Retention | Visibility (public repo) |
|:--- | :--- | :--- | :--- | :--- |
| `ort-store_<owner>_<name>` | GitHub Actions artifact of the calling run (`scan.yml`) | ORT scan store: `cache/` (scan results, file lists, licence-file archive, provenance), `timings/`, `store.json` | 90 days (`scan.yml`) | Downloadable by any signed-in GitHub user |
| `plan` | GitHub Actions artifact (`scan.yml`) | `out/` analyzer results, `config*.yml`, `managers.txt`, `plan.json`, `store-find.json`, `store-status.json` | 7 days (`scan.yml`) | Downloadable by any signed-in GitHub user |
| `shard-<N>` | GitHub Actions artifact (`scan.yml`) | Newly scanned ORT cache files produced by shard `N` | 7 days (`scan.yml`) | Downloadable by any signed-in GitHub user |
| `ort-<ORT_VERSION>-results` | GitHub Actions artifact (`scan.yml`) | All of `out/`: analyzer/scanner results, `topics/` (`topics.md`, `topics.json`, `drafts/`, `notice-additions.json`), CycloneDX SBOM, ORT WebApp HTML report | Repository default (up to 90 days) | Downloadable by any signed-in GitHub user |
| `ort-scan-<ORT_VERSION>-<manager>-*` | GitHub Actions cache (`trial-run.yml` only) | `cache/scan-results` for manual maintainer trial runs | Up to 7 days without access (GitHub Actions cache rules, 10 GB repo limit) | Scoped to the repository running `trial-run.yml` |
| Local package caches | Developer machine (only when running `notices` locally) | Cargo crate cache (`~/.cargo`) and installed `node_modules/` | Managed by your machine | Local only |

---

## The services a run talks to

A run contacts these services directly, from your runner or machine. Each processes at least your IP
address and the request under its own privacy policy. Legattice sends them no personal data of its own.

| Service | Why |
|:--- | :--- |
| **GitHub** (`github.com`, `api.github.com`, `ghcr.io`) | checking out your repositories, the workflow's caches and artifacts, the container image of ORT, the `drafts` command, and internal workflow commands such as `store-find` ([GitHub's privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement)) |
| **Package registries** (for example `index.crates.io`, `static.crates.io`, the npm registry) | the sizes of packages for planning a scan, and the packages' sources for scanning them. Requests name the client as `legattice (https://github.com/blessia-blessini/legattice)`, nothing more ([crates.io policies](https://crates.io/policies), [npm privacy policy](https://docs.npmjs.com/policies/privacy)) |

ORT and ScanCode, the scanners Legattice runs, are separate programs; they may download package
sources and metadata from the same registries.

---

## When you contribute

A contribution goes through GitHub: an issue, a pull request, a comment. What you post there, your
GitHub account name, and the name and e-mail address in your commits are public on GitHub, as with any
public repository.

Your agreement to the [Contributor Licence Agreement](CLA.md) — the comment you post on your first pull
request ([CONTRIBUTING.md](CONTRIBUTING.md#licence-agreement)) — is kept for as long as Legattice
contains your contribution. It is the record that Legattice may be offered under both of its licences
(the CLA's purpose, and the reason it is kept).

---

## When you write to the publisher

If you write to `blessia AT blessini.com` — to ask for a commercial licence, an offer, support, or
anything else — the publisher uses what you send (your name, your organisation, your contact details,
and the facts needed to decide on a licence, such as the size of your organisation) only to answer you,
to make and carry out the agreement, and to invoice. It is not passed on to anyone else, except where the
law requires it. It is kept for as long as that takes, and for as long as tax and commercial law
require records to be kept; then it is deleted.

---

## What the publisher does NOT do

- does not receive, collect or store anything from your Legattice runs
- does not collect analytics or telemetry
- does not use cookies or any web tracking
- does not create accounts or profiles
- does not sell or share personal data

---

## Your rights

For the personal data the publisher holds about you (a contribution, an e-mail), you may ask what is
held, have it corrected or deleted, object to its use, and receive it in a portable form; you may also
complain to a data protection supervisory authority. Write to the contact below.

Data in your own repositories, runs and ledger is yours to manage: the publisher holds none of it.
Data on GitHub (issues, pull requests, commits) is also governed by GitHub's privacy statement.

---

## Changes to this statement

If this statement changes in a material way, the effective date above is updated and the change is
recorded in the repository's history.

---

## Contact

Questions about privacy: **blessia AT blessini.com**
