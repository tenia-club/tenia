#!/bin/bash
# 헤드리스 크롬으로 테스트 페이지를 돌리고 결과를 출력한다. 실패가 있으면 exit 1.
cd "$(dirname "$0")/.."
PORT=8765
RES=.superpowers/last-test-results.txt
if ! curl -s -o /dev/null -X POST "http://localhost:$PORT/__results" -d ''; then
  python3 tests/serve.py $PORT >/dev/null 2>&1 &
  sleep 1
fi
rm -f "$RES"
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
PROFILE=$(mktemp -d)
"$CHROME" --headless=new --disable-gpu --no-first-run --user-data-dir="$PROFILE" \
  "http://localhost:$PORT/tests/index.html?report=1&t=$(date +%s)" >/dev/null 2>&1 &
CPID=$!
for i in $(seq 1 120); do [ -s "$RES" ] && break; sleep 0.5; done
kill $CPID 2>/dev/null; wait $CPID 2>/dev/null; rm -rf "$PROFILE"
if [ ! -s "$RES" ]; then echo "결과 없음(시간 초과)"; exit 1; fi
cat "$RES"; echo
tail -1 "$RES" | grep -q "실패 0"
