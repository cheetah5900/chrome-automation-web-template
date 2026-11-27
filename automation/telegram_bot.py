"""Telegram long-polling bot controlling the LangGraph + Port 6969 Meta Auto Post pipeline."""

from __future__ import annotations

import html
import re
import socket
import threading
import time
from typing import Any, Callable, Optional

import requests

from app.chrome_port_lock import get_profile_lock_conflict, resolve_plate_finder_data_dir
from automation.meta_langgraph_pipeline import (
    request_refill_stop,
    reset_refill_stop,
    run_pipeline,
)
from automation.state_store import EpisodeStateStore
from automation.telegram_notifier import get_me, get_updates, load_config, send_message

_RUN_LOCK = threading.Lock()


def _check_port_6969(api_base: str) -> tuple[bool, dict[str, Any]]:
    try:
        cfg_resp = requests.get(f"{api_base.rstrip('/')}/api/config", timeout=3.0)
        prog_resp = requests.get(f"{api_base.rstrip('/')}/api/meta-autopost/progress", timeout=3.0)
        prog = prog_resp.json() if prog_resp.ok else {}
        return cfg_resp.ok, prog
    except Exception:
        return False, {}


def _check_chrome_port(port: int) -> bool:
    try:
        with socket.create_connection(("127.0.0.1", int(port)), timeout=1.5):
            return True
    except OSError:
        return False


def _help_text() -> str:
    return (
        "🤖 <b>คำสั่งควบคุม Meta Auto Post</b>\n"
        "1. /status — เช็ก Port <b>6969</b>, Chrome และคิวล่าสุด\n"
        "2. /scan — สแกนสต็อก + เช็กช่องว่างเช้า/เย็นล่วงหน้า <b>25</b> วัน\n"
        "3. /run_auto — เติมเช้า–เย็นอัตโนมัติ (25 วัน) + ย้ายคลัง + เติมคลิปเมื่อ &lt; 5\n"
        "4. /refill — สั่งสร้างคลิปเพิ่มจนครบ ~15 ตอนทันที (ต้องเปิด VoiceStudio)\n"
        "5. /stop — สั่งหยุดงานอัปโหลดและสร้างคลิป\n"
        "(ยังใช้ /run_morning หรือ /run_evening ตามด้วย YYYY-MM-DD ได้เหมือนเดิม)"
    )


