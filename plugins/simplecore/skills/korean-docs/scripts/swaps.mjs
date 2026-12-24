#!/usr/bin/env node
// swaps.mjs <revision> <path...>
// The word swaps between a revision and the working tree, each with how often it repeats.
// A proofreading pass reads as an improvement line by line; the same swap made ten times is a
// restyling, and only the tally shows it (references/korean-style.md, "Proofreading and extending
// a document that already exists").
// A changed line is paired with the line of the working tree that shares most of its words, never
// with the line git puts beside it: where a table or a list grew, git pairs lines by position, and
// a label changed inside the grown block is then paired with an unrelated line or with none.
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';

const [revision, ...paths] = process.argv.slice(2);
if (!revision || paths.length === 0) {
  console.error('usage: swaps.mjs <revision> <path...>');
  process.exit(2);
}
const git = (args) => execFileSync('git', args, {encoding: 'utf8', maxBuffer: 1 << 28});
let root;
let names;
try {
  root = git(['rev-parse', '--show-toplevel']).trim();
  names = git(['diff', '--name-only', '--diff-filter=M', revision, '--', ...paths]).split('\n').filter(Boolean);
} catch (error) {
  console.error(`git diff failed: ${error.message}`);
  process.exit(2);
}

const MINIMUM_SHARE = 0.5; // share of words two lines hold in common before they count as one line reworded
const LONGEST_RUN = 80; // a longer run is a rewrite of content, which the tally of swaps is not about

const words = (line) => line.split(/\s+/).filter(Boolean);
function share(a, b) {
  const held = new Set(a);
  let common = 0;
  for (const word of new Set(b)) if (held.has(word)) common += 1;
  return (2 * common) / (new Set(a).size + new Set(b).size);
}
// The runs of words that differ between two lines, by the longest common subsequence of their words.
function runs(a, b) {
  const table = Array.from({length: a.length + 1}, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      table[i][j] = a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const found = [];
  let removed = [];
  let added = [];
  const close = () => {
    if (removed.length && added.length) found.push([removed.join(' '), added.join(' ')]);
    removed = [];
    added = [];
  };
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      close();
      i += 1;
      j += 1;
    } else if (j >= b.length || (i < a.length && table[i + 1][j] >= table[i][j + 1])) {
      removed.push(a[i]);
      i += 1;
    } else {
      added.push(b[j]);
      j += 1;
    }
  }
  close();
  return found;
}

const tally = new Map();
for (const name of names) {
  let before;
  let after;
  try {
    before = git(['show', `${revision}:${name}`]).split('\n');
    after = readFileSync(join(root, name), 'utf8').split('\n');
  } catch (error) {
    console.error(`${name}: not read (${error.message})`);
    continue;
  }
  const kept = new Set(after);
  const held = new Set(before);
  const fresh = after.filter((line) => line.trim() && !held.has(line)).map(words);
  for (const line of before) {
    if (!line.trim() || kept.has(line)) continue;
    const old = words(line);
    let best = null;
    let most = MINIMUM_SHARE;
    for (const candidate of fresh) {
      const common = share(old, candidate);
      if (common > most) {
        most = common;
        best = candidate;
      }
    }
    if (!best) continue;
    for (const [removed, added] of runs(old, best)) {
      if (removed.length > LONGEST_RUN || added.length > LONGEST_RUN) continue;
      const key = `${removed}\t${added}`;
      tally.set(key, (tally.get(key) ?? 0) + 1);
    }
  }
}

const rows = [...tally].sort((a, b) => b[1] - a[1]);
for (const [key, count] of rows) {
  const [before, after] = key.split('\t');
  console.log(`${String(count).padStart(4)}  ${before} → ${after}`);
}
const repeated = rows.filter(([, count]) => count > 1).length;
console.log(`\n${rows.length} different swaps, ${repeated} of them repeated. A repeated swap is a restyling, and one made once is found only by reading the list: name the warrant of each or put it back.`);
