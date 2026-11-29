#!/usr/bin/env bash
set -uo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
skill_dir="$repo_root/.claude/skills/curbie-check"
server_dir="$repo_root/server"
state_dir="$skill_dir/.state"
port="${CURBIE_CHECK_PORT:-3917}"
mode="full"
results=()
failed=0

case "${1:-}" in
  "") ;;
  --quick) mode="quick" ;;
  --red) exec bash "$skill_dir/red.sh" ;;
  -h | --help)
    echo "Usage: check.sh [--quick | --red]"
    echo "  (none)   full gate: scripts, tests, typecheck, build, diagnostic --help, boot smoke"
    echo "  --quick  inner loop: scripts, tests related to changed files, typecheck"
    echo "  --red    confirm new or changed tests fail against the last commit"
    exit 0
    ;;
  *)
    echo "Unknown option: $1" >&2
    exit 2
    ;;
esac

mkdir -p "$state_dir"

clean_env() {
  env -i PATH="$PATH" HOME="$HOME" TMPDIR="${TMPDIR:-/tmp}" "$@"
}

run_step() {
  local name="$1"
  shift
  local log
  log="$(mktemp -t curbie-check)"
  if (cd "$server_dir" && "$@") >"$log" 2>&1; then
    results+=("PASS  $name")
  else
    results+=("FAIL  $name  (log: $log)")
    failed=1
    tail -n 40 "$log"
  fi
}

check_scripts() {
  local status=0 file
  for file in "$repo_root"/scripts/*.sh "$repo_root"/.claude/skills/*/*.sh; do
    bash -n "$file" || status=1
  done
  if command -v shellcheck >/dev/null 2>&1; then
    shellcheck --severity=warning "$repo_root"/scripts/*.sh "$repo_root"/.claude/skills/*/*.sh || status=1
  fi
  for file in "$repo_root"/diagnostics/*.js "$repo_root"/.claude/skills/*/*.js; do
    [ -e "$file" ] || continue
    node --check "$file" || status=1
  done
  return $status
}

run_tests() {
  local report="$state_dir/jest.json" total baseline failed_files
  (cd "$server_dir" && npx jest --silent --json --outputFile="$report") >"$state_dir/jest.log" 2>&1
  local jest_status=$?
  total="$(node -e 'console.log(require(process.argv[1]).numTotalTests)' "$report" 2>/dev/null || echo 0)"

  if [ "$jest_status" -ne 0 ]; then
    failed_files="$(node -e '
      const report = require(process.argv[1]);
      for (const suite of report.testResults) if (suite.status === "failed") console.log(suite.name);
    ' "$report" 2>/dev/null)"
    if [ -z "$failed_files" ]; then
      results+=("FAIL  tests (jest did not produce a report; log: $state_dir/jest.log)")
      failed=1
      tail -n 40 "$state_dir/jest.log"
      return
    fi
    local rerun_log="$state_dir/jest-rerun.log" failed_file_list=() line
    while IFS= read -r line; do failed_file_list+=("$line"); done <<<"$failed_files"
    if (cd "$server_dir" && npx jest --silent "${failed_file_list[@]}") >"$rerun_log" 2>&1; then
      local file
      while IFS= read -r file; do
        local relative="${file#"$repo_root"/}"
        local names
        names="$(node -e '
          const report = require(process.argv[1]);
          const suite = report.testResults.find((candidate) => candidate.name === process.argv[2]);
          const failing = (suite.assertionResults || []).filter((test) => test.status === "failed").map((test) => test.fullName);
          console.log(failing.join(" | ") || "(suite failed to run)");
        ' "$report" "$file")"
        echo "$(date +%F) $relative :: $names" >>"$state_dir/flaky.log"
        local seen
        seen="$(grep -cF "$relative :: $names" "$state_dir/flaky.log")"
        results+=("FLAKY $relative :: $names  (failed, then passed on rerun; seen $seen time(s), log: $state_dir/flaky.log)")
      done <<<"$failed_files"
    else
      results+=("FAIL  tests ($total total; failing files rerun and still fail; log: $rerun_log)")
      failed=1
      grep -E "●|✕" "$rerun_log" | head -n 20
      tail -n 30 "$rerun_log"
      return
    fi
  fi

  baseline="$(cat "$state_dir/test-count" 2>/dev/null || echo 0)"
  if [ "$total" -lt "$baseline" ] && [ "${CURBIE_CHECK_ALLOW_FEWER_TESTS:-}" != "1" ]; then
    results+=("FAIL  tests (count dropped from $baseline to $total; set CURBIE_CHECK_ALLOW_FEWER_TESTS=1 if that is intended)")
    failed=1
    return
  fi
  local delta=$((total - baseline))
  local sign=""
  [ "$delta" -ge 0 ] && sign="+"
  results+=("PASS  tests ($total, $sign$delta since the last green full run)")
  echo "$total" >"$state_dir/pending-test-count"
}

