# Notices

A product that ships open-source packages owes, per package, the licence it uses it under, the
copyright lines and the full licence text — and for a copyleft licence such as MPL-2.0, LGPL or EPL,
where the source of exactly the version it ships can be obtained. Legattice writes these
**third-party notices** for a product, with its `notices` command:

- from the product's **lock files** (`Cargo.lock`, `package-lock.json`): which packages ship, in
  which version, under which **declared** licence;
- from the **ledger**: what a person decided about findings *inside* a package (the notice
  additions, below);
- from a **settings file** in the product: its name, its licence, its build targets, its policy.

What ORT only *detects* never enters. A licence counts when the package declares it, the product's
policy clarifies it, or the ledger decided it. So a licence the ledger decided is a false positive —
an `Apache-2.0` in a crate's `deny.toml`, an `LGPL` in its changelog — is never printed.

**Do not ship ORT's own notices.** ORT's plain-text notices (`NOTICE_DEFAULT`) list the licences ORT
detected per package, not the ones decided, and reproduce only the texts a package happens to ship:
an MPL-2.0 crate whose `LICENSE.txt` holds just the two-line Exhibit A got no MPL text at all, but
the full Apache-2.0 and LGPL-3.0 texts its other files mentioned. The scan no longer writes them.

## Making the notices

Legattice is **called, never a dependency**: the product names it when it wants its notices.

On GitHub Actions, after checking out the product:

```yaml
- uses: blessia-blessini/legattice@v1   # the action at the repository root
  timeout-minutes: 20
  with:
    additions: results/topics/notice-additions.json   # optional: a scan's fresh additions
    # product: '.'  config: ''  out-dir: ''  check: 'false'
```

By hand, in any terminal, from the product's folder, with the path of a Legattice clone:

```sh
node <path of the Legattice clone>/src/scan/cli.mjs notices --product .
```

| Option | What |
|---|---|
| `--product P` | the product's folder (required) |
| `--config F` | its settings file; default `P/foss/notices-config.json` |
| `--additions F` | a notice-additions.json other than the one the settings name, e.g. a scan's fresh one. The notices still name the settings' path, so they do not change with where the file came from |
| `--out-dir D` | write under `D` instead of `P` |
| `--check` | write nothing; fail when the product's committed files differ (a CI check) |

It needs the package sources on disk: for Cargo, `cargo` on the PATH (`cargo metadata` downloads what
it reads); for npm, the packages installed (`npm ci --ignore-scripts`). It writes
`THIRD-PARTY-NOTICES.md` and `notices.json` (paths: settings `output`).

It **fails without writing** when a notice addition was decided on other file content than the
installed package has (the SHA-1 differs): scan again and take the scan's new file. It **warns**
about an addition for a package version no longer shipped, and about a copyleft package whose
version-exact source location it does not know.

## The settings file

`foss/notices-config.json` in the product (a product chooses another path with `--config`):

```json
{
  "format": 1,
  "product": { "name": "psuctl", "licence": "MIT OR Apache-2.0" },
  "cargo": {
    "manifests": ["Cargo.toml", "python-module/Cargo.toml"],
    "targets": [
      { "triple": "x86_64-unknown-linux-gnu", "label": "linux-x64" },
      { "triple": "x86_64-pc-windows-msvc", "label": "win-x64" }
    ]
  },
  "additions": "foss/notice-additions.json"
}
```

| Field | What |
|---|---|
| `product.name`, `product.licence` | named in the introduction. A GPL-family licence (GPL, LGPL, AGPL) also makes MPL-2.0 code marked "Incompatible With Secondary Licenses" (Exhibit B) a problem in `notices.json` |
| `intro` | paragraphs that replace the default introduction (licence sentence, what the file lists). The sentence naming the inputs always follows |
| `notes` | paragraphs after the counts; default: what "linked" and "build-time" mean |
| `cargo.manifests` | the `Cargo.toml` of each package that ships; their crates are listed together |
| `cargo.targets` | target triples with a short label: each crate is listed with the targets it ships on. None: every platform's crates, as "all" |
| `npm.lockfile`, `npm.manifest` | `package-lock.json` and `package.json`: the production dependencies (no dev dependencies) |
| `extraComponents` | a JSON file `{ "components": [ … ] }` of what no lock file lists (name, version, license, copyrights, linkage, platforms, optional `repository`, `sourceArchive`) |
| `policy` | the product's licence policy (below). None: every licence is allowed, and of "A OR B" the one whose text the package ships is used |
| `licenceTexts` | a folder of the product's own `<SPDX id>.txt`; they win over Legattice's (`licenses/`) |
| `additions` | where the product keeps its notice-additions.json |
| `extraSections` | a Markdown file placed after the components (a product's own section) |
| `output.notices`, `output.data` | default `THIRD-PARTY-NOTICES.md`, `foss/notices.json` |

**The policy** says which licences may ship, which licence of "A OR B" is preferred (`preference`),
corrections of wrong package metadata (`clarifications`, each with the SHA-256 of the file that proves
it), dated `exceptions`, an `obligation` note per licence, and a `types` map (permissive, weak or
strong copyleft, public domain). Legattice's own licence classes fill in a type the policy does not
give, so MPL-2.0 counts as weak copyleft also without a policy.

### What a component's entry says

- the licence used, and the declared one when they differ;
- `Source:` the project's repository;
- **`Source code of this version:`** for a copyleft licence (declared, chosen or added by the ledger):
  the archive of exactly that version — the `.crate` on crates.io, the npm tarball the lock file
  resolved, a git dependency's repository at its locked commit, or an extra component's
  `sourceArchive`;
- the copyright lines: from its licence files, else from its metadata (marked so);
- a link to its licence text: the package's own file for a licence that names the holder (MIT, BSD,
  ISC …), the **full standard text** otherwise (Apache-2.0, MPL-2.0 …); Apache `NOTICE` files verbatim;
