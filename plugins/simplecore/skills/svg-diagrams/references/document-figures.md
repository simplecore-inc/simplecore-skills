# Figures that live in a document

Almost every diagram this skill draws ends up inside something - a proposal, a
design document, a manual, a README. A picture that was sized for its own window
looks wrong the moment it is placed beside another one: two figures on facing
pages print their body text at different sizes, and the reader reads that as
carelessness before reading either figure.

**Assume the figure is embedded unless the request says otherwise.** A diagram
asked for on its own is the exception, not the default.

## One width for the whole set

Every figure in a document is placed at the same percentage of the same text
column. So every figure carries the same final canvas width, and only the height
varies with content.

Derive the width once and record it where the project's other figure settings
live:

```
text column = paper width − left margin − right margin
A4 with 25.4mm margins → 210 − 50.8 = 159.2mm ≈ 602px at 96 dpi
```

Then pick a drawing width that is a comfortable multiple of that - a set drawn
at `1200` units and placed at 50% prints at exactly that column. The number
itself is a project decision; **the invariant is that one number governs the
whole set.**

The rules that follow are each violated in a way that looks deliberate:

- **Do not compensate.** A figure with less to say does not get smaller type,
  thinner strokes or tighter cards so it can be drawn on a narrower canvas.
  Draw it on the shared canvas and use the extra room.
- **Padding is not the same as drawing wide.** A 900-unit picture centred in a
  1200-unit canvas has 150 units of dead margin a side; the printed result is a
  figure whose type is visibly smaller than its neighbours'. Recompute columns,
  card widths, gaps and annotation regions for the shared width.
- **Never scale the finished drawing.** A `transform="scale(…)"` or a
  non-uniform stretch to hit the width changes stroke weight and type size
  against every other figure. Re-lay out the primitives.

Meaningful ink has to reach close to both edges, and the lint puts a number on
it: a side gap over **40 units** fails as `DEAD-MARGIN`. On a 1200-unit canvas
that means an ink span of at least 1120 - about 93%. Lay content out from `x=24`
to `x=1176` and the finished figure lands inside it; drawing from `x=48` on a
1104-wide body does not, however balanced it looks in isolation.

`save()` centres what you drew, so the finished gap is
`max((width − ink span) / 2, margin)` - the `margin` argument only widens a
figure that was already narrow enough. Widening the drawing is the fix, not
raising the margin.

A genuinely symmetric concept - a Venn, a radial - may need more air. Say so in
the figure module rather than inflating the drawing to hit the number.

**A rail of right-aligned labels puts the figure's left edge at the mercy of its
longest word.** Lane names, row headers and axis labels set flush to the inner
edge of their column all start at `column_right − label_width`, so the leftmost
ink is whatever the longest label happens to be. Across a set drawn from one
generator that is invisible while the labels are long and fires the moment one
figure's labels are short - the same layout passes on four drawings and reports
`DEAD-MARGIN` on the fifth, and lengthening a label to satisfy a lint is not a
fix. Set such a rail flush to the **canvas** edge instead: every figure then
starts its ink at the same x, a long name has the whole column to run into, and
one that still does not fit is folded onto two lines rather than abbreviated.

**Width utilisation is not enlargement.** Keep the principal drawing at the
smallest size that stays legible and spend the remaining width on things that
would otherwise add height: side-by-side stages, branches, a legend, conditions,
an explanation panel.

## One type scale for the whole set

**The ladder is derived from the document's body size, not chosen.** A figure is
placed at a fraction of the page, so a label's drawn size and its printed size
are different numbers, and only the printed one matters. The floor is that
**the figure's body rung prints at the document's body size**: a reader who can
read the paragraph can read the picture's words beside it. Only a tag rung for
chips, codes and requirement ids sits below it, never the figure's running text
(see below). Work backwards from the placed width:

```
scale  = placed width in px / board width in units
units  = printed pt x 4/3 / scale          (96 dpi: 1pt = 4/3 px)
```

A 1200-unit board placed on a 642.5px column scales by 0.5354, so a 10pt body
needs 25 units and the familiar 15-unit micro-label would print at 6pt. **That
gap is invisible in the SVG and obvious on paper**, which is why the ladder is
computed once per document rather than carried between projects.

Then give each rung a role the document already has - body, a heading level, a
chip - so a label in a figure prints at the same size as the same kind of text
around it. A document that publishes its own type scale hands you the rungs; take
them rather than inventing a parallel set.

A second board for column-width figures uses **the same scale**, not the same
width: `column board = column px / scale`. Two boards at one scale means one
ladder serves both and a figure never has to be shrunk to fit a column - it is
re-laid out on the narrower board.

Stroke weights come from the same arithmetic, and there are **three of them for
the whole set**: a hairline for a rule or a faint separator, a normal weight for
a box border, a thick one for a line the reader is meant to follow. A 1-unit
hairline on a 0.5354 scale prints at 0.54px and drops out on paper, so derive
the three from printed px the way the type is derived from printed pt, declare
them once beside the type ladder (`strokes` in the project's settings file,
drawn with as `HAIRLINE`, `STROKE`, `THICK`) and draw with the names.

A fourth weight is a distinction nobody can see at print size, and the weights
below the hairline are worse than invisible: **a grid drawn from them is how a
figure turns grey.** Where a set of rows needs separating, alternate the row
grounds or space them; do not rule them. An icon's own stroke is the one
exception, because an icon is a glyph rather than a border - it keeps `ICON_SW`
and the check exempts it.

**A dashed line means one of four things, and the gap says which.** Declare the
patterns once beside the type and stroke ladders, give each one meaning, and
draw with the names: not yet decided, outside this project, the alternative
path, prohibited. A fifth gap is a meaning no reader can look up - one figure in
a set of 132 drew the only `3 7` in the document, which read as a prohibition to
its author and as nothing at all to anyone matching it against the four. The
library's `verify.py` fails the run on a pattern off the list. A figure that
draws two or more dash meanings names each one in the figure, the gloss opening
on the declared meaning (「점선: 범위 밖 · 미확정」), and the run fails when one is
missing; a figure with a single dash leaves it to the document's key, unless the
project sets `dashGloss` to `every`.

**One neutral grey, and it is the darker one.** A theme carries two - a
mid grey for secondary type and a pale one for rules and fills - and the pale
one set on type prints at a contrast ratio around 4.0 on white, under the 4.5 a
small size needs. The library's `save()` promotes any pale-grey `<text>` to the
neutral grey rather than leaving it to every call site, so a figure cannot
reintroduce it and a line may still be drawn in the pale grey, where it belongs.
The contrast check holds every label to WCAG's floor for its printed size,
against the ground painted under it: 4.5 under the large-text size, which every
label printed at the document's body size is, and 3.0 for large text (18pt, or
14pt in bold). The printed size is the label's size times its board's placement
times `placeScale`. A number in `contrastFloor` holds every label to it.

