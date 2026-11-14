# 07 - Tools for reviewing AI-agent code changes: what exists (checked 2026-11-14)

Scope: read-only research. Labels: **verified** = read on the primary page/API named; **unverified** = search snippet or second-hand; **interpretation/guess** = mine. "Unclear" = the page I read does not say.

## 1. Answer

The gap is **thin, not real**. Nearly every piece of the candidate (chunk-by-chunk walk, plain-English what/why, risk flag, keep/undo, progress, local pre-commit, multi-agent) already ships in at least one VS Code extension. Most were published in the last 2-5 months by solo authors with 0-300 installs. None has traction: the largest on-topic one found (FotisPanokis.claude-changes, 3,564 installs) has no explanations. What is open is a polished, proven bundle of all pieces, plus distribution. Otherwise it is the Nth copy. (Interpretation.)

## 2. Closest competitors (VS Code Marketplace public extensionquery API, queried 2026-11-13/14: counts verified; READMEs read through the API asset links: verified)

| Rank | Extension | Installs / rating / last update | What the README says (verified) | Distance from candidate |
|---|---|---|---|---|
| 1 | azizcodes.kenning | 1 / none / 2026-10-20 | Each agent change becomes a card: "What changed, in plain English" plus likely reason; "What looks risky" (removed tests/checks, deleted error handling, silenced type errors, secrets, new deps, shell calls, SQL from strings; "All checks run locally"); a quick comprehension question; flag it and the agent fixes it; works with Claude Code, Codex, Cursor, Copilot; full-review tab with riskiest first; understanding score. | Very close on explanation + risk + any agent. Keep/undo per card: not seen (I read only the first ~1,800 chars). Progress: understanding score and streak, no n-of-N bar seen (unclear). |
| 2 | MarkoPintera.explain-yourself | 7 / none / 2026-10-28 | Claude explains uncommitted changes "category by category"; summaries above code in the VS Code diff editor; review findings; stage a section/hunk/line with one click, undo; "progress grid shows what is reviewed and staged"; continues from the Claude Code session that wrote the code. | Very close on explanation + decisions (stage = keep) + progress + local pre-commit. Needs Claude Code CLI and Claude account. |
| 3 | UjjawalYadav.claude-code-diff-review | 166 / none / 2026-05-26 | Per-hunk Accept / Reject / Edit / Ask; heuristic risk flags (sensitive paths, pure deletions, removed error handling/null checks, oversized hunks, lockfiles, tests); TypeScript build signal; header progress + status bar "N pending"; keyboard j/k/a/r/e. (Raw GitHub README.) | Close on decisions, risk, progress. No dedicated per-hunk explanation (only an "Ask" chat). Claude Code only; multi-agent is a roadmap item. |
| 4 | nifty.nifty-review | 20 / none / 2026-10-10 | Checkpoint before agent runs; changes listed file by file and hunk by hunk; accept/undo/comment per hunk; status bar shows how many are left; works with any agent; also VS Code forks. | Close on chunk list, decisions, progress, any agent. No explanations or risk flags seen. |
| 5 | agent-tour (SuryanshBVerma, 12 installs, 2026-10-19) / ai-code-walkthrough (mmuminovic, 16, 2026-07-31) / agent-walkthrough (mepolabs, 2, 2026-10-03) / linebeam (lukiiiz22, 0, 2026-10-08) | see left | Step through agent changes with Next/Previous; each step says what changed, why, what to watch for (agent-tour, linebeam). Explanations written by the agent via a skill (agent-tour, agent-walkthrough; ai-code-walkthrough says "no API key, no model, and no network call") or by Copilot (linebeam). Comment back to the agent. | Close on sequence + explanation. Weak on keep/undo (linebeam does not generate fixes or approve; agent-tour is tours only) and risk flag. |

