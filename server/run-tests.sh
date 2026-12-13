#!/usr/bin/env bash
# Все серверные тесты на локальной копии: чистая база, wrangler dev на :8787, мок Telegram внутри тестов.
set -u
cd "$(dirname "$0")"
rm -rf .wrangler/state
npx wrangler d1 migrations apply ironlog --local > /dev/null
npx wrangler dev --port 8787 > /tmp/ironlog-dev.log 2>&1 &
DEV=$!
trap 'kill $DEV 2>/dev/null' EXIT
for i in $(seq 1 60); do curl -s -o /dev/null http://127.0.0.1:8787/ && break; sleep 1; done
fail=0
for t in test.mjs test-bot.mjs test-stage0.mjs test-live.mjs test-merge.mjs test-channel.mjs test-plan.mjs; do
  out=$(timeout 120 node "$t" 2>&1); code=$?
  okc=$(grep -c '^ok' <<< "$out"); bad=$(grep -c 'FAIL' <<< "$out")
  echo "$t: ok=$okc fail=$bad exit=$code"
  if [ "$code" -ne 0 ] || [ "$bad" -ne 0 ]; then fail=1; grep -A3 'FAIL' <<< "$out" | head -20; fi
done
[ "$fail" -eq 0 ] && echo "ALL TESTS PASSED" || { echo "TESTS FAILED"; tail -30 /tmp/ironlog-dev.log; }
exit $fail
