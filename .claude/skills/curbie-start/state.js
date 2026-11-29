const { execFileSync } = require('node:child_process');
const { existsSync, readFileSync } = require('node:fs');
const path = require('node:path');

const repositoryRoot = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
const STATE_DOCUMENTS = ['CLAUDE.md', 'docs/next-session.md'];

function git(...argumentList) {
  return execFileSync('git', argumentList, { cwd: repositoryRoot, encoding: 'utf8' }).trimEnd();
}

function gitSucceeds(...argumentList) {
  try {
    execFileSync('git', argumentList, { cwd: repositoryRoot, stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function readDocument(file) {
  const fullPath = path.join(repositoryRoot, file);
  return existsSync(fullPath) ? readFileSync(fullPath, 'utf8').split('\n') : [];
}

function statusLines(file, lines) {
  if (file !== 'CLAUDE.md') return lines.map((text, index) => ({ text, lineNumber: index + 1 }));
  const start = lines.findIndex((text) => text.startsWith('## Status'));
  const end = lines.findIndex((text, index) => index > start && text.startsWith('### '));
  return lines.slice(start, end === -1 ? undefined : end).map((text, index) => ({ text, lineNumber: start + index + 1 }));
}

function main() {
  const drift = [];
  const claims = [];
  const branch = git('branch', '--show-current');
  const head = git('log', '-1', '--format=%h %s');
  const changedFiles = git('status', '--short').split('\n').filter(Boolean);
  const isTreeClean = changedFiles.length === 0;
  const packageJson = JSON.parse(readFileSync(path.join(repositoryRoot, 'server', 'package.json'), 'utf8'));
  const installedPackages = new Set([...Object.keys(packageJson.dependencies || {}), ...Object.keys(packageJson.devDependencies || {})]);

  for (const file of STATE_DOCUMENTS) {
    for (const { text, lineNumber } of statusLines(file, readDocument(file))) {
      const where = `${file}:${lineNumber}`;
      for (const match of text.matchAll(/`([0-9a-f]{7,40})`/g)) {
        const hash = match[1];
        if (!gitSucceeds('cat-file', '-e', `${hash}^{commit}`)) drift.push(`DRIFT  ${where} names commit ${hash}, which doesn't exist`);
        else if (!gitSucceeds('merge-base', '--is-ancestor', hash, 'HEAD')) drift.push(`DRIFT  ${where} names commit ${hash}, which isn't on ${branch}`);
      }
      if (/\buncommitted\b/i.test(text)) {
        const claim = `${where}: ${text.trim().slice(0, 160)}`;
        if (isTreeClean) drift.push(`DRIFT  ${claim}  (the working tree is clean)`);
        else claims.push(`CLAIM  ${claim}`);
      }
      for (const match of text.matchAll(/npm install[^`]*?\s(@?[a-z0-9][a-z0-9._/-]*?)@\d/gi)) {
        if (installedPackages.has(match[1])) drift.push(`DRIFT  ${where} says to install ${match[1]}, which is already in server/package.json`);
      }
    }
  }

  const devLogHeaders = readDocument('docs/dev-log.md').filter((text) => /^## Session \d+/.test(text));
  let isInsideFence = false;
  const findingCount = readDocument('docs/review-findings.md').filter((text) => {
    if (text.startsWith('```')) isInsideFence = !isInsideFence;
    return !isInsideFence && text.startsWith('### ');
  }).length;

  console.log('curbie-start state');
  console.log(`Branch ${branch} at ${head}`);
  console.log(isTreeClean ? 'Working tree clean' : `Uncommitted: ${changedFiles.length} path(s)\n  ${changedFiles.join('\n  ')}`);
  console.log(`Last dev-log entry: ${devLogHeaders.at(-1) || 'none'}`);
  console.log(`Open review findings: ${findingCount} (docs/review-findings.md)`);
  if (claims.length) console.log(`\nClaims of uncommitted work to compare with the list above:\n${claims.join('\n')}`);
  if (drift.length === 0) {
    console.log('\nPASS  the state docs match the repo');
    return;
  }
  console.log(`\n${drift.join('\n')}\n\n${drift.length} drift finding(s). Fix the docs before starting work.`);
  process.exitCode = 1;
}

main();
