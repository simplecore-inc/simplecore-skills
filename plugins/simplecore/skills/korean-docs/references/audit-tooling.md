# Audit tooling - l10n.mjs · the hook · declaration files · writing rules

Read this when running the audit, when creating or changing a rule, or when confirming a finding
somebody else reported. The sentence standard is in [response-style.md](response-style.md); this
file covers only what the tool checks and how.

## One tool, two rule sources

One script, `scripts/l10n.mjs`, checks documents and locale resources with the same rules.

| Source | File | What it checks | Commands that read it |
| --- | --- | --- | --- |
| Glossary | `GLOSSARY.base.md` + the project's `.claude/GLOSSARY.md` | spelling · transliteration · proper nouns · banned words (word level) | `check` · `audit` · the write-time hook |
| Rule pack | `RULES.base.json` + the project's `.claude/l10n-rules.json` | sentence patterns (regex, hit/miss examples required) | `rules` |
| Lens | `references/lens.txt` | widens what narrow rules miss into candidates for a person to read | `lens` |

```bash
T="${CLAUDE_PLUGIN_ROOT}/skills/korean-docs/scripts/l10n.mjs"
node "$T" sweep [paths...]       # rules --test, then check · rules · suspects · audit (when declared) · lens (first candidates), then what reached what
  --all --strict --explain --untranslated   # passed through to the commands that take them
  --register R      # read the named files no kind covers as screen · manual · plain · spoken copy
node "$T" check [paths...]       # document audit - audit.paths, or the whole project (same judgement as the hook)
  --all             # ignore audit.paths and take the whole project
  --strict          # treat warnings as failures
  --untranslated    # warn on leftover English sentences (translation projects)
  --glossary <p>    # point at a glossary directly
  --no-base         # exclude the base glossary
  --list-rules      # show the merged rules (compare against what you registered)
  --init            # create a .claude/GLOSSARY.md template
  --init-l10n       # create the .claude/l10n.json + .claude/l10n-rules.json skeleton
node "$T" audit [--kind K]       # resource audit - missing translations · banned spellings · particles · paired language files
  [paths...] --register R   # and the named catalogues no kind covers
node "$T" rules --test           # verify the rule pack against its own hit/miss examples
node "$T" rules [paths...] [--scope S] [--explain] [--strict]  # sentence-rule sweep (changes nothing); errors set the exit code, --strict adds warnings
  --all             # list every hit, and ignore audit.paths as check --all does
node "$T" suspects [paths...] [--json]  # rank the sentences that read as translated
node "$T" lens [paths...] [--count] [--json]  # the reading lens over the same files, or over a draft outside the project
node "$T" grep <pattern> [--regex]  # search the copy values of the resources
node "$T" list                   # the files the declaration actually catches
node "$T" apply --patch <file>   # apply a list of rewritten sentences (a preview until --write)
```

`scripts/check-glossary.mjs` is the hook entry point into the same engine, so it judges exactly as
`check` does.

**There is no bulk-substitution command and there will not be one.** A rule knows where a word is,
not what it means there. Find the places with `sweep`, read the context, and feed the rewritten
sentences back through `apply --patch`. If the stored original no longer matches the file,
the patch is refused.

## Glossary or rule pack

Either condition puts it in the rule pack; neither puts it in the glossary.

1. The thing to ban conjugates.
2. An exception separating it from legitimate use has to be written down.

The second alone is enough. `거울상` · `판박이` are nouns that do not conjugate, but the exceptions
for optics' 「거울상 이성질체」 and 「판박이 스티커」 cannot be written on a glossary row. A glossary
row holds neither hit/miss examples nor exceptions, so a conjugating word put there catches the one
form written down and misses every other ending.

| What goes in | Where |
| --- | --- |
| Spelling · transliteration · typos | the glossary |
| A project's chosen translations and banned spellings | the project glossary |
| Anything that conjugates | the rule pack |
| Anything needing an exception | the rule pack |

## Glossary format

- The table format (column layout, `/pattern/` for a regex, `,` as the separator, no `|` inside a
  cell, no `,` inside a regex) has to hold or the file does not parse.
