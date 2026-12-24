#!/usr/bin/env node
/**
 * Korean copy tool for a whole project - documents and locale resources alike.
 *
 * One entry point for the korean-docs workflow. `check` audits documents the
 * same way the write-time hook does (same engine, same verdicts); the resource
 * commands find the translated text a product ships - front-end i18n
 * catalogues, back-end message bundles, mail templates, manuals, wireframe
 * sources - and let one term be searched or audited across all of them in a
 * single pass.
 *
 *   node l10n.mjs sweep    [paths...] [--all] [--strict] [--explain] [--untranslated]
 *   node l10n.mjs check    [paths...] [--all] [--strict] [--untranslated] [--list-rules] [--init] [--init-l10n]
 *   node l10n.mjs rules    [paths...] [--scope S] [--kind K] [--explain] [--strict] [--json]
 *   node l10n.mjs rules    --test [--verbose]
 *   node l10n.mjs suspects [paths...] [--min N] [--limit N] [--kind K] [--json]
 *   node l10n.mjs lens     [paths...] [--count] [--json]
 *   node l10n.mjs audit    [--kind K] [--json]
 *   node l10n.mjs list     [--kind K] [--lang L]
 *   node l10n.mjs grep     <pattern> [--regex] [--kind K] [--lang L]
 *   node l10n.mjs apply    --patch <file> [--write]
 *   node l10n.mjs stats
 *
 * Rule sources - the same ones for every command, so a term registered once in
 * the project glossary is enforced on documents and screen copy alike:
 *   1. The glossary pair: GLOSSARY.base.md bundled with the skill, merged with
 *      the project glossary (.claude/GLOSSARY.md), replacement and exception
 *      semantics included. This feeds `check` and `audit`.
 *   2. The style-rule packs: RULES.base.json bundled with the skill (universal
 *      rules always, domain scopes when the project opts in) plus the
 *      project's own .claude/l10n-rules.json. These feed `rules` and are
 *      verified against their own hit/miss examples by `rules --test`.
 *
 * The resource commands edit *values only*. A JSON key, a properties key, an
 * HTML tag, a Thymeleaf attribute, a placeholder, a markdown code fence - none
 * of them are text a reader sees, and a blind file-wide `sed` corrupts every
 * one of them. Each format below yields the byte ranges that are genuinely
 * reader-facing, and every command works on those ranges alone.
 *
 * Every command here finds; none of them rewrites on a rule's say-so. A rule
 * knows where a word sits, never what it means there - the same 허용 수량 is a
 * contract's seat count on one line and a quota's ceiling on the next, and two
 * rules that each match correctly can still leave one sentence reading
 * 라이선스 수량 라이선스 하나가. Sentences are rewritten by whoever reads them and come
 * back through `apply --patch`, which refuses any item whose stored original
 * no longer matches the file.
 *
 * Apply is a dry run until `--write` is passed.
 *
 * Project layout config: `.claude/l10n.json` at the project root declares the
 * resource kinds (path globs per language), proper nouns, sample patterns and
 * rule scopes - beside the glossary and the project rule pack it belongs with.
 * The skill ships no kind defaults - a project's layout is data, never an
 * assumption baked into shared code.
 */

import { readFileSync, writeFileSync, existsSync, readdirSync, statSync, realpathSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, dirname, resolve, relative, isAbsolute, sep } from "node:path";
import { fileURLToPath } from "node:url";
import {
  discoverGlossary,
  loadRuleSet,
  loadRulePacks,
  parseGlossaryConfig,
  isOriginalScriptBan,
  BASE_GLOSSARY_PATH,
} from "./lib/glossary.mjs";
import {
  DEFAULT_EXCLUDE_DIRS,
  documentTargets,
  walkTargets,
  makeLocaleResourceMatcher,
  initGlossary,
  initL10n,
  runDocAudit,
  lastWarningCount,
  annotationRanges,
  contrastRecommendedRanges,
  makeExcludeMatcher,
  parseCheckArgs,
  quotedRegions,
  spokenRegions,
} from "./lib/doc-audit.mjs";

const SCRIPT_PATH = fileURLToPath(import.meta.url);

/**
 * Project to operate on. Defaults to the root of the project holding the
 * current directory (the directory whose glossary discovery succeeds, else the
 * current directory itself); `--root <dir>` points it elsewhere so the rule
 * packs can be checked against another project. Reading another repository is
 * fine; writing to one is not what this flag is for, and `apply` refuses it.
 */
const ROOT_OVERRIDE = (() => {
  const i = process.argv.indexOf("--root");
  if (i >= 0 && process.argv[i + 1]) return resolve(process.argv[i + 1]);
  const inline = process.argv.find((a) => a.startsWith("--root="));
  return inline ? resolve(inline.slice(7)) : null;
})();

const START = ROOT_OVERRIDE ?? process.cwd();
const ROOT = discoverGlossary(START)?.root ?? START;

// ─────────────────────────────────────────────────────────────────────────────
// Configuration
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Generic defaults only. Everything project-shaped - which paths hold locale
 * resources, which nouns stay English, which sample values placeholders use -
 * comes from `.claude/l10n.json` at the project root. A kind names a family of
 * locale resources: `patterns` are globs passed to `git ls-files`, with
 * `{lang}` standing in for the language code, and `register` states the copy's
 * voice - "screen" (UI copy, 합니다체), "manual" (reader-facing 합니다체 prose) or
 * absent for plain -다체 working documents. Style smells that only make sense
 * for one register are gated on it.
 */
const DEFAULT_CONFIG = {
  languages: ["ko"],
  defaultLanguage: "ko",
  /** Extra names that stay in their original spelling, beyond the glossary's 원문 유지 용어. */
  properNouns: [],
  /** Sample values shown as placeholders in mockups and mail previews. */
  samplePatterns: [],
  /** Files whose English is deliberate, so the missing-translation check skips them. */
  untranslatedExclude: [],
  /** Regexes over a catalogue key or value; a match is a value nobody translates - a unit,
   *  a language name shown in its own language, a file list, a formula of identifiers. */
  untranslatedAllow: [],
  /** Domain scopes of RULES.base.json the project opts into (universal always applies). The project
   *  glossary's `audit.domains` opts in as well, and loads the domain's glossary table with it. */
  ruleScopes: [],
  /** Names the domain in the suspects guidance, e.g. "라이선스·구독·결제". */
  domainHint: null,
  kinds: {},
};

function loadConfig() {
  const path = join(ROOT, ".claude", "l10n.json");
  if (!existsSync(path)) return DEFAULT_CONFIG;
  const override = JSON.parse(readFileSync(path, "utf8"));
  return {
    ...DEFAULT_CONFIG,
    ...override,
    kinds: { ...(override.kinds ?? {}) },
  };
}

const CONFIG = loadConfig();

function requireKinds() {
  if (Object.keys(CONFIG.kinds).length) return;
  throw new Error(
    "No resource kinds are declared - write kinds into the project's .claude/l10n.json.\n" +
      "  Example: { \"languages\": [\"ko\",\"en\"], \"kinds\": { \"frontend\": {\n" +
      "        \"label\": \"frontend i18n\", \"patterns\": [\"apps/**/locales/{lang}.json\"],\n" +
      "        \"format\": \"json\", \"register\": \"screen\" } } }\n" +
      "  The document audit needs no declaration: l10n.mjs check [paths...]",
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// File discovery
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Files matching a glob, from git when the root is a repository.
 *
 * Falls back to the filesystem when it is not - a monorepo whose subprojects each carry
 * their own `.git` has no index at the top, and `git ls-files` there returns nothing at
 * all rather than erroring. Without the fallback such a tree scans as empty and reads as
 * "no problems found", which is the most misleading result this tool can produce.
 *
 * `-z` is not optional. Without it git quotes any path holding a byte outside ASCII -
 * a Korean document file name comes back as `"docs/\355\225\234.md"`, quotes and octal
 * escapes included - and every such file is then opened at a path that does not exist.
 * A repository that writes its documents in its own language is exactly the one this
 * tool exists for, so that spelling has to survive the round trip intact.
 *
 * `--others --exclude-standard` is not optional either, and for a worse reason. The index
 * is not the working tree: without them the audit reads what happens to be staged, so a
 * file written a minute ago - the one most in need of checking - is invisible, and its
 * absence is reported as `0건`. That zero is indistinguishable from a zero that was
 * earned, which makes it the most expensive result this tool can produce. `--cached` keeps
 * the tracked files, `--others` adds what is written but not staged, and
 * `--exclude-standard` keeps `.gitignore` honoured so build output stays out.
 *
 * A path in the index whose file is gone - staged deletion, an interrupted rebase - is
 * dropped rather than opened, since a file that is not there has no Korean in it.
 *
 * git's own stderr is discarded: outside a repository it prints `fatal: not a git repository`
 * once per glob, and the fallback below is the expected path there, not a failure to report.
 */
function gitFiles(pattern) {
  try {
    const out = execFileSync(
      "git",
      ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", pattern],
      { cwd: ROOT, encoding: "utf8", maxBuffer: 32 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] },
    );
    const files = [...new Set(out.split("\0").filter(Boolean))].filter((f) => existsSync(join(ROOT, f)));
    if (files.length) return files;
  } catch {
    /* not a repository - fall through */
  }
  return findFiles(pattern);
}

/**
 * Glob against the filesystem, honouring only the subset of glob syntax used here.
 *
 * It prunes the directories `check` prunes (`DEFAULT_EXCLUDE_DIRS`). A dot-directory is skipped
 * too, except `.claude` and `.plans`, where a declared kind may keep its files.
 */
function findFiles(pattern) {
  // `**/` spans zero or more directories; a lone `*` stops at a separator. Every glob character
  // becomes a placeholder before any regex is written, because the regex for `**/` carries a `?`
  // of its own (`(?:`) that a later `?` replacement would turn into `[^/]:`.
  const source = pattern
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\?/g, "@@ONE@@")
    .replace(/\*\*\//g, "@@ANY_DIRS@@")
    .replace(/\*\*/g, "@@ANY@@")
    .replace(/\*/g, "[^/]*")
    .replace(/@@ANY_DIRS@@/g, "(?:[^/]+/)*")
    .replace(/@@ANY@@/g, ".*")
    .replace(/@@ONE@@/g, "[^/]");
  const re = new RegExp(`^${source}$`);

  const out = [];
  const walk = (dir, rel) => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.name.startsWith(".") && e.name !== ".claude" && e.name !== ".plans") continue;
      if (DEFAULT_EXCLUDE_DIRS.has(e.name)) continue;
      const child = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(join(dir, e.name), child);
      else if (re.test(child)) out.push(child);
    }
  };
  walk(ROOT, "");
  return out;
}

function formatOf(kind, file) {
  const declared = kind ? CONFIG.kinds[kind]?.format : "auto";
  if (declared && declared !== "auto") return declared;
  if (file.endsWith(".mjs") || file.endsWith(".js")) return "wireframe";
  if (file.endsWith(".ts") || file.endsWith(".tsx")) return "ts";
  if (file.endsWith(".json")) return "json";
  if (file.endsWith(".properties")) return "properties";
  if (file.endsWith(".ftl")) return "fluent";
  if (file.endsWith(".yml") || file.endsWith(".yaml")) return "yaml";
  if (file.endsWith(".md")) return "markdown";
  if (file.endsWith(".html") || file.endsWith(".htm")) return "html";
  if (file.endsWith(".svg")) return "svg";
  return "text";
}

/** Formats that hold a catalogue: values under keys, each one a piece of copy somebody reads. */
const CATALOGUE_FORMATS = new Set(["json", "properties", "ts", "fluent", "yaml"]);

const REGISTERS = ["screen", "manual", "plain", "spoken"];

/**
 * The register the named files are read in where no declared kind covers them (`--register`).
 *
 * A kind states its register in `.claude/l10n.json`. A catalogue no kind covers has none, and read
 * as plain it never meets the rules written for a screen, although it holds nothing but screen
 * copy. Whoever names the file on the command line can name what it is.
 */
let NAMED_REGISTER = null;

/** The register a file is read in: its kind's, or for a file no kind covers the one the caller named. */
function registerOf(entry) {
  const spec = CONFIG.kinds[entry.kind];
  return spec ? (spec.register ?? "plain") : (NAMED_REGISTER ?? "plain");
}

/** Whether a file is a catalogue that no declared kind covers. */
function isLooseCatalogue(entry) {
  return !CONFIG.kinds[entry.kind] && CATALOGUE_FORMATS.has(entry.format);
}

/**
 * What a run has to say about how it read its files, one line each.
 *
 * Two readings are narrower than the name of the file promises, and neither shows in a count of
 * files or of findings. A catalogue outside every declared kind is read in the plain register
 * unless the caller named another, so the rules written for screen copy stay silent on a file
 * that holds nothing else. A file of a type with no reader is read line by line, its keys and its
 * code as prose. A zero over either is the zero of a check that did not look
 * (references/cases.md).
 */
function readingNotes(entries) {
  const notes = [];
  const names = (list) => {
    const shown = list.slice(0, 5).map((e) => shortPath(e.file)).join(" · ");
    return list.length > 5 ? `${shown} · and ${list.length - 5} more` : shown;
  };
  const loose = entries.filter(isLooseCatalogue);
  if (loose.length) {
    const count = `${loose.length} catalogue ${loose.length === 1 ? "file" : "files"} outside every declared kind`;
    if (NAMED_REGISTER) {
      notes.push(`${count}, read in the ${NAMED_REGISTER} register as named (--register): ${names(loose)}`);
    } else {
      notes.push(`${count}, read in the plain register: ${names(loose)}`);
      notes.push(
        `  the rules written for screen copy and the resource audit did not run on ${loose.length === 1 ? "it" : "them"} -` +
          " name the register (--register screen) or declare the kind in .claude/l10n.json",
      );
    }
  }
  const unread = entries.filter(
    (e) => !CONFIG.kinds[e.kind] && e.format === "text" && /\.[A-Za-z0-9]+$/.test(e.file) && !/\.(txt|text)$/i.test(e.file),
  );
  if (unread.length) {
    notes.push(
      `${unread.length} ${unread.length === 1 ? "file" : "files"} of a type with no reader, read line by line with keys and code as prose: ${names(unread)}`,
    );
  }
  return notes;
}

/**
 * What the project keeps out of every sweep: its `audit.exclude` globs, and the glossary files.
 *
 * `audit.exclude` is honoured by the sentence commands for the same reason `check` honours it:
 * the commands read one file set, and a file a project excluded from the word check is excluded
 * from the sentence sweep too - a catalogue that quotes every banned sentence on purpose, or a
 * verbatim transcription of somebody else's document. **The patterns are read by `check`'s own
 * matcher** (`makeExcludeMatcher`), against the same project-relative path. Any other glob engine
 * disagrees with it somewhere - on whether `**\/legacy/**` covers a root `legacy/`, or a slash-less
 * `CHANGELOG.md` a nested one - and the write-time hook's sentence run then blocks an edit to a
 * file `check` skips.
 * A glossary is a page of banned spellings and is never judged by them - `check` skips both, so
 * the sentence sweep skips both too.
 */
/** The project glossary and its `audit` front matter, read once. */
let PROJECT_GLOSSARY = null;
function projectGlossary() {
  if (PROJECT_GLOSSARY) return PROJECT_GLOSSARY;
  const g = discoverGlossary(START);
  const config = g ? parseGlossaryConfig(readFileSync(g.path, "utf8")).config : { paths: [], exclude: [], localeResources: [] };
  PROJECT_GLOSSARY = { path: g?.path ?? null, config };
  return PROJECT_GLOSSARY;
}

function projectExclusions() {
  const g = projectGlossary();
  const patterns = g.config.exclude ?? [];
  const glossaries = new Set([g.path, BASE_GLOSSARY_PATH].filter(Boolean).map((x) => resolve(x)));
  const matchers = patterns.map(makeExcludeMatcher);
  return {
    excluded: (file) => {
      const rel = isAbsolute(file) ? relative(ROOT, file).split(sep).join("/") : file;
      return matchers.some((matches) => matches(rel));
    },
    isGlossary: (file) => glossaries.has(isAbsolute(file) ? file : resolve(ROOT, file)),
  };
}

/**
 * The document set `check` reads, as discover() entries.
 *
 * Without this the sentence sweeps would need a `kinds` declaration that the word check does
 * not, and a project with only documents would get `check`'s zero while no sentence rule ran.
 *
 * **The set is `check`'s own, taken from the function `check` resolves its targets with**:
 * `audit.paths` (the whole project with `--all`), the same directory exclusions, `audit.exclude`,
 * the glossaries left out, and the resources `audit.localeResources` declares. Two enumerations
 * kept in step by hand drift apart, and a file one reads and the other skips makes their two
 * zeros cover different files, so there is one.
 *
 * @param all ignore `audit.paths`, as `check --all` does
 */
function docEntries({ all = false } = {}) {
  const g = projectGlossary();
  return documentTargets({ root: ROOT, config: g.config, glossaryPath: g.path, all })
    .map((abs) => relative(ROOT, abs).split(sep).join("/"))
    .map((file) => ({ kind: "docs", lang: CONFIG.defaultLanguage, file, format: formatOf(null, file) }))
    .sort((a, b) => a.file.localeCompare(b.file));
}

/**
 * Entries for the paths named on the command line - a file, or a directory expanded to the
 * documents beneath it (`.md` · `.mdx` · `.svg`) and the files of every declared kind beneath it.
 *
 * This is what lets the write-time hook run the sentence rules on the one file it just wrote,
 * and what lets a draft outside the repository - a reply written to a scratch file - be read by
 * the lens before it goes out. A file under the project keeps its project-relative name, so a
 * declared resource kind still decides its format and register; a file outside keeps its
 * absolute path and is read as a document. **A directory reaches the declared kinds too**: a
 * catalogue, a board source or a deck's markup under it is Korean the project declared, and a
 * directory sweep that read only the document extensions would report a clean directory while
 * those files went unread.
 *
 * `audit.exclude` is honoured here as `check` honours it, a named file included: a file it covers
 * is skipped, and the skipped names are returned so the caller can say they were skipped rather
 * than let them read as clean.
 *
 * @param paths the files and directories named on the command line
 * @param command which command is asking, so a kind opted out of it stays out of a directory too
 */
function pathEntries(paths, command) {
  const skip = projectExclusions();
  const entries = new Map();
  const skipped = [];
  const add = (file, kindEntry = null) => {
    if (skip.isGlossary(file)) return;
    if (skip.excluded(file)) {
      skipped.push(file);
      return;
    }
    if (kindEntry) {
      entries.set(file, kindEntry);
      return;
    }
    const kind = isAbsolute(file) ? null : guessKind(file);
    entries.set(file, { kind: kind ?? "docs", lang: CONFIG.defaultLanguage, file, format: formatOf(kind, file) });
  };
  // The declared kinds' files, read once and only when a directory asks for them.
  let kindFiles = null;
  const declaredUnder = (dir) => {
    if (!Object.keys(CONFIG.kinds).length) return [];
    kindFiles ??= discover({ command });
    return kindFiles.filter((e) => e.file.startsWith(`${dir}/`));
  };
  for (const p of paths) {
    const given = resolve(START, p);
    if (!existsSync(given)) throw new Error(`No such file: ${p}`);
    // Canonical on both sides. `process.cwd()` is the physical path - on macOS `/tmp` is
    // `/private/tmp` - while an argument keeps the spelling it was typed with, and `relative()`
    // between the two begins with `..`: the file is read as outside the project, loses its kind,
    // its register and its format, and a screen rule stays silent on screen copy.
    const abs = realpathSync(given);
    const rel = relative(ROOT, abs);
    const inside = rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
    if (statSync(abs).isDirectory()) {
      if (!inside) throw new Error(`A directory has to be inside the project: ${p}`);
      const dir = rel.split(sep).join("/");
      // The documents beneath it are the ones `check` reads beneath it - its walk, its
      // directory exclusions, and the resources the glossary declares.
      const isLocaleResource = makeLocaleResourceMatcher(projectGlossary().config.localeResources ?? [], ROOT);
      for (const f of walkTargets(abs, isLocaleResource)) add(relative(ROOT, f).split(sep).join("/"));
      for (const entry of declaredUnder(dir)) add(entry.file, entry);
    } else {
      add(inside ? rel : abs);
    }
  }
  return { entries: [...entries.values()].sort((a, b) => a.file.localeCompare(b.file)), skipped };
}


