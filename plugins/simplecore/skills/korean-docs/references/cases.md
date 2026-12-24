# Cases behind the rules

The accounts that made a rule of this skill necessary. Each rule keeps its sentence and its reason
where it lives; this file holds what happened, so a reader who doubts a rule can see the run that
produced it. Read it when a rule looks too strict to be worth its cost, or before narrowing one.

## The sweep's closing line

Rule: `SKILL.md`, The audit - a lens candidate is read the moment it is printed.

One coordinator swept eight reports in a day, read `Clean` eight times, and never opened the ten
candidates listed above it. `가족` for a font family was among them every time, and it reached the
user.

## A lens list flooded by the subject

Rule: `references/reading-lens.md` - a lens list flooded by a document's own subject is filtered, never skimmed.

A beacon report swept after a term fix printed 153 lens candidates, most of them 「천장」·「축」·「바닥」 in their
literal sense. The stems were tallied, the list was called literal, and 「자리」(「같은 자리에 겹친 비콘」),
「세」(「다음 세 장」) and 「하나의」(「비콘 하나의 수신 세기」) went out in the customer report until the user
asked for the personification and the counting to be removed.

## A zero from the rules on a board

Rule: `references/reading-lens.md` - a rule catches only the forms registered in it, so the lens
selects candidates for a person.

The skill had rules and nothing else for a long time. Seventy-two rules returned zero on a board,
and when a person read it in filename order one cluster alone gave fourteen findings, none of which
any rule had caught.

## Korean prose in a figure generator

Rule: `references/audit-tooling.md`, The write-time hook - a directory sweep reads documents and
declared kinds, so a project that keeps Korean in code names those paths in its own check list.

One document's generators held thirty-seven findings on their first reading, every one of them in
prose a person had reviewed more than once.

## Glossary rows

- **`face` and `font family`** were registered from a user correction. For `font family`,
  `서체군` was the other candidate, was not chosen, and is banned with the rest of the row.
- **`꼴`**: one repository held thirty-nine occurrences of 「글꼴」 alone, which is why a compound
  with Hangul in front of `꼴` is never caught.
- **`다치 술어`**: the row once fixed 「다치」 while leaving 「술어」, which endorsed the
  mistranslation. Both words are now matched together.

## A screen rule read against a manual

Rule: `RULES.base.json`, `can-instead-of-does` - 「~할 수 있습니다」 is judged in the screen
register only.

On a 119-file manual the rule fired 467 times, and every hit was a capability sentence. As lens
candidates the same sentences were a wall, not reading material.

## A catalogue read as plain prose

Rule: `references/audit-tooling.md`, SVG and locale resources - a catalogue no kind covers is named
with its register.

A Korean Fluent catalogue of 776 lines was swept by its path in a project that declares no kinds.
The sentence rules came back clean, and four hints in it said 「~할 수 있습니다」 where a screen has to
say what to do; one of the four had been rewritten in that same review. The file had no reader, so
it was read line by line with its ids as prose, in the plain register, and the rule written for the
screen register never ran. Nothing in the output said which register the file had been read in.
Copied into a scratch project that declared it as screen copy, the same file gave the four errors
at once. The YAML catalogues of the other applications of that repository had the same reading:
eight files named with `--register screen` gave 154 hits of the same rule.

## Question-form labels

Rule: `RULES.base.json`, `question-as-field-label`.

In one repository ninety-seven question-form labels remained after every screen name had been fixed.

## The stand family right after an audit

Rule: `RULES.base.json`, `bodyless-stands`.

A session that fixed 829 findings in files wrote `서버 절반이 섰습니다` in the report on that very
work.

## The tooling

- **`audit.exclude` reaching a declared kind** (`scripts/l10n.mjs`, `discover`): one repository's 278
  review records, excluded because they quote each round's sentences verbatim, came back through a
  kind glob as the sentence sweep's largest source of findings, and every one of them was a file
  nobody may edit.
- **A reflowed flow sequence in the front matter** (`scripts/lib/glossary.mjs`,
  `gatherFlowSequence`): the audit went on reporting 「오류 0건」 while its file count fell from 407
  to 86, and nothing on screen distinguished that from a clean run.
- **A trailing lookahead at an artificial end** (`scripts/l10n.mjs`, `segment`): one project's merged
  glossary and rule pack held 57 rules ending in `(?!…)`, each open to the same hole.
- **Front matter anchored to any line** (`scripts/l10n.mjs`, the markdown extractor): one repository
  lost 698 lines across 46 files from the sentence commands, while `check` read them.
- **SVG read as one line of markup** (`scripts/l10n.mjs`, `EXTRACTOR_CASES`): every rule anchored on
  `$` reported 0 over 35 files, and the 0 read as clean.
- **A lens stem without its family** (`scripts/l10n.mjs`, `rules --test`): `붙는` stood in the lens
  without `붙이` · `붙은` · `붙지` · `붙어`, and 126 sites walked past while the lens reported the family as
  found.
- **The untranslated check on markdown and source** (`scripts/l10n.mjs`, `audit`): 132 such hits
  drowned the real findings in one `_plans` tree; one repository that turned `untranslated` off
  still got 114 hits from `audit` and lost two real particle errors among them; one deck's 47
  chapter files reported 12,833 lines of code as untranslated.
