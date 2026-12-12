# Notices

<!-- Section numbers (keep them): every heading from ## to ###### carries its number, in order:
"## 1. Title", "### 1.1 Title", "#### 1.1.1 Title", up to "###### 1.1.1.1.1 Title". Whoever adds,
removes or moves a section, a person or an AI agent, renumbers the headings and updates every link to
their anchors (for example #1-making-the-notices), in this file and in the files that link here.
test/docs/headings.test.mjs checks the numbering. -->

A product that ships open-source packages owes, per package, the licence it uses it under, the
copyright lines and the full licence text — and for a **copyleft** licence (one that requires the
package's source code to be made available, such as MPL-2.0, LGPL or EPL), where the source of
exactly the version it ships can be obtained. A **permissive** licence (MIT, Apache-2.0, BSD …) asks
only for the notice and the text. Legattice writes these **third-party notices** for a product, with
its `notices` command (the same command the action runs; section 1):

- from the product's **lock files** (`Cargo.lock`, `package-lock.json`): which packages ship, in
  which version, under which **declared** licence;
- from the **ledger**: what a person decided about findings *inside* a package (the notice
  additions, section 4);
- from a **settings file** in the product: its name, its licence, its build targets, its policy.

From the lock files and the settings alone, these are **shallow notices**; with the decisions of a
scan's findings added, **deep notices** ([README, section 2](../README.md#2-concepts-and-setup)).
Licences are named by their **SPDX** identifiers (`MIT`, `Apache-2.0`, `MPL-2.0`; the list:
<https://spdx.org/licenses/>), combined into expressions such as `MIT OR Apache-2.0`.

The examples here come from two products that use Legattice: **psuctl** (Rust) and
[Lattice](https://github.com/blessia-blessini/lattice), a desktop Markdown editor with Rust and npm
packages, whose licence tooling Legattice grew out of.

**Which licences will the notices generated here name, in the Markdown file shipped with the product?** Legattice's scan runs two open-source tools,
[ORT](https://github.com/oss-review-toolkit/ort) (the OSS Review Toolkit) and
[ScanCode](https://github.com/aboutcode-org/scancode-toolkit), which search every file of every package
for licence names and texts. They find many that do not apply to the package — for example the word
`Apache-2.0` in a crate's `deny.toml` (a list of licences its own checks accept), or `LGPL` mentioned
in a changelog. A licence the tools merely find is therefore never put into the notices. A licence is
put in only in one of three ways:

1. **the package declares it** — in its `Cargo.toml` or `package.json`;
2. **the product's policy settles it** — where the declaration is wrong or offers a choice ("A OR B");
   see [the settings file](#2-the-settings-file);
3. **a person decided it in the ledger** — after the scan found it inside the package and showed it
   as an open topic ([notice additions](#4-notice-additions)).

When a person decides that a finding is *not* a licence of the package (a false positive, like the
two examples above), it stays out of the notices. There is no outcome called "false positive": the
person closes the topic as `not-shipped` when the file with the finding is not part of the product
(like the `deny.toml`), or as `accept-as` with the licence the package declares, which adds nothing
([outcomes](ledger.md#outcomes)); or the product excludes the file from the scan in its `ort.yml` (ORT's settings file, kept in the
[ledger repository](ledger.md#the-ledger-repository)).

**Why does Legattice write its own notices instead of ORT's?** ORT has a notice reporter of its own
(its default template writes a file named `NOTICE_DEFAULT`). It is built to be shaped by ORT's own
configuration — curations, licence classifications, its own templates — and without that it reports
what the scanner found, together with the licence files the package ships. Legattice keeps those
decisions in its ledger instead, so it builds the notices from the declared licences, the decided
additions and the full standard texts in its `licenses/` folder, and does not ask ORT for the file.
The difference shows in a crate under MPL-2.0 whose `LICENSE.txt` holds only the two-line MPL notice:
the full MPL-2.0 text then comes from `licenses/`, and licences that other files of the crate merely
mention stay out until a person decides them.

## 1. Making the notices

Setting a product up — which repository holds what, which secrets, the three ways to call Legattice,
and working offline: [README, section 2](../README.md#2-concepts-and-setup).

Legattice is **called, never a dependency**: the product names it when it wants its notices.

On GitHub Actions, after checking out the product (for npm, also `npm ci --ignore-scripts`):

```yaml
- uses: blessia-blessini/legattice@v1   # the action at the repository root
  timeout-minutes: 350   # the job maximum (360) less a margin: README section 1
  # with:
  #   check: 'true'   # write nothing; fail when the committed files are out of date
  #   additions: results/topics/notice-additions.json   # only in a job that downloaded a scan's results
  #   product: '.'  config: ''  out-dir: ''
```

The action's inputs are the command's options below: `product` is `--product` (default `.`, the
job's checkout), `config` is `--config`, `additions` is `--additions`, `out-dir` is `--out-dir` and
`check: 'true'` is `--check`. An input left empty (`''`) is not passed, so the option's default holds.

By hand, in any terminal, with **Node.js 24** or later. The **product's folder** is the top folder of
a clone of the product's repository — for Lattice, the folder `git clone
https://github.com/blessia-blessini/lattice.git` makes. Clone Legattice once, beside it (at its
version tag), then run the command from the product's folder:

```sh
git clone --branch v1 https://github.com/blessia-blessini/legattice.git ../legattice
node ../legattice/src/scan/cli.mjs notices --product .
```

| Option | What |
|---|---|
| `--product P` | the product's folder (required) |
| `--config F` | its settings file; default `P/foss/notices-config.json` |
| `--additions F` | a notice-additions.json other than the one the settings name, e.g. a scan's fresh one. The introduction of `THIRD-PARTY-NOTICES.md` names its inputs; it still names the path under `additions` in the settings, not `F`, so the notices do not change with where the file came from |
| `--out-dir D` | write under `D` instead of `P` |
| `--check` | write nothing; fail when the product's committed files differ (a check for CI, continuous integration: the builds that run on every push) |

It needs the package sources on disk: for Cargo, `cargo` on the PATH (`cargo metadata` downloads what
it reads); for npm, the packages installed (`npm ci --ignore-scripts`). It writes
`THIRD-PARTY-NOTICES.md` and `notices.json` (paths: settings `output`), and the files of `embedded` (2.5).

It **fails without writing** when a notice addition was decided on other file content than the
installed package has (the SHA-1 differs): scan again, decide the topic the changed file reopens in
the ledger, and take the scan's new `notice-additions.json`. It **warns**, without failing, about
an addition for a package version no longer shipped, about a copyleft package whose version-exact
source location it does not know, about an `additions` file the settings name that does not exist,
and about components that do not pass the policy (2.1), with their names; the details are in
`notices.json`. Where to see the warnings:

- **On GitHub:** open the product's repository, tab **Actions**, and click the run (one line per
  run, newest first). The page that opens is the run's summary. Further down it has a section
  **Legattice third-party notices**, written by the command: the result (files written, up to date,
  or why it failed), then every error and warning, each with its title (`Notices`, `Policy`,
  `Notice addition`) — or "No warnings.". The same warnings appear on that page in the box
  **Annotations** (one yellow line each), and in the job's log: click the job in the left column,
  then open the step that ran Legattice.
- **In a terminal:** in the command's output, as lines starting with `::warning title=Notices::` (or
  `title=Policy`). GitHub turns these lines into the annotations above.

## 2. The settings file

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

The same for an npm product (both `lockfile` and `manifest` are required):

```json
{
  "format": 1,
  "product": { "name": "my-app", "licence": "MIT" },
  "npm": { "lockfile": "package-lock.json", "manifest": "package.json" },
  "additions": "foss/notice-additions.json"
}
```

A product with both lists both `cargo` and `npm`. Every path is relative to the product's folder.
`additions` may name a file that does not exist yet: until the first scan has run and its file is
committed (README section 2.5), the notices are made without additions, and every run warns that
the file is missing — so a typo in the path, or a deleted file, does not go unnoticed.

| Field | What |
|---|---|
| `format` | `1`, required: the version of this file's layout |
| `product.name`, `product.licence` | `name` is required; `licence` (an SPDX expression) is optional and named in the introduction when given. With a GPL-family licence (GPL, LGPL, AGPL), MPL-2.0 code marked "Incompatible With Secondary Licenses" (MPL-2.0 Exhibit B) is recorded as a problem: in `notices.json`, that component's `evaluation.pass` is `false` and `evaluation.problems` says why. The command does not fail; a product's licence gate reads it |
| `intro` | a list of paragraphs (`["…", "…"]`, each a string) that replace the default introduction (licence sentence, what the file lists). The sentence naming the inputs always follows |
| `notes` | a list of paragraphs after the counts; default: what "linked" and "build-time" mean |
| `cargo.manifests` | a list: the `Cargo.toml` of each package that ships; their crates are listed together |
| `cargo.targets` | Cargo only: a list of `{ "triple", "label" }` (a Rust target triple such as `x86_64-unknown-linux-gnu` — `rustup target list` shows them — and a short label); each crate is listed with the targets it ships on. None: every platform's crates, as "all" |
| `npm.lockfile`, `npm.manifest` | `package-lock.json` and `package.json`: the production dependencies (no dev dependencies). One pair per product |
| `extraComponents` | the path of a JSON file of what no lock file lists ([2.2](#22-components-no-lock-file-lists)) |
| `policy` | the path of the product's licence policy, a JSON file ([2.1](#21-the-policy-file)). None: every licence is allowed, and of "A OR B" the one whose text the package ships is used |
| `licenceTexts` | the path of a folder of the product's own `<SPDX id>.txt`; they win over Legattice's (`licenses/`) |
| `additions` | optional, a path: where the product keeps its notice-additions.json (section 4); a file not there yet is skipped, with a warning |
| `systemPackages` | Debian or Ubuntu packages the product bundles, for example inside a Linux AppImage: `list`, `heading` and more ([2.4](#24-system-packages)) |
| `embedded` | notices files the product puts inside what it makes for its user, for example an exported document ([2.5](#25-notices-inside-what-the-product-makes)) |
| `extraSections` | the path of one Markdown file placed after the components (a product's own sections) |
| `advisoryExceptions` | the path of the product's dated exceptions for known vulnerabilities ([7](#7-the-vulnerability-audit)) |
| `regenerate` | a list of command lines that make the product's notices again, run in its folder; the licence gate shows them when the notices are out of date ([5](#5-the-licence-gate)). Default: `node ../legattice/src/scan/cli.mjs notices --product .` |
| `output.notices`, `output.data` | paths; default `THIRD-PARTY-NOTICES.md`, `foss/notices.json` |

**What Legattice cannot see for you.** The settings describe what the product ships; Legattice
cannot check that they are complete. A component missing from `extraComponents`, a `Cargo.toml` or a
target triple missing from `cargo`, or a second `package.json` tree is simply not in the notices,
without a warning. Keep these lists in step with the product's build and packaging scripts.

### 2.1 The policy file

Optional. It says which licences may ship and which of "A OR B" the product uses. The notices use it
to choose the licence of each package; whether a package passes the policy is only recorded, in
`notices.json` (`evaluation`), for a product's licence gate — the `notices` command does not fail on it.

```json
{
  "types": {
    "permissive": ["MIT", "Apache-2.0", "BSD-3-Clause", "ISC"],
    "weak-copyleft": ["MPL-2.0", "LGPL-2.1-only"]
  },
  "allowed": ["MIT", "Apache-2.0", "BSD-3-Clause", "ISC"],
  "obligation": { "MPL-2.0": "Ship the source of the MPL-2.0 files unchanged, or say where it is." },
  "denied": ["AGPL-3.0-only"],
  "allowedExceptions": ["LLVM-exception"],
  "preference": ["MIT", "Apache-2.0"],
  "sharedLibrary": { "allowed": ["LGPL-2.1-only"], "obligation": {} },
  "clarifications": [
    { "ecosystem": "npm", "name": "some-package", "version": "2.1.0", "license": "MIT",
      "evidence": { "file": "LICENSE", "sha256": "<SHA-256 of that file>" } }
  ],
  "exceptions": [
    { "ecosystem": "cargo", "name": "some-crate", "version": "1.0.0",
      "reason": "under review with the author", "expires": "2027-06-30" }
  ]
}
```

| Field | What |
|---|---|
| `types` | type → list of licence ids, where the type is `permissive`, `weak-copyleft`, `strong-copyleft` or `public-domain`. Every id in `allowed`, `obligation`, `sharedLibrary` and `separateProgram` needs one. For any other id, Legattice's own classes apply, so MPL-2.0 counts as weak copyleft also without a policy |
| `allowed` | a list of licences that may ship |
| `obligation` | licences that may ship with a condition: id → the note the notices print. A licence listed here passes; it need not be in `allowed` too |
| `denied` | a list of licences that must not ship; no exception lifts them |
| `allowedExceptions` | a list of `WITH` exceptions (e.g. `LLVM-exception`, as in `Apache-2.0 WITH LLVM-exception`) that keep the base licence's class; any other one needs review |
| `preference` | a list: of "A OR B" options the policy rates equally, the one whose text the package ships wins; after that, the first in this list |
| `clarifications` | the licence of a package whose metadata is wrong or missing — for example a package that declares none. Each needs `ecosystem`, `name`, the exact `version` (`"*"` only for `ecosystem: "debian"`, the system packages of a Linux bundle, which a product lists itself), `license` (an SPDX expression) and `evidence`: `file`, the file inside the package that proves it, and `sha256`, that file's SHA-256 as 64 lower-case hex characters (`sha256sum <file>` in bash, `(Get-FileHash <file>).Hash.ToLower()` in PowerShell 7). When the file changes, the clarification is reported, so a person looks again |
| `exceptions` | a package whose licence is neither allowed nor denied, accepted until `expires`. Each needs `ecosystem`, `name`, the exact `version` (`"*"` only for `debian`), `reason` and `expires` (`YYYY-MM-DD`); it holds through that day and is reported as expired from the day after. (A ledger decision's `expires` works differently: the topic reopens on that day itself, [ledger.md](ledger.md#a-decision)) |
| `sharedLibrary`, `separateProgram` | each `{ "allowed": [...], "obligation": {...} }`, for a component with the `linkage` `shared-library` or `separate-program` (2.2): a licence listed here is allowed, or allowed with its note, for such a component; a licence not listed here is judged by the lists above, as for any component |

A licence a package uses that is in none of the lists "needs review": recorded as a problem in
`notices.json` unless an unexpired exception names the package.

### 2.2 Components no lock file lists

`extraComponents` names a JSON file for what ships without a lock file — a library linked from the
system, a bundled program. It is a **hand-written inventory**: it stands in for a lock file, and
like one it says which component ships in which version under which licence, but a person writes and
updates it. Legattice cannot tell when an entry is missing or out of date (see "What Legattice cannot
see for you" above); it checks only that each entry is complete.

```json
{
  "components": [
    {
      "name": "libfoo", "version": "1.2.0", "license": "LGPL-2.1-only",
      "copyrights": ["Copyright (c) 2020 The Foo Authors"],
      "linkage": "shared-library", "platforms": ["linux-x64"],
      "repository": "https://example.org/libfoo",
      "sourceArchive": "https://example.org/libfoo-1.2.0.tar.gz"
    }
  ]
}
```

| Field | What |
|---|---|
| `name`, `version` | required, as printed |
| `license` | required, an SPDX expression (spelled `license`, like the package managers' field) |
| `copyrights` | optional, a list of copyright lines |
| `linkage` | required: `linked` (part of the product's executable or bundle), `build-time` (used while the product is built, not shipped), `shared-library` (a separate library file the product loads), `separate-program` (a program of its own shipped beside it, or run by it) |
| `platforms` | optional: a list of the `cargo.targets` labels it ships on, or `"all"` (also when left out) |
| `repository` | optional: where its source lives |
| `sourceArchive` | optional: the archive of exactly this version's source; needed for a copyleft licence, or the notices warn |

A missing required field, an unknown `linkage` or a platform label `cargo.targets` does not define
stops the command, naming the entry. Why list a `build-time` component at all: it ships nothing,
but listing it records that the product relies on it, in the notices and in `notices.json`, under
the same policy as every other component; its entry says "build-time".

### 2.3 What a component's entry says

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

### 2.4 System packages

A product that bundles packages of a Debian or Ubuntu system (for example the libraries inside a
Linux AppImage, the self-contained Linux package) lists them itself: no lock file names them. A
person reads each package's copyright file once and writes the licence it gives. In the settings:

```json
"systemPackages": {
  "list": "foss/appimage-packages.json",
  "heading": "Linux AppImage system libraries",
  "intro": ["What the AppImage carries and where its copyright files are.", "**Written offer.** …"],
  "platforms": ["linux-x64", "linux-arm64"]
}
```

and the list file:

```json
{
  "packages": [
    { "package": "libglib2.0-0t64", "source": "glib2.0", "license": "LGPL-2.1-or-later", "note": "GLib" },
    { "package": "libdbus-1-3", "source": "dbus", "license": "AFL-2.1 OR GPL-2.0-or-later", "platforms": ["linux-x64"] }
  ]
}
```

| Field | What |
|---|---|
| `list` | required: the path of the list file |
| `heading` | required: the title of the section in `THIRD-PARTY-NOTICES.md` |
| `intro` | a list of paragraphs under the heading: what the bundle carries, where the copyright files are, the written offer for the source code — the product's own words |
| `platforms` | the `cargo.targets` labels the packages ship on; default: all of them |
| `linkage` | `shared-library` (default), `separate-program` or `linked`; which part of the policy applies |
| `packages[]` in the list | `package` and `source` (the Debian package and its source package), `license` (an SPDX expression) are required; `note`, `platforms` (a subset of the section's) and `copyrightSha256` (the SHA-256 of the package's Debian copyright file, which the AppImage check (8) requires) are optional. Other fields are left alone |
| `own`, `generated` in the list | only for the AppImage check (8): path globs of the product's own files and of the files its build writes |

Each package is judged with the product's policy as `debian:<package>@*`: the version changes with the
build image, so a policy clarification or exception for it uses version `"*"`. The notices get the
section after the components, before the licence texts: the heading, the paragraphs, and one row per
package (package, source package, licence, platforms — "all" when on every platform of the section —
and the note). `notices.json` gets each package with its evaluation under `systemPackages` (3).
Versions are not listed: an SBOM of the built bundle names them.

### 2.5 Notices inside what the product makes

A product may copy third-party material into a file it makes for its user — Lattice copies KaTeX's
stylesheet and fonts and a GitHub stylesheet into every HTML document it exports. Each copy must carry
that material's notices. The setting `embedded` names, per such notices file, which npm packages are
copied, and the frame of the text; the `notices` command writes the file beside the notices, from the
same data, and `--check` compares it too:

```json
"embedded": [
  {
    "output": "src/lib/export-notices.generated.txt",
    "header": ["Third-party notices", "", "This document was exported by my-app, which copied:", ""],
    "footer": ["", "my-app's own styles: see its licence."],
    "forbidden": ["*/", "</style"],
    "components": [
      { "lockKey": "node_modules/katex", "material": "stylesheet and fonts", "topics": ["LT-cb1928bbb9"] }
    ]
  }
]
```

| Field | What |
|---|---|
| `output` | the file to write, relative to the product's folder; the product's own code embeds it |
| `header`, `footer` | lists of lines (not paragraphs: written as given) before and after the entries |
| `forbidden` | strings the text must not contain, in any case — for the container the product puts it in (above: a CSS comment inside a `<style>` element). A text containing one fails the run |
| `components[]` | `lockKey`: the package's key in `package-lock.json` (`node_modules/…`; the version is the one installed there); `material`: what is copied, in words; `topics`: the ledger topics whose notice additions (section 4) concern the copied material — KaTeX's fonts are under the OFL-1.1, its code is not copied |

The file lists each package — name, version, material, licences, copyright lines, source — with the
additions its `topics` name, then every licence text and quoted excerpt once, naming the packages that use
it. Needs `npm` in the settings. The run **fails without writing anything** when a package is not a shipped
npm package, a topic has no notice addition for it, or the text holds a `forbidden` string.

## 3. notices.json

`foss/notices.json` holds what `THIRD-PARTY-NOTICES.md` says — every component, its licences,
copyright lines and texts — as JSON, for programs rather than people: Legattice's licence gate
([5](#5-the-licence-gate)), and the checks a product still makes itself until they move into
Legattice (BL-12 in [requirements.md](requirements.md#7-backlog--possible-improvements)). The gate
reads `evaluation`; the `notices` command itself does not fail on it, it only warns. Other outputs
reuse the texts.

| Field | What |
|---|---|
| `format` | 1 |
| `product` | `name`, and `licence` when the settings give one |
| `additionsSource` | the `source` of the notice additions applied (4.2), or `null` |
| `components[]` | `ecosystem`, `name`, `version`, `declared`, `used` (licences used), `linkage`, `platforms`, `repository`, `sourceOffer` (the URL of this version's source, or `null`), `copyrights`, `texts[]` (`id`, `source`: `package` (its own file), `standard` (from `licenses/`) or `template` (a standard text filled in for each copy; no file shipped), `file`, `key`), `noticeFiles[]` (`name`, `key`), `additions[]` (`topic`, `licences`, `copyrights`, `texts`, `quotes`, `unquoted`), `obligation`, `evaluation` (`pass`; `category`: `allowed`, `obligation`, `review` or `denied`; `clarified`; `problems`, a list of sentences) |
| `texts` | key → text, for every `key` above (the anchors of the Markdown file) |
| `problems` | additions that cannot be applied: a file missing from the installed package or differing from it by SHA-1, an added licence the policy denies or leaves for review, or a licence with neither a standard text nor a quotable excerpt. The command fails on any of them, so the list is empty in a written file |
| `systemPackages[]` | only with the setting of the same name (2.4): `ecosystem` (`debian`), `name`, `source`, `license`, `linkage`, `platforms`, `note`, `evaluation` as for a component. A licence gate reads them as it reads `components` |
| `unusedAdditions` | additions for versions no longer shipped |
| `warnings` | copyleft components without a known source location; unused policy entries |

## 4. Notice additions

What the scan finds *inside* a package is not in its declared licence — code from another project
carrying its own licence in a header, a font under its own licence. Once a person decides such a
finding in the ledger ([see ledger.md](ledger.md)), the product's notices must carry it too — the
difference between shallow and deep notices.

This section uses the words of the scan and the ledger — a **topic** (a finding a person must decide),
**open**, **closed** and **reopened**, and the decision **outcomes** `accept-as`, `comply`,
`not-shipped` and `remove`. New to them? Read [topics.md](topics.md) and
[ledger.md, Outcomes](ledger.md#outcomes) first.

The file **`notice-additions.json`** lists these decisions (4.2). The scan writes it next to the
topics whenever it runs with a ledger: in the run's results artifact, as
`topics/notice-additions.json` ([scan.md](scan.md#5-called-from-a-products-build)). The product keeps a
copy, usually `foss/notice-additions.json`, named under `additions` in its settings (section 2).
Legattice's `notices` command — the one this document is about, run by the action or by hand
(section 1) — reads that copy and puts the additions into the notices (4.3).

### 4.1 What counts as an addition

A **closed** topic of a **package** whose decision settles the finding as a licence the package does
not declare:

| Decision | Adds |
|---|---|
| `accept-as` with a licence the package does not declare | the licences of the expression that the declared licence does not contain |
| `comply` | the licence found, unless the package declares it |
| a choice out of the declared licence (`accept-as MIT` for `Apache-2.0 OR MIT`) | nothing: the declared licence already covers it |
| `not-shipped`, `remove` | nothing |

Never an addition: open or reopened topics (decide them first), the product's own repository, and a
package that declares no licence. For that last one, the ledger decision (for example `accept-as MIT`
for a package with no licence in its `package.json`) closes the topic, and the product's policy says
the same once more, under `clarifications` ([2.1](#21-the-policy-file)). The two do different jobs:
an addition puts a licence *beside* the declared one, but here there is no declared licence to add
to — the clarification *replaces* the missing declaration, so the notices and the policy check use
it as the package's licence. It also pins the file that proves the licence by its SHA-256, so a
changed file is reported even without a new scan.

### 4.2 The file notice-additions.json

The file the scan writes and the product keeps a copy of (above), here for Lattice:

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
| `source.legattice` | the Legattice commit that ran (the scan workflow passes it to the command that writes the file, `--legattice-commit`; not an option of `notices`). Never `GITHUB_SHA`: in a run called from the product, that is the product's commit |
| `source.ledger` | the commit of the ledger it read (passed the same way, `--ledger-commit`): which decisions made the file. Only the commit: the ledger repository may be private, and its name with it |
| `decision` | outcome, licence and date of the decision. Not its rationale, not who decided: the file is public wherever the product is, the ledger may not be ([ledger.md](ledger.md)) |
| `package.ecosystem` | `cargo` for ORT's type `Crate`, `npm` for `NPM`; any other ORT package type in lower case |
| `licences` | SPDX ids the decision adds, sorted |
| `files` | every code or licence file the topic was found in: path inside the package, the SHA-1 of the file as scanned (40 lower-case hex characters), and the line ranges of the finding. A topic with a file whose SHA-1 ORT did not record cannot be checked against the installed package, so it is not written as an addition: the scan's `topics` step warns about it instead (**Notice addition**), and a person adds that licence by other means — for example a `clarifications` entry — or scans again |
| `copyrights` | the copyright statements the scan found in those files, sorted, each once |

Sorted by package id, then topic id. One package can have several additions — one per topic.

### 4.3 What the notices do with it

For every addition, the `notices` command takes each file in its `files` list — a path inside that
one package — reads the same path in the copy of the package installed for the product (the crate
`cargo metadata` downloaded, or the folder in `node_modules`), checks it by SHA-1, quotes the
lines verbatim, adds the copyright lines, and links a standard text for each added licence where
there is one. A file whose SHA-1 differs is refused: the decision was made on other content. An
addition for a package version the product no longer ships is left out and reported — as a warning on
the run's page (**Annotations**, and in the step's log), in a terminal as a `::warning title=Notices::`
line, and in `notices.json` under `unusedAdditions` — so you know to scan the new version. The run
does not fail. Of the decision, the notices name only the ledger commit, never the scanned product
commit, the date or the run: those change with every scan and would make every scan's notices differ.

### 4.4 Has a scan changed them?

Before a release, a product may want to know whether a fresh scan adds other notices than its
committed `notice-additions.json` — the file the settings name as `additions`:

```sh
node ../legattice/src/scan/cli.mjs compare-additions --product . --scanned results/topics/notice-additions.json
```

They are compared by content: `source` (which scan, which ledger commit, when) and the order of keys
do not count, the order of list items does. It prints the topics that are new, gone or changed, writes
the GitHub output `changed` (`true` or `false`) and, when they differ, a section **Legattice: notice
additions changed** in the job summary. It never fails on a difference: whether that blocks a release
is the product's decision. It fails (usage error) on a missing or malformed file, or settings without
`additions`.

## 5. The licence gate

The `notices` command warns about a component outside the policy, but does not fail. The **licence
gate** is the build step that fails: the product runs it in CI on every build, after the notices
are made or checked, and a release does not ship while it fails. It reads only the product's
`notices.json` (and the list of system packages, 2.4), so it needs neither the lock files' packages
nor the network, and takes a second.

In the product's folder, with Legattice cloned beside it (section 1):

```sh
node ../legattice/src/scan/cli.mjs gate --product .
```

| Option | What |
|---|---|
| `--product P` | the product's folder (required) |
| `--config F` | its settings file; default `P/foss/notices-config.json` |
| `--block` | for a release: a notice addition for a version no longer shipped fails too (without it, a warning) |

It **fails** on three kinds of finding, each reported apart, because each is fixed differently:

| Finding | Fixed by |
|---|---|
| a component or system package whose `evaluation.pass` is `false` (3) | the policy (2.1): a clarification with evidence or a dated exception — or dropping the package |
| a notice addition that cannot be applied (`problems` in `notices.json`), and with `--block` one for a version no longer shipped (`unusedAdditions`) | a new scan, deciding what it reopens, and its new `notice-additions.json` (section 4) |
| a system package listed but without a result in `notices.json`, or one with a result but no longer listed: the notices are older than the list | making the notices again (the settings' `regenerate` commands) and committing them |

Warnings recorded in `notices.json` (`warnings`; without `--block`, `unusedAdditions`) are shown and
do not fail. Every finding is an annotation (titles `Policy`, `Notice addition`, `Notices out of
date`, `Licence gate`) and appears in the run's summary under **Legattice licence gate**, each kind
with what to do; for out-of-date notices, the commands to run.

The gate trusts `notices.json` to match the product's lock files: run it after the `notices` command
with `--check` (CI), or after writing the notices.

## 6. The SBOM

An **SBOM** (Software Bill of Materials) is a machine-readable list of the components a product
ships. The `sbom` command writes one per build target — **only when it is run**: neither the notices
action nor the scan writes this SBOM, and it is gone when the job ends unless the workflow keeps it
([when an SBOM is produced](outputs.md#11-when-an-sbom-is-produced)). It writes it in the CycloneDX
1.6 JSON format, from the product's `notices.json`: like the gate, it needs neither the lock files'
packages nor the network.

In the product's folder, with Legattice cloned beside it (section 1):

```sh
node ../legattice/src/scan/cli.mjs sbom --product . --out-dir sbom
```

| Option | What |
|---|---|
| `--product P` | the product's folder (required) |
| `--config F` | its settings file; default `P/foss/notices-config.json` |
| `--out-dir D` | the folder to write to (required) |
| `--targets T,…` | only these targets (their `triple`s in the settings' `cargo.targets`); default all |
| `--version V` | the product's version; default `version` in the npm manifest (settings `npm.manifest`) |

It writes `<name>-<label>.cdx.json` per target: `<name>` is the npm manifest's `name` (else the
settings' `product.name`), `<label>` the target's `label`. A product without `cargo.targets` gets one
file, labelled `all`. Each file lists the components of `notices.json` shipped on that target (their
`platforms` name its label, or `all`), sorted, with:

- the **licence**: the declared expression (`acknowledgement: declared`) — or, where a closed ledger
  decision added licences (a notice addition, section 4), the **concluded** one: the declared
  expression AND each added licence it does not already name (`acknowledgement: concluded`), e.g.
  `MIT AND Xfig`. The declared expression and the topics are then kept as properties
  (`legattice:declared-licence`, one `legattice:ledger-topic` per addition);
- `scope: excluded` for a component used only to build (`build-time`), and the linkage as the
  property `legattice:linkage`;
- the property `legattice:licence-clarified` (the policy file's path) where the policy chose the
  licence (2.1);
- the purl (Cargo, npm) and the source repository.

The system packages (2.4) are not in it: the SBOM of a built bundle lists them, which `release-files`
can add to the release's zip (6.1). The file has no timestamp and its serial number is derived from
its content, so the same commit gives the same file (LGT-REQ-09). It **fails** (usage error) when `notices.json` is missing or malformed, when `--targets`
names a target the settings do not have, or when no version is known.

### 6.1 The release files: everything a release attaches, in one step

The `release-files` command writes what a product's release attaches, from the same inputs as `sbom`:

```sh
node ../legattice/src/scan/cli.mjs release-files --product . --out-dir release-files
```

It writes two files into `--out-dir`:

- **`<name>_<version>_sbom.zip`**: one SBOM per target, as `sbom` writes them (each combining every
  package manager and the extra components, with the ledger's decisions), plus every CycloneDX file
  `--include` names: SBOMs the product made itself, for example one of the system packages inside a
  bundle it built (2.4). The files are sorted by name; the zip has a fixed date (1980-01-01) and is
  written by Legattice with Node's built-ins, so the same commit gives the same bytes (LGT-REQ-09).
- **the notices** (`THIRD-PARTY-NOTICES.md`, or the file `output.notices` names), copied.

| Option | What |
|---|---|
| `--product P`, `--config F`, `--targets T,…`, `--version V` | as for `sbom` (section 6) |
| `--out-dir D` | the folder to write to (required) |
| `--include F1,F2,…` | CycloneDX JSON files to add to the zip, under their file names |

Attaching the files is one line in the product's release job, for example
`gh release upload "$TAG" release-files/*`: Legattice attaches nothing itself, so it never needs
write access to a product ([outputs.md](outputs.md#2-bringing-them-into-the-product)).

It **fails** (usage error) for the same reasons as `sbom`, and when the notices are missing (make or
check them first), when an included file is missing, not JSON or not CycloneDX (`"bomFormat":
"CycloneDX"`), or when two files in the zip would have the same name.

## 7. The vulnerability audit

The `audit` command sorts the known vulnerabilities of the product's packages by what they mean for a
release. It runs two tools on the lock files of the product's settings and reads the product's
`notices.json` (what ships):

- `npm audit --json --package-lock-only` (npm; GitHub's advisory database), in the folder of the npm lock file;
- `cargo audit --json --file <Cargo.lock>` (Cargo; the RustSec database; needs
  [cargo-audit](https://github.com/rustsec/rustsec/tree/main/cargo-audit) installed), once per Cargo.lock of
  the settings' cargo manifests (beside the manifest, or in the nearest folder above it).

```sh
node ../legattice/src/scan/cli.mjs audit --product .
```

Both tools exit with 1 when they find something; what they printed is still the report. Each run has a
limit of 10 minutes (cargo audit first fetches the RustSec database); a run stopped at the limit or by a
signal is not audited, even with partial output. A product that runs the tools itself can give their
reports instead (`--npm-report`, `--cargo-report`): then Legattice runs neither.

| Option | What |
|---|---|
| `--product P` | the product's folder (required) |
| `--config F` | its settings file; default `P/foss/notices-config.json` |
| `--npm-report F`, `--cargo-report F` | the tools' JSON reports, when the product ran them; with either, one is expected for each package manager of the settings (`npm`, `cargo`). Without both, Legattice runs the tools |
| `--block` | for a release: fail on what blocks (below); without it, the command only reports |
| `--today D` | the day exceptions are compared with (`YYYY-MM-DD`); default today |

Every finding gets one status:

| Status | What | Blocks a release (`--block`) |
|---|---|---|
| `blocking` | a vulnerability in a package version that ships (`notices.json`), without a valid exception | yes |
| `excepted` | the same, with an exception not yet expired | no |
| `development` | a vulnerability in a version that does not ship (a development tool) | no |
| `informational` | a RustSec warning: unmaintained, unsound, yanked | no |

A report that is missing or not JSON (the tool did not run, or not to its end) is **not audited**; with `--block` that
fails too, since nothing was checked. Each blocking finding and each missing report is an
annotation (`Vulnerable shipped component`, `Vulnerability audit incomplete`): an error with
`--block`, a warning without. The job summary gets a section **Legattice vulnerability audit** with
every finding.

**Exceptions** are a JSON file the settings name as `advisoryExceptions`:

```json
{ "exceptions": [
  { "ecosystem": "cargo", "package": "glib", "advisory": "RUSTSEC-2024-0429",
    "reason": "why the product is not affected, or why the risk is accepted", "expires": "2027-03-31" }
] }
```

`advisory` is the advisory's id: for Cargo the RUSTSEC id or one of its aliases (`GHSA-…`, `CVE-…`),
for npm the `GHSA-…` id only (npm audit reports no aliases). From the day after `expires` the
finding blocks again. An exception that matches no shipped finding any more is reported as unused,
to be removed.

## 8. The check of a built Linux AppImage

A Linux AppImage carries libraries of the Ubuntu system it was built on, which no lock file lists. The
product lists them (2.4); the `appimage` command checks, on the Ubuntu machine that built the AppImage,
that the AppImage carries nothing else, and writes its SBOM with the exact package versions:

```sh
./demo.AppImage --appimage-extract          # unpacks into squashfs-root/
node ../legattice/src/scan/cli.mjs appimage --product . --appimage demo.AppImage \
  --unpacked squashfs-root --target linux-x64 --out-dir sbom
```

| Option | What |
|---|---|
| `--product P` | the product's folder (required) |
| `--appimage F` | the AppImage file: its runtime is read from it |
| `--unpacked D` | the same AppImage, unpacked |
| `--target L` | the target label (`cargo.targets`) it was built for: a Linux triple on x86_64 or aarch64, one of the system packages' `platforms` |
| `--out-dir O` | where the SBOM goes: `O/<name>-<L>-appimage.cdx.json` |
| `--config F`, `--version V` | as for `sbom` (6) |

It needs the settings' `systemPackages` (2.4) with, in the list file, `copyrightSha256` for every package
and the globs `own` and `generated`, and the settings' `extraComponents` (2.2) with the AppImage's
bundler parts:

```json
{ "name": "AppImage runtime", "…": "…", "appImage": { "runtimeCommit": "fedfad5" } },
{ "name": "AppRun", "…": "…", "appImage": { "files": ["AppRun.wrapped"] } }
```

Exactly one component names `runtimeCommit`: the type2-runtime commit whose build recipe was reviewed.
Globs: `*` within a path segment, `?` one character within it, `**` across segments.

Every file of the unpacked AppImage must be one of:

- a licence file: `usr/share/doc/<package>/copyright` or `usr/share/common-licenses/<name>`;
- the product's own (`own`) or written by its build (`generated`);
- a bundler part (`appImage.files`);
- a file of a listed package (`dpkg -S`, of the AppImage's architecture; a library under `usr/lib/` by
  name in the system's library directories, symlinks followed to the real file), which brought its
  copyright folder.

And for each copyright folder the AppImage carries: the package is listed for this target, its copyright
file has the listed hash, every `/usr/share/common-licenses/` text that file names is carried too, and its
policy result in `notices.json` passes. The runtime must name the reviewed type2-runtime commit. A
package listed but absent, or a bundler part absent, is a warning. Each problem is an error annotation
(`AppImage check`); the SBOM — one component per package carried, `pkg:deb/ubuntu/<package>@<version>?arch=…`,
the listed licence, the Ubuntu source archive — is written first, then the run fails on any problem.
