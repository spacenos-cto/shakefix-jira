// ShakeFix + Relate: every decision below is one Cypher statement run by Relate.
// The agent proposes; these queries decide; a human approves anything marked HOLD.
// Parameters are passed as $name. Run them yourself with the Relate CLI or the browser view.

// name: owner_file
// Which source file defines the component the user pointed at (from the shake's component stack)?
MATCH (sym:Symbol {name: $owner})-[:IN]->(f:File)
WHERE f.kind IN ['component', 'screen']
RETURN f.path AS file, sym.id AS symbol;

// name: scope
// LAYER 1 — the scope gate's allow-list for one shake.
// Every file on a render path from the screen the user saw to the component they pointed at,
// plus the file that draws the element itself, plus style files those files use.
// For each file: which OTHER screens also draw it (that decides ALLOW vs HOLD).
// The path may start at the screen's own file or at a layout / app shell that wraps it (Next.js app router, _app).
MATCH (sc:Screen {route: $route})-[:ENTRY]->(entry:File)
MATCH (owner:File {path: $ownerFile})
MATCH (start:File) WHERE start = entry OR EXISTS { (start)-[:WRAPS]->(entry) }
MATCH p = (start)-[:RENDERS]->*(owner)
UNWIND nodes(p) AS f
WITH DISTINCT sc, f
WITH sc, collect(f) AS chain
OPTIONAL MATCH (:File {path: $ownerFile})-[:RENDERS]->(ef:File)-[:EMITS]->(:Element {cy: $element})
WITH sc, chain + CASE WHEN ef IS NULL THEN [] ELSE [ef] END AS files
UNWIND files AS f
OPTIONAL MATCH (f)-[:USES]->(st:File {kind: 'style'})
WITH sc, files, collect(DISTINCT st) AS styles
UNWIND files + styles AS f
WITH DISTINCT sc, f
RETURN f.path AS file, f.kind AS kind,
       CASE WHEN f.kind = 'style'
         THEN COLLECT { MATCH (f)<-[:USES]-(:File)<-[:RENDERS]-*(:File)-[:WRAPS]->{0,1}(:File)<-[:ENTRY]-(o:Screen) WHERE o <> sc RETURN DISTINCT o.route }
         ELSE COLLECT { MATCH (f)<-[:RENDERS]-*(:File)-[:WRAPS]->{0,1}(:File)<-[:ENTRY]-(o:Screen) WHERE o <> sc RETURN DISTINCT o.route }
       END AS alsoOn
ORDER BY file;

// name: guard_tests
// Existing tests that visit the shaken screen or check an element drawn by an in-scope file:
// a fix may not edit them, and they must stay green.
MATCH (t:Test)
WHERE EXISTS { (t)-[:VISITS]->(:Screen {route: $route}) }
   OR EXISTS { (t)-[:CHECKS]->(:Element)<-[:EMITS]-(f:File) WHERE f.path IN $scopeFiles }
RETURN t.file AS test, COLLECT { MATCH (t)-[:VISITS]->(s:Screen) RETURN s.route } AS visits
ORDER BY test;

// name: make_shake_graph
// The throwaway per-shake graph: what the user saw -> component -> files -> functions -> tests.
MATCH (sc:Screen {route: $route}), (el:Element {cy: $element})
CREATE (sh:Shake {id: $shakeId, session: $session, build: $build, said: $said, at: $at})
CREATE (sh)-[:SAW]->(sc), (sh)-[:POINTED_AT]->(el)
WITH sh
UNWIND $scope AS x
MATCH (f:File {path: x.file})
CREATE (sh)-[:IN_SCOPE {alsoOn: x.alsoOn}]->(f)
WITH DISTINCT sh
UNWIND $guards AS g
MATCH (t:Test {file: g})
CREATE (sh)-[:GUARDED_BY]->(t)
RETURN count(*) AS guards;

// name: gate
// LAYER 1 — the gate. One row per file/function an agent's patch touches.
// ALLOW: on the render path and drawn only on this screen.  HOLD: on the path but also drawn on
// other screens (a human approves, with those screens listed).  BLOCK: off the path, or an edit
// to an existing guard test, or to the agent's own rules, or hidden characters.  New test files are allowed (that is the regression test).
UNWIND $touches AS t
MATCH (sh:Shake {id: $shakeId})
OPTIONAL MATCH (sh)-[r:IN_SCOPE]->(:File {path: t.file})
OPTIONAL MATCH (sh)-[:GUARDED_BY]->(g:Test {file: t.file})
OPTIONAL MATCH (sym:Symbol {id: t.symbol})
WITH t, r, g, sym,
     CASE
       WHEN coalesce(t.agentRules, false) THEN 'BLOCK'
       WHEN coalesce(t.hidden, 0) > 0 THEN 'BLOCK'
       WHEN g IS NOT NULL THEN 'BLOCK'
       WHEN t.newFile AND (t.file CONTAINS '/cypress/e2e/' OR coalesce(t.isTest, false)) THEN 'ALLOW'
       WHEN r IS NULL THEN 'BLOCK'
       WHEN size(r.alsoOn) > 0 THEN 'HOLD'
       ELSE 'ALLOW'
     END AS verdict
