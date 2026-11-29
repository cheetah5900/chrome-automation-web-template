"""Telegram long-polling bot controlling the 2-channel LangGraph + Port 6969 Meta Auto Post pipeline."""

from __future__ import annotations

import html
import json
import os
import re
import socket
import threading
import time
from datetime import datetime
from pathlib import Path
from typing import Any, Callable, Optional

import requests

from app.chrome_port_lock import get_profile_lock_conflict, resolve_plate_finder_data_dir
from automation.meta_langgraph_pipeline import (
    _check_voicestudio_ready,
    _count_available_stock,
    request_refill_stop,
    reset_refill_stop,
    run_all_channels,
    run_pipeline,
)
from automation.state_store import EpisodeStateStore
from automation.telegram_notifier import (
    DEFAULT_CONFIG_PATH,
    get_me,
    get_updates,
    list_channels,
    load_config,
    resolve_channel_config,
    send_message,
)

_RUN_LOCK = threading.Lock()


def _save_schedule_paused(paused: bool, config_path: Optional[Path] = None) -> None:
    """Persists schedule_paused flag in runtime/telegram_config.local.json with mode 0600."""
    path = config_path or DEFAULT_CONFIG_PATH
    if not path.is_file():
        return
    data = json.loads(path.read_text(encoding="utf-8"))
    data["schedule_paused"] = bool(paused)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    try:
        os.chmod(path, 0o600)
    except OSError:
        pass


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


def _help_text(cmd_prefix: str = "ma", project_prefix: str = "[MetaAuto]") -> str:
    p = f"/{cmd_prefix}_"
    tag = f" {html.escape(project_prefix)}" if project_prefix else ""
    return (
        f"🤖 <b><u>คำสั่งควบคุม Meta Auto Post{tag}</u></b>\n"
        f"<blockquote>"
        f"1. <b>{p}status</b> — เช็ก <b>Port 6969</b>, พอร์ต <b>9223</b>, <b>VoiceStudio</b> และสต็อกทั้ง <b>2 เพจ</b>\n"
        f"2. <b>{p}scan</b> <code>[all|finance|car]</code> — สแกนสต็อก + ช่องว่างเช้า/เย็น <b>25 วัน</b>\n"
        f"3. <b>{p}run</b> <code>[all|finance|car]</code> — รัน Full Loop เติม <b>25 วัน</b> + ย้ายคลัง + สร้างคลิป <b>&lt; 5 → 10</b>\n"
        f"4. <b>{p}refill</b> <code>[finance|car]</code> — สั่งสร้างคลิปเพิ่มจนครบ <b>~10 ตอน</b>\n"
        f"5. <b>{p}pause</b> / <b>{p}resume</b> / <b>{p}stop</b> — พัก / เปิดรอบอัตโนมัติ / หยุดงาน"
        f"</blockquote>"
    )