**The smallest rung is for a short marker and a value looked up, not for the
figure's own words.** A figure whose every label sits on it has no entry point:
at print size the reader meets an even field of grey and has nowhere to start.
Every figure carries at least one label at the body rung - normally the thing the
figure is about. The library's `verify.py` fails the run on both of these, so
neither is a matter of judgement at review time.

**A rung below the body size is never a helper's default for running text.** A
document may keep a tag rung under its body size for chips, codes and requirement
ids. The library's box helpers (`card`, `note`, `column.panel`) set their body
on `BODY` for that reason: a helper whose body sat on the smallest rung prints
every card and note below the paragraph beside it while every size is still on
the ladder, so the ladder check passes, and one set of 34 figures drawn that way
carried 59~93% of its characters below the body. Every rung under `BODY` counts
as one; set `subBodyShareMax`
(0.5 is the usual line) and `verify.py` fails a figure with more than that share
of its characters below the body rung.

**The tag rung prints at 6.4pt or more.** It is the smallest size a figure
label may print at, on every board: `CHIP` units × the board's placed px ÷ its
width in units × `placeScale` × 0.75, which `printed_pt(CHIP)` returns for the
default board. Derive `CHIP` from it the way `BODY` is derived from the body
size: at 0.57 px per unit, 15 units prints 6.4pt. A deck that places the
figures holds its own strings to its own type floor, and a figure's labels
answer to this one. No check computes a rung's printed size, so the ladder's
derivation is where the floor is met.

**The floor holds for a figure another tool draws.** A diagram exported from a
modelling tool, or a capture of a screen, is placed in the same column, so its
text prints at the tool's text height × the placed width ÷ the image's width.
Compute that from the rendered image before the figure is laid out, with the
page's orientation: a diagram too wide for the column is laid out again for it
or split, never shrunk to fit, since the shrink is what takes its labels under
the floor.

**The figure names the document's body typeface first.** The toolkit's stack
leads with Latin UI faces, so a document set in another face gets labels whose
digits and letters print in one typeface and whose Hangul prints in another, on
any machine that has those faces; the preview renderer, handed only the document
face, never shows it. Set `fontStack` in the settings file: `save()` writes it
in place of the toolkit's stack and `verify.py` fails a text that names another.

A workable ladder for a 1200-unit canvas, before the derivation above adjusts it:

| Size | Role |
|---|---|
| 24 | figure title, where the figure carries one |
| 21 | major emphasis |
| 20 | section or principal node |
| 18 | card or node title |
| 17 | body |
| 16 | secondary note |
| 15 | dense micro-label |

A one-off size introduced to make one label fit is the defect this prevents.
**Rewrite the label or change the layout instead of dropping below the scale.**

Snap the emitted sizes at save time rather than trusting every call site - the
library's `save()` does this, so layout code may keep its working numbers while
the artifact carries only scale values.

## Height is the scarce axis - minimise it, every figure, every time

Width is fixed, so height is the only thing that grows, and the page scales a
tall figure down: every extra unit of height shrinks the printed type of that
figure against its neighbours. **Minimising height is not a target to clear
once; it is a pass to make on every figure before saving it**, including a
figure that already fits. 720 units on a 1200-unit canvas is the number to stay
under. Past `heightReview` (840 by default) `verify.py` lists the figure for a
decision to split it or keep it tall, and fails nothing. A figure that lands at
700 and could have landed at 520 is still wrong.

Make the pass in this order, and re-measure after each:

1. **Squeeze the repeating unit first.** A row, a card, a station repeats N
   times, so 20 units off it is 20N off the figure. Cut the row height to the
   text plus even padding, close the gap between rows, and tighten line spacing
   to the type size rather than to a round number.
2. **Delete rows that only hold a label.** An axis name, a legend, a closing
   sentence - put each one on a line that already exists (the header row, the
   end of the axis, beside the first card) instead of giving it a band of its
   own. Two label rows removed is often 60 units.
3. **Turn a tall stack on its side.** Five items stacked cost five row heights;
   the same five across the width cost one. Where the labels then overflow the
   narrower columns, that is the trade to weigh - not a reason to abandon the
   move.
4. **Cut the prose inside the picture.** Any sentence that repeats the
   surrounding paragraph is height the document already spent.

**What may never be traded for height**: legibility (the type scale is fixed),
a relationship the figure exists to show, and the padding that keeps text off
its own box - the lint's TIGHT-BOTTOM and TEXT-OVERFLOW mark the floor, and a
figure that trips them was compressed past the point of being readable.

When a figure holds two independently understandable structures, split it in
two. When splitting would break an ER model, a lineage, a state machine or
another inseparable relationship, keep one figure and let it be tall -
**never drop a relationship to hit a number.**

## The caption belongs to the document

Put the figure's name and its one-line explanation in the document's caption,
not inside the SVG. A title block inside the picture duplicates the caption and
adds vertical space to every figure in the set. Suppress it centrally - the
library's `canvas()` disables `title()` so no figure module has to remember.

The prose must stand without the picture. A reader whose images failed to load
still has to follow the argument; the figure supplements it.

**And whatever the document says about a figure has to be checked by machine.**
A document that plans its figures - a caption, a list of the strings a figure
prints, a paragraph telling the reader how to read it - keeps that text in one
file and the drawing in another, and a figure is redrawn every time its chapter
changes. Nothing reports the drift: the build succeeds, the lint passes, and the
reader is told to follow a dashed line that went solid three revisions ago, or
handed a list of labels that names a symbol the figure stopped using. Every
instance of this found in one 132-figure set had survived a careful human pass
over the same pages.

Two comparisons catch nearly all of it, and the library's
`scripts/docfigures/figplans.py` makes both over the `.svg` and the source file,
reading the manuscript's conventions from the settings file's `plans`:

- **The planned strings against the printed ones, in both directions.** A string
  the figure prints that the plan does not name, and an item the plan names that
  the figure does not print. One direction alone misses half: a plan that glues
  two printed labels into one line reads as complete until something checks the
  plan's own items back against the drawing. Compare with the quotation brackets
  and the whitespace removed, and by containment rather than equality, since a
  label the figure wraps is two text elements and one planned item.
- **A line style the prose tells the reader to look for against the styles the
  drawing has.** A page that says 「점선」 with no dashed stroke in its figure is
  a stale instruction, and it lives in prose where no string comparison reaches
  it.

Scope each comparison to one figure. A page carrying two figures will otherwise
judge the second against the first one's text, and the false positive teaches
people to edit true sentences to silence the check - worse than not checking.

## The composition comes from the claim, not from the list

**Before laying anything out, write down the one sentence the surrounding prose
is making.** Not the topic - the claim. 「여섯 성과가 있다」 is a topic; 「1~4를
개발·검증해서 5·6을 남긴다」 is a claim, and only the second one can be drawn.