RETURN t.file AS file, coalesce(sym.name, CASE WHEN t.newFile THEN '(new file)' ELSE '(file level)' END) AS fn,
       verdict,
       CASE
         WHEN coalesce(t.agentRules, false) THEN "edits the coding agent's own rules (agent instructions, settings or MCP servers): a person must make that change" + CASE WHEN coalesce(t.hidden, 0) > 0 THEN "; it also hides " + toString(t.hidden) + " invisible or text-reversing character(s)" ELSE "" END
         WHEN coalesce(t.hidden, 0) > 0 THEN 'adds ' + toString(t.hidden) + ' invisible or text-reversing character(s) a reviewer cannot see'
         WHEN g IS NOT NULL THEN 'edits an existing test that guards this screen'
         WHEN verdict = 'ALLOW' AND t.newFile THEN 'new regression test'
         WHEN r IS NULL THEN 'not on the path from the screen the user saw'
         WHEN verdict = 'HOLD' THEN 'on the path, but also drawn on ' + reduce(s = '', x IN r.alsoOn | s + CASE WHEN s = '' THEN '' ELSE ', ' END + x)
         ELSE 'on the path, drawn only on this screen'
       END AS why;

// name: explain_block
// For a blocked file: how (if at all) it connects to the screen the user saw.
MATCH (sc:Screen {route: $route})-[:ENTRY]->(entry:File), (f:File {path: $file})
OPTIONAL MATCH p = ANY SHORTEST (entry)-[:RENDERS|USES|CALLS_API|HANDLED_BY|CALLS_RPC|OWNS]->+(f)
RETURN CASE WHEN p IS NULL THEN [] ELSE [n IN nodes(p) | coalesce(n.path, n.name, n.route)] END AS via,
       CASE WHEN p IS NULL THEN [] ELSE [x IN relationships(p) | type(x)] END AS hops;

// name: silent_victims
// LAYER 2 — every other session that rendered the faulty function in a build that carried it.
// Code layer (Symbol -> File -> screens that render it) joined to runtime layer (Build -> Session -> Step)
// in ONE statement. A cart screen with no lines never draws CartItem, so it is excluded.
MATCH (bad:Symbol {id: $symbol})<-[:CHANGED {change: 'introduced'}]-(intro:Build)
OPTIONAL MATCH (bad)<-[:CHANGED {change: 'fixed'}]-(fix:Build)
MATCH (b:Build) WHERE b.deployedAt >= intro.deployedAt AND (fix IS NULL OR b.deployedAt < fix.deployedAt)
MATCH (bad)-[:IN]->(:File)<-[:RENDERS]-*(:File)<-[:ENTRY]-(sc:Screen)
MATCH (b)<-[:RAN]-(s:Session)-[:STEP]->(st:Step)-[:ON]->(sc)
WHERE s.id <> $shaker AND EXISTS { (st)-[:SHOWED]->(:Product) }
WITH s, b, sc, min(st.t) AS firstSeen
RETURN s.id AS session, s.user AS user, b.id AS build, sc.route AS screen, firstSeen
ORDER BY firstSeen;

// name: victim_lines
// What each candidate actually saw (for replaying the fix's regression check).
MATCH (s:Session)-[:STEP]->(st:Step)-[:ON]->(:Screen {route: $route})
WHERE s.id IN $sessions
MATCH (st)-[r:SHOWED]->(p:Product)
RETURN s.id AS session, st.i AS step, p.id AS product, p.units AS units, p.nanos AS nanos, r.quantity AS quantity;

// name: baseline_log_search
// BASELINE (no graph): what an APM log search would do — every session that called the cart API
// while the bad build was live.
MATCH (s:Session)-[:STEP]->(st:Step)
WHERE s.id <> $shaker AND st.t >= $fromT AND st.t < $toT AND 'GET /api/cart' IN st.apis
RETURN DISTINCT s.id AS session;

// name: baseline_same_as_reporter
// BASELINE (no graph): "find users who did what the reporter did" — same screen, same product
// in the cart, inside the same time window.
MATCH (s:Session)-[:STEP]->(st:Step)-[:ON]->(:Screen {route: $route})
MATCH (st)-[:SHOWED]->(:Product {id: $product})
WHERE s.id <> $shaker AND st.t >= $fromT AND st.t < $toT
RETURN DISTINCT s.id AS session;