/**
 * Every resource file, as `{ kind, lang, file, format }`, deduplicated across globs.
 *
 * `docFallback` is for the commands that judge one file at a time - `rules`, `suspects`,
 * `grep`, `list`. `audit` and `stats` do not take it: both read a kind against its
 * counterpart language, and there is no counterpart to a document set.
 */
/**
 * Whether a kind stays out of one command's default sweep.
 *
 * <p><b>`true` keeps it out of every one; a list keeps it out of the ones it names.</b> The two
 * are different needs and one flag could only serve the first. A kind whose files a generator
 * rewrites cannot be held to a translation gate - an English label nobody may edit would fail
 * every chapter - and the sentence rules have nothing to do with that: they read what a Korean
 * sentence does, which is the same question on a generated file as on a hand-written one.
 *
 * <p><b>Left as one flag the exclusion is silent and total.</b> A project that opts a kind out of
 * `audit` also loses it from `rules`, `suspects`, `grep` and `list`, and the count those report
 * then reads as covering a tree they never opened.
 *
 * @param optIn the kind's declaration - true, or the commands it opts out of
 * @param command which command is asking, or undefined where the caller names none
 * @returns whether this kind is left out of that command's default set
 */
function optedOut(optIn, command) {
  if (optIn === true) return true;
  if (!Array.isArray(optIn)) return false;
  return command === undefined || optIn.includes(command);
}

/**
 * @param command which command is asking
 * @returns the kinds that command sweeps when nobody names one
 */
function defaultKinds(command) {
  return Object.keys(CONFIG.kinds).filter((k) => !optedOut(CONFIG.kinds[k].optIn, command));
}

function discover({ kind, lang, docFallback = false, command, all = false } = {}) {
  if (docFallback && !kind && !Object.keys(CONFIG.kinds).length) return docEntries({ all });
  requireKinds();
  const kinds = kind ? [kind] : defaultKinds(command);
  const langs = lang ? [lang] : [CONFIG.defaultLanguage];
  const found = new Map();
  // The glossary's `audit.exclude` reaches a declared kind too. A kind glob is a git pathspec,
  // and git's `*` crosses `/`, so `docs/*.md` takes every document under docs - including the
  // review records a project excluded because they quote each round's sentences verbatim, which
  // nobody may edit (references/cases.md).
  const skip = projectExclusions();
  for (const k of kinds) {
    const spec = CONFIG.kinds[k];
    if (!spec) throw new Error(`Unknown kind: ${k}`);
    for (const l of langs) {
      // A kind whose globs name no language is single-language: it belongs to the
      // default language and must not be reported under any other.
      const languageless = spec.patterns.every((p) => !p.includes("{lang}"));
      if (languageless && l !== CONFIG.defaultLanguage) continue;
      // A base-language bundle has no language suffix; its files are the ones the
      // suffixed globs do NOT match.
      const isBase = spec.baseLanguage === l;
      const globs = isBase ? (spec.basePatterns ?? []) : spec.patterns;
      const suffixed = isBase
        ? new Set(CONFIG.languages.flatMap((x) => spec.patterns.flatMap((p) => gitFiles(p.replaceAll("{lang}", x)))))
        : null;
      for (const glob of globs) {
        for (const file of gitFiles(glob.replaceAll("{lang}", l))) {
          if (suffixed?.has(file)) continue;
          if ((spec.exclude ?? []).some((p) => file.startsWith(p))) continue;
          if (skip.excluded(file) || skip.isGlossary(file)) continue;
          found.set(`${k}:${l}:${file}`, { kind: k, lang: l, file, format: formatOf(k, file) });
        }
      }
    }
  }
  return [...found.values()].sort((a, b) => a.file.localeCompare(b.file));
}

// ─────────────────────────────────────────────────────────────────────────────
// Segment extraction - the reader-facing ranges of each format
// ─────────────────────────────────────────────────────────────────────────────

/**
 * A segment is one span of reader-facing text.
 *
 * `start`/`end` are byte offsets into the raw file, so a rewrite can be applied to the
 * original source without reserializing it - reserializing a JSON catalogue reorders
 * nothing but reformats everything, and the diff becomes unreadable.
 *
 * `after` is what follows the segment when the segment's end is NOT the end of the text
 * the reader sees - held-out spans blanked to spaces, exactly the view `check` gives the
 * same line. A rule is matched against `text + after` and a hit is kept only when it
 * begins inside `text`, so the extra context is read and never reported.
 *
 * **A trailing negative lookahead is vacuously satisfied at the end of a string**, so a
 * segment that stops one character early turns a correct word into a finding: cut at 있어,
 * `…W17에 있어 \`StatutoryReport\`` fires the ban on 「~에 있어서」, because the space it
 * declines on is trimmed off the tail. The pattern is right and the string it is handed is
 * short. Every rule that ends in `(?!…)` carries the same hole, and none of their authors
 * can see it from the pattern (references/cases.md), which is why it is closed here rather
 * than one lookahead at a time.
 *
 * **`after` is empty at a real end, and that is the whole of the judgement.** A value
 * that ends, a line that ends, a label that ends: nothing follows, `$` anchors hold, and
 * a lookahead reading nothing is reading the truth. Writing `(?!스크립트|$)` into the
 * pattern instead would silence the rule on a line that genuinely ends in 자바, which is
 * a hit somebody wants.
 *
 * **There is deliberately no `before`.** The mirror hole exists - a lookbehind at offset
 * 0 is vacuous too - but supplying left context moves the `^` anchor as well, and `^` in
 * these rules means 「the label starts here」: a heading opening with a code span and a
 * screen line prefixed by an `OPEN:` badge are both still labels, and their question-form
 * rules must keep firing. No pattern that loads here loses anything to the vacuous
 * lookbehind: each one asks whether the preceding character is Hangul, and at a boundary
 * it is markup, which is the answer the vacuous reading gives.
 */
function segment(start, end, text, key, after = "") {
  return { start, end, text, key, after };
}

/**
 * `src` with every range blanked to spaces of the same length, newlines kept.
 *
 * Length-preserving on purpose: an offset into `src` is the same offset here, so the
 * masked view can be sliced by the offsets the segmenter already computed.
 */
function maskRanges(src, ranges) {
  if (!ranges.length) return src;
  let out = "";
  let at = 0;
  for (const [a, b] of ranges) {
    if (b <= at) continue;
    const from = Math.max(a, at);
    out += src.slice(at, from) + src.slice(from, b).replace(/[^\n]/g, " ");
    at = b;
  }
  return out + src.slice(at);
}

/** JSON: string values only, never keys. */
function segmentsJson(src) {
  const segments = [];
  // Walk the raw text so offsets stay exact. A key is the string that a `:` follows.
  const path = [];
  let i = 0;
  let pendingKey = null;

  while (i < src.length) {
    const ch = src[i];
    if (ch === '"') {
      const start = i;
      i += 1;
      let value = "";
      while (i < src.length && src[i] !== '"') {
        if (src[i] === "\\") {
          value += src[i] + src[i + 1];
          i += 2;
        } else {
          value += src[i];
          i += 1;
        }
      }
      i += 1; // closing quote
      // Look ahead: a `:` means this string was a key.
      let j = i;
      while (j < src.length && /\s/.test(src[j])) j += 1;
      if (src[j] === ":") {
        pendingKey = value;
      } else {
        const key = [...path, pendingKey].filter(Boolean).join(".");
        segments.push(segment(start + 1, i - 1, value, key || "(value)"));
        pendingKey = null;
      }
      continue;
    }
    if (ch === "{" || ch === "[") {
      if (pendingKey) path.push(pendingKey);
      else if (ch === "{") path.push(null);
      pendingKey = null;
    } else if (ch === "}" || ch === "]") {
      path.pop();
      pendingKey = null;
    }
    i += 1;
  }
  return segments;
}

/** Java properties: everything right of the first unescaped `=` or `:`. */
function segmentsProperties(src) {
  const segments = [];
  let offset = 0;
  for (const rawLine of src.split("\n")) {
    const line = rawLine;
    const trimmed = line.trimStart();
    const lead = line.length - trimmed.length;
    if (trimmed && !trimmed.startsWith("#") && !trimmed.startsWith("!")) {
      let sep = -1;
      for (let i = 0; i < line.length; i += 1) {
        if (line[i] === "\\") {
          i += 1;
          continue;
        }
        if (line[i] === "=" || line[i] === ":") {
          sep = i;
          break;
        }
      }
      if (sep >= 0) {
        const key = line.slice(lead, sep).trim();
        let vs = sep + 1;
        while (vs < line.length && (line[vs] === " " || line[vs] === "\t")) vs += 1;
        const value = line.slice(vs);
        if (value) segments.push(segment(offset + vs, offset + line.length, value, key));
      }
    }
    offset += line.length + 1;
  }
  return segments;
}

/**
 * Fluent (`.ftl`): the text of a message, a term, an attribute and a variant, never an identifier,
 * a selector or a comment.
 *
 * One segment for each line of text, so an offset is a place in the file. A placeable that closes
 * on its line (`{ $count }`, `{ -brand }`) stays in the text, because the sentence is read with its
 * value in place. The opening of a select expression (`{ $count ->`), a variant key (`[one]`,
 * `*[other]`) and the closing brace are syntax and are left out. The key is the message id, with
 * `.attribute` and `[variant]` after it. A line whose pattern goes on, on the next line or in the
 * variants of a select expression, carries that in `after`: a rule that judges the end of a label
 * must not take a line break inside a value for that end.
 *
 * **A line that opens neither a message, a term nor a comment is refused.** The extension is
 * shared with other formats (a FreeMarker template), and such a file read as a catalogue yields
 * next to no values and reports clean.
 */
function segmentsFluent(src) {
  const lines = src.split("\n");
  const found = [];
  let offset = 0;
  let key = null; // the message or term the indented lines below belong to
  let label = null; // the key with its attribute or variant
  const outer = []; // the labels of the select expressions still open
  const refuse = (n, why) => {
    throw new Error(`not a Fluent catalogue - line ${n + 1} ${why}: ${lines[n].trim().slice(0, 48)}`);
  };
  for (let n = 0; n < lines.length; n += 1) {
    const start = offset;
    offset += lines[n].length + 1;
    const line = lines[n].replace(/\r$/, "");
    if (!line.trim()) continue;
    const lead = line.length - line.trimStart().length;
    const rest = line.slice(lead);
    let from;
    let continues = false; // this line goes on with the text of the line above
    if (outer.length) {
      if (rest.startsWith("}")) {
        label = outer.pop();
        from = lead + 1;
        continues = true;
      } else {
        const variant = /^\*?\[[ \t]*([^\]]*?)[ \t]*\][ \t]*/.exec(rest);
        if (variant) {
          label = `${outer[outer.length - 1]}[${variant[1]}]`;
          from = lead + variant[0].length;
        } else {
          from = lead;
          continues = true;
        }
      }
    } else if (lead === 0) {
      if (rest.startsWith("#")) {
        key = null;
        continue;
      }
      const entry = /^(-?[A-Za-z][A-Za-z0-9_-]*)[ \t]*=[ \t]*/.exec(rest);
      if (!entry) refuse(n, "opens no message, term or comment");
      key = entry[1];
      label = key;
      from = entry[0].length;
    } else {
      if (key === null) refuse(n, "is indented under no message");
      const attribute = /^\.([A-Za-z][A-Za-z0-9_-]*)[ \t]*=[ \t]*/.exec(rest);
      if (attribute) {
        label = `${key}.${attribute[1]}`;
        from = lead + attribute[0].length;
      } else {
        from = lead;
        continues = true;
      }
    }
    let value = line.slice(from);
    // A select expression opens at the end of a line and its variants follow on their own lines.
    const select = /\{[^{}]*->[ \t]*$/.exec(value);
    if (select) value = value.slice(0, select.index);
    const text = value.trim();
    if (text) {
      const at = start + from + (value.length - value.trimStart().length);
      found.push({ seg: segment(at, at + text.length, text, label), continues, opens: Boolean(select) });
    } else if (select && found.length && continues) {
      found[found.length - 1].opens = true;
    }
    if (select) outer.push(label);
  }
  if (outer.length) throw new Error("not a Fluent catalogue - a select expression is never closed");
  for (let i = 0; i < found.length; i += 1) {
    const next = found[i + 1];
    if (found[i].opens) found[i].seg.after = " ";
    else if (next?.continues && next.seg.key === found[i].seg.key) found[i].seg.after = `\n${next.seg.text}`;
  }
  return found.map((f) => f.seg);
}

/**
 * YAML (`.yml` · `.yaml`): the scalar values of nested mappings, never a key or a comment.
 *
 * A catalogue is a mapping of keys to strings, nested or flat, and that is all this reads: a
 * plain, a single-quoted or a double-quoted scalar on the line of its key, the lines of a block
 * scalar (`|` · `>`), and the scalar items of a list. The key is the path of the mapping keys joined
 * by dots. A quoted scalar is returned as it is written, escapes included, so an offset is a
 * place in the file.
 *
 * **Every other form is refused**: a flow collection, an anchor, an alias, a tag, a mapping inside
 * a list, a quoted scalar that does not close on its line. A reader that skipped what it does not
 * know would report a catalogue clean over the values it never read.
 */