A figure built from the topic reproduces the list that is already on the page:
six items become six equal cards, and the reader learns nothing the paragraph
above did not already say. A figure built from the claim shows the **relation**
between the items - which ones are inputs, which are results, what has to
happen first, what converges, what is excluded - and that relation is the part
prose is worst at carrying.

Work in this order, every time:

1. **State the claim in one sentence.** If you cannot, read the section again;
   a figure drawn before the claim is known will be a row of boxes.
2. **Name what the reader must see that a list cannot say** - order, dependency,
   convergence, containment, exclusion, scale, a loop.
3. **Choose the form that carries exactly that**, then build it out of the
   primitives already here - `band` tabs, numbered badges, `group_frame`
   panels, a junction `dot`, `ortho` fan-in, a matrix, an axis. **Invent the
   composition, not the visual language**; a new kind of connector or a new
   label style makes the figure look unlike its neighbours for no gain.
4. **Tie the figure back to the prose.** If the paragraph numbers its items,
   the cards carry the same numbers; if it names the stages, the tabs use the
   same words. A reader moving between the two must never have to translate.

**Check the figure against the text before calling it done** - the caption, the
numbering and the terms in the picture all have to match the section it sits
in. A figure that was right for an earlier draft and now illustrates a claim
the text no longer makes is the most expensive defect in a document set,
because it reads as authoritative.

**The test is to cover the labels.** With every word hidden, the shape alone
should still say the claim: four things feeding one point that opens into two.
If the covered figure says nothing, the labels were doing all the work and the
composition is decoration.

## Make the decision boundary explicit

A figure can have the right geometry and still make the reader reconstruct its
meaning. This happens most often when one board mixes a default, an optional
choice, a condition and an exception, but labels all of them with broad nouns
such as `제공 범위`, `대상`, `방식`, `해당`, `선택` or `결과`. The author knows
which item is always applied and which one the client decides later; the first-
time reader does not.

Audit every figure as a four-part copy unit: the surrounding claim, caption,
internal labels and closing verdict. They must answer the same questions with
the same terms:

1. **What is the figure about?** The caption names the relationship or decision,
   not two adjacent topics joined with `·` or `와`.
2. **Who acts or decides?** Name the proposer, client, operator, system or role
   whenever more than one actor is possible.
3. **What is always true, and what changes?** Separate the default state,
   optional application, trigger or condition, result and exception. Do not put
   an always-applied item under a heading that says everything in the row is a
   choice.
4. **What remains when an option is not used?** State the retained artifact,
   function or fallback directly; `미선택 범위`, `남는 것` and `고르지 않아도`
   are prompts for an explanation, not finished labels.

For a matrix, timeline, lane or layered figure, write row and column headers as
the questions the cells answer. Prefer `계약 범위로 제공하는 것`, `기본 운영 시
제공 상태`, `운영환경 적용 결과` over `제공`, `미선택`, `선택`. A cell then
states the concrete answer (`단일 노드로 운영해도 응용 코드는 동일`) rather than
an author-side comment (`고르고 말고가 없다`).

Keep mutually exclusive categories truly parallel. If three columns are choices
and one is mandatory, either split the mandatory item into a labelled default
band or state `항상 적용 · 별도 선택 없음` in the same decision row. A visual
group must not imply a shared decision rule that its members do not share.

Examples:

| Avoid | Write |
| --- | --- |
| `운영 방식별 제공 범위와 발주처가 고르는 대상` | `운영 기술 4종의 제공 범위와 착수 후 적용 결정` |
| `고르지 않아도 남는 범위` | `기본 운영 시 제공 상태` |
| `고르면 달라지는 운영 방식` | `운영환경 적용 결과` |
| `사업분야와 겹치는 본 사업 부분` | `신고 사업분야가 포괄하는 본 사업 범위` |
| `상태 구성` | `상태별 열과 기한 경과 표시` |

The final semantic pass is not a search for awkward words. Read the rendered
figure from its caption through its axes or lanes to its verdict and explain it
back in one sentence. If that sentence needs information known only from the
source code or surrounding prose, put the missing actor, condition, retained
state or result into the figure and render it again.

## Decode domain terms inside the figure

A figure must not require the reader to know the field's shorthand before the
figure can be read. A term may be exact and still fail as copy when only a
practitioner knows what it measures, identifies or decides. Audit every noun in
the rendered labels from the viewpoint of a first-time evaluator, especially
units, asset names, status words and screen-field names.

- On first use in a figure, write the plain meaning before a field term only
  when it is not issued copy: `교체 전선 길이(긍장, C-km)`.
- When a terminology guide replaces an English word or abbreviation with a
  plain-language term, print the preferred term as
  `plain-language term(English source)`, even when the guide's preferred-term
  cell omits the parenthetical: `에너지 저장장치(ESS)`, `대정전(Blackout)`. Copy
  the English word or abbreviation from the guide's current-term cell; do not
  reconstruct or translate it from memory.
- When two field terms form a calculation, state what each counts instead of
  joining the unexplained names: `교체 구간 수(경간)` rather than `경간`, and
  name the numerator and denominator in the verdict.
- Decode abbreviations in Korean, not only in English. `Health Index` beside a
  number still asks the reader to translate it; `설비 건전도 지수(H.I)` says
  what the value means.
- A field name, screen label, requirement name or other term printed by the
  tender remains character for character, and neither form above overrides it.
  Put its gloss beside the label it explains, in a subtitle line under it or a
  note next to it (`전산화번호: 배전설비 한 기를 구분하는 식별번호`); never
  rewrite the quoted name, insert a synonym into the field slot or replace the
  label with the gloss. A row of term-and-gloss pairs set apart under the
  drawing is a key the reader has to carry back up, the defect the section "No
  key line under the drawing" names.
- Repeat the gloss when a figure must stand alone. A definition in an earlier
  figure or in body copy is not visible to a panel reading this figure first.

The check is simple: point to every specialised label and ask what physical
thing, count, identifier, state or decision it denotes. If the answer is not in
the same figure, the label is unfinished.

## Vary the composition across a set

Preserve each figure's semantic grammar. Use boundaries or strata for zones, a
branching tree for taxonomies, fan-in/fan-out for lineage, an ER-style graph for
object relations, a state machine for guarded transitions, a matrix for
crossings, an axis for relative position, a closed path for a feedback loop.
Supporting notes may share a card style, but the principal form has to make the
concept recognisable before its labels are read.

**Reject a sequence in which most figures could be mistaken for the same
box-and-arrow template.** That is the failure mode of a large set: every
structure gets flattened into a row of rounded cards because that never looks
wrong.

**Orientation is part of the composition, and a portrait document has room for
vertical figures.** A set planned as horizontal rows by default reads as one
figure repeated even when the types differ. Decide the orientation per figure
from the claim: descent, a sequence of gates, a lifecycle read top to bottom, a
funnel that narrows, a hierarchy or a lane column of one actor's steps run
vertically; a comparison of peers, a timeline across months or a crossing of two
attributes run horizontally. A vertical figure is placed in a column beside the
prose it proves and drawn on the column board the layout defines, so its type
stays on the ladder instead of being placed at full width and shrunk. Within a
chapter, no three consecutive figures share both type and orientation.

