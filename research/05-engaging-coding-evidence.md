# Engaging coding: what the evidence says about games, juice, gamification, live feedback and comprehension

Checked 2026-11-14. Read-only research. Labels: **verified** = I read it at the source (and say which part), **unverified** = second-hand or search snippet only, **guess/interpretation** = mine.
Working copies of downloaded PDFs are in the session scratchpad only; nothing was installed or sent.

## Answer in brief
- Best-supported mechanisms for making coding feel good: (1) fast, informative, non-controlling feedback about the user's own work (positive feedback raised intrinsic motivation, d = +0.33, in a 128-study meta-analysis; live/immediate run feedback shortened debugging in one N=37 experiment), (2) lowering working-memory load while reading code (semantic cues, externalised state), (3) gamification that rewards one specific useful behaviour in a short session (IntelliGame, N=49 and N=174, students and graduates).
- No evidence anywhere for editor "juice" (particles, shake, combos) improving coding. The only large juice study (N=3018, a game, not coding) shows an inverted U: none and extreme both hurt. Tangible, expected rewards (points/badges) undermine intrinsic motivation in the classic meta-analysis. Streaks changed developer behaviour on GitHub in ways the authors call "unexpected and unwanted".
- Nothing I found measures "aversion to staring at code" as an emotion. The comprehension literature measures load and errors, not dislike. That gap is real.

---

## 1. Visual "juice" in editors

**Direct evidence on Power Mode-style tools: none found.**
- Searched for peer-reviewed work on combo/particle/shake effects and coding productivity. Found none (web search 2026-11-14; absence not proven).
- The tools themselves (verified from pages; not evidence of effect):
  - VS Code "Power Mode" extension (hoovercj.vscode-power-mode): 1,474,592 installs, 85 reviews; effects include particles, fireworks, flames, Clippy. https://marketplace.visualstudio.com/items?itemName=hoovercj.vscode-power-mode (read via fetch 2026-11-14). Installs are downloads, not retention; no retention data is published.
  - Atom original JoelBesada/activate-power-mode: 3,557 stars, last push 2019-05-24 (GitHub API, 2026-11-14, verified). https://github.com/JoelBesada/activate-power-mode . Atom itself was archived 2022-12-15 (https://github.blog/news-insights/product-news/sunsetting-atom/, verified via fetch).
  - codeinthedark/editor 3,021 stars; awesome-power-mode 1,157 stars (GitHub API, verified). Interpretation: it started as a Code in the Dark novelty, not as a productivity tool.