- The `수준` of a `금지 표현` row is exactly one of `오류` · `경고` · `경고(N+)` (reported only at N
  or more occurrences in one file). Anything else is a parse error.
- `경고(N+)` does not count the replacement side of a 「금지 → 대체」 contrast row.
- After registering, compare with `--list-rules` to confirm the row produces the pattern and level
  you intended. The script only reports regex errors, level spelling, and shifted columns.
- Front matter settings: `audit.paths` · `audit.exclude` · `audit.localeResources` ·
  `audit.untranslated` · `audit.resolvedPlaceholders` · `audit.domains`.
- `audit.domains` names the fields the project writes in. Each name loads that field's table from
  the skill's `references/domain-<name>.md` (`finance` · `saas`) on top of the base glossary, and
  switches on the rule pack's scope of the same name, so one declaration loads a field's words and
  its sentence rules. A domain row answers to `## 기본 규칙 예외` exactly as a base row does. `check`
  names the loaded domains on its first line, and a name with neither a table nor a pack scope is
  refused as a configuration error.
- `audit.exclude` reaches a named file as well as a scan: `check` and the sentence commands skip it
  and print `skipped by audit.exclude: <path>`, all of them through one matcher (a pattern with no
  `/` matches any path segment, `**/` spans zero or more directories). The glossary file itself is
  never checked. **The exclusion reaches a declared kind too**: a kind glob is a git pathspec, and
  git's `*` crosses `/`, so a `docs/*.md` kind takes every document under `docs` - including the
  review records a project excluded because they quote each round's sentences verbatim. `discover()`
  drops those before any command reads them.
- Code blocks, inline code, link targets, and URLs are excluded from checking. **Put a specimen of
  banned copy in inline code.** Text inside 「」 is read as ordinary prose, so a document explaining a
  rule with its specimens in 「」 trips its own rule. Use 「」 for names: a screen label, a term, a
  document title.

### Customizing a base rule

`GLOSSARY.base.md` is shared by every project, so it is not edited. Adjust from the project
glossary.

- **Replacement**: defining a row with the same `영어` key replaces the base row entirely. Carry over
  any banned spellings you want to keep.
- **Disabling**: list the English key (the whole row) or the pattern text (one rule) in the
  `## 기본 규칙 예외` table. The pattern text must match exactly, whitespace and symbols included, or
  `check` reports it as a dead exception.
- **Turning off a built-in check**: put `heading-form` · `repeat` · `untranslated` in the same table.
  Only warning-level checks can be turned off. The error-level particle checks (`particle` ·
  `interpolated-particle` · `reference-particle`) are refused as a configuration error if listed.
  Every disabled check is printed on each run.
- **Narrow instead of disabling**: do not switch off a whole rule because of one quotation that is
  correct in one place. Writing `find` · `why` · `sample` under `except` in
  `.claude/l10n-rules.json` releases that one site. `rules --test` proves that the rule catches the
  `sample` and that the exception covers that position.

```json
"except": {
  "ratio-ryul-ryool": [{
    "find": "/시스템 가동율/",
    "why": "제안요청서 요구사항명 원문. 고치면 인용이 아니게 된다",
    "sample": "| PER-001 | 시스템 가동율 |"
  }]
}
```

`except` narrows a pack rule only. A glossary spelling has no such door: keep a quoted original
inside `l10n:quote` (below), which both engines skip. A rule id no longer in the pack is listed under
`retired` in `RULES.base.json`, and a project pack still naming it under `disable` or `except` gets a
line saying the entry does nothing and where the ban lives now, instead of a load failure.

### A span copied verbatim from somebody else's document - `l10n:quote`

A span that has to stay character for character - a request-for-proposal original, a standard, a
statutory clause - is wrapped in a marker with the reason beside it.

```markdown
<!-- l10n:quote 제안요청서 SFR-003 원문 -->
정의: 클러스터 노드별 태스크 분배, 장애 시 절체 및 복구 후 재분배 기능 제공
<!-- l10n:/quote -->
```

- `check` · `rules` · `suspects` skip the same span. Leaving it unclosed is an error.
- The number of skipped lines is printed on every run.
- Do not fix mistakes inside the quoted original. Record where it conflicts with the standard in the
  project glossary.
