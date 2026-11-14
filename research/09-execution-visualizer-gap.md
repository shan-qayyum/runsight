# 09 - Is there an unmet gap for a "see your code run as a picture" VS Code extension?

Date checked: 2026-11-14 (all sources read on this date unless stated). Read-only research: nothing installed, no logins, no personal data sent. I did NOT install or run any extension, so "works / broken" claims come from issue threads and source code, not from running them.

Labels: **verified** = I read it at the source (how stated). **unverified** = second-hand or snippet only. **guess** = my interpretation.

## Short answer

Thin gap. Demand for Python-Tutor-style visualisation is real outside VS Code (Python Tutor: 10M+ users by 2021, per its own paper), and the two old VS Code incumbents are dead or half-broken. But the gap is not empty: at least five new VS Code extensions appeared in 2026 and none has more than about 17k installs. So nobody has won it yet, and a newcomer would face small rivals plus a free browser tool with 10M+ users. python-preview's 3.19M installs are weak evidence of demand.

---

## 1. The two "abandoned" extensions

### dongli.python-preview ("Python Preview")
- Marketplace API (POST extensionquery, filterType 7 by name, flags 914), verified: published 2018-09-14, last updated 2018-09-25, version 0.0.4, installs 3,188,921, rating 4.30 from 27 ratings, updateCount 22,902.
- Marketplace page https://marketplace.visualstudio.com/items?itemName=dongli.python-preview (fetch tool summary): needs "Python 3.6 or Python 2.7" on PATH. No Q&A or review text appeared in the content I got (tabs not rendered). README has no feature list, only 2 GIFs, and credits OnlinePythonTutor among projects it relies on without saying how. **verified** (page). How it uses Python Tutor: **guess** (probably OPT's trace logger; I did not read the repo source).
- GitHub https://github.com/dongli0x00/python-preview: 123 stars, pushed_at 2018-09-25, not archived (GitHub API, verified). 33 open issues (search API, issues only). I read #6 (25 comments): the maintainer never replies. **verified**.
- Top complaints (issue list + issue pages, verified):
  - #6 "Use python 3 instead of python 2" (24 comments, open, 2019): ignores the VS Code interpreter and PATH order; users hand-edit two JS files in the installed extension (workaround posts 2020 to 2022).
  - #4 "Failed to launch the Python Process, please validate the path 'python'" (15 comments, open).
  - #28 only uses the global python environment (no conda/venv); #19 / #30 "PREVIEW IS BLANK"; #20 / #36 "not working".
  - #38 (opened 2025-03-21) "What are people using in Python Preview's place now that it's deprecated in Visual Studio?". A commenter suggests pythontutor.com but says it has less visualisation than the original, and that they "found it seemed discontinued" (2025-04). Another commenter (2026-03) says to open pythontutor.com inside VS Code with the Simple Browser command.
  - #39 (2025-12) "Any alternative to this?": asker says a tool a professor recommended in 2019 no longer works in VS Code and has disappeared (paraphrase from fetch summary).
  - #36 (2024-03): a commenter says it does not work on the latest VS Code. Single-user claim, **unverified** by me.
- Does it still work? **Unverified**, I did not run it. Evidence it is fragile: engines.vscode ^1.26.0 (2018, package.json read), targets Python 2.7/3.6, 33 open issues with zero maintainer replies, blank-preview reports 2020-2024.
- Why people still install it:
  - Verified: 3.19M installs vs 27 ratings (about 0.001%). Ratings do not suggest millions of engaged users.
  - Verified (Marketplace API, ExtensionPack property): it is bundled in extension packs: demystifying-javascript.python-extensions-pack (1,004,975 installs), davidrockburn.py-pack (83,003), walkme.Python-extension-pack (44,458), sugatoray.jinja-extension-pack (20,623), raits.python-development (6,462), bcakyz.python-web-pack (5,691). Sum about 1.16M, roughly 36% of its installs. I only found packs through about 10 search terms, so there may be more.
  - Verified: generic searches ("visualize", "memory visualizer", "data structure visualizer") return it near the top (sorted by installs), so it is discoverable.
  - Guess: the rest is long-tail install-and-forget from 2018-2020. Marketplace counts installs, not use; I cannot see active users.