**The pull toward horizontal is height.** A sequence laid on its side as a strip is shorter, so
「to reduce height」 is the reason written down when a top-to-bottom claim is drawn as a row of boxes
across the page - and it trades the claim's reading direction for a few lines. Draw it on the column
board. The exception is a page with nothing to set beside a column figure: one that holds only wide
tables (five columns and more, which cannot narrow to the text column) or already carries a
full-width figure keeps the horizontal strip, because there the column figure stacks and the page
overflows. A full-width figure less than about 0.3 as tall as it is wide is such a strip; check each one
against its claim and its page.

## Redrawing an existing figure

When a set is redrawn, keep only the information, the relationships and the
claims. Every previous coordinate, card size, grouping, orientation and
connector route is reference material, not a constraint. Reconstruct from a
blank canvas of the shared width; do not patch the legacy layout - a locally
repaired figure does not count as redrawn, and it is the one that still looks
different from its neighbours.

A figure is finished only when it independently passes width, height,
typography, overflow, connector and balance review.

## Size every box from its content

A box is as tall as the text inside it plus even padding, and a row is as tall
as its tallest box. Nothing else decides a height. A fixed height is how a row
of cards ends with a band of paper under every label, how the one card with
three lines spills past its edge, how a note sits high in its band - and each
of those the lint reports (`ROW-PADDING-UNEVEN`,
`BOX-PADDING-UNEVEN`, `WRAP-SLACK`, `TIGHT-BOTTOM`).

The library (`from common import ...`) carries the layer that makes the rule
automatic:

| Helper | What it sizes |
|---|---|
| `card(c, x, y, w, accent, title, lines, …)` | a titled card from its wrapped lines, set on `BODY`; a line is a string, `(text, colour)` or `(text, colour, weight)`, and svgkit's `(colour, text)` order reads the same; `h=` forces a taller box and `valign="middle"` keeps the padding even; `band=True` for a header band, `icon=` / `tag=` for the title line, `wash=` for a tint under the outline; `num=` puts the card's step number in a disc inside the card on the title line, the title after it (or before the one centred line of an untitled card), and refuses a title that no longer fits: a number outside the box reads as belonging to neither box |
| `cards_row(c, xs, y, w, items, accents)` | a row of cards at one height, the tallest content's |
| `pill(…)` / `pill_h(size, pad_y)` | a one-line box and the height it needs |
| `note(c, x, y, w, text, accent)` | a tinted band sized to its one or two lines, set on `BODY` |
| `zone(c, x, y, w, h, accent, label, tag)` | a boundary panel with its name in a chip on the top border; returns where content starts so the inset under the chip equals the sides |
| `step_row(c, xs, cw, y, items, accent, sep=)` | numbered step cards at one height joined by arrows or chevrons |
| `segment_bar(…)` | a proportional strip whose narrow segments are named together under one bracket |
| `heading(c, x, y, text)` → first box top | a section heading that keeps `HEAD_GAP` to its section and `SECTION_GAP` (`next_section`) from the block above |

The glyph model behind them matches the lint's: a line of text at `size`
occupies `0.78·size` above its baseline and `0.24·size` below;
`baseline_for_top`, `centered_baseline`, `glyph_bottom` and `lines_h` do the
arithmetic. `tw()` measures a run with a calibrated per-class table - Hangul
0.92 em, lowercase 0.52, capitals 0.66, digits 0.58 - so a wrap computed with
it lands where the browser breaks the line.

**Size a box by `wrap()`, never by `tw()` alone, and measure the result.**
`wrap()` breaks at `WRAP_SAFETY` (0.93) of the width it is given, so a string
`tw()` says fits can still wrap (a 313-unit line in 326 units of room takes two
lines), and a box sized from `tw()` then grows a line the layout did not
budget for. The lint's `TEXT-OVERFLOW` estimates widths, ignores the weight and
allows a 4-unit pad, so a bold title sitting on its border passes it.
`scripts/docfigures/insets.py <svg>...` reads what the browser draws: it
reports every label whose left or right inset inside its box is under 8 units
(`TOUCH`) or negative (`OVER`). Run it on the saved set before placing it.

`wrap()` breaks by word and fills each line to 93% of the width, the margin
that absorbs `tw()` running a few percent short on mixed Hangul and Latin. An
authored newline is a line boundary, and a joining mark (「·」 「→」 「~」 「/」)
that would open a line moves up to the end of the line before when it fits the
full width. A box's items are glued before they wrap: every `noBreak` pattern
binds its two groups (a page id and its number, a number and its unit, a
product and its release number); the drawn line carries plain spaces. A
release number wrapped away from its product opens a line with a bare
「2.31.0」, which the reader takes for a section number and `verify.py` reports
as one, so the sample settings bind the pair from the start.

**A label breaks only where its 「·」 list and its parentheses allow (R1-R4).**
The rule holds for any label with middle-dot lists and parentheses, in Korean
or another CJK script. It is defined here; another tool that sets such labels
implements the same rule from this text. Every label goes through it, in
`figlib/linebreak.py`, and `figlib/linebreak_cases.json` states its cases
without a font (a per-character width rule), so an implementation elsewhere can
be held to the same expectations:

- **R1.** A line breaks only at a middle-dot separator, never inside an item.
  The separator stays at the end of its line: 「결함 수정 ·」 / 「강의」, never
  「결함 수정」 / 「· 강의」 (PowerPoint, measured, ends Korean lines on the dot
  too). A spaced separator (「a · b」) separates phrases, and an item runs to
  the run's edge: a comma, a colon, a semicolon, a full stop before a space, a
  parenthesis or the text's edge, so 「결함 수정」 is one item. A first or last
  item that would run more than three words to its edge is the prose the list
  sits in, not an item: only the word touching the dot is bound, so in
  「…측정하고, 4 · 9개월 차 시연으로 진척을 확인하고 인도한다.」 the words after
  「9개월」 break freely, while an edge item of up to three words
  (「분석 · 설계 산출물 확정」) and any middle item stay bound. A tight dot
  (「하드웨어·소프트웨어」) binds only the words touching it: its items stop at
  the nearest space, so 「운영 체계」 / 「하드웨어·소프트웨어」 is a word break,
  while 「하드웨어 · 소프트웨어」 / 「구성」 splits the spaced item 「소프트웨어
  구성」. A break right after either kind of dot is a separator break; after a
  tight dot (no space) it is taken only when no space breaks the line.
- **R2.** A parenthesised group that would break inside moves whole to the
  next line, the break going right before its opening parenthesis even where it
  touches the word before it: 「개발 파트」 / 「(구현 · 결함 수정 · 강의)」.