Also same pattern: Galadriel-Tech-Solutions.agent-diff-visualizer (21 installs, 2026-04-26: semantic task grouping, confidence score, risk highlighting, intent drift, local Ollama, for Cursor/Cline/Aider), openthunder.openthunder (8), agent-codewalk.agent-codewalk (11; "one meaningful block at a time"), diffwise.diffwise-ai (1; accept/reject at file/hunk/line), misstheaim.composer-review (4), LucianStoian.cc-diff-review (27), niczcc.claude-diff-review (267), myopaingthu.agent-change-review (18), FotisPanokis.claude-changes (3,564 installs, 5.0 from 4 ratings, 2026-04-06; diffs + revert), cpulvermacher.lgtm (3,742 installs, 5.0 from 2 ratings, 2026-11-09; reviews changes via Copilot Chat). For these, only the Marketplace short description was read unless named in the table above.

## 3. Built-in review UIs (docs read 2026-11-14 via a summarising fetch tool unless noted)

| Tool | Step through chunks? | Per-chunk explanation? | Per-chunk accept/reject | Progress | Risk flag | Source |
|---|---|---|---|---|---|---|
| Claude Code VS Code ext. | No next/previous documented; per-change buttons plus Accept/Reject Change at Cursor commands; diffs over 100 changes get no per-change buttons | Not documented | Yes, per "change", Manual mode, needs v2.1.275+ | Context indicator, subagent map; no edit-progress bar documented | None for edits (permission modes; classifier in Auto mode) | https://code.claude.com/docs/en/vs-code |
| Claude Code checkpoints | n/a | n/a | Rewind code per prompt, not per chunk; Bash-only and subagent edits not fully tracked (page read in full) | n/a | n/a | https://code.claude.com/docs/en/checkpointing |
| Claude Code /code-review (page read in full) | Findings list | Findings with one-sentence summary + category tag (desktop host); text in terminal | --fix applies findings | Findings marked fixed/skipped/no change needed | Category tag | https://code.claude.com/docs/en/code-review-local |
| VS Code Copilot agent | Up/Down in editor overlay | Not documented | Keep / Undo per change, per file, all | Not documented | chat.tools.edits.autoApprove globs to require approval for sensitive files; Rubber Duck second opinion (experimental) | https://code.visualstudio.com/docs/copilot/chat/review-code-edits |
| Copilot code review | PR comments; also IDEs | Review comments with suggested fixes | Apply suggestion | n/a | Approval assessment on PR | https://docs.github.com/en/copilot/concepts/agents/code-review (uncommitted-change review in VS Code: not on this page, unclear) |
| Cursor | Live diff; Review > Find Issues "analyzes proposed edits line by line"; also from Source Control on local changes | Issue findings, no per-chunk explanation seen | Not on the page read (unclear) | Not on page | "flags potential problems"; Bugbot on PRs | https://cursor.com/docs/agent/review |
| Windsurf Cascade | Not documented | Not documented | Not described | Todo list in conversation | None | https://docs.devin.ai/desktop/cascade/cascade (docs.windsurf.com 307-redirects here) |
| Zed agent panel | Review Changes multibuffer | Not described | Yes, each hunk or whole set | Shows which files, how many, how many lines edited | None | https://zed.dev/docs/ai/agent-panel |
| JetBrains Junie IDE | Done panel lists changed files, diff viewer | Not documented | Revert file by file; final accept/reject on whole run; nothing finer documented | Not documented | None | https://junie.jetbrains.com/docs/junie-ide-plugin.html |
| Junie CLI review agent | Review screen of suggestions | Code context per suggestion | Accept/dismiss one by one or in groups | n/a | CRITICAL prefix only | https://junie.jetbrains.com/docs/junie-review-agent.html (reviews local git changes: vs main, last commit, staged, unstaged; read-only) |
| Cline | Compare = diff of a checkpoint | Not covered | Not covered; Restore Files / Task | Checkpoint indicator | None | https://docs.cline.bot/features/checkpoints |
| Roo Code | View Differences per checkpoint | Not covered | Not covered; Restore options | Not covered | None | https://roocodeinc.github.io/Roo-Code/features/checkpoints |
| Aider | /diff, /undo | No | No per-hunk | No | No | https://aider.chat/docs/usage/commands.html |
| OpenAI Codex IDE ext. | Summary of changed lines, Undo and Review link | No separate feature | "Keep only the changes you want"; mechanism unclear | No | No | https://learn.chatgpt.com/docs/codex/ide (developers.openai.com 308-redirects here) |

"Not documented/covered" = that page did not say; the product may still do it.

