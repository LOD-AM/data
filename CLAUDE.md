# CLAUDE.md: LOD-AM data

The released data, archived on Zenodo as a dataset per release. **Public repo, only released data.**

- `published/`, `release-manifest.json`: fetched daily from LOD-AM/website `main` (`release.yml`, `scripts/fetch.sh`; public, so no
  key), where the owner merges each "Data release". Never edit them here: correct the research database (LOD-AM/ingest) instead.
- `csv/`, `.zenodo.json`, `CITATION.cff` and the numbers in `README.md` are made by `scripts/build.mjs`; change the script.
  The tables only rearrange the RDF (values as reported, nothing computed); the script stops at anything it doesn't know.
- `npm ci`, `npm run build`, `npm run check` (CI on pull requests).
- `release.yml` runs `scripts/release.sh` daily, on every push to `main` and by hand: a release only if `published/` or `csv/` changed.
  Pushes to `main` come only from this workflow; everything else goes through a PR.
- Zenodo reads `.zenodo.json` and ignores `CITATION.cff` when both exist.

## LOD-AM project (shared block: keep identical in every repo)
Source of truth: knowledge-graph `CLAUDE.md`. Edit it there first, then copy it unchanged; CI (`scripts/check_shared_block.sh`) fails on drift.
LOD-AM = Linked Open Data for Ancient Metallurgy, a one-person research project (https://lod-am.net).
Scope (owner, 2026-12-16): analyses of metal objects dated before the Iron Age; the transition from Bronze to Iron is in, the Iron Age and later are out (details: ingest `docs/decisions.md`).
- `LOD-AM/knowledge-graph`: data model, vocabularies, converters, data. **Authority for all modelling rules** (`CONVENTIONS.md`).
- `LOD-AM/triplestore`: Apache Jena Fuseki (Docker) that serves the knowledge graph.
- `LOD-AM/ingest` (**private**): the owner's research database (dump), its checks and correction rounds; the database as a whole stays private until the owner says otherwise.
- `LOD-AM/pipeline`: the data pipeline, code only (database snapshot → R2RML/Ontop → enrichment → checks → released publications); runs on the data LXC, never with data on GitHub.
- `LOD-AM/extractor` (**private**): extracts analysis data from publications with local models on the owner's AI machine, as proposals for review that go into the research database (ingest).
- `LOD-AM/website`: Eleventy site and blog, self-hosted.
- `LOD-AM/presentation-template` (**private**): Quarto template for talks in the look of the website.
- `LOD-AM/planning` (**private**): project management for all repos: one issue per task, state in labels (see its README).
- `LOD-AM/ontologies`, `vocabularies`, `converter`: **superseded** by knowledge-graph; don't edit.

Rules for every repo:
- Base IRI `https://w3id.org/lod-am/id/`; CIDOC CRM **7.1.3**. Don't restate modelling rules elsewhere; link to knowledge-graph `CONVENTIONS.md`.
- Work on a branch and open a PR to `main`; never push to `main`. Create issues, PRs or comments only when asked.
- Domain/modelling decisions belong to the owner: raise them as `LOD-AM/planning` issues (label `modelling`) instead of deciding silently.
- Never commit secrets (passwords, SMTP credentials, `.env`, `shiro.ini`).
- English for code, docs and commits. Keep commits small and explain *why*.
- Verify before you claim: run the repo's checks and report what you ran.
- Open work lives in `LOD-AM/planning` (issues with `status:`/`area:` labels; keep them true);
  PRs reference it (`Closes LOD-AM/planning#<n>`). Each CLAUDE.md's "Where to resume" keeps only
  repo-specific notes. The owner merges PRs; after a merge, start new work from the updated `main`.
