# legattice

Running FOSS scans — and keeping track of what they leave open.

Give Legattice a product (a set of Git repositories at given refs) and it produces the
third-party licence and copyright notices for that product, a bill of materials (SBOM), and a list
of **open topics**: every finding a machine cannot settle — no licence, an unclear licence, a
copyleft obligation, a conflict with the product's own licence. A person closes each topic with a
written decision, approved like any other change in Git. A closed topic reopens on its own when the
evidence it was decided on changes, or when its decision expires.

## Use it

In a product's GitHub workflow, after checking the product out — its third-party notices:

```yaml
- uses: blessia-blessini/legattice@v1
  timeout-minutes: 20
```

The scan (ORT and ScanCode, the open topics, the ledger) is a reusable workflow, called as a job:
`uses: blessia-blessini/legattice/.github/workflows/scan.yml@v1`. Inputs, secrets and a full example:
[notices](docs/notices.md), [scan](docs/scan.md#called-from-a-products-build). Versions:
[docs/requirements.md](docs/requirements.md#versions).

**Overview** — what Legattice does, how a product is attached, how a scan runs, and what depends on
what: [docs/requirements.md](docs/requirements.md). For an AI agent working in a product that uses
Legattice: [docs/agents.md](docs/agents.md).

The scanning itself is done by existing open-source tools — the
[OSS Review Toolkit (ORT)](https://github.com/oss-review-toolkit/ort) and
[ScanCode](https://github.com/aboutcode-org/scancode-toolkit), run as separate programs. Legattice
adds the part around them: the product definition, the ledger of decisions, and the follow-up.

> **Status:** early, and nothing to install: a product calls Legattice. Two parts run today. The workflow
> **Scan (ORT)** finds a product's package managers by itself and spreads the ScanCode work over
> many jobs at once ([how it works](docs/scan.md)), then lists the **open topics** — the findings a
> person must decide ([which and why](docs/topics.md)) — and checks them against the **ledger**, the
> decisions people wrote down ([how](docs/ledger.md)). The action **Legattice third-party notices** (command
> `notices`) writes a product's third-party notices from its lock files and those decisions
> ([how](docs/notices.md)).
>
> Legattice reports what the tools find and what people decided. It does not give legal advice;
> licence decisions stay with a qualified person.


## Secrets to set

A product's ledger lives in a repository of its own, which may be private
([the ledger repository](docs/ledger.md#the-ledger-repository)). The scan reads it with a read-only
deploy key. Nothing else needs setting up: no GitHub environments, no repository variables.

| Repository | What to set | Why |
| :--- | :--- | :--- |
| the **ledger repository** | a **deploy key**, read-only (the public half of the key pair) | lets the scan read the ledger and `ort.yml`, and nothing else |
| the **product** (calling the scan from its build) | secret `LEGATTICE_LEDGER_REPOSITORY` — the ledger repository, `owner/name` | passed to `scan.yml` as `ledger_repository`; a secret so a public log shows `***` |
| the **product** | secret `LEGATTICE_LEDGER_KEY` — the private half of the deploy key | passed to `scan.yml` as `ledger_key` |
| **Legattice** (only to run **Scan (ORT)** or **Trial run** by hand) | the same two secrets, `LEGATTICE_LEDGER_REPOSITORY` and `LEGATTICE_LEDGER_KEY` | read directly by those workflows |

The product may name its two secrets as it likes; it maps them onto `ledger_repository` and
`ledger_key` in its call ([how](docs/scan.md#called-from-a-products-build)). Without them the scan
reads the ledger and `ort.yml` from Legattice itself. The commands to create the key are in
[docs/ledger.md](docs/ledger.md#the-ledger-repository).


## LICENSING

Legattice is dual-licensed. Its copyright holder, Blessia Blessini, offers it under your choice of:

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

### COMMERCIAL LICENCE — TERMS

The commercial licence only frees its holder from the AGPL's obligations. **Using Legattice under the
AGPL never needs it**, for an organisation of any size: whoever keeps the AGPL's conditions uses
Legattice free of charge, for as long as they like, and keeps everything it produced.

| Who may hold the commercial licence | Fee |
|---|---|
| The person or organisation maintaining an **open-source project**, for that project only | none |
| A **small organisation** | none |
| Any other **organisation** | a yearly fee, stated in the offer |

**Agreement.** Every commercial licence, a free one too, is granted by a written agreement. For an
offer and the agreement, contact `blessia AT blessini.com`. The agreement, not this summary, is
binding. A commercial licence belongs to its holder alone: it cannot be transferred or sublicensed.
Whether the holder may embed Legattice in its own product and pass that product on is stated in the
agreement. A free commercial licence never allows passing Legattice on. A free commercial licence
runs for one year and is renewed on request while its holder still qualifies. The reports Legattice
produced under a commercial licence (notices, SBOMs, topic lists) may be kept and used after it ends.

**Evaluation.** An organisation may try the commercial licence free of charge for 3 months, from the
day the agreement for the evaluation starts. The reports Legattice produced in that time may be kept
and used, also after the evaluation ends. An evaluation is open only to an organisation that has not
held a commercial licence, nor started an evaluation, in the 3 years before. Using Legattice under
the AGPL does not count as either.

**Not included.** The commercial licence comes without warranty and without liability, as far as the
law allows, and includes no support; support is offered separately.

**Definitions.**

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

### YOUR REPORTS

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

The licence texts and copyright notices a report reproduces belong to the components they describe
and remain under those components' licences.

### TRADEMARKS

LEGATTICE (tm) is a trademark of the owner of blessini.com. Neither the AGPL nor the commercial
licence grants any right to use it (for the AGPL: an additional term under its section 7(e)). Saying
truthfully that a product uses Legattice, or that a version is based on it, needs no such right.

Whoever distributes a modified version of Legattice, or lets others use one over a network, must mark
it as different from the original and must not present it as Legattice (for the AGPL: an additional
term under its section 7(c)). A private clone or fork that is not distributed and not offered to
others over a network, and a public fork used only to propose changes to Legattice, are not affected.

### PRIVACY

Legattice runs in your own workflows or on your own machine; its publisher receives nothing from your
runs. What a run processes, which services it talks to, and what happens to the data of contributors
and of people who write to the publisher: [PRIVACY.md](PRIVACY.md).

### CONTRIBUTING

Because Legattice is offered under two licences, contributions can only be accepted under terms
that allow them to be offered under both: the [Contributor Licence Agreement](CLA.md). You keep the
copyright in your contribution. Please open an issue before preparing a pull request; the steps are
in [CONTRIBUTING.md](CONTRIBUTING.md).