### hediet.debug-visualizer ("Debug Visualizer")
- API verified: published 2019-08-07, last updated 2022-12-01, version 2.4.0, installs 333,437, rating 3.84 from 25 ratings, updateCount 183,571 (many installs are still receiving updates, i.e. still present on machines).
- Page https://marketplace.visualstudio.com/items?itemName=hediet.debug-visualizer and README https://raw.githubusercontent.com/hediet/vscode-debug-visualizer/master/extension/README.md (verified): full support only for JS/TS (node, pwa-node, chrome...); "Basic support" for Dart, Go, Python, C#, PHP, Java, C++, Swift, Rust, Ruby means "only JSON strings can be visualized" unless you write code that builds the JSON. The built-in Object Graph extractor "Stops after 50 nodes".
- GitHub https://github.com/hediet/vscode-debug-visualizer: 8.2k stars, 95 open issues, last commit 2025-03-17 (read from a shallow clone's git log), not archived.
- Top complaints (comment counts, verified):
  - #63 "what do I need to do to add full python/Language X support?" (37 comments, open since 2020-07). Maintainer hediet named the hard parts: identifying Python data structures, injecting extractors into the debuggee without making users install libraries, user-written extractors. On 2020-09-02 he wrote he is "no python expert" and asked others to look at the PR. Never resolved.
  - #70 Java (17 comments), #53 C++ demo (17), #129 Rust demo (19), #119 C/C++, #76 Go: language support beyond JS never became first-class.
  - #206 C# 1024-char JSON limit; #191 Python debug adapter truncates strings (maintainer: "Seems to be 64k characters"), thread unresolved since 2024-01.
  - #130 "Release with latest Python additions" (open).
- Current-Python status: master's PyVisualizationSupport.ts has supportedDebugAdapters = ["python", "debugpy"] and package.json says version 2.6.0 (both read in the clone). PR #243 "add debugpy to supportedDebugAdapters" was merged 2025-03-17; later release requests (Apr and May 2025) show no maintainer reply. The Marketplace still shows 2.4.0 (2022-12-01). So the fix exists in git and, as far as I can verify, never shipped. Whether 2.4.0 works with today's debugpy sessions is **unverified** (guess: it does not recognise the "debugpy" session type).
- Maintainer statements: I found no deprecation or "unmaintained" notice on the README or repo page. He still merged a PR in March 2025.

---

## 2. Demand outside VS Code

### Python Tutor (Philip Guo)
- Homepage https://pythontutor.com/ (fetch-tool summary, not raw HTML): "25+ million users since 2010", "500+ million visualizations", "180+ countries", "10,000+ schools", "10,000 to 20,000 people using it daily right now". Languages: Python, Java, C, C++, JavaScript. No VS Code/IDE integration mentioned. No as-of date on the page.
- Primary papers (I downloaded the PDFs and read the text with pdftotext):
  - SIGCSE 2013 https://pg.ucsd.edu/publications/Online-Python-Tutor-web-based-program-visualization_SIGCSE-2013.pdf: "over 200,000 people" in the prior three years; "Over 30,000 people (unique IP addresses) per month"; embedded in digital textbooks with about 16,000 viewers/month. Limitations: "numbers and anecdotes are no substitutes for a rigorous evaluation of efficacy"; steps one line at a time; "can visualize only several hundred execution steps of programs with relatively small data structures. It is not meant to be used for debugging production-sized software". Verified (full text).
  - UIST 2021 https://par.nsf.gov/servlets/purl/10309256 ("Ten Million Users and Ten Years Later"): "over ten million people in over 180 countries" (unique IPs that ran code); 200 million pieces of code; Python, Java, C, C++, JavaScript, Ruby; about 15,000 users/day on weekdays and 8,000 on weekends (2020); 36% of 2020 traffic from Google searches like "visualize code" and "python tutor"; 504 unique .edu domains link to it; 55 publications from 35 research groups. Verified (full text). No VS Code integration in the text (I grepped).
  - Search snippets (unverified): "over 20 million" in Guo's 2024 research statement; older "1.2 million ... 11 million pieces of code". Different dates, not conflicts.
