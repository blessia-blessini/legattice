# Privacy Statement — Legattice

**Effective date:** 2026-12-08
**Product:** Legattice — FOSS scans and the ledger of what they leave open
**Publisher:** Blessia · blessini.com
**Contact:** blessia AT blessini.com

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
| Your ledger: the decisions, `ort.yml` | your ledger repository, read with its read-only deploy key | the same runner or machine |
| The scan's results, reports and notices | made by the run | artifacts of **your** workflow run (kept 1, 7 or 90 days, as set in `scan.yml`), and the files you commit |

**Names of people in the ledger.** A decision carries the name of the person who made it (`decidedBy`)
and the reasons (`rationale`). Both stay in your ledger repository: no output of a scan carries them
(requirement LGT-REQ-04 in [docs/requirements.md](docs/requirements.md)), so a public product's run
can use a private ledger.

**Names in third-party notices.** The notices and the SBOM reproduce the copyright lines and authors
that the packages your product ships declare themselves. They are already public with those packages;
Legattice repeats them because their licences require it.

---

## The services a run talks to

A run contacts these services directly, from your runner or machine. Each processes at least your IP
address and the request under its own privacy policy. Legattice sends them no personal data of its own.

| Service | Why |
|:--- | :--- |
| **GitHub** (`github.com`, `api.github.com`, `ghcr.io`) | checking out your repositories, the workflow's caches and artifacts, the container image of ORT, and the commands `drafts` and `store-find` ([GitHub's privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement)) |
| **Package registries** (for example `index.crates.io`, `static.crates.io`, the npm registry) | the sizes of packages for planning a scan, and the packages' sources for scanning them. Requests name the client as `legattice (https://github.com/blessia-blessini/legattice)`, nothing more |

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
