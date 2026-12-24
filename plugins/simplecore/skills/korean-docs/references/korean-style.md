# Translation-ese catalogue

The sentence-level tests used when writing, translating, proofreading, and reviewing: each pattern
carries a severity and a prescription. Read it before proofreading or review work.

How it divides with its neighbours:

- **Vocabulary and spelling** (banned literal translations and transliterations, Sino-Korean
  replacements, loanword spelling) are registered in `GLOSSARY.base.md` and `RULES.base.json`,
  where the audit catches them; how a word is chosen and what counts as settled is §4 of
  [response-style.md](response-style.md), the sentence standard; finance and quant terms are
  [domain-finance.md](domain-finance.md). Apply them alongside this catalogue, always.
- **Structural AI habits** - staging a claim instead of stating it, a closing line that repeats,
  three of everything, inflated significance, borrowed authority, chat residue - live in
  [ai-tells.md](ai-tells.md). They carry no banned word, so the audit stays silent on them and the
  reader is the only check.
- **Machine-checkable patterns** are registered in the glossaries and the rule packs (the skill's
  `GLOSSARY.base.md` · `RULES.base.json` and the project's own), where the audit catches them. This
  catalogue holds the sentence-level judgement the audit cannot make.
- **Copy that goes on a screen** (i18n resources, message bundles, wireframe board sources) adds
  [ui-copy.md](ui-copy.md). A sentence that passes the document standard can still fail on a screen
  - one more test applies there: 「does business software actually say this?」

## The principle

Do not substitute Korean words into an English sentence structure. Understand the meaning, then
write it again in Korean. Drop the subject (you/we/it), prefer active over passive, and prefer a
present-tense assertion (「~합니다」) over a future one (`~할 것입니다`).

Severity: **S1** = fix on one sighting. **S2** = fix when it repeats (roughly three times or more).

## A. Translation-ese

| Pattern | Severity | Prescription |
| ---- | ---- | ---- |
| `~에 대해(서)` · `~에 대한` everywhere | S2 | Attach the object particle directly: `X에 대해 설명` → 「X를 설명」 |
| `~를 통해` · `~를 통하여` everywhere | S2 | Spread across 「~로」, 「~해서」, 「~함으로써」 |
| `~에 있어(서)` | S1 | 「~에서」, 「~할 때」 |
| `~와 관련하여` · `~와 관련된` everywhere | S2 | 「~에」, 「~의」 |
| Over-nominalization `~에 기반하여` · `~를 바탕으로` | S2 | Back to a verb: `성능의 향상` → 「성능을 높이려면」 |
| `가지고 있다` (literal *have*) | S1 | 「~가 있다」, 「~를 제공한다」: `경쟁력을 가지고 있다` → 「경쟁력이 강하다」 |
| Double passive `되어진다` · `보여진다` | S1 | Active, or a single passive: `판단되어진다` → 「판단된다」 |
| `~에 의해` passive everywhere | S2 | Put the actor in the subject: `노드에 의해 처리` → 「노드가 처리」 |
| `~하는 것을 허용한다` · `~하는 것을 가능하게 한다` | S1 | 「~할 수 있다」 |
| `~을 위해` purpose clauses everywhere | S2 | 「~하려면」, 「~용」 |
| Literal pronouns `그` · `그것` · `그들` repeated | S1 | Drop them (Korean is comfortable without a subject) or repeat the noun |
| Plural suffix `-들` everywhere | S2 | Delete: `개발자들이` → 「개발자가」 (the context carries the plural) |
| A three-phrase modifier stacked before a noun | S2 | Split the sentence: `지난주에 출시된 새로운 버전의 클라이언트를` → 「클라이언트 새 버전이 지난주에 나왔는데, 이를」 |
| Double particles `~에서의` · `~으로의` · `~에의` | S2 | Unfold into a clause or a phrase |
| `~할 것입니다` (literal *will*) | S2 | A statement of fact is present tense, 「~합니다」 |
| `~할 수 있습니다` (*can*) everywhere | S2 | Assert where you can: 「~합니다」. Describing a capability is fine |
| Transliteration everywhere: `디폴트`, `레버리지`, `이슈` (meaning a problem), the `노트` of `릴리즈 노트` | S1 | 기본값, 활용, 문제, 참고 |
| Awkward Sino-Korean: `함의`, `동치`, `정련`, `가역`, `미지의` | S2 | 뒷받침, 일치, 정제, 되돌릴 수 있는, 낯선 (the registered rows and their replacements are in GLOSSARY.base.md) |

## B. Bilingual notation and terms

| Pattern | Severity | Prescription |
| ---- | ---- | ---- |
| The English in parentheses after every occurrence | S2 | Gloss it on first use in a document, Korean only afterwards |
| Translatable English left as English | S2 | Translate it, but keep industry-standard abbreviations (API, LLM) |
| Transliterated product and language names (`도커`, `쿠버네티스`, `자바`) | S1 | Keep the original (Docker, Kubernetes, Java) |
| A half-translated English idiom (`단일 소스`, `아군으로 만들기`) | S1 | Plain Korean for the context: 「한 곳에서 관리」, 「강점으로」 |
| An English word plus `-하다` · `-되다` (`인라인하다`, `resolve되다`) | S1 | A Korean verb: 「직접 작성하다」, 「~를 가리키다」 |

## C. AI habits

They live in [ai-tells.md](ai-tells.md), catalogued by strength with the Korean form each English
pattern turns into. The five that most often survive a rewrite are `단순히 ~가 아니라`, a closing
line that repeats, a 줄표, a three-item series, and a bold label.

## Register (documents and translations)

- The register per deliverable follows the table in [response-style.md](response-style.md) §1. A
  manual and reader-facing explanatory text are 합니다체 and tell the reader what to do in one form
  through the whole document, a statement (「누릅니다」) or a request (「누르세요」); design and
  development documents are -다체. (A project glossary with a different standard wins.)
- An imperative source becomes 「~하세요」 · 「합니다」, and an explanatory source becomes a plain
  declarative. Keep the source's tone, including the level of a caution or a warning.
- Particles (은/는 · 이/가 · 을/를 · 과/와) agree with the final consonant of the preceding word. After
  a word kept in English, agreement follows how it is actually pronounced (「Ignite는」,
  「RAFT 그룹은」).
- If the sentence grows longer than the source, split it in two. Do not carry an English relative
  clause over as one long Korean modifier.

## Proofreading and extending a document that already exists

The reference for a document's style is the text its owner accepted: the committed text, and where
the owner objects to the committed text itself, the revision of its history that reads as the owner
wants. A sentence changed in the document or added to it is judged against that reference, and the
wording before a change is compared with the wording after (`git diff -U0 <revision> -- <path>`).

- **A proofreading pass changes a sentence only with a warrant that can be named**: a glossary row, a
  rule of the pack, a numbered question of [response-style.md](response-style.md) §2, a grammar
  relation that is broken (a particle, an ending, a subject that does not fit its predicate), a term
  the document itself writes another way, a fact that is wrong, a form the owner objected to in
  their own words, or a form the reference revision writes otherwise, shown by a count. 「It reads
  better」 names none of them. The preference edits that came up, each of which read as polish and
  replaced wording the owner had chosen: a plain verb swapped for a formal one (`지나가다` →
  `출입하다` · `모읍니다` →
  `수집합니다` · `빼거나 넣습니다` → `숨기거나 표시합니다`), list items recast as `이름: 설명`, a short
  instruction padded with its purpose (`주 메뉴와 화면 탭을 차례로 누릅니다` → `화면을 열려면 …`), one
  sentence split in two or two merged.
- **An objection names a form, and its warrant reaches that form only.** When the owner calls the
  section titles awkward and one request among statements a sudden change of tone, the titles and
  the request are rewritten; the verbs of the body are not thereby open to restyling. Reading the
  objection as leave to formalise is the wrong move, and it is attractive because the pass is
  already open and every swap reads as tidying: `세다` → `집계하다`, `다 썼습니다` → `한도에
  도달했습니다`, `리더가 달린 문` → `리더를 설치한 문`, `맡길 사이트` → `역할을 적용할 사이트`.
- **When the owner objects to committed text, the reference is found in the history by a count,
  never by taste.** Count the forms in question in each revision of the document
  (`git show <revision>:<path>`): the revision the owner points at, or the one that never writes
  the form objected to, is the reference, and its form replaces the objected one (`…을 보세요` stood
  0 times in the first revision and 24 times in the next, and the first wrote 「…에서 설명합니다」).
  A form the reference itself writes stays, however plain: the same count showed 「지나가다」 in the
  first revision, which a second pass had again turned into `출입하다`.
- **After the pass, the word swaps are tallied by machine**: `node scripts/swaps.mjs <revision>
  <paths>` lists every pair of a removed and an added run of words with how often it repeats. A
  swap that repeats (`지나갈` → `출입할` ten times) is a restyling and not ten corrections, and a
  line-by-line reading of the diff does not show it, because each line reads as an improvement on
  its own. Each swap is given its warrant or put back, and the whole list is read, not only the
  repeated swaps: a plain word made formal once (`모자랍니다` → `부족합니다`) repeats nowhere and is
  found only by reading the list to its end. A rule added to a glossary during the pass is a swap
  too: it names its warrant, or it is not written.
- **A put-back is proven by finding its text in the reference revision.** Each sentence reported as put back is
  searched, as it stands, in `git show <revision>:<path>`; one that is not found there is a third wording nobody chose,
  and it is read again. The count of what was put back comes from that comparison, never from the working list. The
  list of put-backs is the swap list less the swaps that were given a warrant, so each of those is marked with its
  warrant in the list before anything is put back: a table header that had been corrected for a reason was put back
  with the others.
- **Where a warrant is marginal, the reference sentence stays.** Two forms the reference writes both are made one only
  as a decision reported to the owner with the counts (the reference named one kind of column `할 일` seven times and
  「조치」 four): a unification is a restyling of every sentence that held the other form.
- **A document kept in several languages is read in each of them after a sentence was changed or put back in one.**
  The same sentence of the other edition may still follow the wording that was given up, and a check that compares the
  editions by their headings, rows and labels passes it. The lines that one edition alone changed since the reference
  are listed by machine and read as pairs.
- **A second reader that has not seen the reference cannot judge its style.** A model asked whether
  a sentence reads as natural Korean, with no reference text beside it, flags the owner's plain
  wording and passes the forms the owner objected to; its flags are no warrant
  ([cases.md](cases.md)).
- **After the pass, every changed line is laid beside the line it replaced, and a change whose
  warrant cannot be named is put back.** A request to tidy awkward phrasing does not waive this:
  awkward is what one of the warrants names. Where the reference text itself breaks a rule, the fix
  is reported with the rule.
- **Before adding to a document, take its forms from the nearest section of the same kind**: how a
  step ends, which verbs name what the reader does, how a table header is named, how a
  cross-reference closes, whether a cell is a noun phrase or a sentence. For a large addition, count
  them in the committed text and in the added lines (occurrences per 10,000 characters): a form the
  addition uses at twice the rate, or one the committed text never uses, is rewritten, and a search
  by form across the whole addition replaces reading it again line by line.
- **Forms that mark text written in bulk from an English draft.** Each was found by that count
  ([cases.md](cases.md), a proofreading pass that rewrote accepted sentences).

| Form | Found → rewritten |
| ---- | ---- |
| A table header that is a clause on an empty head | `가지고 있는 것` → 분석할 자료 · `결과의 부분` → 결과 항목 · `컨트롤러가 하는 일` → 컨트롤러의 동작 |
| A cell that holds only a pro-verb | `하지 않습니다.` under the header 「삭제」 → 삭제하지 않습니다. (rule `pro-verb-cell`) |
| A field's description that points at the field with 「이」, in a sentence being added | `이 횟수까지만 허용합니다` → 입력한 횟수까지만 허용합니다 · `이만큼 먼저 보냅니다` → 입력한 시간만큼 먼저 보냅니다. A sentence of the reference that points so stays as it is: 「이 시간까지는 풀어 둡니다」 |
| 「어느 ~도」 as the subject of an action, the English `none of the` | `어느 버튼도 저장된 값을 바꾸지 않습니다` → 버튼을 눌러도 저장된 값은 바뀌지 않습니다. As an object or a place it is Korean of its own and stays: 「어느 문도 지나갈 수 없습니다」 · 「어느 응답에도 포함되지 않는다」 |
| 「~하게 되면」 for a plain condition | `한 번에 너무 많이 삭제하게 되면` → 삭제할 행이 삭제 상한을 넘으면 (rule `come-to-conditional`) |
| An English contrast of two nouns | `패리티가 맞는 것은 근거이고 증명은 아닙니다` → 패리티가 맞아도 그 포맷이 맞다고 확정할 수는 없습니다 |
| A generic 「누군가」 · 「특정한 사람」 as the actor of a condition | `누군가 PIN을 여러 번 틀리게 누르면` → 같은 문에서 PIN을 여러 번 틀리면 |
| A verb the document does not use for that action | `근거에서 이유를 봅니다` in a manual that writes 「확인합니다」 for every check → 근거에서 이유를 확인합니다 |
| A count standing where the names belong | `이 두 항목만 바꾸면` → 협박 PIN의 방식과 상수만 바꾸면 (rule `copy-item-count`) |
| A request in a document whose steps are statements | `출입통제 업무를 처음 접하는 독자는 이 장을 먼저 읽으세요` → 출입통제 업무를 처음 접한다면 이 장부터 읽는 것이 좋습니다 · `6장을 보세요` → 6장에서 설명합니다 (check `register-mix`) |
| A section title that is a clause pressed into a noun phrase, where a table of contents wants the short name of the function or the task | a clause ending on 「과정」: `출입 한 번이 처리되는 과정` → 출입 처리 과정 · a relative clause before its noun: `출입 권한을 정하는 기록` → 출입 권한의 구성, `두 사람이 함께 있어야 열리는 문` → 2인 출입 규칙 설정 · 「의」 before a bare action noun: `리더 모드의 선택` → 리더 모드 선택 · a counted noun: `카드 하나의 옵션과 PIN 지정` → 카드별 옵션과 PIN 설정 |
| A table header that is a condition | `켜면` → 켰을 때의 동작 · `정상일 때` → 정상 표시 |
| A sentence that leans on a literal reading of the English | `PC 앞을 떠날 때는` → 자리를 비울 때는 · `서버가 접속해 보며, 아무것도 쓰지 않습니다` → 서버가 접속할 수 있는지 확인하며, 원본의 데이터는 바꾸지 않습니다 · `카드가 문을 열지 못하면` → 카드를 대도 문이 열리지 않으면 |
| A subject that is a setting or a card, with a verb of a person | `닷새 동안 쓰고 자동으로 막힙니다` → 닷새 동안 출입할 수 있고, 그 뒤에는 출입이 거부됩니다 |

## What translation and proofreading must preserve

- Proper nouns, figures, dates, units, and direct quotations do not change by a single character.
- A formal source stays formal in the result.
- Do not add a metaphor, a flourish, or content that is not in the source in the name of polish.
  Fidelity to the source outranks fluency.
- Settled loanwords and settled technical terms stay - judge them by §4 of response-style.md
  (Choosing a word), and finance terms by the settled-terms list of domain-finance.md.
