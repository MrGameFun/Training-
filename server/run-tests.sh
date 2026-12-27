#!/usr/bin/env bash
# Все серверные тесты на локальной копии: чистая база, wrangler dev на :8787, мок Telegram внутри тестов.
set -u
cd "$(dirname "$0")"
# порт занят — значит, остался сервер от прошлого запуска: тесты пошли бы в него, а не в свежий
if curl -s -o /dev/null http://127.0.0.1:8787/; then echo "Порт 8787 уже занят (старый wrangler dev?). Останови его и запусти снова."; exit 1; fi
rm -rf .wrangler/state
npx wrangler d1 migrations apply ironlog --local > /dev/null
# свой сеанс процессов: при выходе гасим и npx, и wrangler, и workerd, иначе сервер остаётся висеть на порту
if command -v setsid > /dev/null; then
  setsid npx wrangler dev --port 8787 > /tmp/ironlog-dev.log 2>&1 &
  DEV=$!; trap 'kill -- -$DEV 2>/dev/null' EXIT
else
  npx wrangler dev --port 8787 > /tmp/ironlog-dev.log 2>&1 &
  DEV=$!; trap 'kill $DEV 2>/dev/null; pkill -f "wrangler dev --port 8787" 2>/dev/null' EXIT
fi
ready=0
for i in $(seq 1 240); do curl -s -o /dev/null http://127.0.0.1:8787/ && { ready=1; break; }; sleep 1; done
[ "$ready" -eq 1 ] || { echo "wrangler dev не поднялся за 4 минуты"; tail -40 /tmp/ironlog-dev.log; exit 1; }
fail=0
for t in test.mjs test-bot.mjs test-stage0.mjs test-live.mjs test-merge.mjs test-channel.mjs test-plan.mjs test-report.mjs test-team.mjs; do
  out=$(timeout 120 node "$t" 2>&1); code=$?
  okc=$(grep -c '^ok' <<< "$out"); bad=$(grep -c 'FAIL' <<< "$out")
  echo "$t: ok=$okc fail=$bad exit=$code"
  if [ "$code" -ne 0 ] || [ "$bad" -ne 0 ]; then fail=1; grep -A3 'FAIL' <<< "$out" | head -20; [ "$okc" -eq 0 ] && tail -8 <<< "$out"; fi
done
[ "$fail" -eq 0 ] && echo "ALL TESTS PASSED" || { echo "TESTS FAILED"; tail -30 /tmp/ironlog-dev.log; }
exit $fail
