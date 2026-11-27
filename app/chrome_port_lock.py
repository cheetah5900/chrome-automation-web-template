"""Cross-system Chrome CDP port queue/lock compatible with plate-finder/src/job-lock.js."""

from __future__ import annotations

import json
import os
import re
import secrets
import threading
import time
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Iterator, Optional

_INPROC_LOCKS_GUARD = threading.Lock()
_INPROC_PORT_LOCKS: dict[int, threading.Lock] = {}

_DEFAULT_MAX_HOLD_MS = 45 * 60 * 1000
_COMMENT_NAME_RE = re.compile(r"คอมเมนต์|ดันโพสต์|โพสต์ขาย|ตรวจอนุมัติโพสต์|ตรวจลิมิตโพสต์")
_MID_SCRAPE_RE = re.compile(r"ตรวจสถานะกลุ่ม|ขอเข้ากลุ่ม")


def _get_inproc_lock(port: int) -> threading.Lock:
    with _INPROC_LOCKS_GUARD:
        lock = _INPROC_PORT_LOCKS.get(port)
        if lock is None:
            lock = threading.Lock()
            _INPROC_PORT_LOCKS[port] = lock
        return lock


def _iso_utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def resolve_plate_finder_data_dir() -> Optional[Path]:
    """Resolve plate-finder's data directory for shared Chrome port locking, or None if disabled/missing."""
    disabled = str(os.environ.get("CHROME_PORT_LOCK_DISABLED", "")).strip().lower()
    if disabled in ("1", "true", "yes", "on"):
        return None

    override = str(os.environ.get("PLATE_FINDER_DATA_DIR", "")).strip()
    if override:
        return Path(override).expanduser().resolve()

    default_dir = Path(__file__).resolve().parent.parent.parent / "plate-finder" / "data"
    if default_dir.is_dir():
        return default_dir
    return None


def _is_pid_alive(pid: Any) -> bool:
    try:
        pid_int = int(pid)
    except (TypeError, ValueError):
        return False
    if pid_int <= 0:
        return False
    try:
        os.kill(pid_int, 0)
        return True
    except PermissionError:
        return True
    except OSError:
        return False


def _get_max_hold_ms() -> int:
    try:
        raw = int(float(os.environ.get("CHROME_LOCK_MAX_HOLD_MS", _DEFAULT_MAX_HOLD_MS)))
        return max(1000, raw)
    except (TypeError, ValueError):
        return _DEFAULT_MAX_HOLD_MS


def _is_lock_stale(cur: dict[str, Any]) -> bool:
    started_at = str(cur.get("startedAt") or "").strip()
    if not started_at:
        return False
    try:
        iso_str = started_at[:-1] + "+00:00" if started_at.endswith("Z") else started_at
        dt = datetime.fromisoformat(iso_str)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        age_ms = (datetime.now(timezone.utc) - dt).total_seconds() * 1000.0
        return age_ms > _get_max_hold_ms()
    except Exception:
        return False


def _read_json(path: Path, default: Any) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return default


def _normalize_lane(lane: Optional[str], name: str = "") -> str:
    if lane in ("comment", "scrape"):
        return lane
    return "comment" if _COMMENT_NAME_RE.search(str(name or "")) else "scrape"


def _priority_for_lane(lane: Optional[str], name: str = "") -> float:
    if _normalize_lane(lane, name) == "comment":
        return 1.0
    if _MID_SCRAPE_RE.search(str(name or "")):
        return 1.5
    return 2.0


def _lock_file_for_profile(data_dir: Path, port: int) -> Path:
    return data_dir / f"chrome-port-{int(port)}.lock"


def _state_file(data_dir: Path) -> Path:
    return data_dir / "jobs-state.json"


def _read_valid_lock(file_path: Path) -> Optional[dict[str, Any]]:
    cur = _read_json(file_path, None)
    if not isinstance(cur, dict):
        return None
    if not _is_pid_alive(cur.get("pid")):
        try:
            file_path.unlink(missing_ok=True)
        except OSError:
            pass
        return None
    if _is_lock_stale(cur):
        try:
            file_path.unlink(missing_ok=True)
        except OSError:
            pass
        return None
    out = dict(cur)
    out["lane"] = _normalize_lane(cur.get("lane"), str(cur.get("name") or ""))
    return out


def get_profile_lock_conflict(data_dir: Path, port: int) -> Optional[dict[str, Any]]:
    """Return active lock dict blocking `port`, or None if free."""
    p = int(port) or 9222
    return _read_valid_lock(_lock_file_for_profile(data_dir, p))