- **R3.** Only when R2 adds a line does the break go inside the group, and then
  only at a separator (R1 holds inside): 「개발 파트 (구현 ·」 / 「결함 수정 · 강의)」.
- **R4.** An item wider than its line on its own starts a line of its own,
  after the separator before it, and breaks inside, but only at a word space
  within it: never inside a word, and inside parentheses only where the
  spaces outside them cannot hold it. Of the cuts that give the fewest lines,
  the one whose widest line is narrowest is taken: 「점검 ·」 / 「분기별 정기」 /
  「보안 취약점 진단」. The build and `verify.py` list such an item as
  information (`[over-wide item]`), not as a failure; shortening it keeps it
  whole.

Outside lists and groups a phrase breaks by word, and Korean breaks between
words, never between syllables. A separator closing a line is held to the full
width, the 93% limit applying to the line without it. A word or a tight
compound wider than the limit and within the full width keeps its line rather
than splitting. A hand-placed newline inside an item is never the cure for an
over-wide one: R4 places the break, and a shorter item or a wider box removes
it.

**The build fails on a label that breaks against R1-R3**, naming the string:
a word wider than its line, and an authored newline inside an item or a group
that is not an R4 break (「결함 수정 · 회귀\n시험」, written 「결함 수정 ·\n회귀
시험」). The build sees an authored newline only in a string that
reaches `wrap()` whole: a module helper that splits on the newline itself and
wraps each part (a `*_lines(text, width, size)` wrapper) passes the build
nothing to judge, so such a helper hands the whole string to `wrap()`, and
a newline that separates two bulleted fields rather than wrapping one label is
not a line break at all. `verify.py` checks the saved figures as `[line break]`, and
`python3 <skill>/scripts/docfigures/linebreaks.py [svg ...]` runs the same
check over any SVG, copies placed elsewhere included, with a count per file. The check
reads each wrapped run (as `[stub-line]` does) and judges every break between
its lines at the box drawn round the run, the smallest rect holding it less
the padding at the 93% fill, or at the run's widest line where no box holds
it. Two labels stacked one step apart read as one run, so an R1 break is
reported only where the box forced the wrap; an authored newline is left to
the build, which reads the source string. A run that is two labels by design
goes in `lineBreaks.allow`, written as its lines joined by 「 / 」; a list set
without bullets whose second item could be read as the first item's tail is
better given bullets or reworded than allowed.

**A wrapped run never ends on a stub.** The column decides where a sentence
breaks, so a word can end up alone on the last line, and a reader looking at
the card never sees its ragged edge. `verify.py` groups each figure's text into
wrapped runs (the same x, anchor, size, weight and fill, one line step apart,
the step the same down the run) and fails, as `[stub-line]`, a run whose last
line is under `stubLine` (0.42) of its longest. A bullet opens a new item, and
a break where the next word would have fitted (an authored newline, the next
item of a list) ends the run, so neither is read as one string's lines. The fix
is a shorter string or a wider column; an explicit line break belongs only
where the wording cannot move, as in a formula. A list set without bullets
whose short last item follows a long one reads as such a run, which is one more
reason a box bullets its items.

## Rows and stacks are uniform

One gap per row and per stack, one width per row, one height per row.
`row_positions()` gives the columns; the lint (`ROW-WIDTH-MISMATCH`,
`ROW-GAP-UNEVEN`, `STACK-GAP-UNEVEN`, `ROW-HEIGHT-MISMATCH`) reads any box at the
same y with the same fill and container as a peer. A box of another kind that
legitimately differs - a lead label beside a ladder of steps, a summary card
beside a row of terms - takes another fill (a tint), or a gap of 60px or more,
so it is read as its own group. A rect whose width or height *is* a quantity -
a bar, a strip segment - declares it with `measure=` and is never a peer.

A vertical figure in a column obeys the same rule the other way: its panels
are as tall as their lines and the gaps between them are one number. Height
there is what the column trades width for, never a page-fill target.

## Every arrow arrives somewhere

An arrowhead says a route arrives here, so it ends on the edge of the thing it
arrives at. An arrow that stops in open canvas - an exit drawn off the side of a
box, a descent drawn beside a stack and ending beside it, a sample arrow in a
legend - has no destination, and the reader looks for one that is not there.
Draw the destination (an outside system as a dashed box, the bottom layer the
descent reaches) and land the arrow on it; route a descent with `ortho()` from
the first box's edge to the last box's edge rather than as a free line beside
them. `FLOATING-ENDPOINT` reports the miss.

`Canvas.line()` and `Canvas.path()` draw a head by default. A rail, a bracket or
a containment line is not a route: pass `marker=None`, or the rail reads as a
flow that arrives at nothing.

## A label belongs to one thing

A reader cannot tell which box a label names when it sits nearly as close to
another. Put the label inside the box, or keep it twice as far from everything
else as from its owner (`LABEL-GROUPING`). A zone whose chip straddles its top
border rises `CHIP_RISE` above the border, so a zone under a heading starts
`heading() + CHIP_RISE`: the chip, not the border, keeps the heading gap.

## A connector label sits on a tight plate

A connector label is small type in the gap an arrow runs in, and the plate
under it must not reach the boxes either side. The toolkit's
`Canvas.edge_label` spreads its pill 8 units a side and a third of an em above
and below the letters, which is taller than that gap at a document's type
size. A figure module calls the library's `edge_label(c, x, y, text, accent)`,
which fits the plate to the glyph box (6 a side, 3 above and below), or passes
`pill=False` for a bare label in open paper beside its line. `verify.py` fails a
module that calls the toolkit's pill as `[edge-pill]` (`EDGE-PILL`). The type
size does not move to make a label fit: shorten the label or open the gap.

The same plate holds a value read off a plot. A label that has to sit among
curves, on an axis or on a projection line is drawn with `edge_label` (paper
fill, a hairline border), never bare with a halo or a borderless mask: a halo
leaves the curves running up to the letters, and a user sent such a label back
asking for a border. Bare text is for a label in open paper.

## Text never crosses a line unmasked

A label a line runs through is unreadable at print size. Either move the label
into open space or draw it last on a paper plate - `text(..., mask=True)` -
after the line it has to pass behind (`TEXT-ON-LINE`). Document order is paint
order: a plate drawn before the line hides nothing. `heading(..., mask=True)`
does the same for a section heading that a leader drops past; compute the
section's top with `section_top()` first, draw the leaders, then the heading.

**A disc that cannot avoid overlapping a box or a line is cut out of it.** A
numbered disc on a cluster's edge, or a gate mark between two stacked stages,
touches the shape under it and reads as a blot stuck to that edge. Move it into
open paper first; where it has to overlap, draw it with a paper ring -
`disc(..., halo=3)` or `num_disc(..., halo=3)` - so a thin white gap separates
the disc from the outline it crosses. On open paper the ring is invisible, so a
figure whose discs sit on shapes may pass it to every disc.

## Two halves of one cell are joined, not set near each other