def handle_command(
    text: str,
    chat_id: str | int,
    config: Optional[dict[str, Any]] = None,
    runner_spawner: Optional[Callable[[Callable[[], None]], None]] = None,
    db_path: Optional[str] = None,
) -> Optional[str]:
    """Handles prefixed Telegram text commands (`/{command_prefix}_*`) for authorized chat_id."""
    persist_toggle = config is None
    cfg = config or load_config()
    if str(chat_id).strip() != str(cfg["chat_id"]).strip():
        return None

    raw = (text or "").strip()
    if not raw:
        return None
    parts = raw.split()
    full_cmd = parts[0].split("@")[0].lower()
    arg = parts[1].strip() if len(parts) > 1 else ""

    cmd_prefix = str(cfg.get("command_prefix") or "ma").strip().lower()
    project_prefix = str(cfg.get("project_prefix") or "[MetaAuto]").strip()
    expected_head = f"/{cmd_prefix}_"
    if not full_cmd.startswith(expected_head):
        # Ignore unprefixed commands or commands belonging to other projects silently
        return None

    sub = full_cmd[len(expected_head):]
    p = expected_head

    if sub in ("", "start", "help"):
        return _help_text(cmd_prefix, project_prefix)

    if sub == "status":
        api_base = cfg.get("api_base", "http://127.0.0.1:6969")
        debug_port = int(cfg.get("debug_port", 9223))
        ok_6969, prog = _check_port_6969(api_base)
        ok_chrome = _check_chrome_port(debug_port)
        vs_url = str(cfg.get("voicestudio_url") or "http://127.0.0.1:3900/profiles")
        ok_vs = _check_voicestudio_ready(vs_url)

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

        stock_parts = []
        for ch in list_channels(cfg):
            try:
                ch_cfg = resolve_channel_config(cfg, ch)
                cnt = _count_available_stock(Path(ch_cfg["main_folder"]), ch_cfg, db_path)
                stock_parts.append(f"{html.escape(ch)}: <b>{cnt}</b>")
            except Exception:
                stock_parts.append(f"{html.escape(ch)}: <b>?</b>")

        recent = EpisodeStateStore(db_path).list_recent(limit=5)
        verified_cnt = sum(1 for r in recent if r.get("status") in ("verified", "archived"))
        prog_status = html.escape(str(prog.get("status") or "idle"))
        sched_hours = [int(h) for h in (cfg.get("schedule_hours") or [9, 21])]
        sched_str = ", ".join(f"{h:02d}:00" for h in sched_hours)
        sched_state = "หยุดชั่วคราว" if cfg.get("schedule_paused") else "เปิดอยู่"
        return (
            f"📊 <b><u>สถานะระบบ Full Loop</u></b>\n\n"
            f"<b><u>บริการหลัก</u></b>\n"
            f"<blockquote>"
            f"• Port 6969: <b>{'พร้อม' if ok_6969 else 'ไม่ตอบสนอง'}</b> ({prog_status})\n"
            f"• Chrome Port {debug_port}: <b>{'เปิดอยู่' if ok_chrome else 'ปิดอยู่'}</b>\n"
            f"• {lock_line}\n"
            f"• VoiceStudio (3900): <b>{'เปิดอยู่' if ok_vs else 'ปิดอยู่'}</b>\n"
            f"• รอบอัตโนมัติ: <b>{sched_state}</b> ({sched_str})"
            f"</blockquote>\n\n"
            f"<b><u>สต็อกคลิปพร้อมลง</u></b>\n"
            f"<blockquote>"
            f"• {' | '.join(stock_parts)}\n"
            f"• ประวัติล่าสุด: <b>{verified_cnt}/{len(recent)}</b> รายการ"
            f"</blockquote>"
        )

    if sub == "scan":
        target = (arg or "all").lower()
        days_ahead = int(cfg.get("days_ahead", 25))
        available = list_channels(cfg)
        if target != "all" and target not in available:
            return f"ไม่พบเพจ <code>{html.escape(target)}</code> (เลือก all, {', '.join(available)})"

        targets = available if target == "all" else [target]
        summaries = []
        for ch in targets:
            res = run_pipeline(
                channel=ch,
                slot="both",
                days_ahead=days_ahead,
                dry_run=True,
                notify_telegram=False,
                config=cfg,
                db_path=db_path,
            )
            summaries.append(res.get("summary_text") or f"{ch}: สแกนเสร็จแล้ว")
        return "\n\n".join(summaries)

    if sub in ("run", "run_auto"):
        target = (arg or "all").lower()
        available = list_channels(cfg)
        if target != "all" and target not in available:
            return f"ไม่พบเพจ <code>{html.escape(target)}</code> (เลือก all, {', '.join(available)})"
        if not _RUN_LOCK.acquire(blocking=False):
            return f"⏳ มีงานอัปโหลดหรือสร้างคลิปกำลังรันอยู่แล้ว รอจบก่อนหรือกด {p}stop"
        reset_refill_stop()
        days_ahead = int(cfg.get("days_ahead", 25))

        def _auto_worker() -> None:
            try:
                if target == "all":
                    run_all_channels(
                        slot="both",
                        days_ahead=days_ahead,
                        dry_run=False,
                        auto_archive=True,
                        auto_refill=True,
                        loop_after_refill=True,
                        notify_telegram=True,
                        config=cfg,
                        db_path=db_path,
                    )
                else:
                    run_pipeline(
                        channel=target,
                        slot="both",
                        days_ahead=days_ahead,
                        dry_run=False,
                        auto_archive=True,
                        auto_refill=True,
                        loop_after_refill=True,
                        notify_telegram=True,
                        config=cfg,
                        db_path=db_path,
                    )
            except Exception as exc:
                try:
                    send_message(f"❌ งาน <b>{p}run {html.escape(target)}</b> ขัดข้อง: {html.escape(str(exc))}", config=cfg)
                except Exception:
                    pass
            finally:
                _RUN_LOCK.release()

        if runner_spawner:
            runner_spawner(_auto_worker)
        else:
            threading.Thread(target=_auto_worker, daemon=True).start()
        return (
            f"🤖 <b><u>รับคำสั่ง {p}run {html.escape(target)}</u></b>\n"
            f"<blockquote>กำลังเติมคิว <b>{days_ahead} วัน</b> + ย้ายคลัง + สร้างคลิปถ้า <b>&lt; 5</b> แล้ววนโพสต์ต่อ...</blockquote>"
        )

    if sub == "refill":
        target = (arg or str(cfg.get("default_channel") or "finance")).lower()
        available = list_channels(cfg)
        if target not in available:
            return f"ไม่พบเพจ <code>{html.escape(target)}</code> (เลือก {', '.join(available)})"
        if not _RUN_LOCK.acquire(blocking=False):
            return f"⏳ มีงานอัปโหลดหรือสร้างคลิปกำลังรันอยู่แล้ว รอจบก่อนหรือกด {p}stop"
        reset_refill_stop()

        def _refill_worker() -> None:
            try:
                run_pipeline(
                    channel=target,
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
                    send_message(f"❌ งาน <b>{p}refill {html.escape(target)}</b> ขัดข้อง: {html.escape(str(exc))}", config=cfg)
                except Exception:
                    pass
            finally:
                _RUN_LOCK.release()

        if runner_spawner:
            runner_spawner(_refill_worker)
        else:
            threading.Thread(target=_refill_worker, daemon=True).start()
        ch_cfg = resolve_channel_config(cfg, target)
        target_stock = int(ch_cfg.get("target_stock", 10))
        return (
            f"🎬 <b><u>รับคำสั่ง {p}refill {html.escape(target)}</u></b>\n"
            f"<blockquote>กำลังเช็ก <b>VoiceStudio</b> และเติมสต็อกถึง <b>{target_stock} ตอน</b>...</blockquote>"
        )

    if sub in ("run_morning", "run_evening"):
        slot = "morning" if sub == "run_morning" else "evening"
        if arg and not re.match(r"^\d{4}-\d{2}-\d{2}$", arg):
            return f"รูปแบบวันที่ไม่ถูกต้อง ใช้ <code>{p}run_morning 2026-12-25</code>"
        if not _RUN_LOCK.acquire(blocking=False):
            return f"⏳ มีงานอัปโหลดกำลังรันอยู่แล้ว รอจบก่อนหรือกด {p}stop"
        reset_refill_stop()

        def _worker() -> None:
            try:
                run_pipeline(
                    channel=str(cfg.get("default_channel") or "finance"),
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
        return (
            f"🎬 <b><u>รับคำสั่งรอบ {slot}</u></b>\n"
            f"<blockquote>เป้าหมาย: {cap_note} — กำลังเริ่มทำงาน...</blockquote>"
        )

    if sub == "pause":
        cfg["schedule_paused"] = True
        if persist_toggle:
            _save_schedule_paused(True)
        return (
            f"⏸️ <b><u>หยุดรอบอัตโนมัติชั่วคราวแล้ว</u></b>\n"
            f"<blockquote>ยังสั่ง <b>{p}run</b> หรือ <b>{p}scan</b> เองได้ตลอด — พิมพ์ <b>{p}resume</b> เมื่อพร้อมเปิดต่อ</blockquote>"
        )

    if sub == "resume":
        cfg["schedule_paused"] = False
        if persist_toggle:
            _save_schedule_paused(False)
        sched_hours = [int(h) for h in (cfg.get("schedule_hours") or [9, 21])]
        sched_str = ", ".join(f"{h:02d}:00" for h in sched_hours)
        return (
            f"▶️ <b><u>เปิดรอบอัตโนมัติกลับมาแล้ว</u></b>\n"
            f"<blockquote>เวลาทำงานทุกวัน: <b>{sched_str}</b></blockquote>"
        )

    if sub == "stop":
        request_refill_stop()
        api_base = cfg.get("api_base", "http://127.0.0.1:6969")
        try:
            resp = requests.post(f"{api_base.rstrip('/')}/api/meta-autopost/stop", timeout=5.0)
            if resp.ok:
                return (
                    "🛑 <b><u>สั่งหยุดงานเรียบร้อย</u></b>\n"
                    "<blockquote>หยุดทั้ง <b>Port 6969</b> และตัวสร้างคลิปแล้ว</blockquote>"
                )
            return (
                f"⚠️ <b><u>สั่งหยุดบางส่วน</u></b>\n"
                f"<blockquote>หยุดตัวสร้างคลิปแล้ว แต่ <b>Port 6969</b> ตอบกลับ <b>HTTP {resp.status_code}</b></blockquote>"
            )
        except Exception as exc:
            return (
                f"⚠️ <b><u>สั่งหยุดบางส่วน</u></b>\n"
                f"<blockquote>หยุดตัวสร้างคลิปแล้ว แต่เชื่อมต่อ <b>Port 6969</b> ไม่ได้: {html.escape(str(exc))}</blockquote>"
            )

    return _help_text(cmd_prefix, project_prefix)


def _maybe_trigger_scheduled_run(
    now_dt: datetime,
    cfg: dict[str, Any],
    triggered_slots: set[str],
    runner_spawner: Optional[Callable[[Callable[[], None]], None]] = None,
    db_path: Optional[str] = None,
) -> bool:
    """Checks if `now_dt` falls inside an un-triggered scheduled window and launches 2-channel Full Loop."""
    if cfg.get("schedule_paused"):
        return False
    schedule_hours = [int(h) for h in (cfg.get("schedule_hours") or [9, 21])]
    if now_dt.hour not in schedule_hours or now_dt.minute >= 5:
        return False

    slot_key = f"{now_dt.strftime('%Y-%m-%d')} {now_dt.hour:02d}"
    if slot_key in triggered_slots:
        return False

    if not _RUN_LOCK.acquire(blocking=False):
        return False

    triggered_slots.add(slot_key)
    reset_refill_stop()
    days_ahead = int(cfg.get("days_ahead", 25))

    def _sched_worker() -> None:
        try:
            run_all_channels(
                slot="both",
                days_ahead=days_ahead,
                dry_run=False,
                auto_archive=True,
                auto_refill=True,
                loop_after_refill=True,
                notify_telegram=True,
                config=cfg,
                db_path=db_path,
            )
        except Exception as exc:
            try:
                send_message(f"❌ งานอัตโนมัติรอบ {now_dt.hour:02d}:00 ขัดข้อง: {html.escape(str(exc))}", config=cfg)
            except Exception:
                pass
        finally:
            _RUN_LOCK.release()

    if runner_spawner:
        runner_spawner(_sched_worker)
    else:
        threading.Thread(target=_sched_worker, daemon=True).start()
    return True


def _scheduler_loop(cfg: dict[str, Any], check_interval: float = 30.0) -> None:
    """Background loop checking scheduled daily run hours cleanly inside the bot process."""
    triggered_slots: set[str] = set()
    while True:
        try:
            _maybe_trigger_scheduled_run(datetime.now(), cfg, triggered_slots)
        except Exception as exc:
            print(f"[Telegram Bot] Scheduler warning: {exc}")
        time.sleep(max(1.0, float(check_interval)))


def start_daily_scheduler(cfg: dict[str, Any], check_interval: float = 30.0) -> threading.Thread:
    """Starts the built-in daily Full-Loop scheduler daemon thread."""
    schedule_hours = [int(h) for h in (cfg.get("schedule_hours") or [9, 21])]
    sched_str = ", ".join(f"{h:02d}:00" for h in schedule_hours)
    if cfg.get("schedule_paused"):
        print(f"[Telegram Bot] Daily auto-loop PAUSED (configured: {sched_str})")
    else:
        print(f"[Telegram Bot] Daily auto-loop scheduled at {sched_str}")
    th = threading.Thread(
        target=_scheduler_loop,
        args=(cfg, check_interval),
        daemon=True,
        name="meta-daily-scheduler",
    )
    th.start()
    return th


def run_bot(poll_timeout: int = 25) -> None:
    """Runs the Telegram long-polling command loop with built-in daily auto-loop scheduler."""
    cfg = load_config()
    me = get_me(cfg)
    print(f"[Telegram Bot] Listening as @{me.get('username')} for chat_id={cfg['chat_id']}")
    start_daily_scheduler(cfg)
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