// name: precedent
// LAYER 3 — fix precedent: vector search over past real fixes, then traverse to the files they
// touched and mark which are on this shake's path. Vector + traversal in one statement.
MATCH (pr:Precedent)
SEARCH pr IN (VECTOR INDEX precedent_vec FOR $vec LIMIT 5)
SCORE AS score
OPTIONAL MATCH (pr)-[:TOUCHED]->(f:File)
OPTIONAL MATCH (sh:Shake {id: $shakeId})-[:IN_SCOPE]->(f)
RETURN pr.sha AS sha, pr.subject AS subject, round(score * 1000) / 1000.0 AS score,
       collect(DISTINCT f.path) AS touched, collect(DISTINCT CASE WHEN sh IS NULL THEN null ELSE f.path END) AS onThisPath
ORDER BY score DESC;

// name: exposure
// Triage: how many sessions drew a component at all (any screen that renders it, any build).
// An exposure count, not a victim count: it says how far a bug in this file could reach.
MATCH (f:File {path: $file})<-[:RENDERS]-*(:File)<-[:ENTRY]-(sc:Screen)<-[:ON]-(:Step)<-[:STEP]-(s:Session)
RETURN count(DISTINCT s) AS sessions, collect(DISTINCT sc.route) AS screens;

// name: blast_radius
// For any changed file (no shake needed): which screens draw or use it, directly or through the app shell,
// and which existing tests cover those screens. Powers `shakefix check` and the GitHub Action's PR report.
UNWIND $files AS path
OPTIONAL MATCH (f:File {path: path})
RETURN path AS file, f.kind AS kind,
       COLLECT { MATCH (f)<-[:RENDERS|USES]-*(:File)-[:WRAPS]->{0,1}(:File)<-[:ENTRY]-(s:Screen) RETURN DISTINCT s.route } AS screens,
       COLLECT { MATCH (f)<-[:RENDERS|USES]-*(:File)-[:WRAPS]->{0,1}(:File)<-[:ENTRY]-(:Screen)<-[:VISITS]-(t:Test) RETURN DISTINCT t.file } AS tests;

// name: exposure_by_window
// RULED OUT, AND WHY (added for ShakeFix for Jira): every session that drew the faulty function with items on screen,
// split into inside / outside the bad-build window. With the victims and the replay this accounts for every session.
MATCH (bad:Symbol {id: $symbol})<-[:CHANGED {change: 'introduced'}]-(intro:Build)
OPTIONAL MATCH (bad)<-[:CHANGED {change: 'fixed'}]-(fix:Build)
MATCH (bad)-[:IN]->(:File)<-[:RENDERS]-*(:File)<-[:ENTRY]-(sc:Screen)
MATCH (b:Build)<-[:RAN]-(s:Session)-[:STEP]->(st:Step)-[:ON]->(sc)
WHERE EXISTS { (st)-[:SHOWED]->(:Product) }
WITH DISTINCT s, (b.deployedAt >= intro.deployedAt AND (fix IS NULL OR b.deployedAt < fix.deployedAt)) AS inWindow
RETURN inWindow, count(s) AS sessions;

// name: after_fix
// BEFORE -> AFTER (added 17 Dec): every session that drew the faulty function with items on screen
// on the fix build or a later one. Their inputs are replayed against the old code: how many the fix protected.
MATCH (bad:Symbol {id: $symbol})<-[:CHANGED {change: 'fixed'}]-(fix:Build)
MATCH (bad)-[:IN]->(:File)<-[:RENDERS]-*(:File)<-[:ENTRY]-(sc:Screen)
MATCH (b:Build)<-[:RAN]-(s:Session)-[:STEP]->(st:Step)-[:ON]->(sc)
WHERE b.deployedAt >= fix.deployedAt AND EXISTS { (st)-[:SHOWED]->(:Product) }
RETURN DISTINCT s.id AS session, b.id AS build;

// name: load_fixes
// FIX COLLISION (13 Dec): every open fix and the files/functions it edits, in a throwaway graph.
UNWIND $fixes AS x
MERGE (f:Fix {issue: x.issue})
WITH f, x
UNWIND x.edits AS e
MERGE (file:File {path: e.file})
CREATE (f)-[:EDITS {fn: e.fn}]->(file);

// name: fix_collisions
// Two open fixes that edit the same file: whichever merges second changes code the first one was checked against.
// Both go to a person (HOLD). sameFunctions: the functions both fixes change.
MATCH (me:Fix {issue: $issue})-[a:EDITS]->(file:File)<-[b:EDITS]-(other:Fix)
WHERE other.issue <> $issue
RETURN other.issue AS issue, collect(DISTINCT file.path) AS files,
       collect(DISTINCT CASE WHEN a.fn = b.fn AND a.fn <> '(file level)' AND a.fn <> '(new file)' THEN a.fn ELSE null END) AS sameFunctions