def handle_command(
    text: str,
    chat_id: str | int,
    config: Optional[dict[str, Any]] = None,
    runner_spawner: Optional[Callable[[Callable[[], None]], None]] = None,
    db_path: Optional[str] = None,
) -> Optional[str]:
    """Handles a single Telegram text command strictly for authorized chat_id."""
    cfg = config or load_config()
    if str(chat_id).strip() != str(cfg["chat_id"]).strip():
        return None

    raw = (text or "").strip()
    if not raw:
        return None
    parts = raw.split()
    cmd = parts[0].split("@")[0].lower()
    arg = parts[1].strip() if len(parts) > 1 else ""

    if cmd in ("/start", "/help"):
        return _help_text()

    if cmd == "/status":
        api_base = cfg.get("api_base", "http://127.0.0.1:6969")
        debug_port = int(cfg.get("debug_port", 9223))
        ok_6969, prog = _check_port_6969(api_base)
        ok_chrome = _check_chrome_port(debug_port)
        lock_line = f"คิวพอร์ต {debug_port}: <b>ว่าง</b> (พร้อมใช้สิทธิ์ระดับ 3)"
        try:
            data_dir = resolve_plate_finder_data_dir()
            if data_dir is not None:
                conflict = get_profile_lock_conflict(data_dir, debug_port)
                if conflict:
                    holder = html.escape(str(conflict.get("name") or "งานอื่น"))
                    lock_line = f"คิวพอร์ต {debug_port}: <b>ไม่ว่าง</b> ({holder} ถืออยู่ — ระบบจะต่อคิวระดับ 3)"
        except Exception:
            pass
        recent = EpisodeStateStore(db_path).list_recent(limit=5)
        verified_cnt = sum(1 for r in recent if r.get("status") in ("verified", "archived"))
        prog_status = html.escape(str(prog.get("status") or "idle"))
        prog_msg = html.escape(str(prog.get("message") or "-")[:100])
        return (
            f"📊 <b>สถานะระบบ</b>\n"
            f"Port 6969: <b>{'พร้อม' if ok_6969 else 'ไม่ตอบสนอง'}</b> ({prog_status})\n"
            f"Chrome Port {debug_port}: <b>{'เปิดอยู่' if ok_chrome else 'ปิดอยู่'}</b>\n"
            f"{lock_line}\n"
            f"งานล่าสุด: {prog_msg}\n"
            f"ประวัติล่าสุดในระบบ: สำเร็จ <b>{verified_cnt}/{len(recent)}</b> รายการ"
        )

    if cmd == "/scan":
        days_ahead = int(cfg.get("days_ahead", 25))
        res = run_pipeline(
            slot="both",
            days_ahead=days_ahead,
            dry_run=True,
            notify_telegram=False,
            config=cfg,
            db_path=db_path,
        )
        return res.get("summary_text") or "สแกนเสร็จแล้ว"

    if cmd == "/run_auto":
        if not _RUN_LOCK.acquire(blocking=False):
            return "⏳ มีงานอัปโหลดหรือสร้างคลิปกำลังรันอยู่แล้ว รอจบก่อนหรือกด /stop"
        reset_refill_stop()
        days_ahead = int(cfg.get("days_ahead", 25))

        def _auto_worker() -> None:
            try:
                run_pipeline(
                    slot="both",
                    days_ahead=days_ahead,
                    dry_run=False,
                    auto_archive=True,
                    auto_refill=True,
                    notify_telegram=True,
                    config=cfg,
                    db_path=db_path,
                )
            except Exception as exc:
                try:
                    send_message(f"❌ งาน <b>auto</b> ขัดข้อง: {html.escape(str(exc))}", config=cfg)
                except Exception:
                    pass
            finally:
                _RUN_LOCK.release()

        if runner_spawner:
            runner_spawner(_auto_worker)
        else:
            threading.Thread(target=_auto_worker, daemon=True).start()
        return f"🤖 รับคำสั่ง <b>/run_auto</b> แล้ว — กำลังสแกนเติมเช้า/เย็น (<b>{days_ahead}</b> วัน) + ย้ายคลัง + เช็กสต็อก..."

    if cmd == "/refill":
        if not _RUN_LOCK.acquire(blocking=False):
            return "⏳ มีงานอัปโหลดหรือสร้างคลิปกำลังรันอยู่แล้ว รอจบก่อนหรือกด /stop"
        reset_refill_stop()

        def _refill_worker() -> None:
            try:
                run_pipeline(
                    slot="both",
                    dry_run=False,
                    auto_archive=False,
                    auto_refill=True,
                    refill_only=True,
                    notify_telegram=True,
                    config=cfg,
                    db_path=db_path,
                )
            except Exception as exc:
                try:
                    send_message(f"❌ งาน <b>refill</b> ขัดข้อง: {html.escape(str(exc))}", config=cfg)
                except Exception:
                    pass
            finally:
                _RUN_LOCK.release()

        if runner_spawner:
            runner_spawner(_refill_worker)
        else:
            threading.Thread(target=_refill_worker, daemon=True).start()
        target_stock = int(cfg.get("target_stock", 15))
        return f"🎬 รับคำสั่ง <b>/refill</b> แล้ว — กำลังเช็ก VoiceStudio และเติมสต็อกคลิปถึง <b>{target_stock}</b> ตอน..."

    if cmd in ("/run_morning", "/run_evening"):
        slot = "morning" if cmd == "/run_morning" else "evening"
        if arg and not re.match(r"^\d{4}-\d{2}-\d{2}$", arg):
            return "รูปแบบวันที่ไม่ถูกต้อง ใช้ <code>/run_morning 2026-12-25</code>"
        if not _RUN_LOCK.acquire(blocking=False):
            return "⏳ มีงานอัปโหลดกำลังรันอยู่แล้ว รอจบก่อนหรือกด /stop"
        reset_refill_stop()

        def _worker() -> None:
            try:
                run_pipeline(
                    slot=slot,
                    max_date=arg,
                    dry_run=False,
                    auto_archive=True,
                    auto_refill=False,
                    notify_telegram=True,
                    config=cfg,
                    db_path=db_path,
                )
            except Exception as exc:
                try:
                    send_message(f"❌ งาน <b>{slot}</b> ขัดข้อง: {html.escape(str(exc))}", config=cfg)
                except Exception:
                    pass
            finally:
                _RUN_LOCK.release()

        if runner_spawner:
            runner_spawner(_worker)
        else:
            threading.Thread(target=_worker, daemon=True).start()
        cap_note = f"ไม่เกิน <b>{arg}</b>" if arg else "ทุกตอนที่พร้อม"
        return f"🎬 รับคำสั่งรอบ <b>{slot}</b> ({cap_note}) แล้ว กำลังเริ่มทำงาน..."

    if cmd == "/stop":
        request_refill_stop()
        api_base = cfg.get("api_base", "http://127.0.0.1:6969")
        try:
            resp = requests.post(f"{api_base.rstrip('/')}/api/meta-autopost/stop", timeout=5.0)
            if resp.ok:
                return "🛑 ส่งคำสั่งหยุด Port <b>6969</b> และตัวสร้างคลิปแล้ว"
            return f"⚠️ สั่งหยุดสร้างคลิปแล้ว แต่ Port 6969 ตอบกลับ HTTP {resp.status_code}"
        except Exception as exc:
            return f"⚠️ สั่งหยุดสร้างคลิปแล้ว แต่เชื่อมต่อ Port 6969 ไม่ได้: {html.escape(str(exc))}"

    return _help_text()


def run_bot(poll_timeout: int = 25) -> None:
    """Runs the Telegram long-polling command loop."""
    cfg = load_config()
    me = get_me(cfg)
    print(f"[Telegram Bot] Listening as @{me.get('username')} for chat_id={cfg['chat_id']}")
    offset: Optional[int] = None

    while True:
        try:
            updates = get_updates(offset=offset, timeout=poll_timeout, config=cfg)
            for upd in updates:
                offset = int(upd["update_id"]) + 1
                msg = upd.get("message") or {}
                chat = msg.get("chat") or {}
                text = msg.get("text") or ""
                if not text:
                    continue
                reply = handle_command(text=text, chat_id=chat.get("id", ""), config=cfg)
                if reply:
                    send_message(reply, config=cfg)
        except Exception as exc:
            print(f"[Telegram Bot] Poll warning: {exc}")
            time.sleep(3.0)


if __name__ == "__main__":
    run_bot()