**The commonest two-part shape in a document set is a label joined to its
content**: an icon tile and the sentence it marks, a row's name and the row, a
header and the card body, a 「추가 전」 badge and the chips it labels, a lane's
title and its lane. It is one cell that happens to have two fills, and the
reader has to see one cell.

Drawn as two rounded boxes side by side it is not one cell. The two outlines
meet at four arcs with a sliver of paper between them, and at print size the
pair reads as two things touching - which is the wrong claim, because the label
means nothing without the content beside it. One set of 132 figures carried 45
such pairs.

**Draw it as two halves whose facing corners are square.** `Canvas.band(x, y,
w, h, rx, color, side=)` rounds only the corners that follow the cell's own
outline: `side="left"` for the label at the start of a row, `"right"` for the
content after it, `"top"` for a header above a body, `"bottom"` for its mirror.
Pass the cell's own `rx` so the two outlines meet without a step. The lint
reports a rounded rect on a box edge as `BAND-CORNERS`.

**They butt at exactly one x, and never overlap.** Running one half under the
other fills the corners and looks right for a moment, but two translucent fills
stack where they cross and the overlap prints darker than the rest - a band
down the content's leading edge, which is a second artefact in place of the
first. Squaring both facing corners gets the join with nothing stacked.

**A cell joined on two sides has one corner left to round**, which `side`
cannot say: a band under a card and against a rail is square along the top and
down its leading edge. `corners=` names the corners that round - any of `tl`
`tr` `br` `bl` - and `side` is ignored when it is given. A rail that runs the
full leading edge against a corner that curves away from it is the shape this
is for.

**Give the halves separate fill and outline paths when either is tinted.**
`band` applies its opacity to the whole element, so a translucent fill takes
the outline with it and the cell loses its border. Draw the tint as one path
and the border as another.

**What reports a cell that was approached rather than joined**: `HAIRLINE-GAP`
for halves left 0 to 3 units apart - a gap narrower than the stroke on either
side of it prints as one heavy line with a sliver in it - and `NEAR-OVERLAP`
for halves that cross by less than `OVERLAP`'s gate. A join made with `band`
trips neither, because both read rects and a band is a path: the drawing
itself is what says the overlap was meant.

**A mask plate is not a half to join.** `text(mask=True)` paints a paper plate
the size of its own line so a label can sit on a line that passes behind it,
and stacked labels get one plate each. Joining them into a single plate behind
all the lines looks like the same move and is not: a paper rect taller than its
own line is a box to the lint, and the line it was protecting now strikes
through that box. Where stacked masked labels sit too close, open the step.

The same rule holds for the end segments of a proportional strip inside a
rounded outline.

## A stack behind a box is drawn as the sliver that shows

**One of a thing standing for many is drawn as sheets lying behind it** - one
order line and its many items, one request and its many measurements, one
template and its many issued copies. `stack_behind(c, x, y, w, h, color,
side=…)` draws the sheets and returns the rectangle the whole stack occupies.
It is called **before** the front box, because the box is what covers the rest
of each sheet; called after, the sheets paint over the box and the drawing
shows a line running across the box's top.

**The sheet is the visible sliver, not a rectangle.** Two wrong forms both look
plausible in the source. A closed rectangle of the sheet's full size lays a
bottom edge across the front box's top. And a rectangle flattened to the depth
of the offset - a box eight units tall - reads as a stray hairline rather than
as a sheet, and its side edges stick out past the front box because the width
did not change with the offset. Drawing only the edges that would show, as one
open path per sheet, produces neither.

**Which way the stack offsets is decided by the room the box has.** Up and to
the right is the default and wants clear space beside the box. A box already
flush with the content margin takes `side="up"`, which insets each sheet on
both flanks so nothing reaches past either edge and the shoulders above the box
are what the reader sees. A stack offset into a margin is what the content-edge
pass reports as a box past the line the rest line up on.

**A connector arriving from outside lands on the topmost sheet**, not on the
front box, and that is the truer target: the many is what the connector counts.
Pass the returned rectangle's top to the arrow.

## No key line under the drawing

A line set under the whole picture that glosses a mark (`dashed: out of scope`,
`blue: permanent staff`, `① data path: …`) is a key the reader has to carry
back up into the figure. Name the thing where it is: put the word on the line
(a connector label beside the path instead of a numbered disc), in the box
title, or as a group head over the rows it covers. Where the page prose already
states the distinction, the mark needs no words at all. A finding stated as
`subject: result` is not a key; a chart's axis note set at its head is not a
key either.

## Lists inside a box are bullets, and one figure uses one form

Items listed under a box title are drawn as a bulleted list, each wrapped line
hanging under the text rather than the bullet; a run of short peer names inside
a bar may be badges instead. Never join items with middle dots on wrapped
lines. The form is decided per figure, not per box: once any box in a figure
lists items, every titled box in it bullets its items, a single item included,
so a one-item box does not read as a different kind. A figure whose boxes each
hold at most one subtitle line stays plain throughout. Declare a plain figure
on its function with `@figure(plain=True)`: the declaration holds from the
function's first line, so a box measured before the canvas exists is measured
plain too, and `save()` records it on the root element, where `verify.py`
compares it with the drawn bullets. A list of plain figure names kept apart from
the drawing code is the form that drifts.

## Icons carry meaning or they are noise

`Canvas.icon(name, x, y, size, color, sw)` draws one Lucide glyph, and every
Lucide icon is bundled - `Canvas.icons("shield")` searches the names without a
network. Icons repay themselves when they let a label go away or let a reader
sort card kinds without reading; they cost when every card gets one and the row
turns into decoration.

- **One icon per card at most**, and only where the card's kind is worth marking.
  A set where every card carries an icon says nothing, because nothing stands out.
- **One size and one stroke across the set.** `size=20, sw=1.6` sits with 17-unit
  body text on a 1200-unit canvas; a header icon beside 18-unit type takes
  `size=22`. Changing either per figure reproduces the mismatch that the shared
  width and type ladder exist to prevent.
- **Take the icon's colour from what it marks** - the card's accent, or
  `t["fg_dim"]` for a neutral mark. An icon in its own colour reads as a third
  signal the figure never defined.
- **An icon is ink.** It is emitted as plain shapes rather than a `<g transform>`
  so `trim` and `ink_box` see it, which means an icon placed outside its card
  widens the figure and an icon crowding a label fails the overflow lint. Leave
  the icon's half-size plus 8 units between it and the text it precedes.

Icon names change between Lucide releases. `scripts/fetch_icons.py` regenerates
`scripts/lucide.py` from `lucide-static`; a name that disappears upstream raises
at draw time with the near-matches listed, so a stale name never renders blank.

### The AI pass - run it on every figure

**Before saving any figure, go through its elements and ask which of them a
model does.** This is a pass, like the height pass: it runs on every figure,
not only on the ones whose subject is obviously AI. A figure about data zones, a
figure about a roadmap, a figure about who decides what - each of them usually
contains model work somewhere, and a reader cannot tell which part unless the
figure says so.