function segmentsYaml(src) {
  const lines = src.split("\n");
  const segments = [];
  const path = []; // [indent, key] of the mappings the current line stands in
  let offset = 0;
  let block = null; // { indent, key } while the lines of a block scalar follow
  let items = null; // { indent, key, n } while the items of a list follow
  const refuse = (n, why) => {
    throw new Error(`a YAML form the catalogue reader does not read - line ${n + 1} ${why}: ${lines[n].trim().slice(0, 48)}`);
  };
  // The scalar that starts at `from` on a line: [start, end] of its text, or null for none.
  const scalar = (n, line, from) => {
    const first = line[from];
    if (first === '"' || first === "'") {
      let i = from + 1;
      for (; i < line.length; i += 1) {
        if (first === '"' && line[i] === "\\") i += 1;
        else if (line[i] === first) {
          if (first === "'" && line[i + 1] === "'") i += 1;
          else break;
        }
      }
      if (i >= line.length) refuse(n, "holds a quoted scalar that does not close on its line");
      if (line.slice(i + 1).replace(/[ \t]+#.*$/, "").trim()) refuse(n, "holds text after a quoted scalar");
      return [from + 1, i];
    }
    if ("[{&*!|>%@`".includes(first)) refuse(n, "holds a flow collection, an anchor, an alias or a tag");
    const plain = line.slice(from).replace(/[ \t]+#.*$/, "").trimEnd();
    return plain ? [from, from + plain.length] : null;
  };
  for (let n = 0; n < lines.length; n += 1) {
    const start = offset;
    offset += lines[n].length + 1;
    const line = lines[n].replace(/\r$/, "");
    const lead = line.length - line.trimStart().length;
    const rest = line.slice(lead);
    if (block) {
      if (!rest || lead > block.indent) {
        if (rest) segments.push(segment(start + lead, start + line.length, rest, block.key));
        continue;
      }
      block = null;
    }
    if (!rest || rest.startsWith("#") || rest === "---" || rest === "...") continue;
    if (/^\t/.test(line)) refuse(n, "is indented with a tab");
    if (rest === "-" || rest.startsWith("- ")) {
      if (!items || lead < items.indent) refuse(n, "holds a list item under no key");
      const from = lead + 1 + (rest.length - 1 - rest.slice(1).trimStart().length);
      const body = line.slice(from);
      if (/^(?:"[^"]*"|'[^']*'|[^\s"'#][^#]*?):(?:[ \t]|$)/.test(body)) refuse(n, "holds a mapping inside a list");
      const span = body ? scalar(n, line, from) : null;
      if (span && span[1] > span[0]) segments.push(segment(start + span[0], start + span[1], line.slice(span[0], span[1]), `${items.key}[${items.n}]`));
      items.n += 1;
      continue;
    }
    const entry = /^(?:"((?:[^"\\]|\\.)*)"|'((?:[^']|'')*)'|([^\s"'#][^#]*?))[ \t]*:(?=[ \t]|$)[ \t]*/.exec(rest);
    if (!entry) refuse(n, "is neither a key nor a list item");
    while (path.length && path[path.length - 1][0] >= lead) path.pop();
    const name = entry[1] ?? entry[2] ?? entry[3];
    const key = [...path.map(([, k]) => k), name].join(".");
    const from = lead + entry[0].length;
    const body = line.slice(from).replace(/^#.*$/, "");
    items = null;
    if (!body.trim()) {
      // A key with nothing after it opens a mapping or a list on the lines below.
      path.push([lead, name]);
      items = { indent: lead, key, n: 0 };
      continue;
    }
    if (/^[|>][+-]?\d?[ \t]*(#.*)?$/.test(body)) {
      block = { indent: lead, key };
      continue;
    }
    const span = scalar(n, line, from);
    if (span && span[1] > span[0]) segments.push(segment(start + span[0], start + span[1], line.slice(span[0], span[1]), key));
  }
  // The lines of one block scalar are one value: each line but the last goes on.
  for (let i = 0; i + 1 < segments.length; i += 1) {
    const [a, b] = [segments[i], segments[i + 1]];
    if (a.key === b.key && !/[\[\]]/.test(a.key) && src.slice(a.end, b.start).trim() === "") a.after = `\n${b.text}`;
  }
  return segments;
}

/**
 * HTML: text nodes only.
 *
 * Attributes are skipped wholesale. That is deliberate for Thymeleaf - `th:text="${x}"`
 * is an expression, and a `title` attribute that does hold prose is rare enough that
 * catching it is not worth the risk of rewriting an expression by accident.
 */
function segmentsHtml(src) {
  const segments = [];
  const skip = /<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi;
  const blocked = [];
  let m;
  while ((m = skip.exec(src))) blocked.push([m.index, m.index + m[0].length]);
  const isBlocked = (pos) => blocked.some(([a, b]) => pos >= a && pos < b);

  const between = /> *([^<>]*?) *</g;
  while ((m = between.exec(src))) {
    const text = m[1];
    if (!text.trim()) continue;
    if (isBlocked(m.index)) continue;
    const start = m.index + m[0].indexOf(text);
    // The nearest preceding tag names the segment - and when that tag carries a `name`
    // attribute (an Android `<string name="unit_micrometers">`), the name is the key a
    // project's allow list can address; the bare tag name is the same for every value.
    const before = src.slice(Math.max(0, m.index - 200), m.index + 1);
    const open = [...before.matchAll(/<([a-zA-Z][\w-]*)([^<>]*)>/g)].pop();
    const named = open && /\bname="([^"]+)"/.exec(open[2]);
    const tag = named ? named[1] : open?.[1] ?? "text";
    segments.push(segment(start, start + text.length, text, tag));
  }

  const title = /<title>([\s\S]*?)<\/title>/i.exec(src);
  if (title && title[1].trim()) {
    const start = title.index + title[0].indexOf(title[1]);
    if (!segments.some((s) => s.start === start)) {
      segments.push(segment(start, start + title[1].length, title[1], "title"));
    }
  }
  return segments.sort((a, b) => a.start - b.start);
}

/**
 * The character ranges of the lines a marker region covers, one range per run of lines.
 *
 * @param src the file
 * @param regions what `quotedRegions` or `spokenRegions` returned for its lines
 */
function regionRanges(src, regions) {
  const ranges = [];
  let at = 0;
  src.split("\n").forEach((line, idx) => {
    const end = at + line.length;
    if (regions.skip.has(idx)) {
      const last = ranges[ranges.length - 1];
      if (last && last[1] === at - 1) last[1] = end;
      else ranges.push([at, end]);
    }
    at = end + 1;
  });
  return ranges;
}

/** Markdown: prose only - code fences, inline code, link targets and HTML are held out. */
function segmentsMarkdown(src) {
  const blocked = [];
  const hold = (re) => {
    let m;
    while ((m = re.exec(src))) blocked.push([m.index, m.index + m[0].length]);
  };
  hold(/```[\s\S]*?```/g);
  hold(/~~~[\s\S]*?~~~/g);
  hold(/`[^`\n]+`/g);
  hold(/\]\([^)\s]+\)/g); // link/image target, not the label
  hold(/^ {4,}\S.*$/gm); // indented code
  hold(/<[^>\n]+>/g);
  hold(/^-{3,}[ \t]*$/gm); // thematic break - structure, not prose
  // Verbatim quotation of somebody else's document, marked by the author. The region is read by
  // doc-audit.mjs's own `quotedRegions` - the two engines have to agree about what the file
  // contains, or a clause excused by one is reported by the other and nobody can tell which is
  // right. An unclosed region reaches the end of the file here too; `check` reports that as an
  // error, and the sweeps stay quiet over the same span rather than disagreeing with it.
  blocked.push(...regionRanges(src, quotedRegions(src.split("\n"))));

  // Front matter is a fence that opens on the file's very FIRST line and closes at the
  // next `---`. Every later `---` is a horizontal rule in the body.
  //
  // Anchored to any line instead - `/^---$[\s\S]*?^---$/gm` - the rules pair off two by
  // two and each pair swallows the prose between them. It has no symptom: the text is
  // never handed to a rule, so `rules`, `grep` and `suspects` report nothing and the
  // silence reads exactly like a clean document (references/cases.md). `check` requires
  // line 0 too - doc-audit.mjs and glossary.mjs both do - so the anchor keeps the two
  // passes agreeing on what the file contains.
  const front = /^---[ \t]*\r?\n[\s\S]*?^---[ \t]*$/m.exec(src);
  if (front && front.index === 0) blocked.push([0, front[0].length]);

  blocked.sort((x, y) => x[0] - y[0]);
  let blockIdx = 0;

  // The line as a rule should read it: prose kept, held-out spans turned to spaces. This
  // is the view `check` builds for the whole line, and reading the right-hand context out
  // of it is what makes the two engines agree about what follows a code span.
  const masked = maskRanges(src, blocked);

  const segments = [];
  let offset = 0;
  for (const line of src.split("\n")) {
    const end = offset + line.length;
    if (line.trim()) {
      // Trim the markdown prefix (heading marks, list bullets, quote marks) so a
      // replacement can never eat the structure. A bullet requires whitespace after it -
      // without that, the first `*` of a `**bold**` run is mistaken for a bullet and the
      // segment starts one character late, so `**Files:**` can never be matched whole.
      const prefix = /^(\s*(?:#{1,6}\s+|>+\s*|[-*+](?=\s)\s*|\d+\.\s+)?)/.exec(line)[1];
      let cursor = offset + prefix.length;

      // Emit the prose AROUND each blocked span rather than dropping the whole line.
      // Skipping the line outright hid every sentence that merely mentions a code
      // identifier - and worse, it let a two-line sentence be rewritten on one line
      // only, leaving the other half stranded without a predicate.
      // `blocked` is scanned once per line, so a per-line filter over the whole array
      // is quadratic - on a long document that turned a sub-second run into minutes.
      // The array is pre-sorted below, so advance a cursor through it instead.
      while (blockIdx < blocked.length && blocked[blockIdx][1] <= cursor) blockIdx += 1;
      const spans = [];
      for (let k = blockIdx; k < blocked.length && blocked[k][0] < end; k += 1) {
        if (blocked[k][1] > cursor) spans.push(blocked[k]);
      }
      // What a rule reads past the end of this segment. Whitespace alone means the line
      // is over and the segment ends where the reader's text ends; anything else means
      // the prose was interrupted, and a held-out span reads as the word boundary it is.
      const rightOf = (stop) => {
        if (!src.slice(stop, end).trim()) return "";
        return masked.slice(stop, end).trimEnd() || " ";
      };
      const emit = (from, to) => {
        const text = src.slice(from, to);
        if (!text.trim()) return;
        const lead = text.length - text.trimStart().length;
        const tail = text.length - text.trimEnd().length;
        const at = from + lead;
        const stop = to - tail;
        segments.push(segment(at, stop, src.slice(at, stop), `L${segments.length + 1}`, rightOf(stop)));
      };
      for (const [a, b] of spans) {
        if (a > cursor) emit(cursor, a);
        cursor = Math.max(cursor, b);
      }
      if (cursor < end) emit(cursor, end);
    }
    offset = end + 1;
  }
  // A speaker script, marked by its author. It is this repository's writing, so it is read in
  // full like any prose; it is only flagged, so that a ban which keeps a name in its original
  // script stands down on it (`isOriginalScriptBan`). doc-audit.mjs reads the same marker for
  // `check`. An unclosed region runs to the end of the file here, and `check` reports it.
  const spoken = regionRanges(src, spokenRegions(src.split("\n")));
  if (spoken.length) {
    for (const seg of segments) seg.spoken = spoken.some(([a, b]) => seg.start >= a && seg.start < b);
  }
  return segments;
}

/**
 * Whether a segment is a speaker script: inside a marked span, or in a kind declared spoken.
 *
 * @param entry the file the segment came from
 * @param seg the segment
 */
function isSpoken(entry, seg) {
  return seg.spoken === true || registerOf(entry) === "spoken";
}

/**
 * Emphasis tags that mark a phrase INSIDE a sentence rather than bounding one.
 *
 * Bare only - an attribute means the tag carries something a rewrite must not touch
 * (`<span class="open">`, a link's href), so those keep bounding a run and stay out of
 * rewritable text. `<code>` is left out for the same reason: what is inside it is an
 * identifier, not prose.
 */
const INLINE_EMPHASIS = /^<\/?(?:b|strong|i|em|u|s|small|sub|sup)>$/i;

/** The same tags, found in a run of text. */
const EMPHASIS_IN = /<(\/?)(?:b|strong|i|em|u|s|small|sub|sup)>/gi;

/** The tag that opens an identifier the sentence runs past rather than ends at. */
const OPENING_CODE = /^<code\b[^>]*>$/i;

/**
 * Whether every emphasis tag in this run has its partner in the same run.
 *
 * A board writes `<b>고를 수 있는 형태는 <code>x</code> 이 이름을 가진 둘뿐이다</b>`, and
 * `<code>` bounds a run - so the emphasis straddles two of them. Held whole, each half
 * would carry a tag with nothing to match, and a rewritten sentence that drops it leaves
 * the board's markup unbalanced. Those runs go back to splitting at their emphasis, which
 * is what every run did before.
 */
function emphasisBalanced(text) {
  let depth = 0;
  EMPHASIS_IN.lastIndex = 0;
  for (let m = EMPHASIS_IN.exec(text); m; m = EMPHASIS_IN.exec(text)) {
    depth += m[1] ? -1 : 1;
    if (depth < 0) return false;
  }
  return depth === 0;
}

/**
 * Wireframe board sources: JavaScript modules whose string literals hold HTML.
 *
 * Three things are interleaved here - JS syntax, HTML markup, and the Korean a reviewer
 * reads - and only the third may be rewritten. The filter that makes this safe is that a
 * segment must contain Hangul: a class name, a route, a CSS declaration and an enum-ish
 * option value never do, so they are excluded by construction rather than by a blocklist
 * of things to avoid.
 *
 * **An emphasis tag is not a boundary between two texts.** Split at every tag alike,
 * `…고정하는 것은 <b>무엇에 동의했는가</b>인 범위 셋뿐이다` arrives as three segments and
 * the middle one reaches the rules as a whole line - so a rule that anchors on a line to
 * find a heading reads a noun phrase mid-sentence as one, and refuses a sentence that is
 * correct. Emphasis is therefore carried inside its run, while `<br>` and every tag with
 * an attribute still bound one.
 *
 * The tags stay in the segment rather than being trimmed off its edges, so `<b>…</b>`
 * arrives balanced and a rewrite cannot leave a closing tag with nothing to close. Line
 * anchors are unharmed - every one of them opens on `[^|]*` or `.*`, which a tag passes
 * through - and a line that IS a bolded heading is still read as one, which it is.
 */
function segmentsWireframe(src) {
  const segments = [];

  // Pass 1 - locate every string literal, tracking line comments so a commented-out
  // apostrophe cannot desynchronize the scanner.
  const literals = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (ch === "/" && src[i + 1] === "/") {
      const nl = src.indexOf("\n", i);
      i = nl === -1 ? src.length : nl;
      continue;
    }
    if (ch === "/" && src[i + 1] === "*") {
      const close = src.indexOf("*/", i + 2);
      i = close === -1 ? src.length : close + 2;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      const quote = ch;
      const start = i + 1;
      i += 1;
      while (i < src.length) {
        if (src[i] === "\\") {
          i += 2;
          continue;
        }
        if (src[i] === quote) break;
        // A template literal's `${...}` holds code, not prose - skip it wholesale.
        if (quote === "`" && src[i] === "$" && src[i + 1] === "{") {
          let depth = 1;
          i += 2;
          while (i < src.length && depth > 0) {
            if (src[i] === "{") depth += 1;
            else if (src[i] === "}") depth -= 1;
            i += 1;
          }
          continue;
        }
        i += 1;
      }
      if (i < src.length) literals.push([start, i]);
      i += 1;
      continue;
    }
    i += 1;
  }

  // Pass 2 - inside each literal, keep the runs that sit outside HTML tags and carry
  // Hangul. Splitting on tags also keeps `${...}` interpolations intact, since the
  // scanner above never let them into a literal's interior.
  for (const [ls, le] of literals) {
    const body = src.slice(ls, le);
    let cursor = 0;
    const push = (from, to, after = "") => {
      if (!HANGUL.test(body.slice(from, to))) return;
      // Trim surrounding whitespace so a rewrite cannot swallow layout, and peel an
      // emphasis pair that wraps the whole run. Emphasis inside a sentence is part of
      // the sentence, but a run that is nothing BUT emphasis is a bolded line, and every
      // rule that judges a line anchors on its end - a `</b>` left on the tail puts the
      // line out of reach of the rule written for exactly that line.
      let start = from;
      let end = to;
      for (;;) {
        const text = body.slice(start, end);
        const lead = text.length - text.trimStart().length;
        const tail = text.length - text.trimEnd().length;
        if (lead || tail) {
          start += lead;
          end -= tail;
          continue;
        }
        const wrap = /^<([a-z]+)>([\s\S]*)<\/\1>$/i.exec(text);
        if (!wrap || !INLINE_EMPHASIS.test(`<${wrap[1]}>`) || !emphasisBalanced(wrap[2])) break;
        start += wrap[1].length + 2;
        end -= wrap[1].length + 3;
      }
      if (end <= start) return;
      segments.push(segment(ls + start, ls + end, body.slice(start, end), "text", after));
    };
    /** One run between two BOUNDING tags - emphasis inside it is part of the sentence. */
    const emit = (from, to, after = "") => {
      const text = body.slice(from, to);
      if (emphasisBalanced(text)) {
        push(from, to, after);
        return;
      }
      let inner = from;
      EMPHASIS_IN.lastIndex = 0;
      for (let m = EMPHASIS_IN.exec(text); m; m = EMPHASIS_IN.exec(text)) {
        push(inner, from + m.index);
        inner = from + m.index + m[0].length;
      }
      push(inner, to, after);
    };
    const tag = /<[^<>]*>/g;
    let m;
    while ((m = tag.exec(body))) {
      // Emphasis stays inside the run: the cursor does not move, so the tag ends up in
      // whatever segment the surrounding sentence produces.
      if (INLINE_EMPHASIS.test(m[0])) continue;
      // `<code>` is this board's inline code span: an identifier the sentence runs past,
      // not the end of anything. A run stopped there is stopped mid-sentence, so a rule
      // reading off its tail gets the word boundary that is really there - the same
      // context the markdown extractor gives a run stopped by a backtick. Every other
      // bounding tag ends a line or a cell, and there the run's end IS the reader's.
      emit(cursor, m.index, OPENING_CODE.test(m[0]) ? " " : "");
      cursor = m.index + m[0].length;
    }
    emit(cursor, body.length);
  }

  return segments.sort((a, b) => a.start - b.start);
}

/**
 * A locale catalogue written as a JavaScript or TypeScript object literal -
 * `'namespace.key': 'text',` - which is how a typed i18n package keeps its copy so the
 * key set can be a type. Values are read whole, including the ones a formatter wrapped
 * onto the next line and the ones split across concatenated pieces; a line-by-line
 * reader sees those as keys with no value and reports every one as a missing translation.
 *
 * Only quoted string values are returned. Keys, comments, imports and the `as const`
 * tail are not copy and must not reach a rule.
 *
 * Copy also arrives where no `key:` precedes it: a call argument (`l("한국어", "English")`,
 * `t("저장")`) or an array element. A content module written through a localising helper
 * holds nothing else, and read as an object alone it yields no segment, so `rules` prints
 * `0 errors · 1 files` over copy no rule saw. Every other string literal that holds Hangul
 * is therefore returned as well, keyed by its line. A literal without Hangul stays out: an
 * import path, a class name or the English argument is not Korean copy, and `audit` would
 * report each one as untranslated.
 */