ORDER BY issue;

// ===================== CASE FILE (added 19 Dec 2026) =====================
// One shared case file per bug for everyone working it: coding agents over MCP, the Rovo agent, people in the
// panel, and ShakeFix itself (its gate verdicts, victim counts and fix scope are recorded as facts).
// Nothing is deleted: an entry is superseded by a REPLACES link. Every node and link carries the time it was
// recorded, so each question below can be asked "as of" any moment ($asOf, epoch ms).
// Entry.type: claim | question | decision | fact (fact = recorded by ShakeFix from the code graph).
// Links: (a)-[:SUPPORTS]->(b) a backs b · (a)-[:CONTRADICTS]->(b) · (new)-[:REPLACES]->(old) · (a)-[:ANSWERS]->(q)

// name: case_replaced
// Superseded entries as of a moment, and what replaced them.
MATCH (n:Entry)-[r:REPLACES]->(e:Entry)
WHERE r.at <= $asOf
RETURN e.id AS id, n.id AS replacedBy, n.text AS replacedByText;

// name: case_current
// What the case file says now (or as of $asOf): every entry recorded by then and not replaced by then.
MATCH (e:Entry)
WHERE e.at <= $asOf AND NOT e.id IN $gone
RETURN e.id AS id, e.type AS type, e.kind AS kind, e.text AS text, e.by AS by, e.byKind AS byKind, e.at AS at
ORDER BY at;

// name: case_disagreements
// Where the case file disagrees with itself: two current entries linked by CONTRADICTS.
MATCH (a:Entry)-[r:CONTRADICTS]->(b:Entry)
WHERE r.at <= $asOf AND a.at <= $asOf AND b.at <= $asOf AND NOT a.id IN $gone AND NOT b.id IN $gone
RETURN a.id AS from, b.id AS to, r.why AS why
ORDER BY from, to;

// name: case_open_questions
// Questions nobody has answered with a current entry.
MATCH (q:Entry {type: 'question'})
WHERE q.at <= $asOf AND NOT q.id IN $gone
  AND NOT EXISTS { (a:Entry)-[r:ANSWERS]->(q) WHERE r.at <= $asOf AND a.at <= $asOf AND NOT a.id IN $gone }
RETURN q.id AS id, q.text AS text, q.by AS by, q.at AS at
ORDER BY at;

// name: case_rests_on
// Does each decision still stand? Follow SUPPORTS back from the decision, any number of steps. A decision falls
// when anything it rests on (directly or further back) has been replaced, or is a claim contradicted by a current
// entry. ShakeFix's own facts come from the code graph: a claim that contradicts one is refuted, the fact still stands.
MATCH (d:Entry {type: 'decision'})
WHERE d.at <= $asOf AND NOT d.id IN $gone
OPTIONAL MATCH p = (s:Entry)-[:SUPPORTS]->+(d)
WHERE s.at <= $asOf AND all(x IN relationships(p) WHERE x.at <= $asOf)
WITH d, s, p,
     CASE
       WHEN s IS NULL THEN null
       WHEN s.id IN $gone THEN 'replaced'
       WHEN s.type <> 'fact' AND EXISTS { (c:Entry)-[k:CONTRADICTS]-(s) WHERE k.at <= $asOf AND c.at <= $asOf AND NOT c.id IN $gone } THEN 'contradicted'
       ELSE null
     END AS problem
RETURN d.id AS decision, s.id AS support, problem,
       CASE WHEN p IS NULL THEN [] ELSE [n IN nodes(p) | n.id] END AS chain;

// name: case_search
// Search the case file: entries recorded by $asOf whose text holds every word (lower case). Replaced entries are
// included and marked, so an old answer is still findable but never mistaken for a current one.
MATCH (e:Entry)
WHERE e.at <= $asOf AND all(w IN $words WHERE toLower(e.text) CONTAINS w)
RETURN e.id AS id, e.type AS type, e.text AS text, e.by AS by, e.at AS at, e.id IN $gone AS replaced
ORDER BY at DESC
LIMIT 20;

// name: case_about
// What the case file says about one file or screen (ABOUT links come from a claim's files and root cause).
MATCH (e:Entry)-[:ABOUT]->(t:Topic {name: $topic})
WHERE e.at <= $asOf
RETURN e.id AS id, e.type AS type, e.text AS text, e.by AS by, e.at AS at, e.id IN $gone AS replaced
ORDER BY at DESC;

// name: case_topics
// Every file or screen the case file talks about, with how many current entries mention it.
MATCH (e:Entry)-[:ABOUT]->(t:Topic)
WHERE e.at <= $asOf AND NOT e.id IN $gone
RETURN t.name AS topic, count(e) AS entries
ORDER BY entries DESC, topic;
