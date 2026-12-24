// Checks published/*.ttl against release-manifest.json and writes everything derived from them:
//   csv/chemical_analyses.csv, csv/lead_isotope_analyses.csv, csv/publications.csv
//   .zenodo.json, CITATION.cff, the numbers in README.md
//
//   node scripts/build.mjs           write the files
//   node scripts/build.mjs --check   write nothing; fail if a file is not what the data gives
//
// The tables only rearrange the RDF: values as reported, nothing computed. Whatever the script doesn't know
// (a new unit, two values in one cell, an unlisted file) stops it, so nothing gets lost silently.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { Parser } from "n3";

const check = process.argv.includes("--check");
process.chdir(new URL("..", import.meta.url).pathname);
const fail = (msg) => { console.error(`build: FAIL ${msg}`); process.exit(1); };

// --- 1. Only what the release manifest lists, byte for byte ---
const manifest = JSON.parse(readFileSync("release-manifest.json", "utf8"));
const c = manifest.checks || {};
if (c.terms !== "passed" || c.shacl_violations !== 0 || c.test_materialize !== "passed") fail(`the pipeline's checks did not all pass: ${JSON.stringify(c)}`);
const listed = new Map((manifest.publications?.files || []).map((p) => [p.file.replace(/^published\//, ""), p]));
const present = readdirSync("published").sort();
if (!listed.size) fail("the release manifest lists no publication");
for (const f of present) {
  if (!listed.has(f)) fail(`published/${f} is not in the release manifest`);
  if (createHash("sha256").update(readFileSync(`published/${f}`)).digest("hex") !== listed.get(f).sha256) fail(`published/${f}: sha256 differs from the release manifest`);
}
for (const f of listed.keys()) if (!present.includes(f)) fail(`published/${f} is in the manifest but missing`);

// --- 2. Read the RDF: subject -> predicate -> objects ---
const BASE = "https://w3id.org/lod-am/id/";
const NS = {
  rdf: "http://www.w3.org/1999/02/22-rdf-syntax-ns#", rdfs: "http://www.w3.org/2000/01/rdf-schema#",
  crm: "http://www.cidoc-crm.org/cidoc-crm/", crmsci: "http://www.cidoc-crm.org/extensions/crmsci/",
  crmarchaeo: "http://www.cidoc-crm.org/extensions/crmarchaeo/", dc: "http://purl.org/dc/elements/1.1/",
  dcterms: "http://purl.org/dc/terms/", prism: "http://prismstandard.org/namespaces/basic/2.0/",
  fabio: "http://purl.org/spar/fabio/", skos: "http://www.w3.org/2004/02/skos/core#",
  qudt: "http://qudt.org/schema/qudt#", unit: "http://qudt.org/vocab/unit#", geo: "http://www.opengis.net/ont/geosparql#",
  afp: "http://purl.allotrope.org/ontologies/process#", afx: "http://purl.allotrope.org/ontologies/property#",
};
const iri = (q) => { const [p, l] = q.split(":"); return NS[p] + l; };
const store = new Map(), all = new Set();
for (const f of present) {
  for (const { subject, predicate, object } of new Parser().parse(readFileSync(`published/${f}`, "utf8"))) {
    const s = subject.value, key = `${s} ${predicate.value} ${object.id}`;
    if (all.has(key)) continue;   // records shared by publications
    all.add(key);
    if (!store.has(s)) store.set(s, new Map());
    const p = store.get(s);
    if (!p.has(predicate.value)) p.set(predicate.value, []);
    p.get(predicate.value).push(object);
  }
}
const get = (s, q) => store.get(s)?.get(iri(q)) || [];
const vals = (s, q) => get(s, q).map((o) => o.value);
const one = (s, q) => { const v = vals(s, q); if (v.length > 1) fail(`<${s}> has ${v.length} values of ${q}`); return v[0] ?? ""; };
const label = (s, q = "rdfs:label") => { const l = get(s, q); return (l.find((o) => o.language === "en") || l.find((o) => o.language === "de") || l[0])?.value ?? ""; };
const join = (a) => [...new Set(a.filter(Boolean))].join("; ");
const identifier = (s, type) => join(vals(s, "crm:P1_is_identified_by").filter((i) => vals(i, "crm:P2_has_type").includes(BASE + type)).map((i) => one(i, "crm:P190_has_symbolic_content")));

// --- 3. One row per analysis ---
const METHODS = {   // Allotrope classes, with their labels
  AFP_0000527: "spectrometry", AFP_0002680: "assay", AFP_0001427: "mass spectrometry", AFP_0001185: "quantitative analysis assay",
};
const RATIOS = ["pb206_pb204", "pb207_pb204", "pb208_pb204", "pb207_pb206", "pb208_pb206", "pb204_pb206"];
const siteOfPlace = new Map();
for (const s of store.keys()) if (/\/site\/[^/]+$/.test(s)) for (const p of vals(s, "crm:P53_has_former_or_current_location")) siteOfPlace.set(p, s);
const isSite = (s) => s.startsWith(`${BASE}site/`);

function context(find) {
  const features = vals(find, "crmarchaeo:AP21i_is_contained_in");
  const sites = features.length ? features.flatMap((f) => vals(f, "crm:P46i_forms_part_of").filter(isSite))
    : vals(find, "crm:P53_has_former_or_current_location").map((p) => siteOfPlace.get(p));
  const site = [...new Set(sites)];
  if (site.length !== 1 || !site[0]) fail(`<${find}> has ${site.length} sites`);
  const place = one(site[0], "crm:P53_has_former_or_current_location");
  const wkt = one(one(place, "geo:hasGeometry"), "geo:asWKT").match(/^POINT ?\((-?[\d.]+) (-?[\d.]+)\)$/);
  if (!wkt) fail(`<${site[0]}>: no point`);
  // A context is dated, not the object: the feature's phases, or the site's for finds without a feature
  const phases = (features.length ? features : site).flatMap((s) => vals(s, "crm:P8i_witnessed"));
  const span = (p, q) => one(one(p, "crm:P4_has_time-span"), q);
  return {
    site_iri: site[0], site: label(site[0]), site_name_as_reported: identifier(site[0], "name_as_reported"),
    longitude: wkt[1], latitude: wkt[2],
    location_certainty: join(vals(place, "crm:P2_has_type").map((t) => t.replace(`${BASE}location_`, ""))),
    region: join(vals(place, "crm:P89_falls_within").map((r) => label(r))),
    feature: join(features.map((f) => label(f))),
    phase: phases.map((p) => label(p)).join("; "),
    phase_start: phases.map((p) => span(p, "crm:P79_beginning_is_qualified_by")).join("; "),
    phase_end: phases.map((p) => span(p, "crm:P80_end_is_qualified_by")).join("; "),
    culture: join(phases.flatMap((p) => vals(p, "crm:P9i_forms_part_of")).map((x) => label(x))),
    chronology: join(phases.flatMap((p) => vals(p, "skos:inScheme")).map((x) => label(x, "skos:prefLabel"))),
  };
}
// A cell is a value, an upper limit or "not detected", exactly one of them
function element(m) {
  if (one(m, "qudt:unit") !== iri("unit:PERCENT")) fail(`<${m}>: unit is not percent`);
  const cell = [...vals(m, "qudt:numericValue"), ...vals(m, "afx:AFX_0000675").map((v) => `<${v}`), ...vals(m, "afx:AFX_0000676").map((v) => `≤${v}`),
    ...vals(m, "crm:P2_has_type").map((t) => (t === `${BASE}not_detected` ? "n.d." : fail(`<${m}>: unknown type ${t}`)))];
  if (cell.length !== 1) fail(`<${m}> has ${cell.length} values`);
  return cell[0];
}
const rows = [], seen = new Set();
for (const a of store.keys()) {
  if (!/\/analysis\/[^/]+$/.test(a)) continue;
  const cells = {};
  for (const m of vals(a, "afx:AFX_0000395")) {
    const tail = m.slice(a.length + 1);
    if (cells[tail]) fail(`<${a}> has ${tail} twice`);
    if (RATIOS.includes(tail)) cells[tail] = one(m, "qudt:numericValue") || fail(`<${m}> has no value`);
    else if (/^[a-z]{1,2}$/.test(tail)) cells[tail] = element(m);
    else fail(`<${m}>: unknown measurement`);
    seen.add(m);
  }
  const lead = Object.keys(cells).filter((k) => RATIOS.includes(k)).length;
  if (lead && lead !== Object.keys(cells).length) fail(`<${a}> mixes elements and isotope ratios`);
  const sampled = one(`${a}/sampling`, "crmsci:O3_sampled_from");
  const find = one(sampled, "crm:P46i_forms_part_of") || sampled;
  if (!/\/find\/[^/]+$/.test(find)) fail(`<${a}>: no find`);
  const cls = vals(a, "rdf:type").map((t) => t.replace(NS.afp, "")).filter((t) => t.startsWith("AFP_"));
  if (cls.length !== 1 || !METHODS[cls[0]]) fail(`<${a}>: unknown method ${cls}`);
  const pub = one(a, "crm:P70i_is_documented_in"), findPubs = vals(find, "crm:P70i_is_documented_in");
  rows.push({ lead: lead > 0, cells, pub, row: {
    analysis_iri: a, publication: one(pub, "dcterms:identifier"), analysis_no: one(a, "dcterms:identifier"),
    method: METHODS[cls[0]], laboratory: join(vals(a, "crm:P14_carried_out_by").map((l) => label(l))),
    find_iri: find, find_no: identifier(find, "old_identifier"), drawing_no: identifier(find, "drawing_number"),
    object_type: join(vals(find, "crm:P2_has_type").map((t) => label(t, "skos:prefLabel"))),
    object_name_as_reported: identifier(find, "object_name_as_reported"),
    sampled_part: sampled === find ? "" : sampled.slice(find.length + 1).replaceAll("_", " "),
    ...context(find),
    find_publications: join(findPubs.map((p) => one(p, "dcterms:identifier"))),
    find_remarks: join(vals(find, "crm:P3_has_note")), analysis_remarks: join(vals(a, "crm:P3_has_note")),
  } });
}
const measured = [...store.keys()].filter((s) => /\/analysis\/[^/]+\/([a-z]{1,2}|pb\d+_pb\d+)$/.test(s)).length;
if (measured !== seen.size) fail(`${measured} measurements in the RDF, ${seen.size} in the tables`);
rows.sort((x, y) => (x.row.publication < y.row.publication ? -1 : x.row.publication > y.row.publication ? 1 : x.row.analysis_iri < y.row.analysis_iri ? -1 : 1));

const quote = (v) => (/[",\r\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v);
// UTF-8 with a byte order mark: without it Excel garbles Cyrillic
const csv = (head, data) => `\uFEFF${[head, ...data.map((r) => head.map((h) => r[h] ?? ""))].map((r) => r.map((v) => quote(String(v))).join(",")).join("\n")}\n`;
const meta = Object.keys(rows[0].row).filter((k) => !k.endsWith("remarks")), remarks = ["find_remarks", "analysis_remarks"];
const chem = rows.filter((r) => !r.lead), iso = rows.filter((r) => r.lead);
const elements = [...new Set(chem.flatMap((r) => Object.keys(r.cells)))].sort((a, b) => {
  const first = ["cu", "sn", "pb", "as", "sb", "ag", "ni", "bi", "au", "zn", "co", "fe"], i = (e) => (first.indexOf(e) + 1 || 99);
  return i(a) - i(b) || (a < b ? -1 : 1);
});
const table = (set, cols, name) => csv([...meta, ...cols.map(name), ...remarks],
  set.map((r) => ({ ...r.row, ...Object.fromEntries(cols.map((k) => [name(k), r.cells[k]])) })));
const symbol = (e) => `${e[0].toUpperCase()}${e.slice(1)}_percent`;

// --- 4. Publications ---
const analysesOf = Map.groupBy(rows, (r) => r.pub), pubRows = [];
for (const f of present) {
  const key = f.replace(/\.ttl$/, "");
  const pub = [...store.keys()].find((s) => /\/pub\/[^/]+$/.test(s) && vals(s, "dcterms:identifier").includes(key)) || fail(`no record of publication ${key}`);
  const mine = analysesOf.get(pub) || [], book = one(pub, "dcterms:isPartOf");
  pubRows.push({ citation_key: key, publication_iri: pub, authors: join(vals(pub, "dc:creator")), year: one(pub, "fabio:hasPublicationYear"),
    title: one(pub, "dcterms:title"), journal_or_book: one(pub, "prism:publicationName") || (book && one(book, "dcterms:title")),
    volume: one(pub, "prism:volume"), issue: one(pub, "prism:issueIdentifier"),
    pages: one(pub, "prism:pageRange") || join([one(pub, "prism:startingPage"), one(pub, "prism:endingPage")]).replace("; ", "–"),
    doi: one(pub, "prism:doi"), chemical_analyses: mine.filter((r) => !r.lead).length, lead_isotope_analyses: mine.filter((r) => r.lead).length });
}

// --- 5. Citation metadata ---
const n = (x) => x.toLocaleString("en-US");
const N = { publications: present.length, chemical: chem.length, lead: iso.length, finds: new Set(rows.map((r) => r.row.find_iri)).size,
  sites: new Set(rows.map((r) => r.row.site_iri)).size, triples: all.size };
const TITLE = "LOD-AM: Linked Open Data for Ancient Metallurgy. Chemical and lead isotope analyses of ancient metal objects";
const summary = `${n(N.chemical)} chemical and ${n(N.lead)} lead isotope analyses of ${n(N.finds)} metal objects from ${n(N.sites)} sites, dated before the Iron Age, compiled from ${n(N.publications)} publications`;
const KEYWORDS = ["archaeometallurgy", "Linked Open Data", "Bronze Age", "Chalcolithic", "chemical composition", "lead isotope analysis", "copper alloys", "CIDOC CRM", "RDF"];
const zenodo = {
  title: TITLE, upload_type: "dataset", access_right: "open", license: "cc-by-4.0", language: "eng",
  creators: [{ name: "Fricke, Fabian", orcid: "0000-0003-3223-2079" }],
  description: `<p>${summary}. Values are given as reported in the publications; every analysis names its source, its object, the find context and the chronology used for the dating.</p>`
    + "<p>The data are provided as RDF (<code>published/</code>, one Turtle file per publication, CIDOC CRM 7.1.3 and extensions) and as CSV tables (<code>csv/</code>) with the same content in a simpler form. <code>README.md</code> explains the columns and the limits of the data. Records can be browsed and queried at <a href=\"https://lod-am.net\">lod-am.net</a>.</p>"
    + "<p>Please also cite the original publications of the analyses you use (<code>csv/publications.csv</code>).</p>",
  keywords: KEYWORDS,
  related_identifiers: [
    { identifier: "10.5281/zenodo.21299713", relation: "continues", resource_type: "software" },          // LOD-AM website, held the data up to 1.0.0
    { identifier: "10.5281/zenodo.24636960", relation: "isDocumentedBy", resource_type: "software" },     // the data model (knowledge-graph)
  ],
};
const cff = `cff-version: 1.2.0
message: "If you use these data, please cite them as below, and the original publications of the analyses (csv/publications.csv)."
type: dataset
title: ${JSON.stringify(TITLE)}
abstract: ${JSON.stringify(`${summary}.`)}
authors:
  - family-names: Fricke
    given-names: Fabian
    orcid: "https://orcid.org/0000-0003-3223-2079"
repository: "https://github.com/LOD-AM/data"
url: "https://lod-am.net/"
license: CC-BY-4.0
keywords:
${KEYWORDS.map((k) => `  - ${k}`).join("\n")}
`;
const readme = readFileSync("README.md", "utf8");
const MARK = /(<!-- numbers -->\n)[\s\S]*?(\n<!-- \/numbers -->)/;
if (!MARK.test(readme)) fail("README.md has no <!-- numbers --> block");
const numbers = `| | |\n|---|---|\n| Publications | ${n(N.publications)} |\n| Chemical analyses | ${n(N.chemical)} |\n| Lead isotope analyses | ${n(N.lead)} |\n| Analysed objects | ${n(N.finds)} |\n| Sites | ${n(N.sites)} |\n| RDF triples | ${n(N.triples)} |`;

const files = {
  "csv/chemical_analyses.csv": table(chem, elements, symbol),
  "csv/lead_isotope_analyses.csv": table(iso, RATIOS, (r) => r.replace(/pb(\d+)_pb(\d+)/, "$1Pb_$2Pb")),
  "csv/publications.csv": csv(Object.keys(pubRows[0]), pubRows),
  ".zenodo.json": `${JSON.stringify(zenodo, null, 2)}\n`,
  "CITATION.cff": cff,
  "README.md": readme.replace(MARK, (_, a, b) => a + numbers + b),
};
mkdirSync("csv", { recursive: true });
for (const [f, text] of Object.entries(files)) {
  if (!check) writeFileSync(f, text);
  else if (!existsSync(f) || readFileSync(f, "utf8") !== text) fail(`${f} is not what the data gives: run npm run build`);
}
console.log(`build: ok, ${summary}; ${n(N.triples)} triples, ${n(measured)} measurements`);
