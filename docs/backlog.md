# Backlog — status

A summary of the backlog's status. The items themselves — what, why, drawback — are in
[requirements.md, section 7](requirements.md#7-backlog--possible-improvements); that table is the
source, and this summary follows it. Not planned or promised.

| # | Item | Status |
|---|---|---|
| BL-1 | Version Legattice for its callers (`@v1`) | Done with release 1.0.0; open: psuctl switching to `@v1` |
| BL-2 | Tests on every push and pull request | Done |
| BL-3 | The product's `policy.json` in the ledger repository | Open |
| BL-4 | `notice-additions.json` read from the ledger repository | Open |
| BL-5 | Notices as an optional step of the scan | Open |
| BL-6 | Choose the ledger for a manual run in Legattice | Open |
| BL-7 | The SBOM takes the ledger's decisions | Done for the product's SBOM per target; open: the scan's own SBOM |
| BL-8 | Copyright holders named only in source files | Open |
| BL-9 | Private products | Open |
| BL-10 | SPDX `WITH` parsing; `GFDL-*` as weak copyleft | Done |
| BL-11 | `scan.yml` comment on the input defaults | Done |
| BL-12 | Move the FOSS logic still kept in products into Legattice | Lattice done (1.1.0: AppImage check, audit tools, no wrappers) but for its installer check (BL-19); open: psuctl's `jq` comparisons, its gate and audit |
| BL-13 | Local and offline use, checked | Open |
| BL-14 | Legattice scans itself | Done; its release files with release 1.0.0 |
| BL-15 | One way to find the ledger, locally and on GitHub | Open (today only `drafts` searches) |
| BL-16 | Finer scan scoping | Open |
| BL-17 | An action that brings a scan's notices back by pull request | Not confirmed — an option only |
| BL-18 | The release's SBOMs and notices in one step | Done with release 1.0.0 (`release-files` command) |
| BL-19 | Check that every shipped package carries the notices | Open (Lattice's `assert-bundled.sh` today; needs a Windows/macOS/Linux test matrix first) |

**In short:** 5 done (BL-2, 10, 11, 14, 18); 3 done but for a remainder (BL-1, 7, 12); 10 open (BL-3,
4, 5, 6, 8, 9, 13, 15, 16, 19); 1 not confirmed (BL-17).