- In screen copy, the inside of `<code>` · `<kbd>` · `<samp>` · `<tt>` and of any element whose
  `class` contains `mono` or `code` is excluded the same way. An element containing any Hangul is
  not excluded.

### A speaker script - `l10n:spoken`

A script is heard, not read, so it writes an English name the way it is pronounced (`도커` for
Docker, `아파치 이그나이트 쓰리` for Apache Ignite 3), which is the spelling the transliteration
bans stop in writing. The author marks the script, with a reason beside the marker.

```markdown
<!-- l10n:spoken 3번 슬라이드 대본 -->
도커 컨테이너로 배포하고 쿠버네티스로 운영합니다.
<!-- l10n:/spoken -->
```

- Inside the span, a rule stands down when its banned text holds Hangul and its replacement is
  Latin with no Hangul in it: a ban that keeps a name in its original script (`도커 → Docker` ·
  `쿠버네티스 → Kubernetes`, and a project's own name rows by the same test). Every other rule still
  applies, a loanword spelling included (`디렉토리 → 디렉터리`: the script says that word too, and
  it has one Hangul spelling), and so does a ban whose replacement is a Korean word
  (`디폴트 → 기본값`).
- `check` · `rules` · `audit` honour the span, and so do both runs of the write-time hook. `check`
  prints how many lines it read as a speaker script on every run, and an unclosed span is an
  error.
- A resource kind whose every value is a script (speaker notes kept in their own files) declares
  `"register": "spoken"` in `.claude/l10n.json`, and `rules` · `audit` read each of its segments as
  a marked span. `check` reads the glossary's declarations, not that register, so a script in a
  file `check` reads is marked with the span.
- Only the script is marked. A slide's text, a caption and a manuscript sentence keep the written
  form, `Docker` included.
- A source file that holds a script - a generator's table of speaker notes beside the slide copy
  it writes - marks it with the same marker written as a line comment (`# <!-- l10n:spoken 노트 -->`
  in Python, `// …` in JavaScript, `-- …` in SQL). Unmarked, every spoken name in the generator is
  reported as a banned transliteration while the manuscript it writes passes, and the two disagree
  about the same sentence. The quotation marker takes a comment the same way.

### The built-in checks

`check` runs these regardless of the glossary, each under the name `## 기본 규칙 예외` uses.

- `particle` (error): 이/가 · 을/를 · 과/와 after a Hangul word of two syllables or more. Verb
  stems, adnominal endings and words that merely end in those syllables are skipped. 은/는 overlaps
  with the adnominal ending, so it is judged only right after a closing 」 or 』. A word registered
  in the 한국어 column of a 용어 대역표 (base or project) is a whole word and is skipped, which is
  how a project term that merely ends in a particle syllable (a place name ending in 마을) is
  declared; a tail in the checker's own skip list is for words true of any project.
- `interpolated-particle` (error): a particle right after a placeholder whose value is unknown
  when the sentence is written (`{{name}}` · `{name}` · `%s` · `%1$s`).
- `reference-particle` (error): a particle after a placeholder `audit.resolvedPlaceholders`
  declares, judged against the value the build renders (below).
- `repeat` (warning): the same word twice in a row (`같은 같은`); only adjacent words count.
- `heading-form` (warning): a Markdown heading written as a sentence.
- `register-mix` (warning): a request (「~하세요」, or the `~하십시오` of a notice) in a Markdown document whose numbered
  steps are statements (「누릅니다」): five steps or more, four in five of them statements. What a
  screen says, in quotation marks, in code or in bold, is left out.
- `untranslated` (warning): leftover English prose lines, only with `--untranslated` or
  `audit.untranslated`.

The warning-level ones can be turned off in the project glossary; the error-level ones cannot.
`audit` judges resource values more narrowly: a particle only after a noun the glossary or the
rule pack writes as a replacement, and after a number and a counter.

### Placeholders the build resolves to a fixed value

A reference such as a wireframe board's `{{b-06-new}}`, which the build renders as `B-06`, is
written by somebody who knows the final syllable and picks the particle for it. Declaring it in
`audit.resolvedPlaceholders` judges the particle against the rendered value. The declaration turns
the check on, not off. Digits and Roman letters are read as Korean (0 공 · 1 일 · L 엘) for the final
consonant.

```yaml
audit:
  resolvedPlaceholders:
    - '^([a-z])-(\d{2})(?:-[a-z0-9-]+)?$ => \U$1-$2'
```

## The write-time hook

- The plugin's `hooks/hooks.json` binds `hooks/check-md-glossary.mjs` to `Write|Edit|MultiEdit`.
  Nothing in the global or project `settings.json` declares it, and that is normal. It is a blocking
  hook: an error stops at that point rather than reverting the edit.
- **It makes two runs on the written file**: `check` for the glossary words, then `rules` for the
  sentence pack. The two answer different questions - a document can be clean of every banned
  spelling and full of personification and AI tells - and both reports come back together under
  `[glossary]` and `[sentence rules]`. A file the project lists in `audit.exclude` is skipped by
  both runs, and the hook passes the edit silently, so an edit to a catalogue that quotes the
  banned sentences on purpose is never blocked by the sentences it quotes. The hook passes
  `--no-footer` to `rules`: a standalone `rules` ends by naming the checks it did not run, and the
  hook has just run `check` itself.
- An error-level rule blocks; a warning-level rule reports and lets the edit stand. A false
  positive is narrowed with `except` in `.claude/l10n-rules.json` (below), never by switching the
  hook off.
- Which files count: documents (`.md` · `.mdx` · `.svg`) and the resources the glossary's
  `audit.localeResources` declares get both runs; a file declared only as a kind in
  `.claude/l10n.json` gets the sentence-rule run alone, read by that kind's format and register,
  because the word check would read its keys as prose.
- **A sweep over a directory reads those kinds and nothing else, so Korean living in a source file
  is invisible to it.** A directory expands to the documents beneath it and to the files of every
  kind `.claude/l10n.json` declares beneath it, each read by its kind's format and register (for
  `check`, to the resources `audit.localeResources` declares). `rules` and `check` read whatever
  path they are given, a `.py` or a `.ts` included, but nobody points them there, and the gap does
  not announce itself: the sweep says clean over the repository while the prose in the generators
  goes unread. It matters wherever a
  project keeps Korean in code against the usual rule that comments are English - most often a
  figure generator, whose docstrings carry each figure's claim in the document's own words and are
  read as that claim during a review. A project in that position names the paths in its own check
  list and runs them, because the repository sweep will not ([cases.md](cases.md)).
