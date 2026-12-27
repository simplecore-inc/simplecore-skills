---
name: jev-passes
description: Use when screens, captures, copy catalogs, story or state inventories, review findings, check output or agent progress have to be judged in bulk - before dispatching reviewing agents, before a persona review round, after a visual run, after fixes land, and while long agents run. Runs Jev (text, images, long context) as the first pass and hands a person or an agent only the confirmed candidates. Triggers - 판독, 캡처 검사, 화면 검사, 데모 대조, 문구 검사, 상태 누락, 수정 확인, 접근성 지적 묶기, 에이전트 점검, Jev 활용.
---

# Jev passes

Jev answers a typed question about one item (text, an object, or images) in about a second for a
fraction of a cent, so any judgment repeated over many items runs through it first. Its answer is a
probability: a pass produces **candidates**, and every candidate is confirmed (the capture enlarged
and looked at, the string read, the source opened) before anything is changed or reported. Rules for
asking well (two phrasings, enough context, precision on the first run, the statistics line) are in
the global instructions; measured cases and the call shape are in
`~/.claude/references/jev-classification.md`.

## The runner

`scripts/jevrun.py <in.jsonl> <out.jsonl> [--workers 8]` sends one request per line
(`{"id", "state", "questions", "images": {"name": "path.png"}}`) to `jev-1.14.0` on the
TypeSafe-compatible path (the only route that reads images), in parallel, and prints the statistics
line. Run it with a fresh key: `zsh -c 'source ~/.zshenv; python3 .../jevrun.py ...'`. The
project writes the builder that turns its own files into the JSONL and the reader that filters the
answers; the runner holds nothing project-specific. The model reads an image whose sides are from 280 to
1568 pixels: the runner puts white rows under a PNG that is lower, such as the strip of a toolbar, and
sends nothing while an image is narrower or larger, so a builder scales its captures first.

Before the first image run in a session, send a known pair (a red and a blue square, 448 px) and
check both come back right: a route that drops images answers at random without an error.

Name each image in the state (`"pictures": ["figure", "screen"]`) or in a question, also where a request
holds one image: the model refuses a request whose image is named in no value of the state and in no
question, and the runner sends nothing while a request of the file is in that form. A builder that runs
unattended sends the known pair with every run, and its reader refuses the answers of a run whose pair
came back wrong.

A request has a ceiling of its own, apart from the size of one image: with two 1440 px pictures, 36 `noul`
questions were answered and 44 were refused (400 `max_tokens_exceeded`, and 413 from 60). A builder splits the
questions about one item over several requests rather than sending them in one.

A builder puts a digest of the state and the questions into the id of each request, and its reader ends as
failed where an id it expects has no answer: answers kept from before a question changed are otherwise read
against the new question, by the id the two share.

## The passes

Run each pass whenever its trigger happens, not only when asked. Each one names what goes in the
state; a question without its evidence in the state comes back near 0.5 for everything.

| Pass | Trigger | State per item | Question (two phrasings each) |
| --- | --- | --- | --- |
| State coverage | before a review round; after stories or a spec change | one spec item's listed states + the stories' visible text, not only their names (a state drawn inside a story is invisible in an index of names) | for each state, which story draws it, or none |
| Capture defects | after any capture run (visual, board, deck) | one capture + the story's intent (what overlaps by design) | text overlapping, covered or clipped; empty or broken screen; chrome over content |
| Reference comparison | after any capture run that has a reference (demo, board frame) | the capture + the reference at the same width | same / partly different / different in structure, wording, state |
| Variant pairs | after a capture run | the two captures of one screen in two languages, or two themes | one side alone wraps, clips, or loses contrast |
| Copy catalog | after copy changes; before a review round | one message key: every language's value + where it is used; templates rendered with a consonant-final and a vowel-final sample | same meaning across languages; English grammar; one thing named two ways (with the catalog's other names in the state). Korean particles are not asked: Jev misses a fixed particle after a placeholder, so a deterministic check flags a particle that does not fit the sample before it |
| Context fit | before a review round | a screen's visible text + its host, device and plan | does each sentence fit this device or plan (no "your computer" on a tablet) |
| Fix confirmation | when a fix lands, before the next review round | the finding text + the before and after captures or text | resolved / partly / not |
| Check-output grouping | when a check prints many lines | the lines + the code they point at | which lines share one root cause |
| Agent checkpoint | while a long agent runs | the brief + the agent's recent actions | still inside the brief; stuck; doing something the brief forbids |
| Rewrite coverage | after a document set is rewritten or restructured, before it is called complete | one section of the old documents + the complete new documents of the same unit (module, chapter) | does the new set explain the subject of the old section (full, partial, none, not a topic); would a reader who needed the old section fail to find it |
| Motion frames | after a motion story changes | frames captured along its timeline | a frame where something jumps, vanishes or overlaps |

A rewrite-coverage flag is settled against the source the documents describe, never by copying the old section back: old documents carry statements that were never true. Beside the pass, run the deterministic baseline it cannot replace: identifiers the old text names, that still exist in the source and that the new text does not contain. Judge what that baseline leaves name by name against its declaration (who may call it, whether an application replaces a bean by that name), never by how the name looks: a remainder summarised as internal names held bean names an application declares to replace a default, which the pass had only weak-flagged. Both comparisons start from the old text, so neither sees what the old text never named: build the third list from the source itself (the public members of every type the new documents name) and judge it the same way.

## What a pass leaves behind

- The candidates file (id, probabilities of both phrasings, a one-line reason) in the scratch
  directory, never in the repository: a Jev answer is not a finding.
- The confirmed findings go wherever the project keeps findings (a review round's findings file, a
  fix brief) with the evidence a person checked.
- The precision of the run (confirmed out of flagged) and the statistics line in the report, and a
  new row in `~/.claude/references/jev-classification.md` the first time a pass runs on a new kind
  of item.
- The project's builders and readers live in the project (for example `testing/jev/`) with its
  configuration; a pass that turns out useful in a second project moves its builder pattern here.