## 4. AI code-review products

| Product | Local pre-commit in editor? | Chunk-by-chunk explanation? | Pricing (page, 2026-11-14) | Adoption on primary pages |
|---|---|---|---|---|
| CodeRabbit | Yes. VS Code extension reviews uncommitted and/or committed changes; Findings/Nitpicks views + editor comments; hand-off to Claude Code/Codex/Copilot (https://docs.coderabbit.ai/ide/review.md) | No; it reports findings. Marketplace listing does not describe explanations (interpretation: findings tool, not a walk-through) | Free IDE reviews: 3 per hour, 150 files. Paid $24-$90 per user/month annual; IDE review in all plans (https://www.coderabbit.ai/pricing) | Marketplace API: 200,362 installs, 3.68 (28 ratings), updated 2026-11-07. No totals on pricing page |
| GitHub Copilot code review | IDE reviews exist (VS Code, JetBrains, etc.); uncommitted flow not described on page (unclear) | Review comments + suggested fixes | AI credits: about $0.25 / $1.50 / $10 per review (Lite/Balanced/Max); not in Copilot Free | None |
| Qodo (Codium) | Pricing page lists "Git + IDE integrations" and "Pre-PR review skills" (https://www.qodo.ai/pricing/); local detail unclear | Unclear | Pro Team $30; credits $0.015; no permanent free tier | Marketplace API: Codium.codium 913,032 installs, 4.68 (492), 2026-11-01. GitHub qodo-ai/pr-agent 16,103 stars |
| Graphite (Diamond) | Pricing page names neither Diamond nor Graphite Agent; mentions VS Code extension and CLI for stacked PRs (https://graphite.com/pricing); local review unclear | Unclear | Hobby free; Starter $20; Team $40 per user/month annual | None |
| Greptile | Pricing page silent on IDE (https://www.greptile.com/pricing); Marketplace Greptile extension is repo search, last updated 2024-04-19 | Unclear | Starter free (50 credits); credits $1 | None |
| Ellipsis | Pricing page now describes agents triggered by cron/GitHub/Linear/Slack/Sentry; no IDE review mentioned (https://www.ellipsis.dev/pricing) | n/a | Tokens + 10% | "Backed by Y Combinator" only |
| Sourcery | Marketplace "Instant Code Reviews in your IDE"; the website page describes PR review only (https://sourcery.ai/) | Unclear | Pro $12, Team $24 per seat/month annual | Marketplace API: 1,305,088 installs, 4.28 (43), 2026-09-17 |
| Bito | Yes per pricing page: "AI code reviews in Git, IDE, CLI" (https://bito.ai/pricing/) | Unclear | Team $12/$15, Professional $20/$25 (page unclear which is monthly) | Marketplace API: 954,386 installs, 4.22 (81), 2026-08-12 |
| Amazon Q Developer | Yes: reviews git diff of active file or project in IDE (https://docs.aws.amazon.com/amazonq/latest/qdeveloper-ug/code-reviews.html); IDE plugins end of support 2027-04-30 (same page) | No; issue list with severity | not read | Marketplace API: 1,888,362 installs, 3.96 (54), 2026-11-12 |

Interpretation: these are defect finders. None of the pages read describes "walk every chunk, explain it, you decide".

## 5. Open source / GitHub (GitHub search API + READMEs, 2026-11-14)

| Repo | Stars | Last push | What it is |
|---|---|---|---|
| backnotprop/plannotator | 10,437 | 2026-11-13 | Plan + code review workspace for Claude Code, Codex, Copilot CLI, Gemini CLI etc.; review local changes or remote PRs; comments go back to agent; VS Code extension views diffs inline; local by default; Apache-2.0 or MIT. README shows file-level stage/unstage, no per-hunk accept/reject or risk flags. Companion plannotator/guides (35 stars): "a chaptered walkthrough of a diff that is already written" with chapter title, overview, files; risk not mentioned |
| modem-dev/hunk | 9,830 | 2026-11-13 | Terminal diff viewer for reviewing agent changes; agent annotations beside code; no accept/reject described |
| qodo-ai/pr-agent | 16,103 | 2026-11-13 | Open-source PR reviewer (PR-based) |
| microsoft/codetour | 4,600 | 2026-05-05 | Record/play guided code tours (Marketplace vsls-contrib.codetour: 478,027 installs, 5.0 from 21, updated 2025-08-07). Hand-authored tours of code, not diffs (interpretation) |
| guilyx/grip | 219 | 2026-10-28 | git hook that quizzes you on your diff |
| kunkka19xx/lgtm | 69 | 2026-10-22 | Zig TUI to read agent code before LGTM |
| acme-dot-bot/seendiff | 19 | 2026-08-28 | local diff tool for reviewing all code |
| agent-tour, agent-codewalk, AI-Code-Walkthrough, claude-code-diff-review repos | 0-4 | 2026-05 to 2026-11 | repos of the extensions in section 2 |

Dozens more 0-5-star repos of the same idea exist (e.g. zamarrowski/zamview, FedeFluork/claude-keep-undo, lucianghinda/hunk-review-changes, photostructure/gavel, adrianluev/paginate: Neovim, hunks ranked by attention needed). Descriptions only; search was not exhaustive.

## 6. Gap analysis

| Candidate element | Status | Evidence |
|---|---|---|
| Local, before commit, in VS Code | **Well served** | Claude Code ext., Copilot Keep/Undo, CodeRabbit IDE (200k installs) on uncommitted changes, many small extensions |
| Quick keep/undo per chunk | **Well served** (inconsistent across tools) | Zed, VS Code Copilot, Claude Code, nifty-review, claude-code-diff-review |
| Sequential walk (next/prev) | **Partly served** | Copilot overlay Up/Down; nifty hunk list; agent-tour, agent-walkthrough, linebeam, explain-yourself. Claude Code ext. documents none |
| Plain-English explanation per chunk | **Partly served, only by niche extensions** | Kenning, explain-yourself, linebeam, agent-tour. No built-in UI read documents it. Review products give findings |
| Risk flag per chunk | **Partly served** | Kenning, claude-code-diff-review, agent-diff-visualizer. Review products flag defects, not change risk. Built-ins: none |
| Progress through the batch | **Partly served** | Zed counts, nifty "left", claude-code-diff-review "N pending", explain-yourself grid |
| Any agent's changes | **Partly served** | Git/file-based tools (nifty, Kenning) work across agents; claude-code-diff-review and explain-yourself are Claude-bound; built-ins are per agent |
| All of it in one proven, polished flow | **Missing as an established product** | Nearest: Kenning and explain-yourself, weeks old, 1-7 installs, no ratings. I did not run them |

Verdict: **thin gap**. The same pitch is on the Marketplace from at least 8 solo authors since mid-2026, and built-ins are moving (per-change review in Claude Code, Keep/Undo in Copilot, Junie CLI and Cursor review agents). Open space is quality (accurate explanations, low false-alarm flags), speed of the decision loop, and distribution, not the feature list. (Interpretation.)

## 7. Not verified / how to check

- I installed and ran nothing. To check real quality: install Kenning, explain-yourself, nifty-review in a scratch VS Code profile and run each on the same agent change.
- Kenning: only the first ~1,800 characters of its README were read; keep/undo and progress unknown.
- Cursor per-hunk accept/reject and progress: not on the page I read (unclear, not "absent"). Check https://cursor.com/docs.
- Windsurf, Junie IDE, Cline, Roo, Codex: only the named pages; they may omit features the product has.
- Copilot code review on uncommitted changes in VS Code: https://code.visualstudio.com/docs/copilot/copilot-code-review returned HTTP 404. CodeRabbit https://docs.coderabbit.ai/guides/ide-extension returned HTTP 404 (used /ide/review.md instead; its severity/explanation page was not read). Qodo Merge docs page gave no local-review answer.
- Amazon Q pricing not read. Graphite, Greptile, Ellipsis, Qodo, Sourcery pages show no adoption numbers.
- Marketplace counts exclude Open VSX / Cursor registry; install is cumulative installs, not active users.
- The fetch tool summarises pages, so wording is its paraphrase unless quoted. A claim that Junie lacked partial accept came from a third-party 2025 blog snippet in a web search: unverified, not used above.