def _sort_waiting(arr: Any, filter_alive: bool = True) -> list[dict[str, Any]]:
    if not isinstance(arr, list):
        return []
    out: list[dict[str, Any]] = []
    for w in arr:
        if not isinstance(w, dict):
            continue
        if filter_alive and not _is_pid_alive(w.get("pid")):
            continue
        name = str(w.get("name") or "")
        ln = _normalize_lane(w.get("lane"), name)
        raw_prio = w.get("priority")
        try:
            prio = float(raw_prio) if raw_prio is not None and not isinstance(raw_prio, bool) else _priority_for_lane(ln, name)
        except (TypeError, ValueError):
            prio = _priority_for_lane(ln, name)
        item = dict(w)
        item["lane"] = ln
        item["priority"] = prio
        out.append(item)

    out.sort(key=lambda w: (w["priority"], str(w.get("since") or ""), str(w.get("token") or "")))
    return out


def _write_state(data_dir: Path, mutator: Callable[[dict[str, Any]], None]) -> None:
    data_dir.mkdir(parents=True, exist_ok=True)
    state_path = _state_file(data_dir)
    state_lock = Path(f"{state_path}.lock")
    locked = False
    deadline = time.monotonic() + 1.5

    while time.monotonic() < deadline:
        try:
            fd = os.open(str(state_lock), os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o644)
            try:
                os.write(fd, str(os.getpid()).encode("utf-8"))
            finally:
                os.close(fd)
            locked = True
            break
        except FileExistsError:
            try:
                holder_txt = state_lock.read_text(encoding="utf-8").strip()
                holder = int(holder_txt) if holder_txt else 0
                stat = state_lock.stat()
                if (holder and not _is_pid_alive(holder)) or (time.time() - stat.st_mtime > 3.0):
                    state_lock.unlink(missing_ok=True)
                    continue
            except OSError:
                pass
            time.sleep(0.01)
        except OSError:
            break

    try:
        st = _read_json(state_path, {"waiting": [], "last": {}})
        if not isinstance(st, dict):
            st = {"waiting": [], "last": {}}
        if not isinstance(st.get("waiting"), list):
            st["waiting"] = []
        if not isinstance(st.get("last"), dict):
            st["last"] = {}
        mutator(st)
        st["waiting"] = _sort_waiting(st.get("waiting"), filter_alive=True)
        tmp = Path(f"{state_path}.{os.getpid()}.{threading.get_ident()}.tmp")
        tmp.write_text(json.dumps(st, indent=2, ensure_ascii=False), encoding="utf-8")
        os.replace(str(tmp), str(state_path))
    except Exception:
        pass
    finally:
        if locked:
            try:
                state_lock.unlink(missing_ok=True)
            except OSError:
                pass


def _try_take_profile_lock(
    data_dir: Path,
    port: int,
    job_name: str,
    lane: str,
    token: str,
) -> bool:
    if get_profile_lock_conflict(data_dir, port):
        return False

    st = _read_json(_state_file(data_dir), {"waiting": [], "last": {}})
    waiting = st.get("waiting", []) if isinstance(st, dict) else []
    effective_port = int(port) or 9222
    pool: list[dict[str, Any]] = []
    for w in waiting:
        if not isinstance(w, dict):
            continue
        try:
            wp = int(w.get("cdpPort") or 9222)
        except (TypeError, ValueError):
            wp = 9222
        if wp == effective_port:
            pool.append(w)

    sorted_pool = _sort_waiting(pool, filter_alive=True)
    if sorted_pool:
        first = sorted_pool[0]
        first_token = first.get("token")
        if first_token:
            if first_token != token:
                return False
        elif first.get("pid") != os.getpid():
            return False

    lock_file = _lock_file_for_profile(data_dir, effective_port)
    payload = {
        "name": job_name,
        "lane": _normalize_lane(lane, job_name),
        "cdpPort": effective_port,
        "pid": os.getpid(),
        "token": token,
        "startedAt": _iso_utc_now(),
    }
    try:
        data_dir.mkdir(parents=True, exist_ok=True)
        fd = os.open(str(lock_file), os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o644)
        try:
            os.write(fd, json.dumps(payload, ensure_ascii=False).encode("utf-8"))
        finally:
            os.close(fd)
        return True
    except FileExistsError:
        return False


