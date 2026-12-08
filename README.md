# legattice

Running FOSS scans — and keeping track of what they leave open.

Give Legattice a product (a set of Git repositories at given refs) and it produces the
third-party licence and copyright notices for that product, a bill of materials (SBOM), and a list
of **open topics**: every finding a machine cannot settle — no licence, an unclear licence, a
copyleft obligation, a conflict with the product's own licence. A person closes each topic with a
written decision, approved like any other change in Git. A closed topic reopens on its own when the
evidence it was decided on changes, or when its decision expires.

**Overview** — what Legattice does, how a product is attached, how a scan runs, and what depends on
what: [docs/requirements.md](docs/requirements.md). For an AI agent working in a product that uses
Legattice: [docs/agents.md](docs/agents.md).

The scanning itself is done by existing open-source tools — the
[OSS Review Toolkit (ORT)](https://github.com/oss-review-toolkit/ort) and
[ScanCode](https://github.com/aboutcode-org/scancode-toolkit), run as separate programs. Legattice
adds the part around them: the product definition, the ledger of decisions, and the follow-up.

> **Status:** early — nothing to install yet. What runs today is the scan: the workflow
> **Scan (ORT)** finds a product's package managers by itself and spreads the ScanCode work over
> many jobs at once ([how it works](docs/scan.md)), then lists the **open topics** — the findings a
> person must decide ([which and why](docs/topics.md)) — and checks them against the **ledger**, the
> decisions people wrote down ([how](docs/ledger.md)). The action **Product notices** (command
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

The commercial licence only frees its holder from the AGPL's obligations. It does not limit what
the AGPL allows: whoever uses Legattice under the AGPL and keeps its conditions may continue to use
it free of charge.

| Who needs the commercial licence | Price |
|---|---|
| An **open-source project** | **free**, whoever owns the project |
| A **small company** | **free** |
| Any other **company** | about **500 euros per company and year**, excluding VAT, starting 3 months after its **first use**; the binding price is the one in the offer |

**Evaluation.** Every company may evaluate Legattice free of charge for 3 months from its first
use. What is produced during the evaluation (notices, SBOMs, reports) may be kept and used free of
charge, also after it ends. A new evaluation may start 3 years after the previous one started.

**Included and not included.** The commercial licence comes without warranty and without
liability, as far as the law allows, and includes no support; support is offered separately.

**Offer and agreement.** For an offer and the commercial licence agreement, contact
`blessia AT blessini.com`. The agreement, not this summary, is binding.

**Definitions.**

- **Open-source project**: a product whose source code is published, for anyone to read, under a
  licence approved by the Open Source Initiative (for example MIT, Apache-2.0, GPL), on GitHub or
  anywhere else.
- **Company**: the company that owns the product Legattice is used for, together with every company
  that owns or controls it, and every company those own or control.
- **Small company**: a company with fewer than 100 employees, counted over the whole company as
  defined above.
- **First use**: the first day on which the company runs Legattice, in any form (the workflows,
  the actions or the command line), for any of its products.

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
licence grants any right to use the name, except to say truthfully that a product uses Legattice or
that a version is based on it. A modified version of Legattice must not be called Legattice. For
the AGPL, this is an additional term under its section 7(e).

### CONTRIBUTING

Because Legattice is offered under two licences, contributions can only be accepted under terms
that allow them to be offered under both: the [Contributor Licence Agreement](CLA.md). You keep the
copyright in your contribution. Please open an issue before preparing a pull request; the steps are
in [CONTRIBUTING.md](CONTRIBUTING.md).