**Then make that part prominent and mark it with an icon** - `brain-circuit`,
`cpu`, `sparkles`, `bot`. Which part of a picture a model drives is the first
thing a reader wants to know and the hardest thing to read out of a box label,
so the mark carries an accent with it: an icon beside the label for a card, a
tinted pill behind the label for a step. An icon alone in the body colour is
easy to miss; the point is that the reader sees it before reading.

**The AI is sometimes the transition, not the box.** In a lineage figure the
boxes are the data - original text, extracted statements, a candidate agenda -
and what the model does is the arrow between them: the decomposition, the
clustering. Marking the boxes there says the *data* is AI, which is wrong and
reads as careless. Ask what the element **is** before marking it: a thing a
model produced, or the act of producing it. Mark the act.

- **Decide it by what the component does, never by whether its label says "AI".**
  Go through the figure's items one at a time and ask *does a model do this work*.
  Classification, ranking, retrieval and re-ranking, extraction, clustering,
  generation, evaluation of any of those, and the registry and deployment of the
  models themselves are all yes - whatever the box is called. Storage, access
  control, forms, routing, scheduling and human decisions are no.
- **`if "AI" in label` is the trap, and it fails silently.** It marks only the
  boxes that happened to be named after the technology and leaves every other
  model-driven box unmarked, and the figure then looks finished: nothing
  overflows, nothing overlaps, the lint passes, and the reader is told that three
  of the six areas are not AI when four of them are. It fails in the safe-looking
  direction, so nobody catches it but the person who knows the content. Put the
  decision in the data - an explicit flag beside each item - so it is made once,
  by hand, and can be read back.
- **When every item is model work, or none is, the mark distinguishes nothing.**
  Mark the one element that names the AI subject so the reader still sees what
  the figure is about, or leave the figure unmarked and say why in the module.
  A set where the mark is on most items has stopped carrying information.

## Product logos

A logo names one product the document uses; a line icon marks a kind of
thing. Place a logo where the product is the point (a technology-stack
figure, a deployment, the tool behind each lifecycle stage, the cards of a flat
storey under a scene), never as ornament on a generic box, and keep the
project's trademark and source notes beside the files in the logo directory.

The settings name the directory: `"logos": {"dir": "docs/assets/logos",
"height": 28, "minHeightPx": 12, "gap": 16}`. A logo is called by its file
stem, so `"postgresql"` reads `<dir>/postgresql.svg`; a stem with no file
stops the build with the path it looked for, never a gap or a placeholder.

| Function | Returns |
|---|---|
| `logo(c, x, y, name, h=None)` | the box `(x, y, w, h)`; width from the logo's `viewBox` |
| `logo_size(name, h=None)` | `(w, h)` before drawing |
| `logo_title(c, x, y, name, text, *, h, size=CARD, gap=10, weight=700, color)` | box of the run; `y` is the name's baseline, the logo centred where `icon_title` puts an icon |
| `logo_title_w(name, text, ...)` | width of that run |
| `logo_row(c, x, y, names, width, *, h, gap, row_gap, align)` | height used; one height, even gaps, wrapping within `width` |
| `logo_row_w(names, *, h, gap)` · `logo_row_h(names, width, ...)` | one line's width · the wrapped height |
| `logo_card(c, x, y, w, accent, title, names, *, h, logo_h, gap, align, **card)` | `(x, y, w, h)`; a `card()` holding a title and a logo row |
| `logo_card_h(w, title, names, ...)` | its height, for a row of equal cards |

`LOGO_H`, `LOGO_GAP` and `LOGO_FLOOR_PX` export the defaults. Size a logo card
from `logo_row_w(names) + 2 * PAD` or centre its row (`align="middle"`): a row
that stops short of the card's right side is read by the lint as uneven inset
(`FRAME-PADDING-UNEVEN`).

**What is inlined.** While a figure is drawn a logo is an unfilled placeholder
rect, so the board fit, the ink box and the type snapping treat it as one box.
`save()` swaps it for a nested `<svg data-logo="<stem>" id="lg-<figure>-<n>"
viewBox="...">`, every id and every `url(#…)` and `href="#…"` inside it
rewritten under that id, so two logos that name a gradient alike, one logo
placed twice, and figures from one set inlined into one HTML page never
collide. The logo's `<style>` rules (tag, `#id` and `.class` selectors) are
resolved into each element's own `style` and the block and the classes are
dropped, so a page stylesheet and a second logo with the same class names
reach nothing; its colours are kept as drawn. Scripts, event handlers,
animation, editor elements and metadata are stripped. The build refuses a logo
that carries a raster `<image>`, foreign content, a reference outside itself,
a filter (PowerPoint drops the element), or a selector or `@` rule it cannot
resolve. Live `<text>` in a logo is kept with its face pinned by an inline
`!important`, so a page that forces one face does not re-face it, and the build
prints a notice: an outlined logo prints the same on every machine.

**What the checks see.** Every reader of a saved figure (`verify.py`'s checks,
`audit.py lint`, `contrast`, `hotspots`, `insets.py`, `figplans.py`) reads it
with each logo replaced by one rect named by `data-logo`, so a logo's shapes,
strokes and words are never judged as the figure's while its box still counts
for overlap and for the board edge. `verify.py` adds `[logo]`: a logo printed
under `logos.minHeightPx` (default 12px, 9pt, the line height of small print;
on a board placed at 0.526 px per unit that is 22.8 units), a label set over a
logo, two logos overlapping, and a placeholder left by a figure saved without
the library's `save()`. No check sees a logo drawn over a scene's shapes; look
at the render.

**On an isometric scene.** The scene draws on the same canvas, so the logo
functions are called after `sc.paint()`: a logo plate beside a device at a page
point from `sc.at(x, y, z)` (or `sc.top(solid)`), and the flat storey under the
scene with `logo_card` like any card.

## The library and the project's settings file

A project draws with this skill's `scripts/docfigures/` and never copies it.
The project keeps its figure modules and `.claude/document-figures.json`; the
library reads every value that differs between documents from that file, and
holds none of its own. Run from the project:

```bash
python3 <skill>/scripts/docfigures/build.py [module ...]     # regenerate
python3 <skill>/scripts/docfigures/verify.py [name-prefix ...]   # check
python3 <skill>/scripts/docfigures/figplans.py               # plans against figures
```

The settings file is found through `DOCUMENT_FIGURES_CONFIG`, then in the
working directory or its nearest parent holding `.claude/document-figures.json`;
`--config` names one directly. Every relative path in it is resolved against the
directory holding `.claude/`. It may carry `//` and `/* */` comments and
trailing commas. The svg-diagrams scripts are found through
`SVG_DIAGRAMS_SCRIPTS`, then the `toolkit` key, then the library's own parent
directory, never through an assumed home-directory path.

