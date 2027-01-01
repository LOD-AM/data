# LOD-AM data

Released data of **LOD-AM, Linked Open Data for Ancient Metallurgy** ([lod-am.net](https://lod-am.net)): chemical and
lead isotope analyses of metal objects dated before the Iron Age, collected from publications.

<!-- numbers -->
| | |
|---|---|
| Publications | 274 |
| Chemical analyses | 17,245 |
| Lead isotope analyses | 1,423 |
| Analysed objects | 15,407 |
| Sites | 1,653 |
| RDF triples | 1,472,451 |
<!-- /numbers -->

Every release is archived on Zenodo as a dataset with its own DOI. Cite the DOI of the version you used, and the
original publications of the analyses (`csv/publications.csv`).

## Files
| File | Content |
|---|---|
| `published/<citation key>.ttl` | the complete data as RDF (Turtle), one file per publication |
| `csv/chemical_analyses.csv` | one row per chemical analysis, one column per element |
| `csv/lead_isotope_analyses.csv` | one row per lead isotope analysis, one column per ratio |
| `csv/publications.csv` | the publications with DOI and number of analyses |
| `release-manifest.json` | how the release was made: versions, checks, sha256 of every RDF file |

The data model is described in [LOD-AM/knowledge-graph](https://github.com/LOD-AM/knowledge-graph)
(`CONVENTIONS.md`). The CSV tables are made from the RDF and leave some of it out (type hierarchy, links to other
vocabularies, area outlines). The RDF is authoritative.

## Reading the tables
UTF-8, comma-separated, decimal point. In Excel, import with a decimal **point**: with German settings, a double click
can turn values such as `1.05` into dates.

**Chemical composition** (`Cu_percent`, `Sn_percent` …), in percent by weight, as reported:

| Cell | Meaning |
|---|---|
| `0.35` | the reported value |
| `<0.01`, `≤0.01` | reported only as an upper limit |
| `n.d.` | analysed, not detected |
| empty | not analysed, or reported in another way (e.g. "trace", "main component"): see `analysis_remarks` |

- **Copper** is empty for copper-base objects on purpose: many publications calculate it as the difference to 100 %.
- **Lead isotope ratios** are as reported. Ratios a publication doesn't give are empty, not calculated.
- **Dating:** `phase_start` and `phase_end` are years, negative = BC. They date the find context (feature or site), not
  the object itself, after the source in `chronology`. Several phases are separated by `; `, in the same order in the
  three columns `phase`, `phase_start` and `phase_end`.
- **Location:** WGS 84. `location_certainty` is empty if no restriction is known; `area` = the point stands for an area,
  `vicinity` = near the named place, `uncertain` = the source is not sure of the site.
- `sampled_part` is empty if the analysis is recorded for the object as a whole.
- `find_iri` groups several analyses of one object. All `…_iri` addresses are permanent and open the record.

## Limits
- The analyses come from many laboratories, methods and decades. Detection limits and accuracy differ: check
  `method`, `laboratory` and the publication before comparing values.
- The collection reflects what has been published and entered so far. It is not a representative sample.
- Found an error? Please open an issue here or write to info@lod-am.net.

## How a release is made
Nothing is edited here by hand. Once a day, `.github/workflows/release.yml` fetches the data release live on lod-am.net from
[LOD-AM/website](https://github.com/LOD-AM/website), checks it, builds the tables (`npm run build`) and, if the data
changed, publishes a GitHub release, which Zenodo archives. Up to 1.0.0 (2026-12-24) the data were archived with the
[website](https://doi.org/10.5281/zenodo.21299713).

Licence: [CC BY 4.0](LICENSE).