- **Copy passed as a call argument** (`scripts/l10n.mjs`, `segmentsTsObject`): one site's content
  modules wrote every sentence as `l("한국어", "English")`, the `ts` reader returned object values
  only, and `rules` printed `0 errors · 1 files` over a module in which a planted double passive
  stood, while `check` flagged the planted glossary words in the same file. Read whole, the 21
  files of that directory held 3 errors and 7 warnings.
- **A quoted key that ran forty lines** (`scripts/l10n.mjs`, `segmentsTsObject`): the key pattern
  read lazily to the next quote a colon follows, so `['생각을 나누고.', '구조를 설계하고.'][page]`
  became the start of a key ending at the colon of a ternary 38 lines below, and the copy was
  dropped. It showed only because a test quoting the same line was flagged and its source was not.
- **A fallback dash that stopped being read** (`scripts/l10n.mjs`, `hangulLiterals`): once a
  text-assembling template was read part by part, the em dash (U+2014) it used for an empty value
  was a literal without Hangul and was skipped, though the same template read whole had been flagged for
  it. The error count stayed the same because another finding appeared in the same run.
- **A catalogue counted as repetition** (`scripts/lib/doc-audit.mjs`, `contrastRecommendedRanges`):
  one document drew eleven warnings for `수 있습니다`, every one on the right of an arrow.

## A proofreading pass that rewrote accepted sentences

Rule: `references/korean-style.md`, Proofreading and extending a document that already exists.

A manual of twelve chapters had been extended by about 1,850 lines in one session. Asked to tidy its
awkward Korean, the same session rewrote 28 sentences of the committed text in the first two chapters
on its own taste, a plain verb for a formal one in most of them, and the user answered 「변경전 문구와
대조해줘. 최근 변경한 문체가 문제가 많음.」 Laid beside the committed lines, 21 of the 28 had no
warrant and were put back. A second pass over two more chapters repeated the move on the added
lines, and about ten of its 36 replacements were put back for the same reason.

What separated the added lines from the committed text was then counted instead of read: per 10,000
characters the committed text wrote 「보세요」 for a cross-reference 3.6 times and the addition 1.2,
a cell opening on 「이 횟수」 · 「이 시간」 0.8 times against 3.4, 「봅니다」 for a check never against
1.1, and the addition held 75 table headers the committed text did not have, among them 「가지고 있는
것」 and 「결과의 부분」. A search by those forms found 45 sentences in eight chapters in one pass.

The user then objected to the committed text itself: the section titles (`출입 한 번이 처리되는 과정`,
`출입 권한을 정하는 기록`) and one request in a book of statements (`이 장을 먼저 읽으세요`), and asked
for the history to be compared. The committed revision was therefore no reference for those forms.
Counted per revision, the first edition of the manual wrote 「…에서 설명합니다」 7 times and
`…을 보세요` never, and the next revision wrote `…을 보세요` 24 times: the first edition was the
reference. Of the 130 section titles the committed text had, 56 were renamed, and the 42 requests
were rewritten.

The same session then read the objection as leave to restyle the body and formalised plain verbs a
third time. The tally of word swaps against the committed text showed it at once: `지나갈` →
`출입할` 10 times, `지나가야` → `출입해야` 3, `고칩니다` → `수정합니다` 2, in 378 changed sentences of
which 248 could be paired. The first edition wrote 「지나가다」 7 times and `출입하다` 3. In all, 116
sentences and twelve table headers were put back.

That tally was read only where a swap repeated, and the pass was called done. A scan of every swap, one by one, then
found more changed by formality alone, each of them once (59 lines were put back whole after it: 33 of text, 17 table
rows, eight table headers and a section title, counted by comparing the lines of three revisions):
`모자랍니다` → `부족합니다`, `끊어야` → `종료해야`, `등록하는 곳` → `등록 위치`, `일찍 왔습니다` → `전에 카드를 댔습니다`.
A restyling that never repeats is invisible to a count of repeats, so the whole list of swaps is read before a pass is
called done, and the repeated ones are only where the reading starts.

The tally itself had hidden one of them. It took its pairs from the word diff of git, which pairs lines by position:
in a table that had grown from four rows to nine, the row label `보관하는 곳` → `보관 위치` was paired with an
unrelated new row and read as new content. `swaps.mjs` now pairs each changed line with the line of the working tree
that shares most of its words. Three rules written into the project glossary during the pass had recorded restylings
as the standard (`PC 앞을 떠날 때는` → `자리를 비울 때는`); a rule that records a swap is checked against the same
warrants as the swap, or the glossary teaches what the owner objected to.

A model was asked, with no reference text, whether each of 184 titles and 2,897 sentences read as
natural Korean (two phrasings, 6,382 questions, 112 s, $0.057). It flagged 10 of the 90 replaced
titles and 10 of 20 replaced sentences, passed the request the user had quoted (natural 0.76,
awkward 0.45) and flagged 457 of the 2,897 sentences; the changes made on its flags were among
those put back.

The put-backs were first reported from the working list of pairs. A search of each of its 51 strings in the reference
revision found 44: the other seven were not the reference wording. Each was read again; one was then put back, and the
rest were changes with a reason of their own that the report had counted as restores. One table header that had been
corrected for a reason was put back with the others and had to be corrected again. And the record of the pass first
gave totals, 70 sentences and nine headers, that no computation stood behind; the comparison of the revisions counts
another unit, whole lines, and gave the 59 above. The document had a second edition in English, written sentence for sentence: one sentence put back in Korean
left its English twin following the wording that had been given up, and one sentence put back had no twin at all. The
check of the two editions compared headings, rows and labels and passed both.