**Where a deck places the figures, the deck config owns the boards and the
print factor.** `.claude/slide-decks.json` declares `figures.boards` and
`figures.placeScale` per deck, and the deck's figure checks place and measure
every figure with them. The settings file names them there instead of copying
them: `"boards": {"from": ".claude/slide-decks.json", "key":
"decks.<deck>.figures.boards"}`, and the same form ending
`figures.placeScale` for `placeScale`. The library skips a deck's
`<width>-<variant>` entry, which is a second placement of a board it already
reads. A key the deck does not declare is refused, not defaulted: a deck that
leaves `placeScale` to its kind's default declares it to be read here. A
project with no deck config declares both values inline.

A figure module imports by name: `from common import card, save, BODY`.
`save(c, name, board=...)` writes one figure; `width=` is a deprecated alias
for `board=` and warns. `@figure(plain=True)` on a
figure function declares a figure with no list. Any name the settings file
declares (a board name, a rung name, a dash name, a content-width name) is
importable as a module constant.

| Key | Required | Value | Default |
|---|---|---|---|
| `out` | yes | folder the SVGs are written to | |
| `modules` | yes | globs of figure modules the build runs; a test file, a helper and a file named after a library module never run | |
| `helpers` | | globs of project modules that figure modules import and the build never runs; the source checks read them | `[]` |
| `toolkit` | | path to the svg-diagrams `scripts/` folder | the library's parent |
| `boards` | yes | board width in units → placed width in px, the first the default board; or `{from, key}` naming the deck config's `figures.boards` | |
| `defaultBoard` | | the board `save()` uses when none is named | first of `boards` |
| `boardNames` | | name → board width, exported as constants (`FULL`, `COLUMN`) | `{}` |
| `columnBoard` | | the board `column.py` draws on | none |
| `contentNames` | | name → board width, exported as that board's content width | `{}` |
| `placeScale` | | the factor the document prints every figure at, for `SCALE` and `printed_pt()`; or `{from, key}` naming the deck config's `figures.placeScale` | `1.0` |
| `margin` | | air `save()` leaves above and below the ink; a number or `{width: n}` | `28` |
| `sideMargin` | | side margin the content width is computed from (`board - 2 * (sideMargin + 10)`); a number or `{width: n}` | `28` |
| `ladder` | yes | the only type sizes a figure may print | |
| `names` | yes | rung name → size, each on the ladder; must define `MICRO` `BODY` `LEAD` `CARD` `SECTION` `EMPH` `DISPLAY`; `CHIP`, the tag rung, defaults to the smallest | |
| `steps` | | `STEP` (baseline step for body text) and `CHIP_STEP` (for lines on the tag rung) | `18`, `STEP` |
| `subBodyShareMax` | | largest share of a figure's characters below `BODY`, one share or a `{board: share}` map (a slide board whose smallest rung prints at the slide's body size may allow more); a figure with every character there always fails | none |
| `maxRung` | | name of the largest rung a figure may print | none |
| `strokes` | | `HAIRLINE` `STROKE` `THICK`; with none declared the stroke check does not run | none |
| `dashes` | | dash name → `{pattern, words}`; the pattern is the only gap for that meaning, the words its gloss | none |
| `dashWord` | | the word a figure uses for a dash (「점선」); turns on the dash-gloss check and the figure-plan dash check | none |
| `dashGloss` | | `several`: a figure drawing two or more dash meanings glosses each; `every`: every dashed figure glosses its dash | `several` |
| `theme` | | svgkit theme | `paper` |
| `themeColors` | | colours that replace roles of `theme` (`blue`, `fg`, `line` …) so figures match the document's palette; an unknown role stops the build | none |
| `fontStack` | | the document's typeface stack, written in place of the toolkit's | none |
| `icon` | | `{size, sw}` for every icon in the set | from `BODY` |
| `icons` | | meaning → Lucide name, exported as `ICON_OF`; turns on the icon-literal check | none |
| `accents` | | printed label → theme accent it owns in every figure, exported as `ROLE_ACCENT` | `{}` |
| `badges` | | kind → `{icon, text, accent}` for `badge()` and its family | `{}` |
| `verdict` | | `{pass, block}` hues, or `{from, key}` naming the file and dotted key that hold them (a deck's `checks.verdict`) | theme's own |
| `bullets` | | whether titled boxes bullet their items | `true` |
| `bulletSingle` | | a box holding one item bullets it too, so the `[bullets]` check stops asking for `plain=True` there | `false` |
| `bulletGapEm` | | positive, finite gap in em between a right-aligned bullet advance box and its body; wrapping and hanging indents stay fixed | unset: legacy start-aligned bullet |
| `noBreak` | | patterns with two groups whose space must not break a line inside a box | `[]` |
| `lineBreaks` | | `false` turns the `[line break]` check off; `{allow: [...]}` lists runs that are separate labels, as lines joined by 「 / 」 | on |
| `stubLine` | | share of its run's longest line under which a wrapped run's last line fails as `[stub-line]`; `null` turns the check off | `0.42` |
| `heightReview` | | height over which a figure is listed for review; a number or `{width: n}` | `840` |
| `deadMargin` | | side gap that fails, judged per board in place of the lint's 40; a number or `{width: n}` | lint's own |
| `stripRatio` | | height-to-width ratio under which a full-width figure is listed as a strip | `0.28` |
| `legendWords` | | `heavyBorder` / `dashed` → words a legend uses for that distinction | none |
| `footLegend` | | `{marks}`: pattern of words that name a visual mark, for the key-line check | none |
| `labelForm` | | `{allow: [...]}` strings that pass the predicate-ending check, or `false` to turn it off | `{}` |
| `register` | | `{words, allow}`: the project's working-word pattern and passing strings, for the register check | none |
| `sectionNumbers` | | `false` turns off the section-number check | `true` |
| `contrastFloor` | | WCAG ratio every label clears on its own ground; unset, a label is held to 4.5 under the large-text size (18pt, or 14pt bold, as printed) and to 3.0 at it; a number holds every label to it; `null` turns it off | 4.5 · 3.0 by printed size |
| `logos` | | `{dir, height, minHeightPx, gap}`: the folder of logo SVGs by stem, the default drawn height in units, the least printed height in px, the gap in a row | none; `height` a quarter above the floor, `minHeightPx` 12, `gap` 0.6 of the height |
| `references` | | `{manuscripts, caption, placements: [{glob, pattern, copies}]}` for the reference check | none |
| `plans` | | `{manuscripts, blockStart, row, caption, name, pagePad, embed}` for `figplans.py`; `caption` has groups `caption`, `page`, `index` | none |

A key with no default turns its check off rather than guessing, and `verify.py`
says `not configured` for it, so a quiet report is never mistaken for a pass of
a check that did not run. A key with a default in the table runs at that default
until the project sets it: `false` turns off `labelForm`, `sectionNumbers` and
`bullets`, and `null` turns off `contrastFloor`, `heightReview` and `stubLine`.