- **What the `ts` reader returns.** The string values of an object literal, and every other string
  literal that holds Hangul: a call argument (`l("한국어", "English")`, `t("저장")`) or an array
  element, keyed by its line. A literal without Hangul outside a `key:` position (the English
  argument, a class name), a module specifier, a quoted key and a comment are not read. A template
  literal whose placeholders are plain expressions is one segment with placeholders; one whose
  placeholders hold string literals is code that assembles text, so its text parts are read one by
  one and the placeholders as source. A piece of such a template that is only punctuation (the
  `: ` between two parts, a dash given as a fallback value) is read with the Korean it joins. So a content
  module that writes its copy through a localising helper is judged when `rules` · `suspects` ·
  `lens` are pointed at it, and its files are named in the project's check list like any other
  Korean kept in source.
- It checks only in a project that has a glossary (`.claude/GLOSSARY.md` or `GLOSSARY.md`). No
  glossary means write-time checking is off entirely.
- A document changed through `Bash` - `node` · `python` · `sed` · a heredoc - never passes the hook.
  When a script edited a document, run `sweep` on that file, chained onto the script command with
  `&&` so it is one call; `check` alone would skip the sentence rules the hook runs.
- If you doubt the hook is running, do not go digging through settings files: write one banned
  spelling into a file and save it. Delete that line immediately afterwards.

## Resource declaration - `.claude/l10n.json`

Which paths hold locale resources is declared by the project in `kinds`. The skill assumes no
layout.

- `kinds.<name>`: `label` · `patterns` (glob) · `languages` · `format` (`json` · `properties` · `ts`
  · `fluent` · `yaml` · `markdown` · `html` · `wireframe` · `text` · `auto`) · `register` · `exclude` ·
  `optIn` · `stemKey`. `auto` takes the format from the extension: `.ftl` is `fluent`, `.yml` and
  `.yaml` are `yaml`.