- the ledger's additions: licences, copyright lines, standard texts and the lines quoted from the files.

Each distinct text appears once at the end, under an anchor derived from its content.

## notices.json

The same content as data, for the checks a product still makes itself until they move into Legattice
(BL-12 in [requirements.md](requirements.md#7-backlog--possible-improvements)): a licence gate reads
`evaluation`, other outputs reuse the texts:

| Field | What |
|---|---|
| `format` | 1 |
| `product` | `name`, `licence` |
| `additionsSource` | the `source` of the notice additions applied, or `null` |
| `components[]` | `ecosystem`, `name`, `version`, `declared`, `used` (licences used), `linkage`, `platforms`, `repository`, `sourceOffer`, `copyrights`, `texts[]` (`id`, `source`: package / standard / template, `file`, `key`), `noticeFiles[]`, `additions[]`, `obligation`, `evaluation` (`pass`, `category`, `clarified`, `problems`) |
| `texts` | key → text, for every `key` above (the anchors of the Markdown file) |
| `problems` | additions that do not match the installed package (none when the file was written) |
| `unusedAdditions` | additions for versions no longer shipped |
| `warnings` | copyleft components without a known source location; unused policy entries |

## Notice additions

What the scan finds *inside* a package is not in its declared licence — code from another project
carrying its own licence in a header, a font under its own licence. Once a person decides such a
finding in the ledger ([ledger.md](ledger.md)), the product's notices must carry it too.

`notice-additions.json` says what. The scan writes it next to the topics (results artifact,
`topics/notice-additions.json`) whenever it runs with a ledger. The product keeps a copy; the
`notices` command applies it.

### What counts as an addition

A **closed** topic of a **package** whose decision settles the finding as a licence the package does
not declare:

| Decision | Adds |
|---|---|
| `accept-as` with a licence the package does not declare | the licences of the expression that the declared licence does not contain |
| `comply` | the licence found, unless the package declares it |
| a choice out of the declared licence (`accept-as MIT` for `Apache-2.0 OR MIT`) | nothing: the declared licence already covers it |
| `not-shipped`, `remove` | nothing |

Never an addition: open or reopened topics (decide them first), a package that declares no licence
(the product settles its own metadata), the product's own repository.

### The file

```json
{
  "format": 1,
  "source": {
    "product": { "repository": "blessia-blessini/lattice", "ref": "v0.3.50" },
    "date": "2026-10-28",
    "legattice": "<commit of Legattice that ran>",
    "ledger": "<commit of the ledger repository it read>",
    "run": "https://github.com/blessia-blessini/legattice/actions/runs/..."
  },
  "additions": [
    {
      "topic": "LT-071c796ae5",
      "package": { "id": "Crate::rav1e:0.8.1", "ecosystem": "cargo", "name": "rav1e", "version": "0.8.1" },
      "licences": ["ISC"],
      "decision": { "outcome": "accept-as", "licence": "ISC", "date": "2026-10-28" },
      "files": [
        { "path": "src/ext/x86/x86inc.asm", "sha1": "…", "lines": [[11, 21]] }
      ],
      "copyrights": ["Copyright (c) 2005-2022 x264 project"]
    }
  ]
}
```

| Field | What |
|---|---|
| `source.legattice` | the Legattice commit that ran (`--legattice-commit`; the workflow passes the commit it checked out). Never `GITHUB_SHA`: in a run called from the product, that is the product's commit |
| `source.ledger` | the commit of the ledger it read (`--ledger-commit`): which decisions made the file. Only the commit: the ledger repository may be private, and its name with it |
| `decision` | outcome, licence and date of the decision. Not its rationale, not who decided: the file is public wherever the product is, the ledger may not be ([ledger.md](ledger.md)) |
| `package.ecosystem` | `cargo` or `npm` (other ORT package types: the type in lower case) |
| `licences` | SPDX ids the decision adds, sorted |
| `files` | every code or licence file the topic was found in: path inside the package, the SHA-1 of the file as scanned (`null` if ORT did not record one), and the line ranges of the finding |
| `copyrights` | the copyright statements the scan found in those files, sorted, each once |

Sorted by package id, then topic id. One package can have several additions — one per topic.

### What the notices do with it

The `notices` command checks each file against the installed copy of the package by SHA-1, quotes the
lines verbatim, adds the copyright lines, and links a standard text for each added licence where
there is one. A file whose SHA-1 differs is refused: the decision was made on other content. An
addition for a package version the product no longer ships is reported, so the scan is run again for
the new version. Of the decision, the notices name only the ledger commit, never the scanned product
commit, the date or the run: those change with every scan and would make every scan's notices differ.