@contextmanager
def chrome_port_lock(
    port: int,
    job_name: str = "Meta Auto Post",
    base_last_name: str = "Meta Auto Post",
    lane: str = "scrape",
    priority: float = 3.0,
    poll_interval: float = 0.5,
    max_wait_seconds: float = 10800.0,
    should_stop: Optional[Callable[[], bool]] = None,
    on_wait: Optional[Callable[[dict[str, Any]], None]] = None,
    log_fn: Optional[Callable[[str], None]] = None,
    data_dir: Optional[Path] = None,
) -> Iterator[dict[str, Any]]:
    """
    Acquire both an in-process thread lock and plate-finder's shared profile lock
    (`chrome-port-<port>.lock` + `jobs-state.json`) for `port`.
    """
    port_num = int(port) if port else 9222
    resolved_dir = Path(data_dir).expanduser().resolve() if data_dir is not None else resolve_plate_finder_data_dir()
    inproc_lock = _get_inproc_lock(port_num)

    acquired_inproc = False
    while not acquired_inproc:
        if should_stop and should_stop():
            raise RuntimeError("Force Stop: ยกเลิกการรอคิว Chrome")
        acquired_inproc = inproc_lock.acquire(timeout=max(0.05, float(poll_interval)))

    try:
        if resolved_dir is None:
            yield {"port": port_num, "waited_sec": 0, "data_dir": None}
            return

        resolved_lane = _normalize_lane(lane, job_name)
        token = f"{os.getpid()}:{int(time.time() * 1000)}:{secrets.token_hex(3)}"
        since = _iso_utc_now()
        started_mono = time.monotonic()
        last_wait_cb = 0.0
        announced = False
        lock_file = _lock_file_for_profile(resolved_dir, port_num)

        def _ensure_waiter() -> None:
            def _mut(st: dict[str, Any]) -> None:
                waiting = st.get("waiting") if isinstance(st.get("waiting"), list) else []
                if not any(isinstance(w, dict) and w.get("token") == token for w in waiting):
                    st["waiting"] = [
                        *waiting,
                        {
                            "name": job_name,
                            "lane": resolved_lane,
                            "priority": float(priority),
                            "pid": os.getpid(),
                            "token": token,
                            "since": since,
                            "cdpPort": port_num,
                            "lockScope": "profile",
                        },
                    ]

            _write_state(resolved_dir, _mut)

        def _remove_waiter() -> None:
            def _mut(st: dict[str, Any]) -> None:
                waiting = st.get("waiting") if isinstance(st.get("waiting"), list) else []
                st["waiting"] = [
                    w for w in waiting if isinstance(w, dict) and w.get("token") != token
                ]

            _write_state(resolved_dir, _mut)

        _ensure_waiter()
        try:
            while not _try_take_profile_lock(resolved_dir, port_num, job_name, resolved_lane, token):
                if should_stop and should_stop():
                    _remove_waiter()
                    raise RuntimeError("Force Stop: ยกเลิกการรอคิว Chrome")

                now_mono = time.monotonic()
                waited_sec = int(round(now_mono - started_mono))
                if now_mono - started_mono > max_wait_seconds:
                    _remove_waiter()
                    raise TimeoutError(f"{job_name}: รอคิว Chrome พอร์ต {port_num} นานเกินกำหนด")

                if not announced or (now_mono - last_wait_cb >= 5.0):
                    conflict = get_profile_lock_conflict(resolved_dir, port_num) or {}
                    holder_name = str(conflict.get("name") or "งานอื่น")
                    if not announced and log_fn:
                        log_fn(
                            f"[chrome-port-lock:{resolved_lane}] {job_name} รอคิว — {holder_name} กำลังใช้ Chrome พอร์ต {port_num} อยู่"
                        )
                    announced = True
                    last_wait_cb = now_mono
                    if on_wait:
                        try:
                            on_wait({"port": port_num, "holder": conflict, "waited_sec": waited_sec})
                        except Exception:
                            pass

                time.sleep(max(0.05, float(poll_interval)))
                _ensure_waiter()
        except Exception:
            _remove_waiter()
            raise

        waited_sec = int(round(time.monotonic() - started_mono))
        _remove_waiter()

        ok = True
        note = "done"
        try:
            yield {"port": port_num, "waited_sec": waited_sec, "data_dir": str(resolved_dir), "token": token}
        except Exception as exc:
            ok = False
            note = str(exc) or exc.__class__.__name__
            raise
        finally:
            def _record_last(st: dict[str, Any]) -> None:
                waiting = st.get("waiting") if isinstance(st.get("waiting"), list) else []
                st["waiting"] = [
                    w for w in waiting if isinstance(w, dict) and w.get("token") != token
                ]
                last_map = st.get("last") if isinstance(st.get("last"), dict) else {}
                last_map[base_last_name] = {
                    "finishedAt": _iso_utc_now(),
                    "lane": resolved_lane,
                    "ok": ok,
                    "note": str(note)[:200],
                    "waitedSec": waited_sec,
                }
                st["last"] = last_map

            _write_state(resolved_dir, _record_last)
            cur = _read_json(lock_file, None)
            if isinstance(cur, dict) and cur.get("token") == token:
                try:
                    lock_file.unlink(missing_ok=True)
                except OSError:
                    pass
    finally:
        if acquired_inproc:
            inproc_lock.release()
