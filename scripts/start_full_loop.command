#!/usr/bin/env bash
# 1-Click macOS launcher for Port 6969 Meta Auto Post server + Telegram Bot (09:00 / 21:00 daily scheduler)
set -euo pipefail

cd "$(dirname "$0")/.."
PY="/Users/litarcopperkaikem/Documents/Repositiry/zoho-helper/venv/bin/python3"

if [ "$(curl -s -m 2 -o /dev/null -w '%{http_code}' http://127.0.0.1:6969/api/config || echo 000)" = "200" ]; then
  echo "✅ Port 6969 ทำงานอยู่แล้ว"
else
  echo "🚀 กำลังเปิด Port 6969..."
  nohup "$PY" -m uvicorn app.main:app --host 127.0.0.1 --port 6969 > /tmp/uvicorn_6969.log 2>&1 < /dev/null &
  sleep 2
fi

if pgrep -f "automation\.telegram_bot" >/dev/null 2>&1; then
  echo "✅ Telegram Bot (@fernnie_bot + รอบ 09:00, 21:00) ทำงานอยู่แล้ว"
else
  echo "🤖 กำลังเปิด Telegram Bot (@fernnie_bot + รอบ 09:00, 21:00)..."
  nohup "$PY" -u -m automation.telegram_bot > /tmp/telegram_bot.log 2>&1 < /dev/null &
  sleep 2
fi

echo "--- สรุปสถานะ ---"
echo "HTTP 6969: $(curl -s -m 2 -o /dev/null -w '%{http_code}' http://127.0.0.1:6969/api/config || echo 000)"
tail -n 3 /tmp/telegram_bot.log 2>/dev/null || true
