"""Scheduled Full-Loop runner: ensures Port 6969 & Telegram bot are alive, then runs all channels sequentially."""

from __future__ import annotations

import argparse
import os
import subprocess
import sys
import time
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator, Optional

import requests

from automation.meta_langgraph_pipeline import reset_refill_stop, run_all_channels, run_pipeline
from automation.telegram_notifier import load_config, send_message

REPO_ROOT = Path(__file__).resolve().parent.parent
LOCK_FILE = REPO_ROOT / "runtime" / "full_loop.lock"
VENV_PYTHON = Path(sys.executable)


def _is_pid_alive(pid: int) -> bool:
    if pid <= 0:
        return False
    try:
        os.kill(pid, 0)
        return True
    except PermissionError:
        return True
    except OSError:
        return False


@contextmanager
def full_loop_lock(lock_path: Path = LOCK_FILE) -> Iterator[bool]:
    """Acquires an atomic PID lock file to prevent overlapping scheduled full-loop runs."""
    lock_path.parent.mkdir(parents=True, exist_ok=True)
    acquired = False
    for _ in range(2):
        try:
            fd = os.open(str(lock_path), os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o644)
            try:
                os.write(fd, f"{os.getpid()}\n".encode("utf-8"))
            finally:
                os.close(fd)
            acquired = True
            break
        except FileExistsError:
            try:
                raw_pid = int(lock_path.read_text(encoding="utf-8").strip())
            except Exception:
                raw_pid = 0
            if not _is_pid_alive(raw_pid):
                lock_path.unlink(missing_ok=True)
                continue
            break

    try:
        yield acquired
    finally:
        if acquired:
            try:
                cur_pid = int(lock_path.read_text(encoding="utf-8").strip())
                if cur_pid == os.getpid():
                    lock_path.unlink(missing_ok=True)
            except Exception:
                pass


def ensure_port_6969_alive(api_base: str = "http://127.0.0.1:6969") -> bool:
    """Checks Port 6969 FastAPI health and starts uvicorn in background if offline."""
    url = f"{api_base.rstrip('/')}/api/config"
    try:
        if requests.get(url, timeout=3.0).ok:
            return True
    except Exception:
        pass

    log_file = Path("/tmp/uvicorn_6969.log")
    with log_file.open("ab") as lf:
        subprocess.Popen(
            [str(VENV_PYTHON), "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "6969"],
            cwd=str(REPO_ROOT),
            stdout=lf,
            stderr=lf,
            stdin=subprocess.DEVNULL,
            start_new_session=True,
        )
    for _ in range(15):
        time.sleep(1.0)
        try:
            if requests.get(url, timeout=2.0).ok:
                return True
        except Exception:
            pass
    return False


def ensure_telegram_bot_alive() -> bool:
    """Ensures automation.telegram_bot daemon is running if not already managed."""
    try:
        res = subprocess.run(["pgrep", "-f", "automation\\.telegram_bot"], capture_output=True, text=True)
        if res.returncode == 0 and res.stdout.strip():
            return True
    except Exception:
        pass

    log_file = Path("/tmp/telegram_bot.log")
    with log_file.open("ab") as lf:
        subprocess.Popen(
            [str(VENV_PYTHON), "-u", "-m", "automation.telegram_bot"],
            cwd=str(REPO_ROOT),
            stdout=lf,
            stderr=lf,
            stdin=subprocess.DEVNULL,
            start_new_session=True,
        )
    return True


def run_scheduled_full_loop(
    channel: str = "all",
    dry_run: bool = False,
    notify_telegram: bool = True,
    lock_path: Path = LOCK_FILE,
    config_path: Optional[str] = None,
) -> dict[str, object]:
    """Executes the scheduled 2-channel closed loop under an atomic non-overlapping lock."""
    cfg = load_config(config_path)
    with full_loop_lock(lock_path) as acquired:
        if not acquired:
            msg = "⏭️ ข้ามรอบตั้งเวลา: มีงาน Full Loop อีกรอบกำลังรันอยู่แล้ว"
            if notify_telegram:
                try:
                    send_message(msg, config=cfg)
                except Exception:
                    pass
            return {"ok": False, "skipped": True, "reason": "locked"}

        reset_refill_stop()
        ensure_port_6969_alive(cfg.get("api_base", "http://127.0.0.1:6969"))
        ensure_telegram_bot_alive()

        days_ahead = int(cfg.get("days_ahead", 25))
        if channel == "all":
            results = run_all_channels(
                slot="both",
                days_ahead=days_ahead,
                dry_run=dry_run,
                auto_archive=not dry_run,
                auto_refill=not dry_run,
                loop_after_refill=not dry_run,
                notify_telegram=notify_telegram,
                config=cfg,
            )
            return {"ok": True, "skipped": False, "results": results}

        res = run_pipeline(
            channel=channel,
            slot="both",
            days_ahead=days_ahead,
            dry_run=dry_run,
            auto_archive=not dry_run,
            auto_refill=not dry_run,
            loop_after_refill=not dry_run,
            notify_telegram=notify_telegram,
            config=cfg,
        )
        return {"ok": True, "skipped": False, "results": {channel: res}}


def main() -> None:
    parser = argparse.ArgumentParser(description="Scheduled Full-Loop 2-Channel Auto Post Runner")
    parser.add_argument("--channel", default="all", help="finance, car, or all (default: all)")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--no-telegram", action="store_true")
    args = parser.parse_args()

    out = run_scheduled_full_loop(
        channel=args.channel,
        dry_run=args.dry_run,
        notify_telegram=not args.no_telegram,
    )
    print("Full Loop Scheduler finished:", "skipped" if out.get("skipped") else list((out.get("results") or {}).keys()))


if __name__ == "__main__":
    main()
