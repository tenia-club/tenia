#!/bin/bash
# 헤드리스 크롬으로 테스트 페이지를 돌리고 요약 줄을 출력한다. 실패가 있으면 exit 1.
cd "$(dirname "$0")/.."
PORT=8765
if ! curl -s -o /dev/null "http://localhost:$PORT/"; then
  python3 -m http.server $PORT >/dev/null 2>&1 &
  sleep 1
fi
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
DOM=$("$CHROME" --headless=new --disable-gpu --no-first-run --user-data-dir="$(mktemp -d)" \
  --virtual-time-budget=20000 --dump-dom "http://localhost:$PORT/tests/index.html?t=$(date +%s)" 2>/dev/null)
echo "$DOM" | grep -o '<li class="f">[^<]*' | sed 's/<li class="f">/  /'
SUM=$(echo "$DOM" | grep -o '<h1 id="summary">[^<]*' | sed 's/<h1 id="summary">//')
echo "$SUM"
[[ "$SUM" == *"실패 0"* ]]
