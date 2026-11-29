const { execFileSync } = require('node:child_process');
const { existsSync, readFileSync, readdirSync } = require('node:fs');
const path = require('node:path');

const CODE_PATHS = ['server/src', 'server/views', 'server/public', 'scripts', 'diagnostics', 'skills'];
const MINIMUM_PHRASE_LENGTH = 12;
const MINIMUM_IDENTIFIER_LENGTH = 6;
const ENVIRONMENT_VARIABLE_PATTERN = /^(CURBIE|ANTHROPIC|OLLAMA)_[A-Z0-9_]+$/;

const git = (...argumentList) => execFileSync('git', argumentList, { cwd: repositoryRoot, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const repositoryRoot = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
const baseReference = process.argv[2] || 'HEAD';

function isCodeFile(file) {
  return CODE_PATHS.some((prefix) => file.startsWith(`${prefix}/`)) && !/\.spec\.ts$/.test(file);
}

function readChangedLines() {
  const removed = [];
  const added = [];
  let currentFile = '';
  for (const line of git('diff', '-U0', baseReference, '--', ...CODE_PATHS).split('\n')) {
    if (line.startsWith('+++ ')) currentFile = line.replace(/^\+\+\+ (b\/)?/, '');
    else if (line.startsWith('--- ')) currentFile = line.replace(/^--- (a\/)?/, '');
    if (!isCodeFile(currentFile) || line.startsWith('+++') || line.startsWith('---')) continue;
    if (line.startsWith('-')) removed.push({ file: currentFile, text: line.slice(1) });
    if (line.startsWith('+')) added.push({ file: currentFile, text: line.slice(1) });
  }
  for (const file of git('ls-files', '--others', '--exclude-standard', '--', ...CODE_PATHS).split('\n').filter(isCodeFile)) {
    for (const text of readFileSync(path.join(repositoryRoot, file), 'utf8').split('\n')) added.push({ file, text });
  }
  return { removed, added };
}

function extractLiterals(text) {
  const literals = [];
  for (const match of text.matchAll(/'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)) {
    const raw = (match[1] ?? match[2] ?? match[3] ?? '').replace(/\\(.)/g, '$1');
    const staticText = raw.split('${')[0];
    if (staticText.trim()) literals.push(staticText);
  }
  return literals;
}

function extractDeclaredNames(text) {
  const names = [];
  for (const match of text.matchAll(/\b(?:function|class|interface|type|const|let)\s+([A-Za-z_][A-Za-z0-9_]*)/g)) {
    if (match[1].length >= MINIMUM_IDENTIFIER_LENGTH) names.push(match[1]);
  }
  return names;
}

function searchPhrases(literal) {
  const trimmed = literal.replace(/[\s.:;,!?]+$/, '').trim();
  if (trimmed.length < MINIMUM_PHRASE_LENGTH || !/\s/.test(trimmed)) return [];
  const words = trimmed.split(/\s+/);
  const phrases = [trimmed];
  if (words.length >= 4) phrases.push(words.slice(1).join(' '));
  return phrases;
}

function listCodeText() {
  const files = git('ls-files', '--cached', '--others', '--exclude-standard', '--', ...CODE_PATHS).split('\n').filter(Boolean);
  return files
    .filter((file) => existsSync(path.join(repositoryRoot, file)))
    .map((file) => readFileSync(path.join(repositoryRoot, file), 'utf8'))
    .join('\n');
}

function listDocuments() {
  const documents = ['README.md', 'CLAUDE.md'];
  for (const file of readdirSync(path.join(repositoryRoot, 'docs'))) {
    if (file.endsWith('.md') && file !== 'dev-log.md') documents.push(`docs/${file}`);
  }
  const skillsDirectory = path.join(repositoryRoot, '.claude', 'skills');
  for (const skill of readdirSync(skillsDirectory)) {
    if (existsSync(path.join(skillsDirectory, skill, 'SKILL.md'))) documents.push(`.claude/skills/${skill}/SKILL.md`);
  }
  return documents
    .filter((file) => existsSync(path.join(repositoryRoot, file)))
    .map((file) => ({ file, lines: readFileSync(path.join(repositoryRoot, file), 'utf8').split('\n') }));
}

function findInDocuments(documents, needle, isWholeWord) {
  const hits = [];
  const pattern = isWholeWord
    ? new RegExp(`\\b${needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`)
    : null;
  const lowerNeedle = needle.toLowerCase();
  for (const document of documents) {
    document.lines.forEach((line, index) => {
      const isHit = pattern ? pattern.test(line) : line.toLowerCase().includes(lowerNeedle);
      if (isHit) hits.push(`${document.file}:${index + 1}`);
    });
  }
  return hits;
}

function main() {
  const { removed, added } = readChangedLines();
  const codeText = listCodeText();
  const lowerCodeText = codeText.toLowerCase();
  const documents = listDocuments();
  const findings = [];
  const reported = new Set();

  for (const { file, text } of removed) {
    for (const literal of extractLiterals(text)) {
      for (const phrase of searchPhrases(literal)) {
        if (lowerCodeText.includes(phrase.toLowerCase()) || reported.has(phrase)) continue;
        const hits = findInDocuments(documents, phrase, false);
        if (hits.length === 0) continue;
        reported.add(phrase);
        findings.push(`STALE         "${phrase}" (removed from ${file}) is still in: ${hits.join(', ')}`);
        break;
      }
    }
    for (const name of extractDeclaredNames(text)) {
      if (new RegExp(`\\b${name}\\b`).test(codeText) || reported.has(name)) continue;
      const hits = findInDocuments(documents, name, true);
      if (hits.length === 0) continue;
      reported.add(name);
      findings.push(`STALE         ${name} (removed from ${file}) is still named in: ${hits.join(', ')}`);
    }
  }

  const installationDocument = documents.find((document) => document.file === 'docs/installation.md');
  const installationText = installationDocument ? installationDocument.lines.join('\n') : '';
  for (const { file, text } of added) {
    for (const literal of extractLiterals(text)) {
      if (!ENVIRONMENT_VARIABLE_PATTERN.test(literal) || reported.has(literal)) continue;
      if (installationText.includes(literal)) continue;
      reported.add(literal);
      findings.push(`UNDOCUMENTED  ${literal} (added in ${file}) is not in docs/installation.md`);
    }
  }

  console.log(`curbie-docsync (code changes since ${baseReference}, checked against README, CLAUDE.md, docs/*.md and skill files)`);
  if (findings.length === 0) {
    console.log('PASS  no stale references or undocumented environment variables found');
    return;
  }
  console.log(findings.join('\n'));
  console.log(`\n${findings.length} finding(s). Update each doc, or say why the reference is still right.`);
  process.exitCode = 1;
}

main();