- `register`: `"screen"` (screen copy, 합니다체) · `"manual"` (reader-facing 합니다체 prose) ·
  `"spoken"` (a speaker script, [A speaker script](#a-speaker-script---l10nspoken)) · omitted (a
  -다체 working document). Checks that only mean something in one register are gated on this
  value.
- `optIn`: `true` removes the kind from every default sweep. Naming commands (`["audit"]`) removes it
  from those only. A kind a generator rewrites is removed from the translation gate (`audit`) while
  the sentence rules keep running on it. Removing it with `true` also loses it for `rules` ·
  `suspects` · `grep` · `list`, and that zero is indistinguishable from a pass.
- `stemKey`: pairs up files in a kind whose filenames are translated too. Write a regex capturing
  the part that is not translated, for example `"^docs/manual/[^/]+/(\\d+)-"`.
- `untranslatedExclude`: paths (a file or a directory prefix) whose English is deliberate, so the
  missing-translation check skips them whole. `untranslatedAllow`: regexes matched against a
  catalogue key or value; a match is a value that has no Korean form - a unit (`μm`), a language
  name shown in its own language (`English`), a file list, a formula of identifiers. Both lists
  are the project's; the skill ships neither.
- With no declaration at all, `rules` · `suspects` · `grep` · `list` still run over the document set
  `check` reads, produced by the function `check` resolves its targets with: `audit.paths` (the
  whole project with `--all`), the `.md` · `.mdx` · `.svg` files and the declared
  `audit.localeResources` beneath it, `audit.exclude` and the glossaries left out. Only `audit`
  requires the declaration.
- **`.claude/l10n.json` is only consulted when an audit was requested.** When it is missing, say in
  one line what cannot be checked and do not offer to create it. If the user asks, create it with
  `check --init-l10n` and confirm with `list` that the files are actually caught.

### Traps in enumerating files

- `git ls-files`'s `**` means one or more path segments, so `locales/**/ko.json` does not match
  `locales/ko.json`. When both shapes exist, write two globs.
- **The document set skips the same directories in every command.** `check` and the sentence
  commands walk the filesystem past `node_modules` · `dist` · `build` · `out` · `target` ·
  `coverage` · `vendor` and every dot-directory (`.claude` included), so a tracked `vendor/` file
  is read by neither. A path named on the command line is read whatever directory holds it, and a
  directory named there is walked the same way beneath it.
- **A declared kind is enumerated through git.** A kind's globs go to
  `git ls-files --cached --others --exclude-standard`, so a new file is read before it is staged and
  a file `.gitignore` covers is not; a kind may name a dot-directory (`.claude/chapters/*.md`)
  because its globs are explicit. Compare the file count `list` prints against the real one.
- Globs in `audit.localeResources` are relative to the repository root, and `*` does not cross `/`.
  To include subdirectories write `src/**/*.mjs`. A pattern matching no file at all makes `check`
  exit with an error.
- `check` prints the resource file count as
  `audit.localeResources: N resource files (M in this run's scope)`. A run naming a single file is
  normal with M at zero; a broken declaration is N at zero.

## Writing a rule pack

Every rule carries `id` · `scope` · `severity` · `reason` · `find` · `replace` · `hit` · `miss`, and
is verified with `rules --test`. Rules that judge one defect share a `family` name (`stand`: the
서다 family). A place one member reported is not reported again by another member, errors first,
so a sentence the narrow error rule caught is not printed a second time by the broad warning rule. The `universal` scope always applies; a domain scope (`saas` and
the like) applies when the project glossary names it under `audit.domains`. `ruleScopes` in
`.claude/l10n.json` opts into a scope as well and is read together with it. A rule
written for one register names it in `registers` (`screen` · `manual` · `spoken` · `plain`; a
document with no declared kind is `plain`) and is skipped elsewhere - 「~할 수 있습니다」 replacing an instruction is
a defect on a screen and the ordinary capability sentence of a reference manual, and a rule that
cannot tell the two apart by letters tells them apart by register. A rule true
beyond this repository goes into `RULES.base.json`; a rule true only in one project goes into that
project's `.claude/l10n-rules.json`.

### `\b` is not a boundary after Hangul

JavaScript's `\b` is ASCII-based, so `/전에\b/` catches nothing in a Korean sentence, and that zero
is indistinguishable from a clean repository. Match the phrase literally, or write the neighbouring
characters yourself when a boundary is needed: `(?<![가-힣])` · `[^가-힣]`. A rule with hit examples
has this failure caught by `rules --test`.

### Do not write `|$` inside a lookahead

A pattern ending in a negative lookahead, such as `자바(?!스크립트)`, is satisfied for free at the
end of a string. At an artificial end - a markdown line cut off by a code fragment - a correct word
is reported. The place to fix is not the pattern but the extractor: `segment()` carries the
following text as `after`, rules match against `text + after`, and a hit counts only when it starts
inside `text`. Writing `(?!스크립트|$)` rejects the real end too and becomes a miss. A new extractor
declares its own boundaries in `EXTRACTOR_CASES` with `want` · `wantAfter` · `wantSpoken` ·
`silent` · `loud`.

### A rule that uses a particle as a boundary meets words ending in that syllable

A rule looking for the adnominal 「의」 reads 회의 · 협의 · 임의 · 질의 as 「회 + 의」. 「가」 does the
same to 추가 · 평가 · 증가, and 「로」 to 별도로 · 주로. The fix is not more `miss` examples but a
condition excluding those words whole. Before writing the rule, count the words ending in that
syllable.

### Trust a new rule only after running it on somebody else's writing

`rules --test` proves only the range its author imagined. A legitimate use nobody imagined is in
neither `hit` nor `miss`.

- Run it on product documents written by a person or an agent who has never seen the rule. The skill
  repository puts its specimens in backticks, which makes it the safest corpus there is and
  therefore no proof at all.
- When a false positive appears, add that sentence as a `miss` example. Writing it into `reason`
  does not stop the next person from widening the pattern.
- A narrowed rule's zero is proved by sweeping the broad form of the type with `grep --regex` and
  reading what remains to confirm every sentence is correct.
- Do not narrow a rule that has no false positives because of one hypothetical.

### A type that can only be half-judged is dropped by the rule and taken by the lens

If a regex can separate only half of a type, a rule that reports on the other half is worse than no
rule. Output with correct sentences mixed in trains its reader to skim, and the real findings go
unread. A structure that letters do not separate (`다시 싣지 않는다` against `원문을 싣지 않는다`)
comes out of the rules, and its stem goes into `lens.txt`. When you narrow, write in `reason` what
you handed to the lens.

### The lens

A rule sees only the forms registered in it. It has to enumerate objects, endings change syllable
blocks, and the same metaphor appears as different verbs, so zero findings from the rules is not
「clean」. The lens is built the other way, broad, to select candidates for a person to read. When you
add one stem, add its final, adnominal, connective, and nominal forms with it. The details are in
[reading-lens.md](reading-lens.md).

```bash
T="${CLAUDE_PLUGIN_ROOT}/skills/korean-docs/scripts/l10n.mjs"
node "$T" lens                   # the document set, or the declared resources
node "$T" lens docs/manual       # one directory
node "$T" lens /tmp/draft.md     # a draft outside the project - a reply before it is sent
```

### Anchor an ending check on everything that closes a clause

Anchoring on the full stop alone lets `…합니다({{ref}}).` and `…합니다<br>` pass. Anchor on
everything that closes a clause: a full stop, an opening bracket, a tag, a quotation mark, a
backtick, the end of the line. Where there are two registers (screen copy in 합니다체, working
documents in -다체), the check runs in both directions.

```text
(?=[.。(<'`]|\s*$)
```

## Confirming a finding somebody else reported

- Word bans come from `check` and sentence patterns from `rules`. A report carries only the rule
  name, so **run `sweep`**, which runs every command. A zero from another command is not evidence.
- Sweeping the report itself does not reproduce anything: a specimen in backticks is skipped by the
  checker. The reporting side writes the raw finding line, the sentence it avoided, the file holding
  that sentence, and the command that was run. The confirming side checks that file, and when the
  file does not exist, puts the sentence into a file in the repository and runs `sweep` on it.
- When an audit returns zero, confirm the check reached the file first: insert one deliberate
  violation, see it caught, and delete it.

## SVG and locale resources

- **A catalogue no kind covers is read in the plain register, and the run says so.** A register comes
  from a declared kind. A catalogue named by its path in a project that declares none (a Fluent
  `.ftl`, a YAML, JSON or properties bundle) has no register, so the rules written for screen copy
  stay silent on a file that holds nothing else, and `audit` does not read it. `--register screen`
  beside the paths names what the files are: `rules` and `suspects` read them in that register and
  `audit` judges them as it judges a declared kind (the bans written for a screen, values with no
  Hangul, particles after a counter). `sweep` and a standalone `rules` print one line for the
  catalogues no kind covers, with the register they were read in, and one for the files of a type
  with no reader, which are read line by line with their keys and code as prose. Read those lines
  before the counts: a zero over a file read that way is the zero of a check that did not look
  ([cases.md](cases.md)). A project whose catalogues are swept often declares the kind instead;
  once any kind is declared, `rules` · `suspects` · `lens` read the declared kinds alone by default,
  so the documents need a kind of their own in the same file.
- **What the `fluent` reader returns.** The text of each message, term, attribute and variant of a
  select expression, one segment for each line of text, keyed by the message id with `.attribute`
  or `[variant]` after it. A placeable that closes on its line (`{ $count }`, `{ -brand }`) stays in
  the text; an id, a comment, a selector (`{ $count ->`), a variant key and a closing brace are not
  read. A line of a value that goes on carries the next line as its right context, so a rule that
  judges the end of a label does not fire in the middle of a value. A file under this extension that
  is not a catalogue (a FreeMarker template) is refused with the line that gave it away.
- **What the `yaml` reader returns.** The scalar values of nested mappings, keyed by the path of
  their keys joined with dots: a plain, a single-quoted or a double-quoted scalar on the line of its
  key, the lines of a block scalar, and the scalar items of a list. A quoted scalar is returned as it
  is written, escapes included. Every other form is refused with its line (a flow collection, an
  anchor, an alias, a tag, a mapping inside a list, a quoted scalar that does not close on its line):
  a reader that skipped what it does not know would report a catalogue clean over values it never
  read. A kind whose YAML holds such forms declares `format: "text"` and is read line by line, which
  the summary then says.
- The body of `<text>` · `<tspan>` in an `.svg` is checked as a document. Tags, attributes, and path
  data are ignored. After changing text, re-render with the `svg-diagrams` skill and check for
  overflow and clipping. A mermaid code block inside a document is preserved as is.
- **`audit`'s untranslated check reads catalogues only.** A file the plain-line fallback reads - a
  typesetting XML, a Python figure module, a build script - is source: every line without Hangul is
  code, so those files are never judged untranslated, the way markdown never is. Inside a catalogue a
  hex colour (`1B4A9C`) and a value made only of placeholders and separators (`%1$s ~ %2$s`, Android's
  positional `%s`) are not translations either and pass.
- A resource file listed in `audit.localeResources` is read for the values of its quoted strings
  only. Keys and comments are not checked, and `--untranslated` does not apply. The glossary is
  found by walking up from the file being checked, so the same rules apply from whatever directory
  the command runs in.

## The link to the global instructions

This skill applies to Korean documents only. Replies follow the habits card that the global
`~/.claude/CLAUDE.md` carries, and a routing line there sends document work to this skill.
Bring it up only when the user says 「스킬이 안 걸린다」 · 「전역 설정을 걸어 달라」.

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/detect-simplecore.mjs" --json   # globalKorean.present · card
```

- `card` false: replies are written without the reply standard. Paste
  [global-korean-card.md](global-korean-card.md) whole, marker comments included, without
  summarizing it.
- `present` false: nothing routes document work to the skill. Propose the "Global Korean block"
  of `${CLAUDE_PLUGIN_ROOT}/templates/claude-md-section.md`, which owns the routing sentence, as it
  is written there.
- The global instructions are the user's file: do not edit them without being asked.