- Official VS Code integration: none found (web search 2026-11-14; plus issues #38/#39 above where users fall back to the browser). Absence of evidence only. A JupyterLab extension exists (jupyterlab-pytutor, snippet only, unverified).
- Interpretation: unique-IP counts mix over- and under-counting (Guo says so himself); the audience is mostly students and instructors (summer low, .edu referrers).

### Thonny
- https://thonny.org/ (summary): beginner Python IDE with a Variables view, optional heap/reference view (name -> address -> value), separate call-frame windows when stepping into a call, and expression-evaluation stepping. No usage numbers on the page. https://github.com/thonny/thonny shows 4.0k stars.
- PyPI downloads (pypistats API, 2026-11-14): thonny 14,910 last month, 3,363 last week (verified). This excludes the bundled installers, so it understates. I found no Thonny user count. Guess: real but modest adoption, mostly classrooms.

### Others
- memory_graph (Python package, Bas Terwijn, University of Amsterdam): https://github.com/bterwijn/memory_graph, 1.1k stars, BSD-2, needs Graphviz; works as a debugger watch in VS Code (mg.stack_vscode()), PyCharm, Cursor, Jupyter. PyPI 5,240 downloads last month (pypistats). Not an extension; shows Python users hacking the same picture into VS Code through watch expressions.
- JetBrains debugger data views and the Algorithm Visualizer web tool: not checked.

---

## 3. Marketplace competitors (API, 2026-11-14)

Method: POST https://marketplace.visualstudio.com/_apis/public/gallery/extensionquery, filterType 8 = Microsoft.VisualStudio.Code, filterType 10 = search text, flags 256, sortBy 4, pageSize 50. 15 terms: python tutor, visualize, memory visualizer, data structure visualizer, execution visualizer, algorithm visualization, pointer visualizer, heap visualizer, linked list, recursion visualizer, code visualizer, debug visualizer, call stack visualizer, program visualization, variable visualizer. About 428 distinct hits; I filtered by hand. Only the top 50 per term were seen, so small extensions can be missed. Detail re-queried per extension (filterType 7).

Runtime / execution visualisers (the actual category):

| Extension | Installs | Rating | Last updated | Notes |
|---|---|---|---|---|
| dongli.python-preview | 3,189,344 | 4.3 (27) | 2018-09-25 | section 1 |
| xirider.livecode "LiveCode for python" | 1,416,055 | 4.3 (3) | 2020-06-26 | real-time variable evaluation; inline values, not a diagram |
| hediet.debug-visualizer | 333,464 | 3.8 (25) | 2022-12-01 | section 1 |
| appland.appmap | 72,939 | 4.9 (47) | 2026-11-08 | records app runtime, shows "pictures of behavior", MCP for coding agents; different job (AI-code review via traces), not step-through |
| hediet.realtime-debugging | 17,290 | 5.0 (7) | 2020-05-14 | "visualizes how your code is being executed" (live inline values) |
| MCCProgrammer.debug-dataStructures-visualizer-extension | 16,867 | none | 2026-10-14 | published 2026-03-18; draws trees, lists, stacks, queues, heaps, hash tables from a DAP session; tested with Python (debugpy) and Java; detects structures by field names (left/right/next); redraws at each stop; no C/C++/Rust. Page read directly. About 16.8k installs in 8 months with 0 ratings (guess: could be partly inflated; I cannot audit) |
| jwwylar.python-visualizer | 13,957 | 5.0 (1) | 2026-05-08 | published 2024-09-17; listing page and GitHub repo both return HTTP 404 today (curl) while the API still lists it. Status unclear |
| SSW-JKU.javawiz (JavaWiz) | 4,782 | 5.0 (2) | 2026-11-08 | Java only; Institute for System Software, Johannes Kepler University Linz; 10 views (stack/heap memory, linked lists, trees, flow chart), step backward; v2.4.1, needs JDK 25 |
| algolens.algolensorg (AlgoLens) | 3,567 | none | 2026-10-10 | published 2026-07-27; "traced from a real execution, never simulated"; C++ and Python; arrays, graphs, DP, recursion (DSA-prep angle) |
| KANAKPRABHAKAR.vyuha (VYUHA) | 2,499 | 5.0 (1) | 2026-10-20 | published 2026-08-27; "run your code in any language ... 3D" |
| MaheshG.python-execution-visualizer | 2,117 | none | 2026-02-28 | "like Python Tutor inside VS Code": frames, heap graph, diffing, time travel; Python 3.8+; depth limit 10; MIT |
| jakub-beranek.memviz | 1,753 | 5.0 (2) | 2024-10-12 | C stack/heap/pointers |
| codewrapper12.dsa-playback | 691 | none | 2026-10-14 | published 2026-10-12; multi-language DSA step-by-step |
| cofcaipythontutor.aipythontutor | 145 | none | 2026-07-27 | AI chat tutor, not a visualiser |

Static / adjacent (not execution):
- DucPhamNgoc.codevisualizer "CodeVisualizer": 25,116 installs, 4.7 (7), updated 2026-09-13, v1.1.0. Its page says tree-sitter static analysis flowcharts and dependency graphs; it does NOT run code. So it is not a competitor for "see it run". Correction to the lead: "real-time" in its tagline means live-updating while you edit, not runtime tracing.
- labuladong.leetcode-helper 98,188 installs (2026-07-12) and LeetCode.vscode-leetcode 1,300,139 (2024-09-13): interview-prep surface, not visualisers.
- mcu-debug.memory-view 1.69M and eclipse-cdt.memory-inspector 563k: raw memory bytes for embedded debugging, a different job.
- JSON Crack (794k) and similar: static data graphs.

Interpretation: no maintained incumbent above about 17k installs in the "step through and draw frames/heap" category. 2026 brought a cluster of new entrants, which says other people see the same gap, and that it is not empty. Install numbers for new extensions are unaudited.

---

## 4. Does seeing execution help understanding?

- Sorva, Karavirta, Malmi (2013), ACM TOCE 13(4), 64 pages, https://doi.org/10.1145/2490822. I downloaded a mirror PDF and read the abstract and section 6.3. Verified quotes: "The results of evaluations largely support the use of program visualization in introductory programming education, but research to date is insufficient for drawing more nuanced conclusions with respect to learner engagement." Systems are "often short-lived research prototypes". Evaluations were "usually ... carried out by the system authors themselves at their own institutions". "Student opinions are a notoriously treacherous measure". "Most of the existing systems have not been experimentally evaluated at all." The experiments mostly compare controlled viewing against no visualisation. Population: beginners (CS1).
- Hundhausen, Douglas, Stasko (2002), "A Meta-Study of Algorithm Visualization Effectiveness", J. Visual Languages and Computing 13, 259-290: 24 controlled experiments; how learners use the visualisation matters more than what it shows. **Unverified** (search snippets only; I did not read the paper).
- Guo (SIGCSE 2013, read in full): no efficacy study; he says so himself. Verified.
- Notional machines: Fincher et al. 2020 working-group report, conceptual. A 2023 paper says their effectiveness has rarely been evaluated (search snippet, unverified).
- Recent controlled work: arXiv 2509.26466 (abstract read, verified): N=829 students in an intro Python course over 12 weeks; a multi-view tool (code, memory diagrams, analogies) vs single-visual vs text-only; multi-view gave higher engagement; overall cognitive load did not differ significantly; prior experience moderated results. Other small studies where Python Tutor users did worse than users of a new tool (n=42, n=17) are search snippets only, **unverified**. Read these as modest and mixed.
- Professionals: weak. Lieber, Brandt, Miller (CHI 2014, Theseus, always-on runtime visualisation in a JS editor): lab study with graduate students and interviews with nine professional programmers; users developed strategies and used the info to navigate code (abstract on MIT DSpace https://dspace.mit.edu/handle/1721.1/90445, verified abstract only). That shows professionals use live runtime information, not that it improves comprehension. The Whyline by Ko and Myers (a debugger that answers "why did / why did not" questions, not a state diagram) reportedly sped up experts; figures are second-hand slide claims, **unverified**, and it is a different technique.
- Interpretation: moderate-to-positive for novices with generic step-through visualisation, but mostly author-run lab studies and thin on effect sizes. For professionals there is no direct evidence that heap/stack diagrams help. Do not market learning gains as proven.

---

## 5. Technical feasibility: language-agnostic via DAP

Sources: DAP spec https://microsoft.github.io/debug-adapter-protocol/specification (downloaded, read relevant parts) and https://microsoft.github.io/debug-adapter-protocol/overview (fetched); vscode.d.ts https://raw.githubusercontent.com/microsoft/vscode/main/src/vscode-dts/vscode.d.ts (downloaded, grepped).

What you can get (verified):
- DebugSession.customRequest(command, args) (vscode.d.ts line about 17034) sends any DAP request: stackTrace (frames), scopes (per frame), variables (by variablesReference, paging via start/count only when the adapter supports it), evaluate (expression in a frame; contexts watch/repl/hover/clipboard).
- debug.registerDebugAdapterTrackerFactory(debugType, factory) gives a DebugAdapterTracker with onWillReceiveMessage / onDidSendMessage ("read-access to the communication between the editor and a debug adapter"). So you can see the DAP stopped event (reasons: step, breakpoint, exception, pause, entry...), continued, terminated, invalidated, memory. hediet.debug-visualizer does exactly this: DebuggerProxy.ts registers a tracker for "*" and reacts to "stopped" (clone, verified). debug.activeStackItem and onDidChangeActiveStackItem also exist (vscode.d.ts about 17608).
- A variables entry has name, value (display string), type (if supportsVariableType), variablesReference (greater than 0 means it has children), evaluateName, optional memoryReference (for pointers, generally a reference to the memory address, only if supportsMemoryReferences), namedVariables / indexedVariables.

What DAP does NOT give (verified in the spec):
- No stable object identity. Overview, "Lifetime of Object References": "their lifetime is limited to the current suspended state. Once execution resumes, object references become invalid and DAP clients must not use them. When execution is paused again, object references no longer refer to the same objects." Adapters may "reset the counter to 1 when execution resumes". So "this is the same object as at the previous step" cannot rely on variablesReference.
- No typed heap model. A variable is a name, a value string and a child tree; "list", "dict", "linked-list node" are not typed (only a type string and presentationHint). Aliasing and cycles show up as repeated expansions you must detect yourself. Adapters may truncate (hediet issue 191: about 64k chars).
- memoryReference is optional and meant for readMemory/hex views (native debugging). Spec: "Clients should not make assumptions how individual memory references relate to each other." Not a portable object id.
- No history. You see state only at stops, so animation means driving stepIn/next and snapshotting at each stopped event. Backwards stepping needs your own snapshot store (few adapters offer reverse debugging). Python Tutor instead records one full trace per run (Guo UIST 2021).
- evaluate and expanding properties can run user code (getters, __repr__) and change behaviour.

Per-language differences:
- Python / debugpy (verified in source, microsoft/debugpy shallow clone 2026-11-14, src/debugpy/_vendored/pydevd/_pydevd_bundle/pydevd_suspended_frames.py): get_variable_reference() returns id(self.value), the CPython object id, and the registry is cleared when execution resumes (_variable_reference_to_variable.clear()). So within one stop, two names bound to the same object get the same variablesReference (aliasing is detectable), and the number is often the same across steps while the object is alive. This is an implementation detail, not a spec guarantee, and ids can be reused after garbage collection. Interpretation: for Python you can get usable cross-step identity cheaply; for other adapters do not assume it. I did not see supportsMemoryReferences advertised in the adapter capability lists I read (adapter/clients.py); not exhaustively checked. debugpy is the debug type the VS Code Python extension uses now; the old "python" type was replaced, which is what broke older trackers (hediet PR 243).
- JavaScript / js-debug: source not read. hediet supports it fully by injecting JS extractors via evaluate (README). Whether js-debug exposes stable ids: not checked.
- Java: microsoft/java-debug behaviour not verified. JDWP (underneath) gives each object one objectID for its lifetime (JDWP spec https://docs.oracle.com/en/java/javase/21/docs/specs/jdwp/jdwp-spec.html, via search snippet, unverified for the java-debug mapping). Whether the adapter exposes it: not checked. JavaWiz works for Java but its page does not say whether it uses DAP.
- C/C++/Rust (cppdbg, CodeLLDB): memoryReference usually available; pointer chasing is possible via expressions. Not verified.

How hediet.debug-visualizer approached it (verified from source and README): a "visual watch window". At each stop it evaluates one user expression through DAP evaluate (context watch/repl) and expects a JSON string. For JS/TS (and later Python, Ruby) it injects helper code via evaluate so objects can be converted to JSON ("Data extractors"). For other languages the user must produce the JSON ("Basic Support"). It does not track objects across steps or draw stack frames. The Python path evaluates "from vscodedebugvisualizer import visualize" in the debuggee, which needs the user to pip-install a package (issue 63 shows the maintainer wanted to avoid that).

The MCCProgrammer extension (page read, verified) is another approach: pure DAP reading, structure recognition by field names, redraw on every stop, no identity tracking; Python and Java.

Feasibility verdict (interpretation): reading frames and variables through DAP for any language is feasible and already done. The hard part is a correct, animated heap diagram across steps: you must infer identity yourself (heuristics on evaluateName/type/value, or per-language shims like debugpy id()), cap depth and size, and handle truncation. "Any language" realistically means a generic tree view plus deep shims for two or three languages.

---

## 6. Who would use it, and how big

- Learners (intro programming): best evidence. Python Tutor 10M+ users by 2021 (paper), weekday peak about 15k/day, 504 .edu domains, 36% of traffic from Google searches. Thonny about 15k PyPI downloads/month (undercount). Counter: a free browser tool and Thonny already serve them; students rarely pay; courses tend to link a browser tool rather than require an extension.
- Interview prep (DSA): large surface (LeetCode extension 1.3M installs, labuladong 98k) but only a few small DSA visualisers (MCCProgrammer 16.9k, AlgoLens 3.6k, DSA Playback 0.7k). Python Tutor is also used for this. I found no figure for how many LeetCode users want a visualiser (**not verified**; installs show the audience, not the need).
- Professionals reading unfamiliar or AI-written code: plausible, unproven. Stack Overflow 2025 survey https://survey.stackoverflow.co/2025/ (49,000+ responses; fetch-tool summary): 84% use or plan to use AI tools; 46% distrust AI accuracy vs 33% trust; 45.2% say debugging AI-generated code is more time-consuming; 66% cite "almost right" solutions as the top frustration. That shows a verification pain, not demand for diagrams. The 2026 survey page https://survey.stackoverflow.co/2026/ returned a summary (30,903 responses; "87% some level of trust, up from 31%") that looks inconsistent with the 2025 trust figures; I did not reconcile it and do not rely on it (**unverified**). AppMap (73k installs, 4.9 from 47 ratings, updated 2026-11-08) pitches "see how AI-generated code changes behave" with runtime recordings: a live, nearby competitor aimed at professionals.
- hediet.debug-visualizer: 333k installs with 183k updateCount suggest many developers kept a debug visualiser installed (interpretation), but 25 ratings and unresolved Python support suggest shallow use.

---

## Verdict: thin gap

- Real: a Python-Tutor-style picture inside VS Code is wanted (users asking for a replacement on python-preview issues in 2025-2026; Python Tutor has 10M+ users; no official VS Code version found). The old incumbents are stale, or have their fix unreleased.
- Not empty: at least five new entrants in 2026 (MCCProgrammer, AlgoLens, VYUHA, DSA Playback, MaheshG), plus JavaWiz updated this month and an unclear jwwylar. None shows proven traction (best 16.9k installs, almost no reviews).
- The lead headline (3.19M installs) is mostly noise: bundling in extension packs accounts for about 36%, it has 27 ratings, and it has been untouched since 2018.

Biggest risk: Python Tutor is free, browser-based, has 10M+ users and 36% search traffic, and users already work around it with the VS Code Simple Browser. Learners, the best-evidenced audience, have little willingness to pay. And DAP cannot give cross-step object identity, so a polished animated heap diagram is hard to do generically.

Most defensible angle (my recommendation, interpretation): draw the user own live debug session on real multi-file projects, where Python Tutor structurally cannot go (its author says it handles "several hundred execution steps" with small data and is "not meant to be used for debugging production-sized software"). Start with Python via debugpy (identity available) and Java, aimed at learners and instructors working in VS Code. Treat the professional / AI-written-code angle as a hypothesis to test, not a market.

## What I could not verify (and how to check)
- Whether python-preview or debug-visualizer 2.4.0 run today: install each in a clean VS Code profile with current debugpy and try. I did not.
- Real active-user numbers: Marketplace shows only cumulative installs. Check ratings/Q&A tabs (not rendered by my fetcher).
- Whether other extension packs bundle python-preview beyond the six found.
- Hundhausen 2002, Fincher 2020, the Python Tutor comparison studies, Whyline expert figures: abstract or snippet level only.
- JetBrains debugger data views, Algorithm Visualizer, js-debug and java-debug identity behaviour: not checked.
- jwwylar.python-visualizer: page and repo return 404 while the API lists it.
- Whether the 2026 entrants installs are organic.
- GitHub API rate limit (60/h unauthenticated) ran out partway; later issue data came from github.com pages via a fetch tool summary and from shallow git clones (hediet, debugpy) in the scratchpad.
