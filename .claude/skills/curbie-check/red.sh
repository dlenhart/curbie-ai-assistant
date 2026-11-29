#!/usr/bin/env bash
set -uo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
state_dir="$repo_root/.claude/skills/curbie-check/.state"
mkdir -p "$state_dir"

changed_specs=()
while IFS= read -r line; do
  [ -n "$line" ] && changed_specs+=("$line")
done <<<"$(cd "$repo_root" && { git diff --name-only HEAD; git ls-files --others --exclude-standard; } | grep -E '^server/src/.*\.spec\.ts$' | sort -u)"

if [ "${#changed_specs[@]}" -eq 0 ]; then
  echo "curbie-check --red: no new or changed spec files against HEAD."
  exit 0
fi

work_root="$(cd "$(mktemp -d -t curbie-red)" && pwd -P)"
worktree="$work_root/tree"
cleanup() {
  git -C "$repo_root" worktree remove --force "$worktree" >/dev/null 2>&1
  rm -rf "$work_root"
}
trap cleanup EXIT

git -C "$repo_root" worktree add --detach --quiet "$worktree" HEAD || exit 2
ln -s "$repo_root/server/node_modules" "$worktree/server/node_modules"

existing_at_head=()
for spec in "${changed_specs[@]}"; do
  [ -f "$worktree/$spec" ] && existing_at_head+=("$worktree/$spec")
done
if [ "${#existing_at_head[@]}" -gt 0 ]; then
  (cd "$worktree/server" && npx jest --silent --json --outputFile="$state_dir/red-head.json" "${existing_at_head[@]}") >/dev/null 2>&1
else
  echo '{"testResults":[]}' >"$state_dir/red-head.json"
fi

working_specs=()
for spec in "${changed_specs[@]}"; do
  mkdir -p "$(dirname "$worktree/$spec")"
  cp "$repo_root/$spec" "$worktree/$spec"
  working_specs+=("$worktree/$spec")
done
(cd "$worktree/server" && npx jest --silent --json --outputFile="$state_dir/red-new.json" "${working_specs[@]}") >/dev/null 2>&1

node - "$state_dir/red-head.json" "$state_dir/red-new.json" "$worktree/" <<'NODE'
const [headPath, newPath, worktreePrefix] = process.argv.slice(2);
const head = require(headPath);
const fresh = require(newPath);
const relative = (name) => name.replace(worktreePrefix, '');
const passingAtHead = new Set();
for (const suite of head.testResults) {
  for (const test of suite.assertionResults || []) {
    if (test.status === 'passed') passingAtHead.add(`${relative(suite.name)} :: ${test.fullName}`);
  }
}
const lines = [];
let notRedCount = 0;
for (const suite of fresh.testResults) {
  const file = relative(suite.name);
  const tests = suite.assertionResults || [];
  if (tests.length === 0) {
    const messageLines = (suite.message || '').replace(/\u001b\[[0-9;]*m/g, '').split('\n').map((text) => text.trim()).filter(Boolean);
    const reason = messageLines.find((text) => /TS\d{4}|Error:|Cannot find/.test(text)) || messageLines[0] || 'no message';
    lines.push(`RED      ${file} (suite does not run against HEAD: ${reason})`);
    continue;
  }
  for (const test of tests) {
    const key = `${file} :: ${test.fullName}`;
    if (test.status === 'failed') lines.push(`RED      ${key}`);
    else if (test.status === 'passed' && !passingAtHead.has(key)) {
      lines.push(`NOT RED  ${key}  (new or renamed, and already passes against HEAD)`);
      notRedCount += 1;
    }
  }
}
console.log('curbie-check --red (new or changed tests run against the last commit)');
console.log(lines.length ? lines.join('\n') : 'No new tests found; unchanged tests that pass at HEAD are not listed.');
console.log(notRedCount ? `\n${notRedCount} test(s) were never red. Each needs a reason (pinning existing behaviour) or a stronger assertion.` : '\nEvery new test fails against HEAD.');
process.exit(notRedCount ? 1 : 0);
NODE