function segmentsTsObject(src) {
  const segments = [];
  // 'key' or "key" or bareKey, then a colon, then the value that follows it. A quoted key ends
  // at its own closing quote on its own line: read lazily to the next quote that a colon
  // follows, it ran from an array element to the colon of a ternary forty lines below.
  const keyAt = /(?:^|[\n,{])\s*(?:(['"])((?:\\.|(?!\1)[^\\\n])*)\1|([A-Za-z_$][\w$]*))\s*:/g;
  let m;
  while ((m = keyAt.exec(src))) {
    const key = m[2] ?? m[3];
    let at = m.index + m[0].length;
    // Skip whitespace and comments between the colon and the value.
    for (;;) {
      while (at < src.length && /\s/.test(src[at])) at += 1;
      if (src.startsWith("//", at)) {
        const nl = src.indexOf("\n", at);
        at = nl === -1 ? src.length : nl + 1;
        continue;
      }
      if (src.startsWith("/*", at)) {
        const end = src.indexOf("*/", at);
        at = end === -1 ? src.length : end + 2;
        continue;
      }
      break;
    }
    // A value is one or more adjacent string literals; anything else is not copy.
    while (at < src.length && (src[at] === "'" || src[at] === '"' || src[at] === "`")) {
      const quote = src[at];
      const from = at + 1;
      let i = from;
      while (i < src.length && src[i] !== quote) i += src[i] === "\\" ? 2 : 1;
      if (i >= src.length) break;
      segments.push(segment(from, i, src.slice(from, i), key));
      at = i + 1;
      while (at < src.length && /\s/.test(src[at])) at += 1;
      if (src[at] === "+") {
        at += 1;
        continue;
      }
      break;
    }
    keyAt.lastIndex = Math.max(keyAt.lastIndex, at);
  }
  const read = segments.map((s) => [s.start, s.end]);
  for (const [from, to] of hangulLiterals(src)) {
    if (read.some(([a, b]) => from < b && a < to)) continue;
    // A quoted object key: it opens an entry and a colon follows it. An operand of a ternary
    // has a colon after it too, and a `?` before it.
    if (/^.\s*:/.test(src.slice(to, to + 40)) && /(?:^|[{,])\s*$/.test(src.slice(Math.max(0, from - 200), from - 1))) continue;
    // A module specifier may be spelled in Hangul and is still a path, not copy.
    if (/(?:\bfrom|\bimport|\bimport\s*\(|\brequire\s*\()\s*$/.test(src.slice(Math.max(0, from - 20), from - 1))) continue;
    segments.push(segment(from, to, src.slice(from, to), `L${src.slice(0, from).split("\n").length}`));
  }
  return segments.sort((a, b) => a.start - b.start);
}

/**
 * The content range of every string literal in `src` that holds Hangul, comments skipped.
 *
 * A single- or double-quoted literal ends on its own line, so a quote that is not a string
 * delimiter (inside a regex literal, an apostrophe in markup text) costs that line and never
 * the rest of the file.
 *
 * A template literal whose placeholders are plain expressions (`${name}님이 승인했습니다.`)
 * is one sentence with placeholders and is returned whole. One whose placeholders hold string
 * literals (`${english ? "Name" : "이름"}: ${value}`) is code that assembles text: its
 * text parts are returned one by one and its placeholders are read as source. A piece of such
 * a template that is only punctuation (the `: ` between two parts, a dash given as a fallback
 * value) is returned with the Korean it joins.
 */
function hangulLiterals(src, base = 0, joinsKorean = false) {
  const out = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === "/" && src[i + 1] === "/") {
      const nl = src.indexOf("\n", i);
      i = nl === -1 ? src.length : nl + 1;
      continue;
    }
    if (c === "/" && src[i + 1] === "*") {
      const end = src.indexOf("*/", i + 2);
      i = end === -1 ? src.length : end + 2;
      continue;
    }
    if (c === "'" || c === '"') {
      const from = i + 1;
      let j = from;
      while (j < src.length && src[j] !== c && src[j] !== "\n") j += src[j] === "\\" ? 2 : 1;
      if (j < src.length && src[j] === c) {
        if (isCopyPiece(src.slice(from, j), joinsKorean)) out.push([base + from, base + j]);
        i = j + 1;
      } else {
        i = from;
      }
      continue;
    }
    if (c === "`") {
      const { end, holes } = templateShape(src, i + 1);
      if (end === -1) {
        i += 1;
        continue;
      }
      if (!holes.some(([a, b]) => /['"`]/.test(src.slice(a, b)))) {
        if (HANGUL.test(src.slice(i + 1, end))) out.push([base + i + 1, base + end]);
      } else {
        const korean = joinsKorean || HANGUL.test(src.slice(i + 1, end));
        let at = i + 1;
        for (const [a, b] of holes) {
          if (isCopyPiece(src.slice(at, a - 2), korean)) out.push([base + at, base + a - 2]);
          out.push(...hangulLiterals(src.slice(a, b), base + a, korean));
          at = b + 1;
        }
        if (isCopyPiece(src.slice(at, end), korean)) out.push([base + at, base + end]);
      }
      i = end + 1;
      continue;
    }
    i += 1;
  }
  return out;
}

/**
 * True for a piece that holds Hangul, and for a piece made only of punctuation when the template
 * around it holds Hangul: that piece is the punctuation of the Korean it joins, while an English
 * word beside it is still not copy.
 */
function isCopyPiece(text, joinsKorean) {
  return HANGUL.test(text) || (joinsKorean && /\S/.test(text) && !/[\p{L}\p{N}]/u.test(text));
}

/**
 * Where the template literal whose body starts at `start` ends, and the range of the source
 * inside each of its `${ }` placeholders. `end` is -1 when the literal never closes.
 */
function templateShape(src, start) {
  const holes = [];
  let i = start;
  while (i < src.length) {
    if (src[i] === "\\") {
      i += 2;
      continue;
    }
    if (src[i] === "`") return { end: i, holes };
    if (src[i] === "$" && src[i + 1] === "{") {
      const from = i + 2;
      let depth = 1;
      let j = from;
      while (j < src.length && depth > 0) {
        const c = src[j];
        if (c === "'" || c === '"') {
          let k = j + 1;
          while (k < src.length && src[k] !== c && src[k] !== "\n") k += src[k] === "\\" ? 2 : 1;
          j = k + 1;
          continue;
        }
        if (c === "`") {
          const inner = templateShape(src, j + 1);
          if (inner.end === -1) return { end: -1, holes };
          j = inner.end + 1;
          continue;
        }
        if (c === "{") depth += 1;
        if (c === "}") depth -= 1;
        j += 1;
      }
      if (depth > 0) return { end: -1, holes };
      holes.push([from, j - 1]);
      i = j;
      continue;
    }
    i += 1;
  }
  return { end: -1, holes };
}

/**
 * SVG: the drawn labels only - the content of `<text>` and `<tspan>`, one segment each.
 *
 * Without this an `.svg` fell through `formatOf` to `text`, whose segment is a whole line -
 * and a rendered diagram is one very long line, so the entire file arrived as a single
 * segment of attribute soup wrapped around the labels. **The failure was silent in the
 * direction nobody checks**: `suspects` scored `font-family` lists as prose, and every rule
 * anchored on `$` could never reach a label, because no label is at the end of that line.
 * `check` read the same files correctly through `stripSvgLines`, so the two engines
 * disagreed about what a diagram even contained and only one of them said so.
 *
 * The element set matches `stripSvgLines` exactly - that agreement is the point.
 */
function segmentsSvg(src) {
  const segments = [];
  const tagRe = /<[^>]*>/g;
  let depth = 0; // open <text>/<tspan> elements
  let cursor = 0;
  let m;
  const emit = (from, to) => {
    const text = src.slice(from, to);
    if (!text.trim()) return;
    const lead = text.length - text.trimStart().length;
    const tail = text.length - text.trimEnd().length;
    segments.push(
      segment(from + lead, to - tail, src.slice(from + lead, to - tail), `T${segments.length + 1}`),
    );
  };
  while ((m = tagRe.exec(src)) !== null) {
    const tag = m[0];
    if (depth > 0) emit(cursor, m.index);
    if (/^<[!?]/.test(tag)) {
      // declarations, comments, CDATA - no element nesting
    } else if (/^<\//.test(tag)) {
      const name = tag.match(/^<\/\s*([A-Za-z0-9:_-]+)/);
      if (name && (name[1] === "text" || name[1] === "tspan")) depth = Math.max(0, depth - 1);
    } else if (!/\/>\s*$/.test(tag)) {
      const name = tag.match(/^<\s*([A-Za-z0-9:_-]+)/);
      if (name && (name[1] === "text" || name[1] === "tspan")) depth += 1;
    }
    cursor = tagRe.lastIndex;
  }
  if (depth > 0) emit(cursor, src.length);
  return segments;
}

function segmentsText(src) {
  const segments = [];
  let offset = 0;
  for (const line of src.split("\n")) {
    if (line.trim()) segments.push(segment(offset, offset + line.length, line, "line"));
    offset += line.length + 1;
  }
  return segments;
}

const EXTRACTORS = {
  json: segmentsJson,
  properties: segmentsProperties,
  fluent: segmentsFluent,
  yaml: segmentsYaml,
  ts: segmentsTsObject,
  html: segmentsHtml,
  svg: segmentsSvg,
  markdown: segmentsMarkdown,
  wireframe: segmentsWireframe,
  text: segmentsText,
};

/**
 * Keys whose values are commentary addressed to whoever maintains the file rather
 * than copy a user reads - a wireframe frame's design notes beside the labels it
 * draws. The glossary's front matter names them, and `check` already exempts them
 * from screen-only bans; `audit` reads the same list so the two agree. Without it a
 * note that says 청크 because it documents chunking is reported as screen copy, and
 * the only way to clear it is to make the note say the wrong thing.
 */
function annotationKeys() {
  return new Set(ruleSet().config?.localeAnnotationKeys ?? []);
}

/**
 * The first match that BEGINS inside the segment, read with the segment's right context.
 *
 * The context is there to be read and never to be reported: a hit that starts past the
 * segment's own text belongs to whatever segment comes next, and returning it here would
 * count the same sentence twice. A hit that starts inside and runs on into the context is
 * kept - that is one phrase interrupted by a code span, which is what the reader sees.
 */
function matchSegment(re, seg) {
  const text = seg.after ? seg.text + seg.after : seg.text;
  re.lastIndex = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index < seg.text.length) return m;
    if (!re.global) break;
    if (re.lastIndex === m.index) re.lastIndex += 1;
  }
  return null;
}

/**
 * Whether a project exception releases a hit.
 *
 * <p>The exception has to COVER the match - the same segment is not enough. `PER-001 시스템
 * 가동율` is a requirement title quoted from a client's document and keeps that document's
 * spelling; a second, genuine 가동율 later in the same cell is still a defect.
 */
function releasedBy(rule, seg, m) {
  if (!rule.except?.length) return false;
  const text = seg.after ? seg.text + seg.after : seg.text;
  for (const ex of rule.except) {
    ex.re.lastIndex = 0;
    for (let e = ex.re.exec(text); e; e = ex.re.exec(text)) {
      if (e.index <= m.index && m.index < e.index + e[0].length) return true;
      if (!ex.re.global) break;
      if (ex.re.lastIndex === e.index) ex.re.lastIndex += 1;
    }
  }
  return false;
}

function readSegments(entry) {
  const src = readFileSync(isAbsolute(entry.file) ? entry.file : join(ROOT, entry.file), "utf8");
  const segments = EXTRACTORS[entry.format](src);
  const ranges = annotationRanges(src, annotationKeys());
  if (ranges.length) {
    for (const seg of segments) {
      seg.annotation = ranges.some(([start, end]) => seg.start >= start && seg.start < end);
    }
  }
  return { src, segments };
}

// ─────────────────────────────────────────────────────────────────────────────
// Korean particle agreement
// ─────────────────────────────────────────────────────────────────────────────

/** True when the last character is a Hangul syllable with a final consonant (받침). */
function hasFinalConsonant(word) {
  const chars = [...word];
  for (let i = chars.length - 1; i >= 0; i -= 1) {
    const code = chars[i].codePointAt(0);
    if (code >= 0xac00 && code <= 0xd7a3) return (code - 0xac00) % 28 !== 0;
    if (/[0-9A-Za-z]/.test(chars[i])) {
      // A Latin/digit tail agrees by how it is read aloud; these are the endings that
      // are pronounced with a final consonant in Korean.
      return /[013678lmnLMN]$/.test(chars[i]) || /[a-zA-Z]/.test(chars[i]);
    }
    if (/[)\]}"'’”]/.test(chars[i])) continue;
    return false;
  }
  return false;
}

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// ─────────────────────────────────────────────────────────────────────────────
// Rule loading - the merged glossary and the style-rule packs
// ─────────────────────────────────────────────────────────────────────────────

const HANGUL = /[가-힣]/;
// `%1$s` is Android's positional form of `%s`; a strings.xml value made only of those and a
// separator (`%1$s ~ %2$s`) is a template, not an untranslated string. A Fluent placeable is
// written with spaces inside the braces and a sigil: a variable (`{ $count }`), a term (`{ -app }`),
// a message or one of its attributes (`{ menu.title }`).
const PLACEHOLDER = /\{\{[^}]+\}\}|\{[0-9A-Za-z_.]+\}|\{[ \t]*[$-]?[A-Za-z][\w-]*(?:\.[A-Za-z][\w-]*)?[ \t]*\}|\$\{[^}]+\}|%(\d+\$)?[sd]/g;

// A step that prints warnings and exits 0 reads as clean in the sweep summary, which is the
// only part of the output a reader reaches on a long run. Each command records what it warned
// about here so the summary can say so.
let LAST_WARNINGS = 0;

// The lens judges nothing and always exits 0, so its candidates are counted apart from the
// warnings: the sweep's summary names them as reading still owed, never as a clean step.
let LAST_LENS_CANDIDATES = 0;

/**
 * A file path a reader can act on, relative to the run's root.
 *
 * A basename is not a location: two catalogues both called `i18n.ts` produce
 * findings nobody can attribute, and a report whose location is ambiguous
 * sends its reader at the wrong file. A path outside the root keeps the
 * spelling it arrived with, since a `../../..` chain says less than the
 * absolute one.
 */
function shortPath(file) {
  const rel = relative(ROOT, resolve(ROOT, file));
  return rel && !rel.startsWith("..") ? rel : file;
}

let RULE_SET = null;

/** Merged glossary rule set (base + project), loaded once. */
function ruleSet() {
  RULE_SET ??= loadRuleSet({ startDir: ROOT });
  return RULE_SET;
}

let RULE_PACKS = null;

/**
 * Style-rule packs (skill base pack + project pack), loaded once.
 *
 * The scopes are the project glossary's `audit.domains` and `.claude/l10n.json`'s `ruleScopes`
 * together, so the declaration that loads a field's glossary table also loads that field's
 * sentence rules, and a project that declared the scope in `ruleScopes` keeps it.
 */
function rulePacks() {
  const scopes = [...new Set([...(CONFIG.ruleScopes ?? []), ...(ruleSet().config?.domains ?? [])])];
  RULE_PACKS ??= loadRulePacks({ root: ROOT, scopes });
  return RULE_PACKS;
}

/**
 * The glossary rules as audit bans. Levels and per-file thresholds carry over
 * from the glossary tables; `screenOnly` rules apply only to kinds whose
 * register is "screen" - a design document has to be able to name the thing it
 * specifies.
 */
/** Built-in checks the project glossary switched off, shared with `check`. */
function disabledChecks() {
  return ruleSet().disabledChecks ?? new Map();
}

function glossaryBans() {
  return ruleSet().rules.map((r) => ({
    re: r.pattern,
    term: r.source,
    correct: r.suggestion || "(no replacement given)",
    label: r.label,
    level: r.level,
    threshold: r.threshold,
    screenOnly: r.screenOnly === true,
    originalScript: isOriginalScriptBan(r),
  }));
}

/**
 * Every Korean word this tool's rule sources are capable of writing into a file.
 *
 * A particle after one of these can be judged exactly: the word is a noun the rules put
 * there, so the syllable before the particle is a word boundary by construction. That
 * removes the ambiguity that forces the general check to stay narrow - 경로 and 초과 are
 * unjudgeable in running text, but 아이디 followed by 은 is unambiguously wrong when the
 * rules are what produced 아이디.
 *
 * This is the check that catches 사용자명은 → 아이디은.
 */
function replacementNouns() {
  const words = new Set();
  const add = (v) => {
    if (typeof v !== "string") return;
    // A replacement may be a phrase ("시스템 내역") or a slash-separated pair
    // ("대행사 내역 / 시스템 내역"). Both carry particles on their final syllable, so
    // split the alternatives and keep each - skipping phrases outright is what let
    // `시스템 내역를` through: the swap changed 장부(vowel-final) to 내역(consonant-final)
    // and nothing re-checked the particle.
    for (const part of v.split(/[/·,]/)) {
      const w = part.trim();
      if (!w || !/[가-힣]$/.test(w)) continue;
      if (w.length < 2) continue;
      words.add(w);
    }
  };
  for (const r of rulePacks().active) add(r.replace);
  for (const r of ruleSet().rules) add(r.suggestion);
  for (const t of ruleSet().terms.values()) add(t.korean);
  return [...words].sort((a, b) => b.length - a.length);
}

// All wrong noun+particle forms are literal strings, so they compile into ONE
// alternation tested once per segment. Compiling a regex per noun per particle
// inside the segment loop made the audit's runtime quadratic in the rule count,
// and the merged glossary carries several times the nouns the old term file did.
let WRONG_FORMS = null; // wrong form → corrected form
let WRONG_FORMS_RE = null;

function buildWrongForms() {
  WRONG_FORMS = new Map();
  for (const noun of replacementNouns()) {
    const hasFinal = hasFinalConsonant(noun);
    for (const { afterConsonant, afterVowel } of PARTICLE_CHECKS) {
      const wrong = hasFinal ? afterVowel : afterConsonant;
      const right = hasFinal ? afterConsonant : afterVowel;
      if (wrong === right) continue;
      // ㄹ-final nouns take 로, not 으로 - the pair above already has that backwards.
      if (afterConsonant === "으로" && (noun.codePointAt(noun.length - 1) - 0xac00) % 28 === 8) continue;
      WRONG_FORMS.set(noun + wrong, noun + right);
    }
  }
  // Longest alternative first, so a phrase noun wins over a bare noun it contains.
  const alts = [...WRONG_FORMS.keys()].sort((a, b) => b.length - a.length).map(escapeRegex);
  WRONG_FORMS_RE = alts.length ? new RegExp(`(?:${alts.join("|")})(?![가-힣])`, "g") : null;
}

/** Particles disagreeing with a noun the rules wrote. */
function replacedWordParticleErrors(text) {
  if (WRONG_FORMS === null) buildWrongForms();
  if (!WRONG_FORMS_RE) return [];
  const found = [];
  WRONG_FORMS_RE.lastIndex = 0;
  let m;
  while ((m = WRONG_FORMS_RE.exec(text))) {
    found.push({ wrong: m[0], correct: WRONG_FORMS.get(m[0]) });
  }
  return found;
}

// ─────────────────────────────────────────────────────────────────────────────
// Audit checks
// ─────────────────────────────────────────────────────────────────────────────

/**
 * A value that carries no Hangul at all in a Korean catalogue is an untranslated
 * leftover - unless it is a proper noun, an identifier, or pure punctuation/markup,
 * which this filter lets through. Proper nouns come from the glossary's
 * 원문 유지 용어 tables plus the project config's own list.
 */
function properNouns() {
  return [...ruleSet().keepOriginal, ...(CONFIG.properNouns ?? [])];
}

function looksUntranslated(text) {
  // A JSON catalogue may store Hangul as `\uXXXX`; decode before judging or every such
  // value reads as untranslated English.
  const decoded = text.replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  if (HANGUL.test(decoded)) return false;
  for (const p of CONFIG.samplePatterns ?? []) if (new RegExp(p).test(decoded.trim())) return false;
  let bare = decoded.replace(PLACEHOLDER, "").trim();
  for (const noun of properNouns()) bare = bare.replaceAll(noun, "");
  bare = bare.replace(/©\s*\d{4}/g, "").trim();
  // A hex colour is a value nobody translates; a deck's palette table is a `ts` catalogue as
  // far as the extractor can tell, and its eleven part colours read as eleven untranslated words.
  if (/^#?[0-9A-Fa-f]{6}([0-9A-Fa-f]{2})?$/.test(bare)) return false;
  if (!bare) return false;
  if (!/[A-Za-z]/.test(bare)) return false;
  if (bare.length < 2) return false;
  // Identifiers, URLs, codes and single tokens are legitimately left in English.
  if (/^[A-Z][A-Z0-9_]*$/.test(bare)) return false;
  if (/^[a-z][a-zA-Z0-9]*$/.test(bare) && !bare.includes(" ")) return false;
  if (/^https?:\/\//.test(bare)) return false;
  if (/^[\w.-]+@[\w.-]+$/.test(bare)) return false;
  if (/^[A-Za-z0-9\s.+#/-]{1,3}$/.test(bare)) return false;
  return true;
}

/**
 * Particles that disagree with the counter word in front of them.
 *
 * Scope is deliberately narrow: only a particle directly after a **number and a counter
 * word** is judged. Korean writes particles attached to the preceding word with no
 * space, so in general text there is no way to tell a particle from a noun that merely
 * ends in the same syllable - `경로`, `초과`, `차이`, `국가`, `단가` all end in one, and
 * checking every value flagged them by the hundred while finding two real defects.
 * A checker that is wrong nine times out of ten trains its reader to skip the output,
 * and the real defect goes with it.
 *
 * After a counter the reading is unambiguous, which is also where the defects are: a
 * quantity gets edited, the counter changes, and the particle is left behind.
 */
const COUNTERS = ["대", "개", "명", "건", "일", "원", "회", "번", "줄", "칸", "행", "쪽", "곳", "장", "부"];

const PARTICLE_CHECKS = [
  { afterConsonant: "이", afterVowel: "가" },
  { afterConsonant: "을", afterVowel: "를" },
  { afterConsonant: "과", afterVowel: "와" },
  { afterConsonant: "으로", afterVowel: "로" },
  { afterConsonant: "은", afterVowel: "는" },
];

function particleErrors(text) {
  const found = [...replacedWordParticleErrors(text)];
  const counters = COUNTERS.join("");
  for (const { afterConsonant, afterVowel } of PARTICLE_CHECKS) {
    for (const [particle, expectFinal] of [
      [afterConsonant, true],
      [afterVowel, false],
    ]) {
      // A digit or a closed placeholder, then a counter, then the particle.
      const re = new RegExp(`(?:[0-9]|\\}\\})\\s*([${counters}])${particle}(?![가-힣])`, "g");
      let m;
      while ((m = re.exec(text))) {
        const code = m[1].codePointAt(0) - 0xac00;
        const hasFinal = code % 28 !== 0;
        if (afterConsonant === "으로" && code % 28 === 8) continue; // ㄹ-final takes 로
        if (hasFinal !== expectFinal) {
          found.push({ wrong: m[1] + particle, correct: m[1] + (hasFinal ? afterConsonant : afterVowel) });
        }
      }
    }
  }
  return found;
}

// ─────────────────────────────────────────────────────────────────────────────
// Commands
// ─────────────────────────────────────────────────────────────────────────────

// Colour only where a person is looking. Through a pipe - the write-time hook, a `$(…)`, a log -
// the escapes are noise in the report that reaches the reader, and the reader is then an agent
// parsing `[error]` out of `\x1b[31m`.
const COLOR = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;
const paint = (code) => (s) => (COLOR ? `\x1b[${code}m${s}\x1b[0m` : String(s));
const C = {
  dim: paint(2),
  bold: paint(1),
  red: paint(31),
  green: paint(32),
  yellow: paint(33),
  cyan: paint(36),
};

function cmdList(opts) {
  const entries = discover({ ...opts, docFallback: true, command: "list" });
  if (opts.json) {
    console.log(JSON.stringify(entries, null, 2));
    return 0;
  }
  let current = null;
  for (const e of entries) {
    if (e.kind !== current) {
      current = e.kind;
      // The synthetic `docs` kind of the no-declaration fallback has no entry to label it.
      console.log(`\n${C.bold(CONFIG.kinds[e.kind]?.label ?? "Documents (no declaration)")} ${C.dim(`(${e.kind})`)}`);
    }
    console.log(`  ${e.file}`);
  }
  console.log(`\n${entries.length} files`);
  return 0;
}

function cmdStats(opts) {
  requireKinds();
  const rows = [];
  for (const kind of Object.keys(CONFIG.kinds)) {
    for (const lang of CONFIG.languages) {
      const entries = discover({ kind, lang });
      if (!entries.length) continue;
      let segments = 0;
      let chars = 0;
      for (const entry of entries) {
        const { segments: segs } = readSegments(entry);
        segments += segs.length;
        chars += segs.reduce((a, s) => a + s.text.length, 0);
      }
      rows.push({ kind, lang, files: entries.length, segments, chars });
    }
  }
  if (opts.json) {
    console.log(JSON.stringify(rows, null, 2));
    return 0;
  }
  console.log(`\n${"kind".padEnd(12)}${"lang".padEnd(6)}${"files".padStart(7)}${"strings".padStart(9)}${"chars".padStart(10)}`);
  console.log("─".repeat(42));
  for (const r of rows) {
    console.log(
      `${(CONFIG.kinds[r.kind].label ?? r.kind).padEnd(12)}${r.lang.padEnd(6)}${String(r.files).padStart(6)}${String(r.segments).padStart(8)}${String(r.chars).padStart(10)}`,
    );
  }
  return 0;
}

function buildMatcher(pattern, useRegex) {
  return useRegex ? new RegExp(pattern, "g") : new RegExp(escapeRegex(pattern), "g");
}

function cmdGrep(pattern, opts) {
  const re = buildMatcher(pattern, opts.regex);
  const entries = discover({ ...opts, docFallback: true, command: "grep" });
  const hits = [];
  for (const entry of entries) {
    const { src, segments } = readSegments(entry);
    for (const seg of segments) {
      if (!matchSegment(re, seg)) continue;
      hits.push({
        file: entry.file,
        kind: entry.kind,
        key: seg.key,
        text: seg.text,
        line: src.slice(0, seg.start).split("\n").length,
      });
    }
  }
  if (opts.json) {
    console.log(JSON.stringify(hits, null, 2));
    return hits.length ? 0 : 1;
  }
  let currentFile = null;
  for (const hit of hits) {
    if (hit.file !== currentFile) {
      currentFile = hit.file;
      console.log(`\n${C.cyan(hit.file)}`);
    }
    re.lastIndex = 0;
    const shown = hit.text.replace(re, (m) => C.yellow(m));
    console.log(`  ${C.dim(`${hit.line}:`)} ${C.bold(hit.key)}  ${shown}`);
  }
  console.log(`\n${hits.length} hits · ${new Set(hits.map((h) => h.file)).size} files`);
  return hits.length ? 0 : 1;
}

/** A rewrite must carry every placeholder through untouched. */
function placeholdersIntact(before, after) {
  const a = (before.match(PLACEHOLDER) ?? []).sort();
  const b = (after.match(PLACEHOLDER) ?? []).sort();
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

// ─────────────────────────────────────────────────────────────────────────────
// Style-rule pack commands - portable Korean copy rules with self-verification
// ─────────────────────────────────────────────────────────────────────────────

/**
 * The reading lens, as one matcher - `references/lens.txt`, a single broad alternation.
 *
 * Read here so `rules --test` can assert that a rule's family is one the lens can surface.
 * Missing or unreadable, the assertion is skipped rather than failed: the lens is a reading
 * aid and a pack must still be testable without it.
 */
function readLens() {
  try {
    const src = readFileSync(join(dirname(SCRIPT_PATH), "..", "references", "lens.txt"), "utf8").trim();
    return src ? new RegExp(src, "g") : null;
  } catch {
    return null;
  }
}

/** `references/lens-cases.json`, or null when absent or unreadable (the lens check is then skipped). */
function readLensCases() {
  try {
    return JSON.parse(readFileSync(join(dirname(SCRIPT_PATH), "..", "references", "lens-cases.json"), "utf8"));
  } catch {
    return null;
  }
}

function ruleMatchers(rule) {
  // Pack files may write bare regex source or `/…/` delimiters; both compile to the
  // same matcher, so a rule behaves identically in `rules`, `rules --test` and `audit`.
  return rule.find.map((p) => {
    const delimited = p.length > 2 && p.startsWith("/") && p.endsWith("/");
    return new RegExp(delimited ? p.slice(1, -1) : p, "g");
  });
}

/**
 * `references/lens.txt` is the regex; `reading-lens.md`'s family tables are what a person
 * reads. Two places holding one truth drift - widening one and not the other is how the
 * document came to promise stems the lens did not carry. Compared here so `rules --test`
 * says which side is short.
 */
function lensDrift() {
  const dir = join(dirname(SCRIPT_PATH), "..", "references");
  let src, doc;
  try {
    src = readFileSync(join(dir, "lens.txt"), "utf8").trim();
    doc = readFileSync(join(dir, "reading-lens.md"), "utf8");
  } catch {
    return null;
  }
  const section = doc.split(/## The lens [—-] stems by family/)[1]?.split("### ")[0];
  if (!section) return null;
  const inDoc = new Set();
  for (const line of section.split("\n")) {
    // A family may explain itself after a spaced hyphen (an em dash in older text); that prose is not an entry, and read as
    // one it becomes a phantom the lens can never satisfy.
    const body = line.trim().replace(/^\*\*[^*]+\*\* /, "").split(/ [—-] /)[0];
    if (!body || body.startsWith("**")) continue;
    for (const term of body.split("·")) if (term.trim()) inDoc.add(term.trim().replace(/`/g, ""));
  }
  // `붙[는들]` in the regex stands for 붙는 and 붙들 in the table. A range or a negated class
  // (`[가-힣]` in a lookbehind) is a guard, not a list of spellings, and stays as written.
  const expand = (alt) => {
    const m = /^(.*?)\[([^\]\-^]+)\](.*)$/.exec(alt);
    return m ? [...m[2]].map((c) => m[1] + c + m[3]) : [alt];
  };
  const inLens = new Set(src.slice(1, -1).split("|").flatMap(expand).map((x) => x.trim()));
  return {
    docOnly: [...inDoc].filter((x) => !inLens.has(x)),
    lensOnly: [...inLens].filter((x) => !inDoc.has(x)),
  };
}

/**
 * Verify every pack rule against its own examples.
 *
 * A sweep rule is only as safe as the near-misses it refuses. `텀` must catch a bare
 * term but never 커스텀 / 시스템 / 아이템, and the only way to keep that true as rules
 * accumulate is to make each rule state its own counter-examples and check them.
 * All pack rules are tested, opted-in or not - a broken rule is broken for the
 * next project even when this one does not run it.
 */
/**
 * What a rule may assume about the segment it is handed.
 *
 * **A wrong boundary is a wrong verdict from a right rule, and it has no symptom of its
 * own.** A wireframe run split at `<b>` handed `무엇에 동의했는가` to the name-slot rule as
 * a whole line, so a correct sentence was reported as an error - and everything visible
 * pointed at the rule, which is the thing that would have been loosened. Two rules and one
 * board later, the extractor was the fault both times.
 *
 * So the boundaries are asserted here, beside the rules, in the command that already runs
 * before every sweep. Each case states the source and the segments it must yield, in
 * order; the offsets are checked against the source as well, because a segment that reads
 * right and points wrong corrupts the file the day somebody applies a rewrite.
 */
const EXTRACTOR_CASES = [
  {
    what: "fluent: a message, a term and a placeable are read, a comment and an id are not",
    of: () => segmentsFluent,
    src: "# Home\nhome-title = 최근 파일\n-app = PACS Card Printer\nmenu-quit = { -app } 종료\ncopy-name = { $name } 복사본\n",
    want: ["최근 파일", "PACS Card Printer", "{ -app } 종료", "{ $name } 복사본"],
    wantKeys: ["home-title", "-app", "menu-quit", "copy-name"],
  },
  {
    // The selector, the variant keys and the closing brace are syntax. Read as text, `[one]` would
    // open every variant and no rule anchored on the start of a label would reach one.
    what: "fluent: the variants of a select expression are read, each under its own key",
    of: () => segmentsFluent,
    src: "selection-count = { $count ->\n        [one] 개체 1개 선택\n       *[other] 개체 { $count }개 선택\n    }\nnext = 다음\n",
    want: ["개체 1개 선택", "개체 { $count }개 선택", "다음"],
    wantKeys: ["selection-count[one]", "selection-count[other]", "next"],
    loud: ["^개체 1개 선택$", "개 선택$"],
  },
  {
    what: "fluent: a value that goes on is not the end of a label, and an attribute has its own key",
    of: () => segmentsFluent,
    src: "summary = { -app } · { $count ->\n    [one] 개체 1개\n   *[other] 개체 { $count }개\n}\nhint =\n    첫 줄입니다.\n    둘째 줄입니다.\n    .title = 도움말\n",
    want: ["{ -app } ·", "개체 1개", "개체 { $count }개", "첫 줄입니다.", "둘째 줄입니다.", "도움말"],
    wantKeys: ["summary", "summary[one]", "summary[other]", "hint", "hint", "hint.title"],
    wantAfter: [" ", "", "", "\n둘째 줄입니다.", "", ""],
    silent: ["첫 줄입니다\\.$", "·$"],
    loud: ["둘째 줄입니다\\.$", "^도움말$"],
  },
  {
    // The extension belongs to FreeMarker templates as well. Read as a catalogue, a template
    // yields no values at all and the sweep over it says clean.
    what: "fluent: a file that is not a catalogue is refused",
    of: () => segmentsFluent,
    src: "<#if user??>\n  <p>안녕하세요</p>\n</#if>\n",
    throws: "opens no message, term or comment",
  },
  {
    what: "fluent: text under no message is refused",
    of: () => segmentsFluent,
    src: "# 머리말\n    떠 있는 줄\n",
    throws: "is indented under no message",
  },
  {
    what: "yaml: quoted and plain values are read, a key and a comment are not",
    of: () => segmentsYaml,
    src: "mon: \"모니터링\"\nmon/dashboard: \"대시보드\"\n# note\nplain: 실시간 상태 # trailing\nsingle: '카드 사용 횟수'\nempty: \"\"\n",
    want: ["모니터링", "대시보드", "실시간 상태", "카드 사용 횟수"],
    wantKeys: ["mon", "mon/dashboard", "plain", "single"],
    loud: ["^모니터링$", "실시간 상태$"],
    silent: ["note", "trailing", "mon"],
  },
  {
    what: "yaml: a nested mapping gives its path as the key, and a block scalar its lines",
    of: () => segmentsYaml,
    src: "menu:\n  file:\n    open: \"열기\"\n  edit: 편집\nhelp: |\n  첫 줄입니다.\n  둘째 줄입니다.\nlist:\n  - \"하나\"\n  - 둘\n",
    want: ["열기", "편집", "첫 줄입니다.", "둘째 줄입니다.", "하나", "둘"],
    wantKeys: ["menu.file.open", "menu.edit", "help", "help", "list[0]", "list[1]"],
    wantAfter: ["", "", "\n둘째 줄입니다.", "", "", ""],
  },
  {
    what: "yaml: a form the reader does not know is refused, not skipped",
    of: () => segmentsYaml,
    src: "labels: { open: \"열기\", save: \"저장\" }\n",
    throws: "a YAML form the catalogue reader does not read",
  },
  {
    what: "yaml: a mapping inside a list is refused",
    of: () => segmentsYaml,
    src: "items:\n  - name: 값\n",
    throws: "a mapping inside a list",
  },
  {
    what: "wireframe: emphasis inside a sentence does not cut the sentence",
    of: () => segmentsWireframe,
    src: "const a = '앱이 고정하는 것은 <b>무엇에 동의했는가</b>인 범위 셋뿐이다.<br>' +\n  '<b>범위 셋은 각각 켜고 끈다.</b> 사진을 붙일 수 없다.';",
    want: [
      "앱이 고정하는 것은 <b>무엇에 동의했는가</b>인 범위 셋뿐이다.",
      "<b>범위 셋은 각각 켜고 끈다.</b> 사진을 붙일 수 없다.",
    ],
  },
  {
    // A rule that judges a line ends its pattern on `$`. Leave the closing tag on the
    // tail and the bolded heading - the very thing those rules are written for - stops
    // reaching them, silently and in the direction nobody checks.
    what: "wireframe: a fully bold line comes back as one line with the emphasis stripped",
    of: () => segmentsWireframe,
    src: "const a = '<b>언제 무엇을 잃는가</b><br>' + '남은 날을 적는다.';",
    want: ["언제 무엇을 잃는가", "남은 날을 적는다."],
  },
  {
    what: "wireframe: whitespace inside the emphasis is stripped too",
    of: () => segmentsWireframe,
    src: "const a = '<strong> 어디에 기대는가 </strong><br>' + '조건을 적는다.';",
    want: ["어디에 기대는가", "조건을 적는다."],
  },
  {
    what: "wireframe: a tag with attributes and a code span are still boundaries",
    of: () => segmentsWireframe,
    src: "const a = '<span class=\"open\">OPEN:</span> 보관해야 하는지.<br>' +\n  '<code>refusePhoto</code>를 먼저 묻는다.';",
    want: ["보관해야 하는지.", "를 먼저 묻는다."],
    // `<br>` ends a line and the literal ends a value: both runs end where the reader's
    // text ends, so a rule anchored on that end still reaches it.
    wantAfter: ["", ""],
  },
  {
    what: "wireframe: emphasis whose pair sits outside splits as before",
    of: () => segmentsWireframe,
    src: "const a = '<b>고를 수 있는 형태는 <code>x</code> 이 이름을 가진 둘뿐이다</b> 끝.';",
    want: ["고를 수 있는 형태는", "이 이름을 가진 둘뿐이다", "끝."],
    // The first run stops at `<code>` in the middle of its own sentence, so it carries
    // the boundary that is really there rather than looking like the end of a label.
    wantAfter: [" ", "", ""],
  },
  {
    // A content module written through a localising helper has no `key: "value"` at all: every
    // sentence is an argument. Read as an object alone it yields nothing, and `rules` then
    // prints `0 errors · 1 files` over copy no rule saw.
    what: "ts: Korean passed as a call argument or an array element is read, the English beside it is not",
    of: () => segmentsTsObject,
    src: "export const p = { title: 'Report', summary: l('값을 저장합니다.', 'Saves the value.'), tags: ['전력', 'grid'] };",
    want: ["Report", "값을 저장합니다.", "전력"],
  },
  {
    what: "ts: an object value is read once, and a quoted key and a comment are not copy",
    of: () => segmentsTsObject,
    src: "const ko = {\n  '저장 버튼': '저장',\n  // '주석의 문구'\n  note: t('안내') + '입니다',\n};",
    want: ["저장", "안내", "입니다"],
  },
  {
    // Read lazily, a quoted key ran from the first array element to the colon of the ternary
    // below it, and the copy between them was dropped as part of a key.
    what: "ts: a ternary's colon makes neither operand a key and hides no literal above it",
    of: () => segmentsTsObject,
    src: "const line = ['생각을 나눕니다.', '구조를 설계합니다.'][page];\nconst tone = odd ? 'yellow' : 'blue';\nconst label = saved ? '저장됨' : '저장';",
    want: ["생각을 나눕니다.", "구조를 설계합니다.", "저장됨", "저장"],
  },
  {
    what: "ts: a template with plain placeholders is one sentence, one that holds strings is read part by part",
    of: () => segmentsTsObject,
    src: "const a = `${name}님이 승인했습니다.`;\nconst b = `${english ? 'Name' : '이름'}: ${value || '-'} 님`;",
    want: ["${name}님이 승인했습니다.", "이름", ": ", "-", " 님"],
  },
  {
    // Read part by part, the fallback dash stopped being read although the template read whole
    // had shown it to the rule that bans the character.
    what: "ts: punctuation a Korean template assembles is read with it, the English beside it is not",
    of: () => segmentsTsObject,
    src: "const line = `${english ? 'Organization' : '회사·기관'}: ${organization || '\u2014'}`;\nconst path = `${base}/${english ? 'en' : 'ko'}`;",
    want: ["회사·기관", ": ", "\u2014"],
  },
  {
    what: "ts: a module specifier spelled in Hangul is a path, not copy",
    of: () => segmentsTsObject,
    src: "import a from './문구-목록';\nconst b = await import('./화면');\nconst c = t('화면을 엽니다.');",
    want: ["화면을 엽니다."],
  },
  {
    what: "markdown: front matter opening on the first line is excluded",
    of: () => segmentsMarkdown,
    src: "---\ntitle: 안전 점검\n키워드: 작업허가\n---\n\n본문이 여기서 시작한다.\n",
    want: ["본문이 여기서 시작한다."],
  },
  {
    // The pair-off defect: with three body rules the old pattern held 1↔2 and left 3
    // alone, so 둘째 문단 vanished while 첫째 · 셋째 stayed. Two of three surviving is
    // what made it invisible - the file still had text under the rules.
    what: "markdown: a horizontal rule in the body does not swallow the sentences between",
    of: () => segmentsMarkdown,
    src: "첫째 문단이다.\n\n---\n\n둘째 문단이다.\n\n---\n\n셋째 문단이다.\n\n---\n\n넷째 문단이다.\n",
    want: ["첫째 문단이다.", "둘째 문단이다.", "셋째 문단이다.", "넷째 문단이다."],
  },
  {
    // Front matter and body rules in one file - the shape every document here has.
    what: "markdown: front matter is excluded and the rules after it keep their text",
    of: () => segmentsMarkdown,
    src: "---\ntitle: 안전 점검\n---\n\n머리말 뒤 첫 문장이다.\n\n---\n\n가로줄 뒤 문장이다.\n",
    want: ["머리말 뒤 첫 문장이다.", "가로줄 뒤 문장이다."],
  },
  {
    // A `---` that never closes is not front matter. Holding from it to end of file
    // would empty the document, which is the same silence in a louder form.
    what: "markdown: an unclosed opening line is not front matter",
    of: () => segmentsMarkdown,
    src: "---\n\n닫는 줄이 없는 문서다.\n",
    want: ["닫는 줄이 없는 문서다."],
  },
  {
    // The vacuous-lookahead defect. 「W17에 있어」 is 있다 + the connective -어, and the
    // ban on 「~에 있어서」 declines on the space that follows - a space the segment used
    // to trim off its tail, leaving the lookahead nothing to read and nothing to decline
    // on. Reported as a 번역투 in a sentence that has none.
    what: "markdown: a sentence cut off by a code span carries its following text",
    of: () => segmentsMarkdown,
    src: "제출 현황(G-14)이 W17에 있어 `StatutoryReport`\n",
    want: ["제출 현황(G-14)이 W17에 있어"],
    wantAfter: [" "],
    silent: ["에 있어(?![야도\\s])서?"],
  },
  {
    what: "markdown: the body continuing after a code span is that following text",
    of: () => segmentsMarkdown,
    src: "값은 `x` 뒤에 온다.\n",
    want: ["값은", "뒤에 온다."],
    wantAfter: ["     뒤에 온다.", ""],
  },
  {
    // The other direction, on the same path: giving a rule its context must not stop it
    // catching what it is for. A green rule that no longer fires is the failure this
    // whole harness exists to make visible.
    what: "markdown: real translation-ese is still caught",
    of: () => segmentsMarkdown,
    src: "이 점에 있어서 두 값이 다르다.\n",
    want: ["이 점에 있어서 두 값이 다르다."],
    wantAfter: [""],
    loud: ["에 있어(?![야도\\s])서?"],
  },
  {
    // The region has to be invisible to a sweep and the prose around it has to stay
    // visible, or the marker trades one silence for a bigger one. `silent`/`loud` prove
    // both directions with the same pattern - the clause inside is not reported and the
    // author's own sentence after the close still is.
    what: "markdown: a quoted span is skipped and the body after it stays",
    of: () => segmentsMarkdown,
    src:
      "앞 문단이 있다.\n" +
      "<!-- l10n:quote 제안요청서 원문 -->\n" +
      "이 점에 있어서 원문이 그렇게 적었다.\n" +
      "<!-- l10n:/quote -->\n" +
      "이 점에 있어서 우리가 쓴 문장이다.\n",
    want: ["앞 문단이 있다.", "이 점에 있어서 우리가 쓴 문장이다."],
    loud: ["우리가 쓴"],
    silent: ["원문이 그렇게"],
  },
  {
    // The whole point of the SVG extractor: a rule anchored on `$` has to be able to reach a
    // label. Read as one line of markup - which is what a rendered diagram is - no label sits
    // at the end of anything, so every such rule would report 0 and the 0 would read as clean
    // (references/cases.md). `loud` proves the anchor lands; `silent` proves the attribute
    // soup is not prose.
    what: "SVG: only rendered labels become segments; markup does not",
    of: () => segmentsSvg,
    src:
      '<svg xmlns="http://www.w3.org/2000/svg" font-family="\'Inter\',system-ui,sans-serif">' +
      '<rect x="4" y="4"/><text x="40" y="52">갱신이 지나는 길</text>' +
      '<text x="40" y="80"><tspan>적재 큐 · 유입 조절</tspan></text></svg>',
    want: ["갱신이 지나는 길", "적재 큐 · 유입 조절"],
    loud: ["[가-힣]+[이가]\\s*(지나는|바뀌는)\\s*길$"],
    silent: ["font-family", "sans-serif"],
  },
  {
    // Closing the region must hand the rest of the file back. A greedy match would run to
    // the last close in the document and swallow every commentary paragraph between two
    // quotations - silently, which is the failure mode this marker exists to avoid.
    what: "markdown: the body between two quoted spans survives",
    of: () => segmentsMarkdown,
    src:
      "<!-- l10n:quote 첫 인용 -->\n" +
      "첫 원문이다.\n" +
      "<!-- l10n:/quote -->\n" +
      "가운데 검토 의견이다.\n" +
      "<!-- l10n:quote 둘째 인용 -->\n" +
      "둘째 원문이다.\n" +
      "<!-- l10n:/quote -->\n",
    want: ["가운데 검토 의견이다."],
  },
  {
    // A speaker script is the repository's own writing, so unlike a quotation it is read in
    // full; it is only flagged, so that the bans keeping a name in its original script stand
    // down on it. The sentence after the close is ordinary prose again, flag and all.
    what: "markdown: a spoken span is read in full and flagged, and the body after it is not",
    of: () => segmentsMarkdown,
    src:
      "<!-- l10n:spoken 발표 대본 -->\n" +
      "도커 컨테이너로 배포합니다.\n" +
      "<!-- l10n:/spoken -->\n" +
      "Docker 컨테이너로 배포한다.\n",
    want: ["도커 컨테이너로 배포합니다.", "Docker 컨테이너로 배포한다."],
    wantSpoken: [true, false],
    loud: ["도커"],
  },
  {
    // A document that explains a marker shows it in a code fence, often the opening line alone.
    // That is an example of the marker and opens nothing: read as a real one, it would hold or
    // flag every sentence after the fence and report an unclosed region the author never wrote.
    what: "markdown: a marker shown in a code fence opens no span",
    of: () => segmentsMarkdown,
    src:
      "```markdown\n" +
      "<!-- l10n:quote 예시 -->\n" +
      "<!-- l10n:spoken 예시 -->\n" +
      "```\n" +
      "이 점에 있어서 우리가 쓴 문장이다.\n",
    want: ["이 점에 있어서 우리가 쓴 문장이다."],
    wantSpoken: [false],
    loud: ["우리가 쓴"],
  },
];

/**
 * The contexts real text puts around a sentence, for judging a miss example.
 *
 * Only punctuation and whitespace: appending a full stop or a closing bracket puts the
 * example where the pack's own patterns expect to find it (`[.<\s]` · `[.?]` · `[.—]` ·
 * `[,)]` · `[.,—>]`), and the leading sentence supplies what a pattern needs in front.
 * **A particle is deliberately absent** - appending 을 or 이 would make a different
 * sentence, and a rule firing on a sentence nobody wrote is a false alarm, not a finding.
 */
const MISS_CONTEXTS = [
  ...[".", "?", "。", ",", ")", ">", "-", "<", " ", "\n", "'", "`", '"', "”", "」"].map(
    (tail) => (ex) => `${ex}${tail}`,
  ),
  (ex) => `가나다. ${ex}`,
  (ex) => `가나다. ${ex}.`,
];

/** Run the extractor cases, returning one line per failure. */
function extractorProblems() {
  const problems = [];
  for (const test of EXTRACTOR_CASES) {
    let got;
    try {
      got = test.of()(test.src);
    } catch (err) {
      // A reader refuses a source by throwing, and the case names the reason it expects.
      if (!test.throws || !String(err.message).includes(test.throws)) problems.push([test.what, `threw: ${err.message}`]);
      continue;
    }
    if (test.throws) {
      problems.push([test.what, `should be refused (${test.throws}) but was read: ${JSON.stringify(got.map((s) => s.text))}`]);
      continue;
    }
    const texts = got.map((s) => s.text);
    if (texts.length !== test.want.length || texts.some((t, i) => t !== test.want[i])) {
      problems.push([test.what, `expected ${JSON.stringify(test.want)} · got ${JSON.stringify(texts)}`]);
      continue;
    }
    const slipped = got.find((s) => test.src.slice(s.start, s.end) !== s.text);
    if (slipped) {
      problems.push([test.what, `offset does not line up: ${JSON.stringify(slipped.text)}`]);
      continue;
    }
    if (test.wantKeys) {
      const keys = got.map((s) => s.key);
      if (keys.some((k, i) => k !== test.wantKeys[i])) {
        problems.push([test.what, `keys expected ${JSON.stringify(test.wantKeys)} · got ${JSON.stringify(keys)}`]);
        continue;
      }
    }
    if (test.wantAfter) {
      const after = got.map((s) => s.after ?? "");
      if (after.some((a, i) => a !== test.wantAfter[i])) {
        problems.push([test.what, `following text expected ${JSON.stringify(test.wantAfter)} · got ${JSON.stringify(after)}`]);
        continue;
      }
    }
    if (test.wantSpoken) {
      const spoken = got.map((s) => s.spoken === true);
      if (spoken.some((v, i) => v !== test.wantSpoken[i])) {
        problems.push([test.what, `speaker-script flags expected ${JSON.stringify(test.wantSpoken)} · got ${JSON.stringify(spoken)}`]);
        continue;
      }
    }
    // A boundary is only proved by a rule read through it. `want` says what the segments
    // are; these say what a pattern makes of them, which is the thing the extractor is
    // for and the only place a vacuous lookahead becomes visible.
    for (const src of test.silent ?? []) {
      const re = new RegExp(src, "g");
      const fired = got.find((s) => matchSegment(re, s));
      if (fired) problems.push([test.what, `caught but should not be (/${src}/): ${fired.text}`]);
    }
    for (const src of test.loud ?? []) {
      const re = new RegExp(src, "g");
      if (!got.some((s) => matchSegment(re, s))) problems.push([test.what, `should be caught but was missed (/${src}/)`]);
    }
  }
  return problems;
}

function cmdRulesTest(opts) {
  const rules = rulePacks().all;
  const lens = readLens();
  const drift = lensDrift();
  let failures = 0;

  const extractor = extractorProblems();
  if (extractor.length) {
    failures += 1;
    console.log(`\n${C.red("✖")} ${C.bold("extractor")} ${C.dim("the boundaries of the segments rules receive")}`);
    for (const [what, detail] of extractor) console.log(`    ${what}: ${C.yellow(detail)}`);
  } else if (opts.verbose) {
    console.log(`${C.green("✔")} extractor ${C.dim(`(${EXTRACTOR_CASES.length} boundary cases)`)}`);
  }
  for (const rule of rules) {
    const res = ruleMatchers(rule);
    const problems = [];
    for (const ex of rule.hit ?? []) {
      if (!res.some((re) => ((re.lastIndex = 0), re.test(ex)))) problems.push(["should be caught but was missed", ex]);
    }
    for (const ex of rule.miss ?? []) {
      const caught = res.find((re) => ((re.lastIndex = 0), re.test(ex)));
      if (caught) {
        problems.push([`caught but should not be (/${caught.source}/)`, ex]);
        continue;
      }
      // A miss example that passes only because it was cut short proves nothing. A rule
      // that anchors after a verb ending - `[을를] 갖는다[.<\s]` - cannot reach an example
      // that stops at 갖는다, so the example is declared legitimate and the same sentence
      // in a file, with its full stop, is caught. That reads as proof in both directions
      // and is proof in neither.
      const late = MISS_CONTEXTS.map((wrap) => wrap(ex)).find((v) =>
        res.some((re) => ((re.lastIndex = 0), re.test(v))),
      );
      if (late) problems.push(["a miss example that passes only by being cut short - inside a sentence it is caught", `${ex}  →  ${late}`]);
    }
    // An exception is a hole, and a hole nobody proved is a rule quietly switched off. The
    // sample has to be a sentence THIS rule catches and this exception releases - an exception
    // whose regex never covers its own sample passes every other check while releasing nothing,
    // or releasing something else entirely.
    for (const ex of rule.except ?? []) {
      const caught = res.map((re) => ((re.lastIndex = 0), re.exec(ex.sample))).find(Boolean);
      if (!caught) {
        problems.push(["this rule does not catch the exception's sample", `${ex.sample} - the exception releases nothing`]);
        continue;
      }
      ex.re.lastIndex = 0;
      const covers = [...ex.sample.matchAll(ex.re)]
        .some((e) => e.index <= caught.index && caught.index < e.index + e[0].length);
      if (!covers) problems.push([`the exception does not cover the hit position in its sample (/${ex.re.source}/)`, ex.sample]);
    }
    if (!(rule.hit ?? []).length) problems.push(["no hit example", "nothing proves what this rule catches"]);
    for (const reg of rule.registers ?? []) {
      if (!["screen", "manual", "plain", "spoken"].includes(reg)) problems.push(["unknown register in registers", `${reg} - screen · manual · plain · spoken`]);
    }
    if (!(rule.miss ?? []).length) problems.push(["no miss example", "nothing guards against false positives"]);
    // The lens knowing a family HALF is the defect - a stem such as 「붙는」 without
    // 붙이·붙은·붙지·붙어 reports the family as found while its other forms walk past
    // (references/cases.md). A rule's examples are all of one family, so a lens that matches some of them
    // and loses the rest has an incomplete stem, and this says which example it lost.
    //
    // Matching NONE is not judged: the lens has no interest in that family, which is the
    // ordinary case for a rule whose target does not conjugate - spelling, loanwords,
    // particles, connectives. Putting those stems in the lens would lengthen the reading
    // list without adding a family it can lose. `lens: false` opts a rule out entirely,
    // and a domain-scoped rule is never asked: the lens is universal and owes a domain
    // nothing - 천장 is a metaphor in a billing product and a real ceiling on a site.
    if (lens && rule.lens !== false && rule.scope === "universal" && (rule.hit ?? []).length > 1) {
      const unseen = rule.hit.filter((ex) => ((lens.lastIndex = 0), !lens.test(ex)));
      if (unseen.length && unseen.length < rule.hit.length) {
        problems.push([
          "the lens knows only half of this family",
          `${unseen[0]} - this form escapes references/lens.txt`,
        ]);
      }
    }

    if (problems.length) {
      failures += 1;
      console.log(`\n${C.red("✖")} ${C.bold(rule.id)} ${C.dim(rule.scope)}`);
      for (const [what, ex] of problems) console.log(`    ${what}: ${C.yellow(ex)}`);
    } else if (opts.verbose) {
      console.log(`${C.green("✔")} ${rule.id} ${C.dim(`(hit ${rule.hit.length} · miss ${rule.miss.length})`)}`);
    }
  }
  // The lens's own examples: `references/lens-cases.json` holds, per family, sentences it must
  // surface and sentences it must stay quiet on. A guard added to cut a false-positive family
  // is proven here on both sides, so narrowing the lens cannot silently drop the form it exists for.
  const lensCases = readLensCases();
  if (lens && lensCases) {
    const problems = [];
    for (const c of lensCases) {
      for (const ex of c.hit ?? []) if (((lens.lastIndex = 0), !lens.test(ex))) problems.push([`${c.family} hit missed`, ex]);
      for (const ex of c.miss ?? []) {
        const found = [...ex.matchAll(lens)].map((m) => m[0]);
        if (found.length) problems.push([`${c.family} miss matched ${found.join(" · ")}`, ex]);
      }
    }
    if (problems.length) {
      failures += 1;
      console.log(`\n${C.red("✖")} ${C.bold("lens")} ${C.dim("references/lens-cases.json")}`);
      for (const [what, ex] of problems) console.log(`    ${what}: ${C.yellow(ex)}`);
    } else if (opts.verbose) {
      console.log(`${C.green("✔")} lens cases ${C.dim(`(${lensCases.length} families)`)}`);
    }
  }
  if (drift && (drift.docOnly.length || drift.lensOnly.length)) {
    failures += 1;
    console.log(`\n${C.red("✖")} ${C.bold("lens")} ${C.dim("lens.txt ↔ reading-lens.md")}`);
    if (drift.docOnly.length) console.log(`    in the table only: ${C.yellow(drift.docOnly.join(" · "))}`);
    if (drift.lensOnly.length) console.log(`    in lens.txt only: ${C.yellow(drift.lensOnly.join(" · "))}`);
  }
  console.log(
    `\n${rules.length} rules verified · ${failures ? C.red(`${failures} failed`) : C.green("all passed")}` +
      C.dim("\nGlossary rules are not example-verified - after registering, compare the check --list-rules output"),
  );
  reportRetired();
  return failures ? 1 : 0;
}

/** Report every pack-rule hit across the resources, without changing anything. */
/**
 * Absolute offsets of the recommended side of every contrast row in a markdown source. A
 * catalogue prints the copy it prescribes once per `금지 → 대체` row, and counting those as the
 * author repeating himself reports the file for saying the thing it teaches - the reasoning and
 * the four conditions that make a row recognisable are in `contrastRecommendedRanges`.
 *
 * Markdown only: a catalogue is a document form. A shipped resource value that happens to hold
 * an arrow is copy somebody reads, so it stays counted.
 */
function contrastOffsets(entry, src) {
  if (entry.format !== "markdown") return [];
  const lines = src.split("\n").map((l) => l.replace(/`[^`\n]+`/g, (m) => " ".repeat(m.length)));
  const perLine = contrastRecommendedRanges(lines);
  if (!perLine.size) return [];
  const ranges = [];
  let at = 0;
  lines.forEach((line, idx) => {
    for (const [start, end] of perLine.get(idx) ?? []) ranges.push([at + start, at + end]);
    at += line.length + 1;
  });
  return ranges;
}

/** `error` or `warn` - the pack writes the level as a word; the per-file threshold is `minPerFile`. */
function severityOf(rule) {
  return String(rule.severity ?? "error").startsWith("warn") ? "warn" : "error";
}

/**
 * The opening sentences of a reason - enough to say what the rule is and what to write instead.
 *
 * The full reason is an essay on the rule's boundaries: right when writing the rule, wrong when
 * forty hits print it forty times and the file names drown between paragraphs. The sweep prints
 * this, and `--explain` prints the whole text for the rule somebody is about to argue with.
 */
function shortReason(reason) {
  const plain = String(reason).replace(/\*\*/g, "");
  let out = "";
  for (const sentence of plain.split(/(?<=\.)\s+(?=[A-Z「`(])/)) {
    if (out && out.length >= 140) break;
    out += (out ? " " : "") + sentence;
  }
  return out.length > 260 ? `${out.slice(0, 257).replace(/\s+\S*$/, "")}…` : out;
}

function cmdRulesScan(opts) {
  // An explicit --scope reaches rules the project did not opt into; the default
  // sweep runs universal rules plus the project's declared scopes.
  const active = opts.scope ? rulePacks().all.filter((r) => r.scope === opts.scope) : rulePacks().active;
  const named = opts.paths?.length ? pathEntries(opts.paths, "rules") : null;
  const entries = named ? named.entries : discover({ ...opts, docFallback: true, command: "rules" });
  const byRule = new Map();

  for (const entry of entries) {
    const { src, segments } = readSegments(entry);
    const contrast = contrastOffsets(entry, src);
    const perFile = new Map();
    // A rule may name the registers it is written for. 「~할 수 있습니다」 standing in for an
    // instruction is a defect on a screen, where guidance has to say do or does, and the ordinary
    // way a reference manual states a capability (references/cases.md). The register comes from
    // the declared kind; a file no kind covers is "plain" unless the caller named its register.
    const register = registerOf(entry);
    // Errors first, so that within a family the narrow error rule claims a place before the broad
    // warning rule that would report the same words again.
    const applicable = active
      .filter((r) => !r.registers || r.registers.includes(register))
      .sort((a, b) => (severityOf(a) === severityOf(b) ? 0 : severityOf(a) === "error" ? -1 : 1));
    for (const seg of segments) {
      // Rules that share a `family` judge one defect. A place one member reported is not reported
      // again by another, or one sentence prints under two names and a reader learns to skip both.
      const claimed = new Map();
      for (const rule of applicable) {
        for (const re of ruleMatchers(rule)) {
          const m = matchSegment(re, seg);
          if (!m) continue;
          const span = [m.index, m.index + m[0].length];
          if (rule.family && (claimed.get(rule.family) ?? []).some(([s, e]) => span[0] < e && s < span[1])) continue;
          // Only a frequency rule is thresholded on a per-file count, so only a frequency rule
          // is misled by a catalogue. A rule that fires on the first hit still reports there.
          if (rule.minPerFile) {
            const at = seg.start + m.index;
            if (contrast.some(([start, end]) => at >= start && at < end)) continue;
          }
          // A project exception releases this hit only when its match covers the place the
          // rule fired. Matching elsewhere in the same segment would excuse a real defect
          // for standing next to a quotation.
          if (releasedBy(rule, seg, m)) continue;
          // The spoken-script boundary is the same in both engines: a rule that only keeps a name in its
          // original script stands down on a speaker script, whichever file holds the rule.
          if (isSpoken(entry, seg) && isOriginalScriptBan({ source: rule.find.join(" "), suggestion: rule.replace })) continue;
          if (rule.family) claimed.set(rule.family, [...(claimed.get(rule.family) ?? []), span]);
          if (!perFile.has(rule.id)) perFile.set(rule.id, []);
          perFile.get(rule.id).push({
            file: entry.file,
            key: seg.key,
            text: seg.text,
            line: src.slice(0, seg.start).split("\n").length,
          });
          break;
        }
      }
    }
    // A frequency rule only fires when the file crosses its threshold. `~를 통해` once
    // is fine Korean; six times in one document is the tic the rule is after.
    for (const [id, hits] of perFile) {
      const rule = active.find((r) => r.id === id);
      if (rule.minPerFile && hits.length < rule.minPerFile) continue;
      if (!byRule.has(id)) byRule.set(id, []);
      byRule.get(id).push(...hits);
    }
  }

  // A warning rule names a place to read, an error rule names a defect. The exit code follows
  // the errors, as `check`'s does, so a hook or a gate stops on a defect and not on a place to
  // read - `--strict` makes the warnings stop it too.
  let errors = 0;
  let warnings = 0;
  for (const rule of active) {
    const n = byRule.get(rule.id)?.length ?? 0;
    if (severityOf(rule) === "warn") warnings += n;
    else errors += n;
  }
  const failed = errors > 0 || (opts.strict && warnings > 0);
  LAST_WARNINGS = warnings;

  if (opts.json) {
    console.log(JSON.stringify(Object.fromEntries(byRule), null, 2));
    return failed ? 1 : 0;
  }
  for (const rule of active) {
    const hits = byRule.get(rule.id) ?? [];
    if (!hits.length) continue;
    const level = severityOf(rule);
    const tag = level === "warn" ? C.yellow("warn") : C.red("error");
    console.log(
      `\n${C.bold(rule.id)} ${C.dim(`${rule.scope} ·`)} ${tag} ${C.dim(`· ${hits.length} hits`)} - ${opts.explain ? rule.reason : shortReason(rule.reason)}`,
    );
    for (const h of hits.slice(0, opts.all ? hits.length : 5)) {
      console.log(`  ${C.cyan(shortPath(h.file))}${C.dim(":" + h.line)} ${C.bold(h.key)}  ${h.text.slice(0, 76)}`);
    }
    if (!opts.all && hits.length > 5) console.log(`  ${C.dim(`… and ${hits.length - 5} more (--all for every one)`)}`);
  }
  console.log(
    `\n${errors ? C.red(`${errors} errors`) : C.green("0 errors")} · ${warnings ? C.yellow(`${warnings} warnings`) : "0 warnings"}` +
      ` · ${active.length} rules applied · ${entries.length} files`,
  );
  if (named?.skipped.length) console.log(C.dim(`skipped by audit.exclude: ${named.skipped.join(" · ")}`));
  // The sweep prints these in its summary; a standalone run has no other place to say them.
  if (!opts.noFooter) for (const note of readingNotes(entries)) console.log(C.yellow(note));
  if (!opts.explain && errors + warnings > 0) console.log(C.dim("--explain prints each rule's full reasoning"));
  // A zero from `rules` is the sentence pack's zero. The base glossary is judged by `check`, and a
  // project with no glossary has no write-time hook to run it, so a standalone `rules` names what
  // has not run - the same footer `check` prints. The sweep and the hook pass `noFooter` because
  // they run `check` themselves.
  if (!opts.noFooter) {
    console.log("");
    console.log("This is the sentence-rule sweep alone. The glossary words, the suspects and the lens have not run -");
    console.log(`  run \`node ${SCRIPT_PATH} sweep\` for every check in one pass. A project with no glossary has no`);
    console.log("  write-time hook, so nothing else has checked these files against the base glossary.");
  }
  // A rule the project turned off has to be named. Silently short a sweep and the zero it
  // prints is indistinguishable from a zero that was earned.
  const off = rulePacks().disabled;
  if (off?.size) {
    console.log(C.dim(`${off.size} rules disabled - disable in .claude/l10n-rules.json`));
    for (const [id, why] of off) console.log(C.dim(`  ${id} - ${why}`));
  }
  // A narrowing is a hole in a rule that still reports, so it is named for the same reason a
  // disabled rule is: nobody can tell a hole from a clean file by looking at the count.
  const narrowed = rulePacks().except;
  if (narrowed?.size) {
    console.log(C.dim(`${narrowed.size} rules narrowed - except in .claude/l10n-rules.json`));
    for (const [id, list] of narrowed) {
      for (const ex of list) console.log(C.dim(`  ${id} /${ex.re.source}/ - ${ex.why}`));
    }
  }
  reportRetired();
  return failed ? 1 : 0;
}

/**
 * Retired base rules the project pack still disables or narrows. The entry turns nothing off any
 * more, so it is named with where the ban lives now - left silent, it reads as a disable or a
 * narrowing still in force.
 */
function reportRetired() {
  const retired = rulePacks().retired;
  if (!retired?.size) return;
  console.log(C.dim(`${retired.size} retired rules named in .claude/l10n-rules.json - those entries do nothing:`));
  for (const [id, where] of retired) console.log(C.dim(`  ${id} - ${where}`));
}

// ─────────────────────────────────────────────────────────────────────────────
// Suspect detection - what a rule cannot fix
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Smells that suggest a sentence reads as translated rather than written.
 *
 * None of these is a defect on its own, and none can be repaired by substitution: the
 * fix is to rewrite the sentence, which needs a reader. So this scores instead of
 * replacing, and `suspects` hands the ranked list to whoever does the rewriting.
 *
 * Each entry returns a count; the score is the weighted sum. `registers` limits
 * a smell to kinds of that voice - a screen reads differently from a design
 * document, and judging one by the other's smells only produces noise.
 */
const SMELLS = [
  {
    id: "metaphor-verb",
    weight: 3,
    why: "a metaphorical verb treating a thing as a person - usually an English metaphor carried over",
    // Left boundaries matter as much here as in the rule pack: 품은 lives inside 제품은,
    // 서다 inside 위해서다, 문다 inside 물문다. Without them this smell fires on half
    // the corpus and the score stops meaning anything.
    test: (t) =>
      (t.match(
        /(?<![가-힣])(?:서다|섭니다|선다|돕니다|도는|품고|품은|들고 있|앉는다|눕는다|닿는다|닿지|씌운다|씌우는|떨어진다|떨어지는|던진다|집는다)/g,
      ) ?? []).length,
  },
  {
    id: "nominal-ending",
    weight: 2,
    why: "a 「~것」 ending - awkward in screen copy. Normal in -다체 design prose, so counted only for screens",
    registers: ["screen"],
    test: (t) => (t.match(/(?:하는 것|되는 것|인 것|한 것|은 것|는 것)(?:이다|입니다|\.|$)/g) ?? []).length,
  },
  {
    id: "dash-pileup",
    weight: 2,
    why: "two or more dashes in one sentence - what carrying over an English parenthetical produces",
    test: (t) => ((t.match(/—/g) ?? []).length >= 2 ? 1 : 0),
  },
  {
    id: "long-unbroken",
    weight: 2,
    why: "a long sentence with nowhere to break - the reader finds no place to breathe",
    // An em dash and a middle dot break a sentence as effectively as a comma does, and
    // Korean design prose uses both heavily. Counting a sentence that has them as
    // unbroken flagged well-formed design notes by the dozen.
    test: (t) =>
      t.length >= 70 && !/[,·—:;]|\s-\s/.test(t) && !/다\.\s/.test(t) ? 1 : 0,
  },
  {
    id: "same-ending-run",
    weight: 1,
    why: "the same ending three times in a row - a mark machine translation leaves",
    test: (t) => ((t.match(/(습니다|입니다)[^가-힣]*(습니다|입니다)[^가-힣]*(습니다|입니다)/g) ?? []).length ? 1 : 0),
  },
  {
    id: "heavy-nominalization",
    weight: 2,
    why: "heavy nominalization (~함/~됨/~임) - unfolding it into a verb reads better",
    // `해제됨·폐기됨·취소됨` is a list of status labels, and a status label is a noun by
    // design. Strip those runs before counting, or every screen that lists its states
    // scores as heavily nominalized prose.
    test: (t) =>
      ((t.replace(/[가-힣]+(?:됨|함)(?:\s*·\s*[가-힣]+(?:됨|함))+/g, "") ?? "").match(
        /[가-힣](?:함|됨)(?=[\s.,·]|$)/g,
      ) ?? []).length,
  },
  {
    id: "passive-stack",
    weight: 2,
    why: "a double passive - putting the actor in the subject usually removes it",
    // Only genuine double passives. `만들어지는`/`곤란해지는` are ordinary Korean, and
    // counting them made this smell fire on well-written sentences.
    test: (t) => (t.match(/(?:되어지|지게 되|되게 되)/g) ?? []).length,
  },
  {
    id: "colloquial",
    weight: 2,
    why: "colloquial - out of register for business screens and documents",
    // Each needs a left boundary: 막 lives inside 마지막, 좀 inside 조좀, 뭐 inside 뭐라도.
    test: (t) => (t.match(/(?<![가-힣])(?:그냥|좀 |뭐 |되게 |엄청 |잘 안 |막 )/g) ?? []).length,
  },
  {
    id: "spatial-metaphor",
    weight: 2,
    why: "a spatial metaphor (층·자리·길·칸) applied to an abstract concept - usually a literal layer/slot/path",
    test: (t) => (t.match(/(?:받는 층|위층|아래층|그 층|이 층|나가는 길|들어가는 길|다른 길|길을 두|자리가 없|자리를 두)/g) ?? []).length,
  },
  {
    id: "have-translation",
    weight: 3,
    why: "a literal English have - 「A에는 B가 있다」 is the Korean, not 「A는 B를 가지고 있다」",
    test: (t) => (t.match(/(?:가지고 있|갖고 있|를 가진다|을 가진다)/g) ?? []).length,
  },
  {
    id: "haedang-overuse",
    weight: 2,
    why: "「해당」 overused - a signature of machine translation and AI prose. 「그」 usually suffices, or drop it",
    test: (t) => (t.match(/해당\s*[가-힣]/g) ?? []).length,
  },
  {
    id: "it-pronoun",
    weight: 2,
    why: "a literal English it - Korean drops the pronoun or picks it up with 「이는·이것」",
    test: (t) => (t.match(/(?<![가-힣])그것[은이을를의]/g) ?? []).length,
  },
  {
    id: "one-of",
    weight: 2,
    why: "a literal one of / a - 「~중 하나」 and 「하나의 ~」 are usually dropped or unfolded",
    test: (t) => (t.match(/(?:중\s*하나|하나의\s*[가-힣])/g) ?? []).length,
  },
  {
    id: "about-through-by",
    weight: 2,
    why: "a literal preposition (about·through·by) - attach the object particle directly, or make the actor the subject",
    test: (t) => (t.match(/(?:에 대한|에 대해|에 대하여|을 통해|를 통해|을 통하여|에 의해|에 의하여|에 있어서)/g) ?? []).length,
  },
  {
    id: "hedging-claim",
    weight: 2,
    why: "a hedging cliche - a confirmed fact is asserted",
    test: (t) => (t.match(/(?:라고 할 수 있|라고 볼 수 있|할 수 있을 것입니다|일 수 있습니다만)/g) ?? []).length,
  },
  {
    id: "bare-subject-drop",
    weight: 1,
    why: "a -다체 predicate mixed into screen or reader-facing copy - that slot takes 「~합니다」. Design documents and boards are -다체 by default and are not counted",
    registers: ["screen", "manual"],
    test: (t) => ((/(?:한다|된다|본다|쓴다|넣는다|만든다)$/.test(t.trim()) ? 1 : 0)),
  },
];

function scoreSuspect(text, register) {
  const hits = [];
  let score = 0;
  for (const s of SMELLS) {
    if (s.registers && !s.registers.includes(register ?? "plain")) continue;
    const n = s.test(text);
    if (!n) continue;
    score += n * s.weight;
    hits.push(s.id);
  }
  return { score, hits };
}

/**
 * Rank the sentences most likely to read as translated, so a reader can rewrite them.
 *
 * Output is deliberately machine-readable (`--json`): the intended loop is
 * `suspects --json` → rewrite → `apply --patch`, which keeps the rewriting where
 * judgement is and the editing where precision is.
 */
function cmdSuspects(opts) {
  // 3 is where the signal starts. At 2 the list fills with correct Korean - status
  // labels (저장됨), settled idioms (막다른 길 · 나가는 길), and -다체 design prose - so a
  // lower threshold trains its reader to skim past the findings that matter.
  const min = Number(opts.min ?? 3);
  const named = opts.paths?.length ? pathEntries(opts.paths, "suspects") : null;
  const entries = named ? named.entries : discover({ ...opts, docFallback: true, command: "suspects" });
  const found = [];
  for (const entry of entries) {
    const { src, segments } = readSegments(entry);
    for (const seg of segments) {
      if (!HANGUL.test(seg.text)) continue;
      if (seg.text.length < 12) continue;
      // A status label is a noun phrase by design - `해제됨 · 라이선스 반환됨` is correct
      // Korean for a badge and wrong as a sentence, so judging it by sentence smells
      // only produces noise. Same for a markdown table row, which is a grid of cells.
      if (seg.text.trim().startsWith("|")) continue;
      if (!/[.!?]|습니다|입니다|한다|이다|된다/.test(seg.text) && seg.text.length < 40) continue;
      const { score, hits } = scoreSuspect(seg.text, registerOf(entry));
      if (score < min) continue;
      found.push({
        file: entry.file,
        kind: entry.kind,
        key: seg.key,
        line: src.slice(0, seg.start).split("\n").length,
        score,
        smells: hits,
        text: seg.text,
      });
    }
  }
  found.sort((a, b) => b.score - a.score);
  const shown = opts.all ? found : found.slice(0, Number(opts.limit ?? 40));

  /**
   * The rewriting instruction travels with the findings.
   *
   * `suspects` is read by whoever rewrites - often an agent that sees only this output.
   * A smell name is a hint, not a verdict: the tool cannot know what the sentence is
   * supposed to say, and guessing at domain vocabulary is how a plausible-but-wrong
   * phrase gets committed. So the instruction to go and check is part of the result.
   */
  const domain = CONFIG.domainHint ? `this domain (${CONFIG.domainHint})` : "this domain";
  const guidance = [
    "This list is a signal that the style may read as translated. It is not a verdict. For each sentence:",
    "1. Work out what the original is trying to say first - do not change the meaning.",
    "2. Write it again as natural Korean. Change the sentence structure, not only the words.",
    `3. When you are not certain the expression is actually used in ${domain},`,
    "   find a reliable source online (a vendor's official documentation, a standard, an",
    "   industry manual), confirm a real example, and then decide. Do not invent a term by guessing.",
    "4. If the expression you settled on will recur, register it in the glossary (.claude/GLOSSARY.md),",
    "   or, if it is a sentence pattern, in .claude/l10n-rules.json with hit/miss examples.",
    "5. Collect the rewrites as [{file, key, from, to}] and feed them back with `apply --patch`.",
  ];

  if (opts.json) {
    console.log(JSON.stringify({ guidance, count: found.length, suspects: shown }, null, 2));
    return 0;
  }
  for (const f of shown) {
    console.log(
      `\n${C.yellow(String(f.score).padStart(2))} ${C.cyan(shortPath(f.file))}${C.dim(":" + f.line)} ${C.bold(f.key)} ${C.dim(f.smells.join(" · "))}`,
    );
    console.log(`   ${f.text.slice(0, 160)}`);
  }
  console.log(`\n${found.length} suspects (${shown.length} shown) · score ${min} and above\n`);
  console.log(C.bold("For whoever rewrites these"));
  for (const line of guidance) console.log(`  ${line}`);
  return 0;
}

/**
 * The reading lens over the document set, or over the files named - `references/lens.txt` as one
 * matcher, reported and never judged.
 *
 * It reads segments rather than raw lines, so a specimen in a code span and a key in a resource
 * file never surface: what surfaces is what a reader would read. A draft written to a scratch
 * file outside the repository is a valid argument - a chat reply is read by nobody before it is
 * sent, and the habits the lens exists to catch survive there long after the repository is clean.
 * Each hit is a stem the lens has learned to suspect; whether the sentence is wrong is the
 * reader's call, and `references/reading-lens.md` says what each family is about.
 */
function cmdLens(opts) {
  const lens = readLens();
  if (!lens) throw new Error("references/lens.txt is missing or empty - the lens has nothing to match");
  const named = opts.paths?.length ? pathEntries(opts.paths, "lens") : null;
  const entries = named ? named.entries : discover({ ...opts, docFallback: true, command: "lens" });
  const hits = [];
  for (const entry of entries) {
    const { src, segments } = readSegments(entry);
    for (const seg of segments) {
      if (!HANGUL.test(seg.text)) continue;
      const stems = [...new Set([...seg.text.matchAll(lens)].map((m) => m[0]))];
      if (!stems.length) continue;
      hits.push({
        file: entry.file,
        key: seg.key,
        line: src.slice(0, seg.start).split("\n").length,
        stems,
        text: seg.text,
      });
    }
  }
  const files = new Set(hits.map((h) => h.file)).size;
  LAST_LENS_CANDIDATES = hits.length;
  if (opts.json) {
    console.log(JSON.stringify({ count: hits.length, files, candidates: hits }, null, 2));
    return 0;
  }
  if (!opts.count) {
    // `listLimit` is the sweep's: it prints the first candidates where the reader already is, and
    // says how many more `lens` itself lists, so a long list cannot bury the other checks.
    const shown = opts.listLimit ? hits.slice(0, opts.listLimit) : hits;
    let current = null;
    for (const h of shown) {
      if (h.file !== current) {
        current = h.file;
        console.log(`\n${C.cyan(h.file)}`);
      }
      console.log(`  ${C.dim(`${h.line}:`)} ${C.yellow(h.stems.join(" · "))}  ${h.text.slice(0, 100)}`);
    }
    if (shown.length < hits.length) {
      console.log(C.dim(`\n  … and ${hits.length - shown.length} more - \`lens\` with the same paths lists every one`));
    }
  }
  console.log(
    `\n${hits.length ? C.yellow(`${hits.length} candidates`) : C.green("0 candidates")} in ${files} of ${entries.length} files` +
      ` - a signal, not a verdict. ${hits.length ? "Read each sentence" : "The lens knows only its own stems, so read in order"} (references/reading-lens.md).`,
  );
  if (named?.skipped.length) console.log(C.dim(`skipped by audit.exclude: ${named.skipped.join(" · ")}`));
  return 0;
}

/**
 * Every check in one run - check · rules · suspects · audit (when kinds are declared) · lens -
 * closed by a line saying what reached what.
 *
 * Four commands, each with its own zero, is how a zero gets read as a pass: the command that
 * would have found the defect is the one that was not run, and nothing in the output of the
 * three that ran says so. One command that runs them all removes the forgetting, and the
 * closing summary is the deliberate-violation test in another form - it names the file count,
 * the rule counts and the lens, so a zero over zero files or zero rules cannot pass as clean.
 * It does not remove the reading: the lens candidates and the in-order pass stay with the person,
 * so the lens lists its first candidates here and its row in the summary says how many stand -
 * a lens row marked clean beside candidates nobody opened reads as a pass on all of them.
 */
const SWEEP_LENS_LIST = 40;

function cmdSweep(opts) {
  const paths = opts.paths ?? [];
  const banner = (name) => console.log(`\n${C.bold(`── ${name} ${"─".repeat(Math.max(0, 66 - name.length))}`)}`);
  const steps = [];
  const run = (name, fn) => {
    banner(name);
    let code;
    LAST_WARNINGS = 0;
    LAST_LENS_CANDIDATES = 0;
    try {
      code = fn();
    } catch (err) {
      console.error(C.red(`✖ ${err.message}`));
      code = 2;
    }
    steps.push([name, code, code === 2 ? 0 : LAST_WARNINGS, code === 2 ? 0 : LAST_LENS_CANDIDATES]);
  };

  // The pack first: a rule that no longer catches its own example, or a lens that lost half a
  // family, would make every zero below a zero from a broken instrument.
  run("pack", () => cmdRulesTest({}));
  run("check", () => {
    const args = [...paths];
    if (opts.all) args.push("--all");
    if (opts.strict) args.push("--strict");
    if (opts.untranslated) args.push("--untranslated");
    // A draft outside the project is still this project's Korean. `check` discovers its glossary
    // from the file's own directory, so a scratch file would be judged by the base glossary alone
    // unless the project's is named.
    const outside = paths.some((p) => {
      const given = resolve(START, p);
      const rel = relative(ROOT, existsSync(given) ? realpathSync(given) : given);
      return rel.startsWith("..") || isAbsolute(rel);
    });
    const g = outside ? discoverGlossary(ROOT) : null;
    if (g?.path) args.push("--glossary", g.path);
    const code = cmdCheck(args, { noFooter: true });
    LAST_WARNINGS = lastWarningCount;
    return code;
  });
  run("rules", () => cmdRulesScan({ ...opts, json: false, noFooter: true }));
  run("suspects", () => {
    cmdSuspects({ ...opts, json: false, limit: opts.limit ?? 20 });
    return 0;
  });
  const namedCatalogues = NAMED_REGISTER && paths.length ? pathEntries(paths, "audit").entries.filter(isLooseCatalogue) : [];
  if (Object.keys(CONFIG.kinds).length || namedCatalogues.length) {
    run("audit", () => cmdAudit({ ...opts, json: false }));
  } else {
    banner("audit");
    console.log(C.dim("skipped - no resource kinds declared in .claude/l10n.json (check --init-l10n declares them)"));
    steps.push(["audit", null]);
  }
  run("lens", () => cmdLens({ ...opts, json: false, listLimit: SWEEP_LENS_LIST }));

  banner("sweep");
  const entries = paths.length ? pathEntries(paths, "rules").entries : discover({ docFallback: true, command: "rules", all: opts.all });
  console.log(
    `files in the sentence sweep: ${entries.length} · glossary rules: ${ruleSet().rules.length}` +
      ` · sentence rules: ${rulePacks().active.length} · lens: ${readLens() ? "loaded" : "missing"}`,
  );
  for (const note of readingNotes(entries)) console.log(C.yellow(note));
  for (const [name, code, warns, candidates] of steps) {
    const mark =
      code === null
        ? C.dim("– skipped")
        : code === 0
          ? warns
            ? C.yellow(`⚠ ${warns} ${warns === 1 ? "warning" : "warnings"}`)
            : candidates
              ? C.yellow(`ℹ ${candidates} ${candidates === 1 ? "candidate" : "candidates"} to read`)
              : C.green("✔ clean")
          : code === 1
            ? C.red("✖ findings")
            : C.red("✖ did not run");
    console.log(`  ${name.padEnd(9)} ${mark}`);
  }
  const worst = Math.max(0, ...steps.map(([, code]) => code ?? 0));
  const warned = steps.reduce((n, [, , w]) => n + (w ?? 0), 0);
  const candidates = steps.reduce((n, [, , , c]) => n + (c ?? 0), 0);
  // The closing line is the verdict of the checks that judge. The lens judges nothing, so its
  // candidates are named as reading still owed rather than folded into either verdict.
  const owed = candidates
    ? ` ${candidates} lens ${candidates === 1 ? "candidate stands" : "candidates stand"} above unjudged:` +
      " read each sentence before reporting (references/reading-lens.md)."
    : "";
  console.log(
    worst
      ? C.red(`\nNot clean - fix the findings above, re-check the sentences you rewrote, then sweep again.${owed}`)
      : warned
        ? C.yellow(
            `\nNo errors, but ${warned} ${warned === 1 ? "warning is" : "warnings are"} a place to read above:` +
              ` a warned term is wrong unless the sentence is quoting one. Fix or record each, then sweep again.${owed}`,
          )
        : candidates
          ? C.yellow(`\nClean on every check that ran.${owed} The in-order reading is still the reader's.`)
          : C.green("\nClean on every check that ran. The in-order reading is still the reader's."),
  );
  return worst;
}

/**
 * Apply a rewrite list produced by a reader.
 *
 * Patch shape: `[{ file, key, from, to }]`. `from` must still match exactly, so a patch
 * written against stale text is refused rather than applied to the wrong span.
 */
function cmdApply(opts) {
  const patch = JSON.parse(readFileSync(opts.patch, "utf8"));
  const byFile = new Map();
  for (const p of patch) {
    if (!byFile.has(p.file)) byFile.set(p.file, []);
    byFile.get(p.file).push(p);
  }
  let applied = 0;
  let refused = 0;
  for (const [file, items] of byFile) {
    const full = join(ROOT, file);
    if (!existsSync(full)) {
      console.log(`${C.red("✖ no such file")} ${file}`);
      refused += items.length;
      continue;
    }
    // Read inside the same step that writes so a concurrent edit is not reverted.
    const entry = { file, format: formatOf(guessKind(file), file) };
    const src = readFileSync(full, "utf8");
    const segments = EXTRACTORS[entry.format](src);
    const edits = [];
    for (const item of items) {
      const seg = segments.find((s) => s.text === item.from && (!item.key || s.key === item.key));
      if (!seg) {
        console.log(`${C.red("✖ original does not match")} ${file} ${C.dim(item.key ?? "")} ${item.from.slice(0, 48)}`);
        refused += 1;
        continue;
      }
      if (!placeholdersIntact(item.from, item.to)) {
        console.log(`${C.red("✖ placeholder damaged")} ${file} ${item.key ?? ""}`);
        refused += 1;
        continue;
      }
      edits.push({ seg, next: item.to });
    }
    if (!edits.length) continue;
    let out = src;
    for (const { seg, next } of [...edits].sort((a, b) => b.seg.start - a.seg.start)) {
      out = out.slice(0, seg.start) + next + out.slice(seg.end);
    }
    if (opts.write) {
      if (ROOT_OVERRIDE) throw new Error("A repository opened with --root is never written to; it is read-only");
      writeFileSync(full, out, "utf8");
    }
    applied += edits.length;
    console.log(`${C.green("✔")} ${C.cyan(file)} ${C.dim(`${edits.length} edits`)}`);
  }
  console.log(
    `\n${applied} ${opts.write ? C.green("applied") : C.yellow("previewed (--write to apply)")}` +
      (refused ? ` · ${C.red(`${refused} refused`)}` : ""),
  );
  return refused ? 1 : 0;
}

/** The kind whose patterns could have produced this file, or null - format falls back to the extension. */
function guessKind(file) {
  for (const [k, spec] of Object.entries(CONFIG.kinds)) {
    if ((spec.exclude ?? []).some((p) => file.startsWith(p))) continue;
    // `{lang}` is a wildcard too: `ui/{lang}.json` has no `*` before it, and taking the prefix
    // before the first `*` alone made that pattern's root the whole pattern - no file starts with
    // a literal `{lang}`, so every screen file named on the command line lost its kind, and with
    // it its register and its format.
    const roots = [...(spec.patterns ?? []), ...(spec.basePatterns ?? [])].map((p) => p.replaceAll("{lang}", "*").split("*")[0]);
    if (roots.some((r) => file.startsWith(r))) return k;
  }
  return null;
}

/**
 * Project exceptions that disabled nothing.
 *
 * `## 기본 규칙 예외` names a base rule by its pattern TEXT, so editing that pattern in the base
 * glossary silently revives the rule in every project that had turned it off - and the finding
 * returns wearing a slightly different regex, which reads as a new defect rather than as a
 * broken exception. Naming the dead rows is what makes the two distinguishable.
 */
function reportDeadExceptions() {
  const dead = ruleSet().deadExceptions ?? [];
  if (dead.length === 0) return;
  console.log(
    C.dim(
      `\n${dead.length} dead exceptions - the entries below match no rule in the base glossary character for character, so they switch nothing off.` +
        ` When a base rule's regex changes, the exception that disabled it quietly comes back to life, so rewrite them against the current rule text.`,
    ),
  );
  for (const row of dead) console.log(C.dim(`  ${row}`));
}

function cmdAudit(opts) {
  const bans = glossaryBans();
  const DISABLED_CHECKS = disabledChecks();
  const findings = { untranslated: [], banned: [], bannedWarn: [], particles: [], missingPair: [] };

  // A catalogue named on the command line with its register is audited beside the declared kinds:
  // it is copy of the same sort, and the bans written for a screen, the missing translations and
  // the particles after a counter are judged here and nowhere else.
  const named = NAMED_REGISTER && opts.paths?.length ? pathEntries(opts.paths, "audit").entries.filter(isLooseCatalogue) : [];
  const hasKinds = Object.keys(CONFIG.kinds).length > 0;
  if (!hasKinds && !named.length) requireKinds();
  const koEntries = [...(hasKinds ? discover({ ...opts, lang: "ko", command: "audit" }) : []), ...named];
  for (const entry of koEntries) {
    const { src, segments } = readSegments(entry);
    const isScreen = registerOf(entry) === "screen";
    // Level and per-file threshold semantics carry over from the glossary: a
    // 경고(N+) rule only reports when the file crosses N hits.
    const perRule = new Map();
    for (const seg of segments) {
      const line = () => src.slice(0, seg.start).split("\n").length;
      // Markdown has no untranslated concept: a Korean document legitimately carries
      // English identifiers, table cells, link text and code, and every one of them
      // reads as a missing translation. Reporting them buries the findings that matter.
      // The glossary's `## 기본 규칙 예외` table switches built-in checks off, and `check`
      // honours it. `audit` reads the same list: with a list of its own, a project that turned
      // `untranslated` off would watch `check` fall silent and still get URLs, routes, device
      // labels and protocol names here, burying the real particle errors in the same output.
      // One list, both commands.
      // A file the plain-line fallback reads (a typesetting XML, a Python figure module, a
      // build script) is source, not a catalogue: every line without Hangul is code, and read
      // as a catalogue every one of them would be reported (references/cases.md). The same
      // reasoning as markdown, one extractor further down.
      const skipUntranslated =
        DISABLED_CHECKS.has("untranslated") ||
        CONFIG.kinds[entry.kind]?.format === "markdown" ||
        formatOf(entry.kind, entry.file) === "text" ||
        (CONFIG.untranslatedExclude ?? []).some((p) => entry.file === p || entry.file.startsWith(p)) ||
        // A unit (`μm`), a language name in its own language (`English`), a file list, a
        // formula of identifiers - each is a value with no Korean form, and only the project
        // knows which keys hold one. The list is the project's, matched on key or value.
        (CONFIG.untranslatedAllow ?? []).some((p) => new RegExp(p).test(seg.key ?? "") || new RegExp(p).test(seg.text));
      if (!skipUntranslated && looksUntranslated(seg.text)) {
        findings.untranslated.push({ file: entry.file, key: seg.key, text: seg.text, line: line() });
      }
      for (const p of particleErrors(seg.text)) {
        findings.particles.push({ file: entry.file, key: seg.key, text: seg.text, ...p, line: line() });
      }
      for (const ban of bans) {
        if (ban.screenOnly && (!isScreen || seg.annotation)) continue;
        // A speaker script writes a name as it is pronounced; only that family of bans stands down.
        if (ban.originalScript && isSpoken(entry, seg)) continue;
        if (matchSegment(ban.re, seg)) {
          if (!perRule.has(ban.term)) perRule.set(ban.term, []);
          perRule.get(ban.term).push({
            file: entry.file,
            key: seg.key,
            text: seg.text,
            term: ban.term,
            correct: ban.correct,
            level: ban.level,
            threshold: ban.threshold,
            line: line(),
          });
        }
      }
    }
    for (const hits of perRule.values()) {
      if (hits.length < hits[0].threshold) continue;
      const bucket = hits[0].level === "error" ? findings.banned : findings.bannedWarn;
      bucket.push(...hits);
    }
  }

  // A Korean catalogue with no counterpart in another language is a gap the reader of
  // that language hits as a raw key on screen. Only the languages a kind actually ships
  // are compared - a board may be Korean-only and a manual a two-language pair, so
  // checking those against the full language list reports gaps that do not exist.
  for (const kind of opts.kind ? [opts.kind] : defaultKinds("audit")) {
    const spec = CONFIG.kinds[kind];
    const langs = spec.languages ?? CONFIG.languages;
    if (langs.length < 2) continue;

    /** Reduce a path to a language-independent stem so counterparts line up. */
    const stemOf = (file, lang) => {
      // A translated document usually gets a translated file name, so the path carries
      // nothing the two languages share - `01-시작하기.md` and `01-getting-started.md`
      // are the same page. `stemKey` names the part that does not translate (a step
      // number, an id) as capture groups; a file the pattern misses keeps its path, so
      // it surfaces as unpaired instead of vanishing from the comparison.
      if (spec.stemKey) {
        const m = new RegExp(spec.stemKey).exec(file);
        if (m) return m.slice(1).join("/");
      }
      if (spec.baseLanguage === lang) {
        // A base bundle has no suffix at all; give it the one its siblings carry.
        return file.replace(/(\.[^.]+)$/, `_{lang}$1`);
      }
      return file
        .replaceAll(`/${lang}/`, "/{lang}/")
        .replace(new RegExp(`/${lang}(\\.[^.]+)$`), "/{lang}$1")
        .replace(new RegExp(`_${lang}(\\.[^.]+)$`), "_{lang}$1");
    };

    const byLang = {};
    for (const lang of langs) {
      byLang[lang] = new Set(
        discover({ kind, lang, command: "audit" }).map((e) => stemOf(e.file, lang)),
      );
    }
    for (const stem of byLang[CONFIG.defaultLanguage] ?? []) {
      for (const lang of langs) {
        if (lang === CONFIG.defaultLanguage) continue;
        if (!byLang[lang].has(stem)) findings.missingPair.push({ kind, stem, lang });
      }
    }
  }

  if (opts.json) {
    console.log(JSON.stringify(findings, null, 2));
    return findings.untranslated.length || findings.banned.length || findings.particles.length ? 1 : 0;
  }

  const section = (title, rows, render) => {
    if (!rows.length) return;
    console.log(`\n${C.bold(title)} ${C.dim(`${rows.length}`)}`);
    let file = null;
    for (const row of rows) {
      if (row.file && row.file !== file) {
        file = row.file;
        console.log(`  ${C.cyan(file)}`);
      }
      console.log(render(row));
    }
  };

  section(`✖ untranslated (a Korean value with no Hangul)`, findings.untranslated, (r) =>
    `    ${C.dim(`${r.line}:`)} ${C.bold(r.key)}  ${C.red(r.text)}`,
  );
  section(`✖ banned spelling (glossary)`, findings.banned, (r) =>
    `    ${C.dim(`${r.line}:`)} ${C.bold(r.key)}  ${C.red(r.term)} → ${C.green(r.correct)}  ${C.dim(r.text)}`,
  );
  section(`✖ particle disagreement`, findings.particles, (r) =>
    `    ${C.dim(`${r.line}:`)} ${C.bold(r.key)}  ${C.red(r.wrong)} → ${C.green(r.correct)}  ${C.dim(r.text.slice(0, 60))}`,
  );
  section(`⚠ warned spelling (glossary)`, findings.bannedWarn, (r) =>
    `    ${C.dim(`${r.line}:`)} ${C.bold(r.key)}  ${C.yellow(r.term)} → ${C.green(r.correct)}  ${C.dim(r.text.slice(0, 60))}`,
  );
  section(`⚠ missing paired language file`, findings.missingPair, (r) => `    ${r.stem} ${C.dim(`(no ${r.lang})`)}`);

  const errors = findings.untranslated.length + findings.banned.length + findings.particles.length;
  LAST_WARNINGS = findings.bannedWarn.length + findings.missingPair.length;
  console.log(
    `\n${errors ? C.red(`${errors} errors`) : C.green("0 errors")} · ${findings.bannedWarn.length + findings.missingPair.length} warnings`,
  );
  reportDeadExceptions();
  return errors ? 1 : 0;
}

// ─────────────────────────────────────────────────────────────────────────────
// Document audit (the same engine the hook runs)
// ─────────────────────────────────────────────────────────────────────────────

function cmdCheck(rest, extra = {}) {
  const args = parseCheckArgs(rest, { initL10n: true });
  args.noFooter = Boolean(extra.noFooter);
  const cliHint = `${SCRIPT_PATH} check`;
  if (args.init) {
    initGlossary(cliHint);
    return process.exitCode ?? 0;
  }
  if (args.initL10n) {
    initL10n(cliHint);
    return process.exitCode ?? 0;
  }
  return runDocAudit(args, cliHint);
}

// ─────────────────────────────────────────────────────────────────────────────
// Entry point
// ─────────────────────────────────────────────────────────────────────────────

const USAGE = `
${C.bold("l10n.mjs")} - checks a project's Korean under one set of rules, documents and resources alike

  ${C.bold("sweep")}    [paths...] [--all] [--strict] [--explain]  the pack test, then every check below in one run, closed by what reached what
           [--register R]                           read the named files no kind covers as screen · manual · plain · spoken copy
  ${C.bold("check")}    [paths...] [--all] [--strict]            glossary audit of documents (the hook's engine and judgement)
           [--untranslated] [--list-rules] [--init]
  ${C.bold("rules")}    [paths...] [--scope S] [--all] [--json]  sentence-rule sweep; --explain prints full reasons, --strict fails on warnings
  ${C.bold("rules")}    --test [--verbose]                       verify the rule pack against its own examples
  ${C.bold("suspects")} [paths...] [--min N] [--limit N] [--json] rank the sentences that read as translated
  ${C.bold("lens")}     [paths...] [--count] [--json]            the reading lens: candidates for a person, never verdicts
  ${C.bold("audit")}    [--kind K] [--json]                      resources: missing translations, banned spellings, paired languages
           [paths... --register R]                  and the named catalogues no kind covers
  ${C.bold("list")}     [--kind K] [--lang L] [--json]           list the resource files
  ${C.bold("stats")}    [--json]                                 count strings by kind and language
  ${C.bold("grep")}     <pattern> [--regex] [--kind K] [--lang L] search the copy values
  ${C.bold("apply")}    --patch <file> [--write]                 apply a list of rewritten sentences

${C.bold("There is one source of rules.")} The glossary (the skill's GLOSSARY.base.md plus the project's
.claude/GLOSSARY.md) supplies the banned spellings for both check and audit, and the sentence rule
pack (the skill's RULES.base.json plus the project's .claude/l10n-rules.json) supplies the rules
sweep. Register a term once and documents and screen copy are both covered.

${C.bold("This tool only finds.")} Fixing belongs to whoever reads the context - a rule knows where a
word sits, never what it means there. The same 「허용 수량」 is the quantity a contract sells on one
line and the ceiling of a limit item on another, and one sentence where two rules each fired
correctly can end up reading 「라이선스 수량 라이선스 하나가」. No regex can tell those apart.

  1. ${C.bold("rules --test")}      confirm the rules produce no false positives first
  2. ${C.bold("sweep")}             pull every place to fix in one run - this is as far as the tool goes
  3. ${C.bold("read the context and rewrite")} - swapping words alone loses the meaning quietly
  4. ${C.bold("apply --patch")}     feed the rewrites back (refused when the original does not match)
  5. ${C.bold("sweep")} again       see whether the fixes created new findings - a replacement is often a banned phrase itself
  6. ${C.bold("lens")} · in-order reading   what no rule knows; the reader's part, not the tool's

${C.bold("Paths.")} rules · suspects · lens take files or directories. A file under the project keeps its
declared kind; a file outside it - a draft in a scratch directory - is read as a document. A catalogue no
kind covers (.ftl · .yml · .json · .properties) is read in the plain register unless --register names
another, and the run says which it was. audit.exclude
is honoured and the skipped names are printed. The write-time hook runs check and rules on the file
it just wrote, so every sentence rule bites at the moment of writing.

${C.bold("apply options")}
  --write        actually write to the files (a preview without it)
  --kind K       one kind only

${C.dim("apply locates a place by (file, key). It works only for kinds where the key is unique - i18n JSON ·")}
${C.dim("properties · markdown (line numbers) - and is refused for formats where the key is a tag name")}
${C.dim("(td · strong · text) and repeats within a file (HTML · boards). Those are narrowed by the line")}
${C.dim("numbers audit reports and fixed there.")}

${C.dim("Resource kinds are declared by the project's .claude/l10n.json. Keys, tags, placeholders and code")}
${C.dim("are never touched - only values. --root <dir> checks another project read-only.")}
`;

function parseArgs(argv) {
  const opts = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--write") opts.write = true;
    else if (a === "--regex") opts.regex = true;
    else if (a === "--json") opts.json = true;
    else if (a === "--test") opts.test = true;
    else if (a === "--all") opts.all = true;
    else if (a === "--verbose") opts.verbose = true;
    else if (a === "--explain") opts.explain = true;
    else if (a === "--strict") opts.strict = true;
    else if (a === "--no-footer") opts.noFooter = true;
    else if (a === "--untranslated") opts.untranslated = true;
    else if (a === "--count") opts.count = true;
    else if (a === "--scope") opts.scope = argv[++i];
    else if (a.startsWith("--scope=")) opts.scope = a.slice(8);
    else if (a === "--root") opts.root = argv[++i];
    else if (a.startsWith("--root=")) opts.root = a.slice(7);
    else if (a === "--register") opts.register = argv[++i];
    else if (a.startsWith("--register=")) opts.register = a.slice(11);
    else if (a === "--kind") opts.kind = argv[++i];
    else if (a === "--lang") opts.lang = argv[++i];
    else if (a === "--patch") opts.patch = argv[++i];
    else if (a.startsWith("--patch=")) opts.patch = a.slice(8);
    else if (a === "--min") opts.min = argv[++i];
    else if (a.startsWith("--min=")) opts.min = a.slice(6);
    else if (a === "--limit") opts.limit = argv[++i];
    else if (a.startsWith("--limit=")) opts.limit = a.slice(8);
    else if (a.startsWith("--kind=")) opts.kind = a.slice(7);
    else if (a.startsWith("--lang=")) opts.lang = a.slice(7);
    else opts._.push(a);
  }
  return opts;
}

function main() {
  const argv = process.argv.slice(2);
  // `check` owns its own flag set (the document audit's), so it is routed on the
  // raw argv before the resource-side parser sees the flags. Its exit codes match
  // check-glossary.mjs: 0 clean, 1 violations, 2 usage or glossary-format failure.
  if (argv[0] === "check") {
    try {
      return cmdCheck(argv.slice(1));
    } catch (err) {
      console.error(String(err.message || err));
      return 2;
    }
  }
  const opts = parseArgs(argv);
  const [command, ...rest] = opts._;
  try {
    if (opts.register !== undefined) {
      if (!REGISTERS.includes(opts.register)) throw new Error(`Unknown register: ${opts.register} - ${REGISTERS.join(" · ")}`);
      // The register is said of the files named beside it. With none named it would say nothing,
      // and the run would read as one made in that register.
      if (!rest.length) throw new Error("--register names how the named files are read: name the files beside it");
      NAMED_REGISTER = opts.register;
    }
    switch (command) {
      case "list":
        return cmdList(opts);
      case "stats":
        return cmdStats(opts);
      case "grep":
        if (!rest[0]) throw new Error("A search pattern is required");
        return cmdGrep(rest[0], opts);
      // Refuse loudly rather than fall through to the usage text: an agent that reaches
      // for a sweep needs to read why it is not here, not to guess the flag was renamed.
      case "replace":
        throw new Error(
          "There is no substitution command - rules find positions, and whoever reads the context does the fixing.\n" +
            "  Pull the positions with rules · audit, rewrite the sentences, and feed them back with apply --patch.",
        );
      case "audit":
        return cmdAudit({ ...opts, paths: rest });
      case "rules":
        if (opts.test) return cmdRulesTest(opts);
        return cmdRulesScan({ ...opts, paths: rest });
      case "suspects":
        return cmdSuspects({ ...opts, paths: rest });
      case "lens":
        return cmdLens({ ...opts, paths: rest });
      case "sweep":
        return cmdSweep({ ...opts, paths: rest });
      case "apply":
        if (!opts.patch) throw new Error("--patch <file> must name the list of rewrites");
        return cmdApply(opts);
      default:
        console.log(USAGE);
        // Asking for help is not a failed run; only an unknown command is.
        return command && !["--help", "-h", "help"].includes(command) ? 1 : 0;
    }
  } catch (err) {
    console.error(C.red(`✖ ${err.message}`));
    return 1;
  }
}

// `process.exit` would cut a pipe mid-write: stdout to a pipe is asynchronous, so a
// long `--json` result is delivered in pieces and the exit discards whatever is still
// queued. The consumer then gets a prefix that ends inside a string - and the guidance
// this tool prints tells the reader to pipe that JSON somewhere. Setting the code and
// letting the event loop drain is the only spelling that keeps the two compatible.
process.exitCode = main();