**Closest controlled evidence: juiciness in games.**
- Kao (2020), "The effects of juiciness in an action RPG", Entertainment Computing 34:100359. N = 3,018 players, four identical versions (None / Medium / High / Extreme). Abstract: both None and Extreme "lead to significantly decreased play time, significantly decreased player experience, significantly decreased intrinsic motivation, and significantly decreased performance relative to both Medium and High". Abstract read via Semantic Scholar API (https://api.semanticscholar.org/graph/v1/paper/DOI:10.1016/j.entcom.2020.100359?fields=abstract). **Full text not read** (ScienceDirect returned HTML, not the PDF). No effect sizes seen.
- Hicks et al. (juicy design, N=40 and N=32): search snippet only, **unverified**: https://www.aminer.org/pub/5daed34e3a55ac02c96451d3/juicy-game-design-understanding-the-impact-of-visual-embellishments-on-player-experience
- Fabre et al. 2024 "Juicy Text" (ICMI 24), arXiv 2512.13695 (PDF downloaded; abstract and intro skimmed only): users rate juicy text effects higher in a within-subjects experiment; the paper itself says the notion of juiciness lacks clarity and prior work focuses on particle effects.
- Limits for our purpose (interpretation): all juice studies are of games, where the feedback is the point of the activity and is tied to the player's own action. In an editor the goal is understanding code, so the same effect competes with the task.

**Attentional capture (does motion/colour change pull attention off reading?)**
- Franconeri & Simons (2003), Perception & Psychophysics 65(7):999-1010: per a search summary, translating and looming stimuli capture attention, receding ones do not; later work (Abrams & Christ; Lin, Franconeri & Enns 2008) refines this. **Unverified: I could not open the paper (Northwestern PDF fetch: ECONNREFUSED; search snippet only).** https://visualcognition.psych.northwestern.edu/publications/FranconeriSimons_Motion.pdf
- I did not find, and did not open, any study of animation distracting from text reading specifically. Gap.
- Interpretation (guess): abrupt motion or onsets near the text probably draw gaze and cost re-orientation time during reading; effects that are brief, triggered by the user's own keystroke, and away from the text lines are less risky. Needs an A/B test with comprehension and error metrics. The Kao inverted U is the only data pointing the same way.

---

## 2. Gamification in programming and learning

**Education (students)**
- Sailer & Homner (2020), Educational Psychology Review 32:77-112, meta-analysis (full text downloaded; abstract, duration table and discussion read): cognitive g = .49 (95% CI .30-.69, k = 19, N = 1686), motivational g = .36 (.18-.54, k = 16, N = 2246), behavioural g = .25 (.04-.46, k = 9, N = 951). Cognitive effect stable in the high-rigour subsplit; motivational and behavioural "less stable". https://link.springer.com/content/pdf/10.1007/s10648-019-09498-w.pdf (verified).
  - Duration moderator (cognitive outcomes table): 1 day or less g = .60 (k=5), 1 month or less .52 (k=3), half a year or less .50 (k=8). "More than half a year" and "work-related learning" subgroups were "not estimated due to a small number of studies"; informal training g = .19, CI [-0.55, 0.92], k=2. Authors: results "weaken the fear" of non-persistence but "does not allow for any conclusions about how enduring the obtained effects will be". So novelty decay beyond about 6 months is untested here.
  - Game fiction and combined competition+collaboration were the effective moderators for behavioural outcomes.
- Hamari, Koivisto & Sarsa (2014), HICSS: gamification "provides positive effects" but effects are "greatly dependent on the context ... and on the users"; some results "may not be long-term ... due to a novelty effect"; many studies were short; removing gamification may be detrimental. https://www.lescahiersdelinnovation.com/wp-content/uploads/2019/06/2014-hamari_et_al-does_gamification_work.pdf (verified: abstract and novelty passages).
- Hanus & Fox (2015), Computers & Education 80:152-161: gamified course (leaderboard + badges) showed lower motivation, satisfaction, empowerment over a 16-week semester and lower exam scores than the non-gamified course (N=71 per search summary). **Unverified: snippet only.**
- Deci, Koestner & Ryan (1999), Psychological Bulletin 125(6):627-668, 128 experiments (abstract read, verified, https://depts.washington.edu/techdocs/papers/deciExtrinsicRewardsAndIntrinsicMotivation99.pdf): engagement-, completion-, performance-contingent rewards undermined free-choice intrinsic motivation (d = -0.40, -0.36, -0.28); all tangible and expected rewards undermined it; **positive feedback enhanced it** (free-choice d = 0.33, self-reported interest d = 0.31); tangible rewards tended to be more detrimental for children than college students. Disagreement exists: Cameron & Pierce (1994) found minimal undermining; Deci et al. call that analysis flawed. I read only Deci et al.

**Software engineering**
- Porto et al. (2020) systematic mapping, arXiv 2011.07115: 103 studies; most-used elements points and leaderboards; main benefit "increased engagement and motivation"; conclusion rests on the original authors' reports. https://arxiv.org/abs/2011.07115 (verified abstract).
- IntelliGame (Straubinger & Fraser, arXiv 2310.11171): gamified IntelliJ plugin, 27 multi-level achievements for testing behaviour; controlled experiment N=49 (students and graduates), Java, about 60 minutes; gamified group wrote more tests, higher coverage and mutation scores, ran tests more often. Verified abstract and method skim. https://arxiv.org/abs/2310.11171
- Replication (Straubinger et al., arXiv 2504.19294; the arXiv page lists no peer-reviewed venue, checked 2026-11-14; an earlier draft of this report said ISSTA 2025, which is unverified): N=174 master students, TypeScript, 150 minutes; same direction (more tests, more executions, slightly better outcomes). The authors list as a threat that most participants had no industry experience. Verified abstract and method. https://arxiv.org/abs/2504.19294
  - Interpretation: both are single short sessions with students/graduates, measuring the specific behaviour the achievements target. They do not test retention, novelty decay or enjoyment of ordinary coding.
- Moldon, Strohmaier & Wachs (ICSE 2021), natural experiment when GitHub removed streak counters: streaks abandoned, weekend activity and single-contribution days fell; "gamification can steer the behavior of software developers in unexpected and unwanted directions". Verified abstract. https://arxiv.org/abs/2006.02371 . The May 2016 date and the idea that streak-padding yields low-value contributions come from search snippets and commentary: unverified.
- Anderson et al. (WWW 2013): badges on Stack Overflow steer behaviour toward thresholds; a 2021 follow-up says only a minority respond. Snippets only, **unverified**: https://archives.iw3c2.org/www2013/proceedings/p95.pdf

**Students vs professionals**
- Students: moderate evidence, mostly short interventions, some negative (Hanus & Fox, unverified).
- Professionals: I found no controlled, long-duration study of gamification in a working developer daily tool. Observational GitHub data (Moldon) show strong behavioural steering. The work-related learning subgroup in Sailer & Homner was too small to estimate.

---

## 3. Immediate feedback and live programming

- Rein, Ramson, Beckmann, Hirschfeld (Programming journal vol 9 no 1, 2025; submitted 2024), "Does Task Complexity Moderate the Benefits of Liveness? A Controlled Experiment" (full text downloaded; abstract, intro and section 2 read; verified). https://arxiv.org/abs/2412.06274
  - Quote: "there is little empirical evidence on when and how liveness can be beneficial. Even though there are few experimental studies, their results are largely inconclusive."
  - Their experiment: N=37, participants with prior liveness experience; live introspection tools "significantly reduced the time participants took to debug"; the task-complexity moderation was not significant (possibly underpowered).
  - Studies they review: Hundhausen & Brown (57 intro students; no / self-selected / automatic feedback): Rein reports no significant overall effect, possibly because novices struggle with fundamentals. A different description (search snippet of the original abstract, unverified) says both feedback conditions produced significantly fewer syntactic and semantic errors than no feedback, with no difference between them. **The two descriptions disagree; I could not open the original.** Spreadsheet debugging (N=29): no overall accuracy difference, automatic feedback better on one task and worse on another, higher confidence. Live JavaScript coding (N=10): no difference in total defects, defects repaired faster, same completion time, more confidence. Kubelka et al. (ICSE 2018), Pharo practitioners: run-time inspection tools used frequently (Rein: 11 participants; search snippet of the paper: 17 sessions; I could not open the paper, the repository returned 403).
- Rein et al. (2019) literature study of 212 publications: "engagement" is one tagged motivation among others; live programming research is mostly motivated by accessibility and ease of understanding. The 2024 paper Figure 1 caption notes "a general lack of empirical studies having liveness itself as the studied subject". arXiv 1807.08578 (verified: abstract and motivation section). https://arxiv.org/abs/1807.08578
- Lerner (CHI 2020) Projection Boxes: the project page claims users found them useful and not distracted by an always-on display. Project-page summary only, **unverified**, no numbers: https://cseweb.ucsd.edu/~lerner/pb/
- Quokka.js, Wallaby.js, Console Ninja, Jupyter, hot reload: **not searched individually by me; no controlled studies on them appeared in the literature above.** Support is user preference (Rein notes user studies show programmers regard liveness as desirable), not outcome studies.
- Interpretation: shorter loops help debugging speed and confidence in small studies; there is no evidence yet that they improve persistence or reduce aversion; novices may not benefit without scaffolding. No study I opened measured persistence or engagement as an outcome.

---

## 4. Why short-form video and games hook people, and what transfers

- Prediction error: Schultz, Dayan & Montague (1997), Science 275:1593-1599: primate dopamine neurons have fluctuating output that "apparently signals changes or errors in the predictions of future salient and rewarding events". Abstract verified at http://www.gatsby.ucl.ac.uk/~dayan/papers/sdm97.html. This is learning-signal neuroscience in monkeys; it does not say apps deliver "dopamine hits".
- Wanting vs liking: Berridge & Robinson argue dopamine mediates incentive salience ("wanting") rather than pleasure ("liking"). Search snippets only (PMC page blocked by a browser check), so **unverified details**: https://pmc.ncbi.nlm.nih.gov/articles/PMC5171207 . The framework is argued by its authors and described in secondary sources as contested. Interpretation: "release dopamine" as a design goal conflates reward, learning signal and pleasure; it is pop science as a spec.
- Short-form video: Li, Liu, Hu, Liu (2025), Addiction Biology 30(11):e70082, narrative review (opened via PMC, verified): relies mainly on one fMRI study (Su et al., 2021: personalised TikTok clips activated VTA and default mode network); evidence "largely cross-sectional and self-reported"; tolerance "not well supported"; DSM-5/ICD-11 do not classify it; authors prefer "problematic use". The review does not discuss variable-reward schedules or prediction error, so those claims are not supported by this source. https://pmc.ncbi.nlm.nih.gov/articles/PMC12589815/
  - A meta-analysis reported by PsyPost (71 studies qualitative, 70 in meta-analysis) found a moderate negative association between short-form video use and cognitive performance: **unverified (news coverage only; paper not found)**: https://www.psypost.org/large-meta-analysis-links-tiktok-and-instagram-reels-to-poorer-cognitive-and-mental-health/
- Variable-ratio reward as the cause of compulsive feed use: popular claims (for example a blog I saw) are **unverified**; I did not locate a primary study testing it for video feeds.
- Games: Kao (section 1) and Sailer & Homner (game fiction as a moderator of behavioural outcomes) are the controlled links.
- Dark patterns and compulsion-loop ethics: **I did not search or open primary sources on this (gap).** What I did verify: GitHub streak removal changed behaviour in "unwanted" ways (Moldon), and reward-contingent designs reduced intrinsic motivation (Deci).
- What plausibly transfers (interpretation, untested for coding): low-friction start, a clear next step, visible progress, immediate informative feedback on the user own action (consistent with Deci positive-feedback result and Rein debugging result). What does not: infinite feeds, unpredictable rewards unrelated to the work, rewards for time-in-app. Design check: does the reward tell the user something true about their code?

---

## 5. Why reading unfamiliar code is hard, and what reduces it

- Siegmund, Peitek, Parnin, Apel, Hofmeister, Kastner, Begel, Bethmann, Brechmann (ESEC/FSE 2017), fMRI, 11 participants (full text read, verified): comprehension based on semantic cues "required less activation in all areas" than bottom-up comprehension without cues (beacons; layout also manipulated). The paper notes a view that programmers avoid bottom-up comprehension because it is "an inherently tedious process with high cognitive load" (their ref [44]; not opened). https://www.se.cs.uni-saarland.de/publications/docs/SPP+17.pdf
  - Limits: N=11, short snippets in a scanner, no scrolling. Activation is a proxy for effort, not for aversion.
- Crichton, Agrawala, Hanrahan (CHI 2021), arXiv 2101.06305 (abstract and intro read, verified): people hold about 7 variable/value pairs in working memory while tracing and swap associations under load; recommendations: find memory-heavy code, show variable metadata interactively, let programmers externalise state. https://arxiv.org/abs/2101.06305
- Fakhoury et al. (ICPC 2018): linguistic antipatterns significantly increased cognitive load (fNIRS and eye tracking). Search snippet only, **unverified**. https://conf.researchr.org/details/icpc-2018/icpc-2018-Technical-Research/35/The-Effect-of-Poor-Source-Code-Lexicon-and-Readability-on-Developers-Cognitive-Load
- Visualisation: Merino et al. (2018) systematic review (snippet, **unverified**): of 181 papers studied, 62 lack strong evaluation; Wettel et al. CodeCity, 41 participants, faster and more correct (snippet). Some positive results, thin and tool-specific.
- AI explanations: MacNeil et al. (SIGCSE 2023), LLM explanations in a web development e-book (arXiv 2211.02265, partly read, verified): viewing rates varied widely (42.1% of 95 students viewed an explanation for the first snippet of chapter 3; about 9-11% for other snippets in that chapter); most students found them helpful; line-by-line explanations were rated less helpful for learning. No learning-outcome comparison. https://arxiv.org/abs/2211.02265
- Not found: any study of the emotional aversion to dense code or why beginners avoid it. The evidence is about load and errors. Treat aversion as a hypothesis to test with your own users.

---

## 6. Products that tried to make coding game-like

| Product | What I verified | What I could not verify |
|---|---|---|
| Power Mode (VS Code ext., Atom pkg) | 1,474,592 installs, 85 reviews (marketplace page); Atom pkg 3,557 stars, last push 2019-05-24; Atom archived 2022-12-15 | retention, daily use, any productivity effect |
| Microsoft Code Hunt | GitHub repo microsoft/Code-Hunt archived 2023-06-27; repo description: "played by over 140,000 students and enthusiasts over the past year ... collected over 1.5M programs". Search snippets (unverified): 350,000+ players by Aug 2016; avg 41 tries per level in one contest | whether the live service still runs (codehunt.com returned an empty page to curl; Microsoft research page returned 403) |
| GitHub contribution streaks | Study of the removal (Moldon et al.): behaviour changed | GitHub stated reason; removal date (snippet: May 2016) |
| Stack Overflow badges | Studied by Anderson et al. (snippet) | primary paper not opened |
| IntelliGame | Research plugin; N=49 and N=174 experiments | long-term use; commercial adoption |
| Codecademy | Hamari et al. 2014 describe it as a startup using game-like elements (verified in text) | no adoption or retention figures read |

No retention, churn or shutdown figures for a commercial "addictive coding editor" were found. Not searched: Habitica, WakaTime leaderboards, Replit, CodeCombat.

---

## Ranked table

| Rank | Mechanism | Evidence strength | Tested on | Design implication |
|---|---|---|---|---|
| 1 | Informative, non-controlling positive feedback on the user own work | strong (128-study meta-analysis, d=+0.33 behaviour, +0.31 interest) | mostly students/children, lab tasks, not coding | Say true things about the code ("test passes", "2 errors fixed"); avoid generic praise |
| 2 | Working-memory relief: semantic cues, externalised variable state, readable layout | moderate (fMRI N=11; behavioural tracing experiments) | adults/students, short snippets | Show state inline, flag memory-heavy sections; measure errors and time |
| 3 | Live/immediate run feedback | weak-moderate (one N=37 experiment positive on debug time; others inconclusive) | experienced live programmers; novices showed no clear gain | Default-on for debugging; scaffold novices; test persistence yourself |
| 4 | Targeted gamification of one useful behaviour (testing achievements) | moderate, short term (N=49, N=174, same direction) | students/graduates, 1-2.5 h | Reward a specific behaviour; plan a long-term test (none exists) |
| 5 | Gamification in learning generally | moderate for learning (g=.25-.49); durability beyond about 6 months unestimated | students | Expect short-term lift; run a retention cohort |
| 6 | On-demand AI code explanations | weak (usage and perceived helpfulness only) | students | Offer concept summary first; measure learning |
| 7 | Moderate juice | moderate in games (N=3018); none for coding | game players | If tested, keep subtle and tied to the user action; A/B on comprehension |
| 8 | Extreme or constant juice/motion near text | negative in games (N=3018); attentional-capture risk is interpretation, unverified | game players | Keep animation out of the text region |
| 9 | Tangible expected rewards (points/badges) | negative-to-mixed (d=-0.28 to -0.40 on intrinsic motivation; Hanus & Fox unverified) | students/children | Use feedback, not currency |
| 10 | Streaks | behaviour change strong (natural experiment); value negative-to-unclear | GitHub developers | Do not make daily streaks the core loop |
| 11 | Power Mode (particles, shake, combos) | none | none | Prototype and test before building on it |
| 12 | "Release dopamine" via short-video mechanics | none for coding; harm evidence cross-sectional | social media users | Treat as metaphor, not spec; ethics review needed |

## Open questions and how to check
1. Kao 2020 full text (effect sizes): open https://doi.org/10.1016/j.entcom.2020.100359 in a browser.
2. Franconeri & Simons 2003 and any reading-under-distraction study: obtain via a library; run your own reading-comprehension A/B or eye tracking.
3. Hundhausen & Brown 2007 conflict (no effect vs fewer errors): read J. Visual Languages & Computing 18(6):537-559.
4. Hanus & Fox 2015, Anderson 2013, Fakhoury 2018, Merino 2018, Su et al. 2021: snippets only.
5. Dark patterns and compulsion-loop ethics: not researched.
6. Quokka/Wallaby/Console Ninja adoption data: not researched.
7. Code Hunt current status: check codehunt.com in a real browser.