run_quick_tests() {
  local changed=() line
  while IFS= read -r line; do
    [ -n "$line" ] && changed+=("$repo_root/$line")
  done <<<"$(cd "$repo_root" && { git diff --name-only HEAD; git ls-files --others --exclude-standard; } | grep -E '^server/src/.*\.ts$' | sort -u)"
  if [ "${#changed[@]}" -eq 0 ]; then
    results+=("SKIP  related tests (no changed server/src files)")
    return
  fi
  run_step "related tests (${#changed[@]} changed files)" npx jest --silent --passWithNoTests --findRelatedTests "${changed[@]}"
}

diagnostic_help() {
  clean_env node "$repo_root/diagnostics/model-contract.diagnostic.js" --help >/dev/null
}

boot_smoke() {
  local data_dir server_pid status
  data_dir="$(mktemp -d -t curbie-check-data)"
  touch "$data_dir/.curbie-data-dir"
  clean_env CURBIE_MODEL_PROVIDER=anthropic ANTHROPIC_API_KEY=curbie-check-placeholder CURBIE_DATA_DIR="$data_dir" CURBIE_HTTP_PORT="$port" node dist/main.js &
  server_pid=$!
  status=1
  for _ in $(seq 1 30); do
    if curl -fsS "http://127.0.0.1:$port/" >/dev/null 2>&1 \
      && curl -fsS "http://127.0.0.1:$port/manage" >/dev/null 2>&1 \
      && curl -fsS "http://127.0.0.1:$port/manage/recipes" >/dev/null 2>&1; then
      status=0
      break
    fi
    sleep 0.5
  done
  kill "$server_pid" 2>/dev/null
  wait "$server_pid" 2>/dev/null
  rm -rf "$data_dir"
  return $status
}

run_step "scripts (bash -n, shellcheck, node --check)" check_scripts

if [ "$mode" = "quick" ]; then
  run_quick_tests
  run_step "typecheck" npm run typecheck --silent
  echo
  echo "curbie-check summary (QUICK: not the gate; run the full check before calling work done)"
  printf '%s\n' "${results[@]}"
  exit "$failed"
fi

run_tests
run_step "typecheck" npm run typecheck --silent
run_step "build" npm run build --silent
if [ "$failed" -eq 0 ]; then
  run_step "diagnostic --help (clean environment)" diagnostic_help
  run_step "boot smoke (/, /manage, /manage/recipes on :$port, clean environment)" boot_smoke
else
  results+=("SKIP  diagnostic --help and boot smoke (an earlier step failed)")
fi

if [ "$failed" -eq 0 ] && [ -f "$state_dir/pending-test-count" ]; then
  mv "$state_dir/pending-test-count" "$state_dir/test-count"
fi

echo
echo "curbie-check summary"
printf '%s\n' "${results[@]}"
exit "$failed"
