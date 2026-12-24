#!/usr/bin/env node
// swaps.mjs <revision> <path...>
// The word swaps between a revision and the working tree, each with how often it repeats.
// A proofreading pass reads as an improvement line by line; the same swap made ten times is a
// restyling, and only the tally shows it (references/korean-style.md, "Proofreading and extending
// a document that already exists").
import {execFileSync} from 'node:child_process';

const [revision, ...paths] = process.argv.slice(2);
if (!revision || paths.length === 0) {
  console.error('usage: swaps.mjs <revision> <path...>');
  process.exit(2);
}
let diff;
try {
  diff = execFileSync('git', ['diff', '-U0', '--word-diff=porcelain', revision, '--', ...paths], {
    encoding: 'utf8',
    maxBuffer: 1 << 28,
  });
} catch (error) {
  console.error(`git diff failed: ${error.message}`);
  process.exit(2);
}

const tally = new Map();
let removed = null;
for (const line of diff.split('\n')) {
  if (line.startsWith('---') || line.startsWith('+++')) {
    removed = null;
    continue;
  }
  if (line.startsWith('-')) {
    removed = line.slice(1).trim();
    continue;
  }
  if (line.startsWith('+') && removed) {
    const added = line.slice(1).trim();
    if (added) {
      const key = `${removed}\t${added}`;
      tally.set(key, (tally.get(key) ?? 0) + 1);
    }
  }
  removed = null;
}

const rows = [...tally].sort((a, b) => b[1] - a[1]);
for (const [key, count] of rows) {
  const [before, after] = key.split('\t');
  console.log(`${String(count).padStart(4)}  ${before} → ${after}`);
}
const repeated = rows.filter(([, count]) => count > 1).length;
console.log(`\n${rows.length} different swaps, ${repeated} of them repeated. A repeated swap is a restyling, and one made once is found only by reading the list: name the warrant of each or put it back.`);
