"""LangGraph workflow orchestrating scan -> dual-slot schedule -> Port 6969 upload -> verify -> archive & rename -> low-stock refill -> Telegram."""

from __future__ import annotations

import argparse
import asyncio
import html
import json
import re
import shutil
import subprocess
import threading
import urllib.parse
import urllib.request
from contextlib import nullcontext
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Optional, TypedDict

import requests
from langgraph.graph import END, StateGraph

from app.chrome_port_lock import chrome_port_lock
from automation.state_store import EpisodeStateStore
from automation.telegram_notifier import (
    list_channels,
    load_config,
    resolve_channel_config,
    send_message,
)
from scripts.meta_autopost_runner import (
    _find_caption_in_dir,
    _natural_sort_key,
    _read_caption_file,
    run_meta_runner,
)

SLOT_DEFAULT_HOURS = {
    "morning": (8, 0),
    "evening": (18, 0),
}

_REFILL_STOP_EVENT = threading.Event()


def request_refill_stop() -> None:
    """Signals any running producer refill loop to stop before starting the next episode."""
    _REFILL_STOP_EVENT.set()


def reset_refill_stop() -> None:
    """Clears the producer refill stop signal."""
    _REFILL_STOP_EVENT.clear()


_MONTH_MAP = {
    "january": 1,
    "jan": 1,
    "ม.ค.": 1,
    "มกราคม": 1,
    "february": 2,
    "feb": 2,
    "ก.พ.": 2,
    "กุมภาพันธ์": 2,
    "march": 3,
    "mar": 3,
    "มี.ค.": 3,
    "มีนาคม": 3,
    "april": 4,
    "apr": 4,
    "เม.ย.": 4,
    "เมษายน": 4,
    "may": 5,
    "พ.ค.": 5,
    "พฤษภาคม": 5,
    "june": 6,
    "jun": 6,
    "มิ.ย.": 6,
    "มิถุนายน": 6,
    "july": 7,
    "jul": 7,
    "ก.ค.": 7,
    "กรกฎาคม": 7,
    "august": 8,
    "aug": 8,
    "ส.ค.": 8,
    "สิงหาคม": 8,
    "september": 9,
    "sep": 9,
    "ก.ย.": 9,
    "กันยายน": 9,
    "october": 10,
    "oct": 10,
    "ต.ค.": 10,
    "ตุลาคม": 10,
    "november": 11,
    "nov": 11,
    "พ.ย.": 11,
    "พฤศจิกายน": 11,
    "december": 12,
    "dec": 12,
    "ธ.ค.": 12,
    "ธันวาคม": 12,
}


class PipelineState(TypedDict, total=False):
    channel: str
    slot: str
    hour: int
    minute: int
    start_date: str
    max_date: str
    days_ahead: int
    limit: int
    dry_run: bool
    auto_archive: bool
    auto_refill: bool
    refill_only: bool
    loop_after_refill: bool
    loop_round: int
    max_loop_rounds: int
    min_stock: int
    target_stock: int
    notify_telegram: bool
    max_retry_rounds: int
    config: dict[str, Any]
    db_path: str
    scanned_items: list[dict[str, Any]]
    occupied_slots: list[str]
    live_occupied_slots: list[str]
    occupied_captions: list[str]
    planned_items: list[dict[str, Any]]
    pending_items: list[dict[str, Any]]
    verified_slots: list[str]
    missing_items: list[dict[str, Any]]
    archived_folders: list[str]
    archive_dir_name: str
    remaining_stock: int
    generated_count: int
    refill_added: int
    refill_status: str
    retry_round: int
    errors: list[str]
    summary_text: str


_TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."]


def _format_thai_date(value: str) -> str:
    """'2026-12-02' or '2026-12-02T18:00' -> '2 ธ.ค. 2569'."""
    try:
        d = datetime.fromisoformat(str(value))
        return f"{d.day} {_TH_MONTHS[d.month - 1]} {d.year + 543}"
    except Exception:
        return str(value)


def _format_thai_date_range(first_dt: str, last_dt: str) -> str:
    a, b = _format_thai_date(first_dt), _format_thai_date(last_dt)
    return a if a == b else f"{a} ถึง {b}"


def _slot_coverage(
    occupied: list[str] | set[str],
    times: list[str],
    start_day: datetime,
    end_day: Optional[datetime],
) -> dict[str, dict[str, Any]]:
    """Per time slot: last booked date and how many free days remain up to `end_day`."""
    occ = set(occupied)
    result: dict[str, dict[str, Any]] = {}
    for hhmm in times:
        booked = sorted(s.split("T")[0] for s in occ if "T" in s and s.endswith(f"T{hhmm}"))
        need = 0
        if end_day is not None:
            cur = start_day
            while cur.date() <= end_day.date():
                if f"{cur.strftime('%Y-%m-%d')}T{hhmm}" not in occ:
                    need += 1
                cur += timedelta(days=1)
        result[hhmm] = {"last": booked[-1] if booked else None, "need": need}
    return result


def _resolve_target_times(state: "PipelineState", cfg: dict[str, Any]) -> list[str]:
    slot = (state.get("slot") or "both").lower()
    if slot == "both":
        return [str(t).strip().zfill(5) for t in (cfg.get("slots") or ["08:00", "18:00"])]
    default_h, default_m = SLOT_DEFAULT_HOURS.get(slot, (8, 0))
    hour = int(state.get("hour") if state.get("hour") is not None else default_h)
    minute = int(state.get("minute") if state.get("minute") is not None else default_m)
    return [f"{hour:02d}:{minute:02d}"]


def _resolve_horizon(state: "PipelineState", cfg: dict[str, Any]) -> tuple[datetime, Optional[datetime]]:
    days_ahead = int(state.get("days_ahead") if state.get("days_ahead") is not None else cfg.get("days_ahead", 25))
    if state.get("start_date"):
        start_day = datetime.strptime(state["start_date"], "%Y-%m-%d")
    else:
        start_day = datetime.now() + timedelta(days=1)
    if state.get("max_date"):
        end_day: Optional[datetime] = datetime.strptime(state["max_date"], "%Y-%m-%d")
    elif days_ahead > 0:
        end_day = datetime.now() + timedelta(days=days_ahead)
    else:
        end_day = None
    return start_day, end_day


def _parse_slot_from_row(row_text: str, default_year: int = 2026) -> Optional[str]:
    """Parses Meta Scheduled Posts row text into 'YYYY-MM-DDTHH:MM' if matched."""
    month_pat = "|".join(re.escape(k) for k in sorted(_MONTH_MAP.keys(), key=len, reverse=True))
    m = re.search(
        rf"\b(\d{{1,2}})\s+({month_pat})(?:\s+(20\d{{2}}))?(?:\s+at|\s*,)?\s+(\d{{1,2}}):(\d{{2}})(?:\s*(AM|PM))?\b",
        row_text,
        re.IGNORECASE,
    )
    if not m:
        return None
    day = int(m.group(1))
    month = _MONTH_MAP.get(m.group(2).lower())
    if not month:
        return None
    year = int(m.group(3)) if m.group(3) else default_year
    if year > 2400:
        year -= 543
    hour = int(m.group(4))
    minute = int(m.group(5))
    ampm = (m.group(6) or "").upper()
    if ampm == "PM" and hour < 12:
        hour += 12
    elif ampm == "AM" and hour == 12:
        hour = 0
    try:
        return datetime(year, month, day, hour, minute).strftime("%Y-%m-%dT%H:%M")
    except ValueError:
        return None


def inspect_scheduled_posts_cdp(
    port: int,
    scheduled_url: str,
    reload_page: bool = True,
    max_scrolls: int = 25,
    use_port_lock: bool = True,
) -> dict[str, Any]:
    """Reads live Meta Business Suite scheduled posts via CDP under Level-3 chrome_port_lock."""
    try:
        import websockets
    except ImportError:
        return {"ok": False, "slots": {}, "error": "websockets package unavailable"}

    def _run_unlocked() -> dict[str, Any]:
        try:
            raw_tabs = urllib.request.urlopen(f"http://127.0.0.1:{port}/json/list", timeout=3.0).read().decode("utf-8")
            tabs = json.loads(raw_tabs)
        except Exception as exc:
            return {"ok": False, "slots": {}, "error": f"Chrome port {port} unreachable: {exc}"}

        tab = next(
            (t for t in tabs if t.get("type") == "page" and "business.facebook.com" in t.get("url", "")),
            None,
        )
        created_temp_tab = False
        if not tab or not tab.get("webSocketDebuggerUrl"):
            try:
                new_url = f"http://127.0.0.1:{port}/json/new?{urllib.parse.quote(scheduled_url, safe=':/?&=')}"
                req = urllib.request.Request(new_url, method="PUT")
                raw_new = urllib.request.urlopen(req, timeout=5.0).read().decode("utf-8")
                tab = json.loads(raw_new)
                created_temp_tab = True
            except Exception as exc:
                return {"ok": False, "slots": {}, "error": f"No business.facebook.com tab found on port {port} ({exc})"}

        if not tab or not tab.get("webSocketDebuggerUrl"):
            return {"ok": False, "slots": {}, "error": f"Invalid Meta tab on port {port}"}

        async def _collect() -> dict[str, list[str]]:
            async with websockets.connect(tab["webSocketDebuggerUrl"], max_size=None) as ws:
                mid = 1

                async def _cdp(method: str, params: Optional[dict[str, Any]] = None) -> dict[str, Any]:
                    nonlocal mid
                    cur_id = mid
                    mid += 1
                    await ws.send(json.dumps({"id": cur_id, "method": method, "params": params or {}}))
                    while True:
                        msg = json.loads(await ws.recv())
                        if msg.get("id") == cur_id:
                            return msg.get("result", {})

                async def _eval(expr: str) -> Any:
                    res = await _cdp(
                        "Runtime.evaluate",
                        {
                            "expression": expr,
                            "returnByValue": True,
                            "awaitPromise": True,
                        },
                    )
                    return res.get("result", {}).get("value")

                if created_temp_tab or reload_page or "scheduled_posts" not in tab.get("url", ""):
                    if not created_temp_tab:
                        await _cdp("Page.navigate", {"url": scheduled_url})
                    await asyncio.sleep(4.5)
                    for _ in range(15):
                        cnt = await _eval("document.querySelectorAll('table tbody tr, div[role=\"row\"]').length")
                        if (cnt or 0) > 5:
                            break
                        await asyncio.sleep(1.0)

                extract_js = """
                (() => {
                    const els = Array.from(document.querySelectorAll('table tbody tr, div[role="row"]')).filter(el => {
                        if (el.parentElement && el.parentElement.closest('table tbody tr, div[role="row"]')) return false;
                        const t = (el.innerText || '').trim();
                        return t && !t.includes('Scheduled time');
                    });
                    return els.map(el => (el.innerText || '').replace(/\\s+/g, ' ').trim());
                })()
                """

                scroll_js = """
                (() => {
                    const rows = Array.from(document.querySelectorAll('table tbody tr, div[role="row"]'));
                    if (rows.length > 0) rows[rows.length - 1].scrollIntoView({block: 'end', behavior: 'instant'});
                    let sc = 0;
                    let el = rows[0] ? rows[0].parentElement : null;
                    while (el && el !== document.documentElement) {
                        if (el.scrollHeight > el.clientHeight + 20) {
                            const b = el.scrollTop;
                            el.scrollTop += Math.max(500, el.clientHeight * 0.8);
                            if (el.scrollTop !== b) sc++;
                        }
                        el = el.parentElement;
                    }
                    window.scrollBy(0, 700);
                    return sc;
                })()
                """

                seen_rows: list[str] = []
                seen_keys: set[str] = set()
                stale = 0
                for _ in range(max_scrolls):
                    batch = await _eval(extract_js) or []
                    added = 0
                    for row_txt in batch:
                        if row_txt not in seen_keys:
                            seen_keys.add(row_txt)
                            seen_rows.append(row_txt)
                            added += 1
                    scrolled = await _eval(scroll_js)
                    await asyncio.sleep(1.0)
                    if added == 0 and not scrolled:
                        stale += 1
                        if stale >= 3:
                            break
                    else:
                        stale = 0

                slots: dict[str, list[str]] = {}
                for row_txt in seen_rows:
                    slot_dt = _parse_slot_from_row(row_txt)
                    if slot_dt:
                        slots.setdefault(slot_dt, []).append(row_txt)
                return slots

        try:
            slots = asyncio.run(_collect())
            return {"ok": True, "slots": slots, "error": ""}
        except Exception as exc:
            return {"ok": False, "slots": {}, "error": str(exc)}
        finally:
            if created_temp_tab and tab.get("id"):
                try:
                    urllib.request.urlopen(
                        f"http://127.0.0.1:{port}/json/close/{tab['id']}",
                        timeout=3.0,
                    ).read()
                except Exception:
                    pass

    lock_cm = (
        chrome_port_lock(
            int(port),
            job_name="Meta LangGraph Schedule Check",
            base_last_name="Meta Auto Post",
            lane="scrape",
            priority=3.0,
            should_stop=_REFILL_STOP_EVENT.is_set,
        )
        if use_port_lock
        else nullcontext()
    )
    try:
        with lock_cm:
            return _run_unlocked()
    except Exception as exc:
        return {"ok": False, "slots": {}, "error": str(exc)}


def _normalize_episode_key(
    folder_name: str,
    video_name: str,
    cfg: Optional[dict[str, Any]] = None,
) -> str:
    prefix = str((cfg or {}).get("episode_prefix") or "EP").strip() or "EP"
    ch = str((cfg or {}).get("channel_name") or "").strip()
    m = re.match(r"^(\d+)", folder_name.strip())
    base = f"{prefix}{int(m.group(1)):02d}" if m else (folder_name.strip() or video_name.strip())
    if ch and ch != "finance":
        return f"{ch}:{base}"
    return base


def _extract_archive_date(name: str) -> Optional[datetime]:
    """Parses trailing DD-MM-YY (or DD-MM-YYYY) date from an archive folder name."""
    m = re.search(r"(\d{2})-(\d{2})-(\d{2,4})\s*$", (name or "").strip())
    if not m:
        return None
    day, month, yr_raw = int(m.group(1)), int(m.group(2)), int(m.group(3))
    year = yr_raw + 2000 if yr_raw < 100 else yr_raw
    try:
        return datetime(year, month, day)
    except ValueError:
        return None


def _is_archive_dir(name: str, cfg: dict[str, Any]) -> bool:
    archive_name = str(cfg.get("archive_folder") or "").strip()
    archive_prefix = str(cfg.get("archive_prefix") or "")
    if archive_name and name == archive_name:
        return True
    if archive_prefix.strip() and name.startswith(archive_prefix.strip()):
        return True
    return False


def _find_archive_dir(main_folder: Path, cfg: dict[str, Any]) -> Optional[Path]:
    """Finds existing archive folder by prefix or exact name, or returns default path."""
    archive_name = str(cfg.get("archive_folder") or "").strip()
    archive_prefix = str(cfg.get("archive_prefix") or "")
    if not archive_name and not archive_prefix.strip():
        return None

    if main_folder.is_dir() and archive_prefix.strip():
        matches = sorted(
            [p for p in main_folder.iterdir() if p.is_dir() and p.name.startswith(archive_prefix.strip())],
            key=lambda p: _extract_archive_date(p.name) or datetime.min,
        )
        if matches:
            return matches[-1]

    if archive_name:
        return main_folder / archive_name
    return main_folder / f"{archive_prefix}{datetime.now().strftime('%d-%m-%y')}"


def _scan_eligible_episodes(
    main_folder: Path,
    cfg: dict[str, Any],
    store: EpisodeStateStore,
    errors: Optional[list[str]] = None,
) -> list[dict[str, Any]]:
    """Scans main_folder for ready numeric episode folders not yet verified/archived."""
    if not main_folder.is_dir():
        if errors is not None:
            errors.append(f"ไม่พบโฟลเดอร์หลัก: {main_folder}")
        return []

    subfolders = sorted(
        [
            p
            for p in main_folder.iterdir()
            if p.is_dir() and not _is_archive_dir(p.name, cfg) and re.match(r"^\d+", p.name)
        ],
        key=lambda p: _natural_sort_key(p.name),
    )

    scanned: list[dict[str, Any]] = []
    for folder in subfolders:
        ep_key = _normalize_episode_key(folder.name, "", cfg)
        if store.is_done(ep_key):
            continue

        mp4s = sorted(folder.rglob("*.mp4"), key=lambda p: _natural_sort_key(p.name))
        if not mp4s:
            if errors is not None:
                errors.append(f"ข้าม {folder.name}: ไม่พบไฟล์ .mp4")
            continue

        video_path = mp4s[0]
        caption_file = _find_caption_in_dir(str(folder)) or _find_caption_in_dir(str(video_path.parent))
        caption_text = _read_caption_file(caption_file) if caption_file else ""
        if not caption_text:
            if errors is not None:
                errors.append(f"ข้าม {folder.name}: ไม่มีแคปชั่น")
            continue

        ep_key = _normalize_episode_key(folder.name, video_path.name, cfg)
        if store.is_done(ep_key):
            continue

        scanned.append(
            {
                "episode_key": ep_key,
                "checked": True,
                "subfolder_name": folder.name,
                "subfolder_path": str(folder),
                "video_name": video_path.name,
                "video_path": str(video_path),
                "caption_path": caption_file,
                "caption": caption_text,
                "has_caption": True,
            }
        )
    return scanned


def _count_available_stock(
    main_folder: Path,
    cfg: dict[str, Any],
    db_path: Optional[str] = None,
) -> int:
    store = EpisodeStateStore(db_path)
    return len(_scan_eligible_episodes(main_folder, cfg, store))


def _check_voicestudio_ready(url: str) -> bool:
    try:
        resp = requests.get(
            url,
            headers={"Origin": "http://127.0.0.1:3900"},
            timeout=5.0,
        )
        return resp.status_code == 200
    except Exception:
        return False


def _node_scan_folder(state: PipelineState) -> dict[str, Any]:
    cfg = state.get("config") or load_config()
    main_folder = Path(cfg["main_folder"])
    store = EpisodeStateStore(state.get("db_path"))
    errors = list(state.get("errors") or [])

    scanned = _scan_eligible_episodes(main_folder, cfg, store, errors=errors)
    return {
        "scanned_items": scanned,
        "remaining_stock": len(scanned),
        "errors": errors,
        "retry_round": int(state.get("retry_round") or 0),
    }


def _node_check_live_schedule(state: PipelineState) -> dict[str, Any]:
    cfg = state.get("config") or load_config()
    slot = (state.get("slot") or "both").lower()

    if slot == "both":
        raw_slots = cfg.get("slots") or ["08:00", "18:00"]
        target_times = [str(t).strip().zfill(5) for t in raw_slots]
    else:
        default_h, default_m = SLOT_DEFAULT_HOURS.get(slot, (8, 0))
        hour = int(state.get("hour") if state.get("hour") is not None else default_h)
        minute = int(state.get("minute") if state.get("minute") is not None else default_m)
        target_times = [f"{hour:02d}:{minute:02d}"]

    live_res = inspect_scheduled_posts_cdp(
        port=int(cfg.get("debug_port", 9223)),
        scheduled_url=cfg.get("scheduled_url", ""),
        reload_page=not bool(state.get("occupied_slots")),
    )

    errors = list(state.get("errors") or [])
    occupied_set: set[str] = set(state.get("occupied_slots") or [])
    live_texts: list[str] = list(state.get("occupied_captions") or [])

    if live_res.get("ok"):
        for slot_dt, texts in (live_res.get("slots") or {}).items():
            occupied_set.add(slot_dt)
            live_texts.extend(texts)
    elif live_res.get("error") and not occupied_set:
        errors.append(f"Live schedule check fallback: {live_res['error']}")

    live_occupied = sorted(occupied_set)
    norm_live = [re.sub(r"\s+", " ", t).strip() for t in live_texts if t]

    eligible: list[dict[str, Any]] = []
    for item in state.get("scanned_items") or []:
        cap_norm = re.sub(r"\s+", " ", item.get("caption", "")).strip()
        cap_sig = cap_norm[:40]
        if cap_sig and len(cap_sig) >= 20 and any(cap_sig in row for row in norm_live):
            continue
        eligible.append(dict(item))

    if state.get("refill_only"):
        return {
            "occupied_slots": sorted(occupied_set),
            "live_occupied_slots": live_occupied,
            "occupied_captions": live_texts,
            "planned_items": [],
            "pending_items": [],
            "remaining_stock": len(eligible),
            "errors": errors,
        }

    days_ahead = int(state.get("days_ahead") if state.get("days_ahead") is not None else cfg.get("days_ahead", 25))
    if state.get("max_date"):
        max_dt: Optional[datetime] = datetime.strptime(state["max_date"], "%Y-%m-%d")
    elif days_ahead > 0:
        max_dt = datetime.now() + timedelta(days=days_ahead)
    else:
        max_dt = None

    if slot == "both":
        if state.get("start_date"):
            cur_dt = datetime.strptime(state["start_date"], "%Y-%m-%d")
        else:
            cur_dt = datetime.now() + timedelta(days=1)
    else:
        hhmm = target_times[0]
        booked_same_time = sorted(
            s.split("T")[0]
            for s in occupied_set
            if "T" in s and s.endswith(f"T{hhmm}")
        )
        if state.get("start_date"):
            cur_dt = datetime.strptime(state["start_date"], "%Y-%m-%d")
        elif booked_same_time:
            cur_dt = datetime.strptime(booked_same_time[-1], "%Y-%m-%d") + timedelta(days=1)
        else:
            cur_dt = datetime.now() + timedelta(days=1)

    limit = int(state.get("limit") or 0)
    planned: list[dict[str, Any]] = []
    idx = 0
    while idx < len(eligible):
        if limit > 0 and len(planned) >= limit:
            break
        if max_dt and cur_dt.date() > max_dt.date():
            break

        for hhmm in target_times:
            if idx >= len(eligible):
                break
            if limit > 0 and len(planned) >= limit:
                break
            cand_slot = f"{cur_dt.strftime('%Y-%m-%d')}T{hhmm}"
            if cand_slot not in occupied_set:
                row = dict(eligible[idx])
                row["id"] = len(planned) + 1
                row["scheduled_datetime"] = cand_slot
                planned.append(row)
                occupied_set.add(cand_slot)
                idx += 1

        cur_dt += timedelta(days=1)

    remaining = max(0, len(eligible) - len(planned)) if not state.get("dry_run") else len(eligible)
    return {
        "occupied_slots": sorted(occupied_set),
        "live_occupied_slots": live_occupied,
        "occupied_captions": live_texts,
        "planned_items": planned,
        "pending_items": list(planned),
        "remaining_stock": remaining,
        "errors": errors,
    }


def _route_after_schedule(state: PipelineState) -> str:
    if state.get("dry_run"):
        return "report_telegram"
    if state.get("refill_only"):
        return "check_stock_and_refill"
    if state.get("pending_items"):
        return "dispatch_upload"
    if _should_enter_refill(state):
        return "check_stock_and_refill"
    return "report_telegram"


def _node_dispatch_upload(state: PipelineState) -> dict[str, Any]:
    cfg = state.get("config") or load_config()
    store = EpisodeStateStore(state.get("db_path"))
    pending = list(state.get("pending_items") or [])
    errors = list(state.get("errors") or [])
    retry_round = int(state.get("retry_round") or 0)
    slot = state.get("slot") or "both"

    if state.get("notify_telegram", True) and pending:
        label = "รอบซ่อม" if retry_round > 0 else "เริ่มอัปโหลด"
        first_dt = pending[0]["scheduled_datetime"]
        last_dt = pending[-1]["scheduled_datetime"]
        try:
            send_message(
                (
                    f"🚀 <b><u>{label}: {len(pending)} คลิป</u></b> ({html.escape(slot)})\n"
                    f"<blockquote>"
                    f"• เพจ: <b>{html.escape(cfg.get('page_name', ''))}</b>\n"
                    f"• ลงตั้งแต่: <b>{html.escape(_format_thai_date_range(first_dt, last_dt))}</b>"
                    f"</blockquote>"
                ),
                config=cfg,
            )
        except Exception as exc:
            errors.append(f"Telegram notify failed: {exc}")

    for item in pending:
        store.upsert_episode(
            episode_key=item["episode_key"],
            subfolder_name=item["subfolder_name"],
            video_path=item["video_path"],
            scheduled_datetime=item["scheduled_datetime"],
            slot_type=slot,
            status="uploading",
            increment_attempts=True,
        )

    try:
        run_meta_runner(
            items=pending,
            target_url=cfg.get("composer_url", ""),
            api_url=cfg.get("api_base", "http://127.0.0.1:6969"),
            port=int(cfg.get("debug_port", 9223)),
            delay_min=float(cfg.get("delay_min", 8.0)),
            delay_max=float(cfg.get("delay_max", 15.0)),
            stall_timeout=float(cfg.get("stall_timeout", 240.0)),
        )
        for item in pending:
            store.mark_status(item["episode_key"], "scheduled")
    except Exception as exc:
        err_str = str(exc)
        errors.append(f"Runner error (round {retry_round + 1}): {err_str}")
        for item in pending:
            store.mark_status(item["episode_key"], "failed", error=err_str)

    return {
        "retry_round": retry_round + 1,
        "errors": errors,
    }


def _node_verify_live_posts(state: PipelineState) -> dict[str, Any]:
    cfg = state.get("config") or load_config()
    store = EpisodeStateStore(state.get("db_path"))
    planned = list(state.get("planned_items") or [])
    errors = list(state.get("errors") or [])

    live_res = inspect_scheduled_posts_cdp(
        port=int(cfg.get("debug_port", 9223)),
        scheduled_url=cfg.get("scheduled_url", ""),
        reload_page=True,
    )

    if not live_res.get("ok"):
        errors.append(f"Verify skipped/incomplete: {live_res.get('error', 'unknown')}")
        return {
            "verified_slots": [],
            "missing_items": [],
            "errors": errors,
        }

    live_slots: dict[str, list[str]] = live_res.get("slots") or {}
    verified: list[str] = []
    missing: list[dict[str, Any]] = []

    for item in planned:
        dt = item["scheduled_datetime"]
        rows = live_slots.get(dt) or []
        has_real_caption = any("your reel" not in r.lower() for r in rows)
        if rows and has_real_caption:
            verified.append(dt)
            store.mark_status(item["episode_key"], "verified")
            if len(rows) > 1:
                errors.append(f"คำเตือนโพสต์ซ้ำ {dt}: พบ {len(rows)} รายการ")
        else:
            missing.append(item)
            store.mark_status(item["episode_key"], "missing_after_verify", error=f"Not found at {dt}")

    return {
        "verified_slots": verified,
        "missing_items": missing,
        "pending_items": list(missing),
        "errors": errors,
    }


def _should_enter_refill(state: PipelineState) -> bool:
    if not state.get("auto_refill") or state.get("dry_run"):
        return False
    if state.get("loop_after_refill"):
        max_loops = int(state.get("max_loop_rounds") if state.get("max_loop_rounds") is not None else 1)
        if int(state.get("loop_round") or 0) >= max_loops:
            return False
    return True


def _route_after_verify(state: PipelineState) -> str:
    missing = state.get("missing_items") or []
    retry_round = int(state.get("retry_round") or 0)
    max_retry = int(state.get("max_retry_rounds") if state.get("max_retry_rounds") is not None else 1)
    if missing and retry_round <= max_retry:
        return "dispatch_upload"
    if state.get("auto_archive") and not missing and state.get("verified_slots"):
        return "archive_folders"
    if _should_enter_refill(state):
        return "check_stock_and_refill"
    return "report_telegram"


def _node_archive_folders(state: PipelineState) -> dict[str, Any]:
    cfg = state.get("config") or load_config()
    main_folder = Path(cfg["main_folder"])
    archive_dir = _find_archive_dir(main_folder, cfg)
    archive_prefix = str(cfg.get("archive_prefix") or "")
    store = EpisodeStateStore(state.get("db_path"))
    errors = list(state.get("errors") or [])
    archived: list[str] = []

    if archive_dir is None:
        return {"archived_folders": [], "archive_dir_name": ""}

    archive_dir.mkdir(parents=True, exist_ok=True)
    verified_slots = list(state.get("verified_slots") or [])
    verified_set = set(verified_slots)

    for item in state.get("planned_items") or []:
        if item.get("scheduled_datetime") not in verified_set:
            continue
        src = Path(item["subfolder_path"])
        dst = archive_dir / src.name
        if not src.exists():
            continue
        if dst.exists():
            errors.append(f"ข้ามย้าย {src.name}: ปลายทางมีอยู่แล้ว")
            continue
        shutil.move(str(src), str(dst))
        store.mark_status(item["episode_key"], "archived")
        archived.append(src.name)

    final_archive_dir = archive_dir
    if archive_prefix or archive_dir.name.startswith("ลงแล้ว ลงถึง "):
        prefix = archive_prefix or "ลงแล้ว ลงถึง "
        candidate_dates: list[datetime] = []
        cur_date = _extract_archive_date(archive_dir.name)
        if cur_date:
            candidate_dates.append(cur_date)
        for dt_str in verified_slots:
            try:
                candidate_dates.append(datetime.strptime(dt_str.split("T")[0], "%Y-%m-%d"))
            except ValueError:
                pass
        if candidate_dates:
            latest_date = max(candidate_dates)
            target_name = f"{prefix}{latest_date.strftime('%d-%m-%y')}"
            if target_name != archive_dir.name:
                target_path = archive_dir.parent / target_name
                if not target_path.exists():
                    archive_dir.rename(target_path)
                    final_archive_dir = target_path
                else:
                    errors.append(f"ไม่สามารถเปลี่ยนชื่อคลังเป็น {target_name}: ชื่อซ้ำ")

    return {
        "archived_folders": archived,
        "archive_dir_name": final_archive_dir.name,
        "errors": errors,
    }


def _route_after_archive(state: PipelineState) -> str:
    if _should_enter_refill(state):
        return "check_stock_and_refill"
    return "report_telegram"


def _node_check_stock_and_refill(state: PipelineState) -> dict[str, Any]:
    cfg = state.get("config") or load_config()
    main_folder = Path(cfg["main_folder"])
    db_path = state.get("db_path")
    errors = list(state.get("errors") or [])

    min_stock = int(state.get("min_stock") if state.get("min_stock") is not None else cfg.get("min_stock", 5))
    target_stock = int(state.get("target_stock") if state.get("target_stock") is not None else cfg.get("target_stock", 10))
    remaining_stock = _count_available_stock(main_folder, cfg, db_path)

    if not state.get("auto_refill") or state.get("dry_run"):
        return {
            "remaining_stock": remaining_stock,
            "generated_count": int(state.get("generated_count") or 0),
            "refill_added": 0,
            "refill_status": "skipped",
        }

    should_refill = (remaining_stock < min_stock) or (
        bool(state.get("refill_only")) and remaining_stock < target_stock
    )
    if not should_refill:
        return {
            "remaining_stock": remaining_stock,
            "generated_count": int(state.get("generated_count") or 0),
            "refill_added": 0,
            "refill_status": "sufficient",
        }

    voicestudio_url = str(cfg.get("voicestudio_url") or "http://127.0.0.1:3900/profiles")
    if not _check_voicestudio_ready(voicestudio_url):
        msg = "VoiceStudio ยังไม่ได้เปิด (port 3900) — เปิด VoiceStudio แล้วกด /refill ได้เลย"
        errors.append(msg)
        return {
            "remaining_stock": remaining_stock,
            "generated_count": int(state.get("generated_count") or 0),
            "refill_added": 0,
            "refill_status": "voicestudio_offline",
            "errors": errors,
        }

    producer_dir = str(cfg.get("producer_project_dir") or "").strip()
    producer_script = str(cfg.get("producer_script") or "scripts/new_episode.sh").strip()
    timeout_sec = int(cfg.get("producer_episode_timeout") or 4800)
    ch_label = str(cfg.get("label") or cfg.get("channel_name") or "").strip()
    ch_tag = f" ({html.escape(ch_label)})" if ch_label else ""

    if state.get("notify_telegram", True):
        try:
            send_message(
                (
                    f"🎬 <b><u>เริ่มเติมสต็อกคลิป{ch_tag}</u></b>\n"
                    f"<blockquote>"
                    f"• สต็อกเดิม: <b>{remaining_stock} ตอน</b> (ต่ำกว่า <b>{min_stock}</b>)\n"
                    f"• เป้าหมาย: สร้างเพิ่มถึง <b>{target_stock} ตอน</b>"
                    f"</blockquote>"
                ),
                config=cfg,
            )
        except Exception:
            pass

    prev_generated = int(state.get("generated_count") or 0)
    refill_added = 0
    consecutive_failures = 0

    while (
        remaining_stock < target_stock
        and consecutive_failures < 2
        and not _REFILL_STOP_EVENT.is_set()
    ):
        try:
            proc = subprocess.run(
                ["bash", producer_script, ""],
                cwd=producer_dir,
                capture_output=True,
                text=True,
                timeout=timeout_sec,
            )
            combined = f"{proc.stdout or ''}\n{proc.stderr or ''}"
            has_fatal_banner = any(
                line.lstrip().startswith("!!") for line in combined.splitlines()
            )
            new_stock = _count_available_stock(main_folder, cfg, db_path)
            if proc.returncode == 0 and not has_fatal_banner and new_stock > remaining_stock:
                refill_added += 1
                consecutive_failures = 0
                remaining_stock = new_stock
                if state.get("notify_telegram", True):
                    try:
                        send_message(
                            (
                                f"✅ <b><u>สร้างคลิปเพิ่มแล้ว{ch_tag} (+1)</u></b>\n"
                                f"<blockquote>สต็อกตอนนี้: <b>{remaining_stock}/{target_stock} ตอน</b></blockquote>"
                            ),
                            config=cfg,
                        )
                    except Exception:
                        pass
            else:
                consecutive_failures += 1
                tail = "\n".join(combined.strip().splitlines()[-3:]) or f"exit={proc.returncode}"
                errors.append(f"สร้างคลิปไม่ผ่าน (ครั้งที่ {consecutive_failures}): {tail[:160]}")
        except Exception as exc:
            consecutive_failures += 1
            errors.append(f"สร้างคลิปขัดข้อง (ครั้งที่ {consecutive_failures}): {str(exc)[:160]}")

    if _REFILL_STOP_EVENT.is_set():
        status = "stopped"
    elif consecutive_failures >= 2:
        status = "failed"
    elif remaining_stock >= target_stock:
        status = "completed"
    else:
        status = "partial"

    return {
        "remaining_stock": remaining_stock,
        "generated_count": prev_generated + refill_added,
        "refill_added": refill_added,
        "refill_status": status,
        "errors": errors,
    }


def _route_after_refill(state: PipelineState) -> str:
    max_loops = int(state.get("max_loop_rounds") if state.get("max_loop_rounds") is not None else 1)
    loop_round = int(state.get("loop_round") or 0)
    if (
        state.get("loop_after_refill")
        and int(state.get("refill_added") or 0) > 0
        and loop_round < max_loops
        and not state.get("refill_only")
        and not state.get("dry_run")
        and not _REFILL_STOP_EVENT.is_set()
    ):
        return "prepare_relook"
    return "report_telegram"


def _node_prepare_relook(state: PipelineState) -> dict[str, Any]:
    return {
        "loop_round": int(state.get("loop_round") or 0) + 1,
        "refill_added": 0,
        "retry_round": 0,
        "planned_items": [],
        "pending_items": [],
        "verified_slots": [],
        "missing_items": [],
        "occupied_slots": [],
        "occupied_captions": [],
    }


def _node_report_telegram(state: PipelineState) -> dict[str, Any]:
    cfg = state.get("config") or load_config()
    slot = state.get("slot") or "both"
    planned = list(state.get("planned_items") or [])
    verified = list(state.get("verified_slots") or [])
    missing = list(state.get("missing_items") or [])
    archived = list(state.get("archived_folders") or [])
    archive_dir_name = str(state.get("archive_dir_name") or "").strip()
    remaining_stock = state.get("remaining_stock")
    generated_count = int(state.get("generated_count") or 0)
    refill_status = str(state.get("refill_status") or "")
    errors = list(state.get("errors") or [])
    dry_run = bool(state.get("dry_run"))

    mode_label = "DRY-RUN (สแกนแผนงาน)" if dry_run else "สรุปงาน Auto Post"
    detail_lines = [f"• เพจ: <b>{html.escape(cfg.get('page_name', ''))}</b>"]
    if remaining_stock is not None:
        detail_lines.append(f"• เหลือวิดีโอ <b>{remaining_stock} คลิป</b>")

    if not state.get("refill_only"):
        times = _resolve_target_times(state, cfg)
        start_day, end_day = _resolve_horizon(state, cfg)
        basis = state.get("live_occupied_slots") if dry_run else state.get("occupied_slots")
        coverage = _slot_coverage(basis or [], times, start_day, end_day)
        for hhmm in times:
            last = coverage[hhmm]["last"]
            if last:
                detail_lines.append(f"• เวลา {hhmm} ลงถึงวันที่ <b>{html.escape(_format_thai_date(last))}</b> แล้ว")
            else:
                detail_lines.append(f"• เวลา {hhmm} ยังไม่มีคิวที่ลงไว้")
        if end_day is not None:
            need_lines = [
                f"• ต้องลงเวลา {hhmm} เพิ่ม <b>{coverage[hhmm]['need']} คลิป</b>"
                for hhmm in times
                if coverage[hhmm]["need"] > 0
            ]
            detail_lines.extend(need_lines or ["• คิวเต็มครบทุกเวลาแล้ว"])

    if planned:
        preview = ", ".join(html.escape(it["episode_key"]) for it in planned[:5])
        if len(planned) > 5:
            preview += f" (+อีก {len(planned) - 5})"
        detail_lines.append(f"• ตอนที่จะลง: <b>{preview}</b>")
    elif not state.get("refill_only"):
        detail_lines.append("• ยังไม่มีตอนใหม่หรือไม่มีช่องวันว่างในช่วงที่กำหนด")

    if not dry_run and planned:
        detail_lines.append(f"• ตรวจหน้า Scheduled Posts ผ่าน: <b>{len(verified)}/{len(planned)}</b>")
        if missing:
            miss_str = ", ".join(html.escape(m["episode_key"]) for m in missing[:5])
            detail_lines.append(f"• ⚠️ ยังตกหล่น <b>{len(missing)}</b> ตอน: {miss_str}")
        if archived:
            arch_note = f" → <code>{html.escape(archive_dir_name)}</code>" if archive_dir_name else ""
            detail_lines.append(f"• 📦 ย้ายเข้าคลังแล้ว: <b>{len(archived)}</b> โฟลเดอร์{arch_note}")

    if refill_status and refill_status not in ("skipped", "sufficient"):
        if refill_status == "voicestudio_offline":
            detail_lines.append("• ⚠️ ยังสร้างคลิปเพิ่มไม่ได้: <b>VoiceStudio ปิดอยู่</b>")
        else:
            detail_lines.append(f"• 🏭 เติมสต็อก ({html.escape(refill_status)}): สร้างเพิ่ม <b>{generated_count} ตอน</b>")

    sections = [
        f"📌 <b><u>{mode_label}</u></b> ({html.escape(slot)})",
        "<blockquote>" + "\n".join(detail_lines) + "</blockquote>",
    ]

    if errors:
        err_preview = "\n".join(f"• {html.escape(e[:160])}" for e in errors[:3])
        sections.append(f"\n⚠️ <b><u>หมายเหตุ</u></b>\n<blockquote>{err_preview}</blockquote>")

    summary = "\n".join(sections)
    if state.get("notify_telegram", True):
        try:
            send_message(summary, config=cfg)
        except Exception as exc:
            errors.append(f"Telegram final report failed: {exc}")

    return {"summary_text": summary, "errors": errors}


def build_meta_autopost_graph():
    """Builds and compiles the LangGraph workflow for Meta Reels Auto Post + Archive + Refill."""
    graph = StateGraph(PipelineState)
    graph.add_node("scan_folder", _node_scan_folder)
    graph.add_node("check_live_schedule", _node_check_live_schedule)
    graph.add_node("dispatch_upload", _node_dispatch_upload)
    graph.add_node("verify_live_posts", _node_verify_live_posts)
    graph.add_node("archive_folders", _node_archive_folders)
    graph.add_node("check_stock_and_refill", _node_check_stock_and_refill)
    graph.add_node("prepare_relook", _node_prepare_relook)
    graph.add_node("report_telegram", _node_report_telegram)

    graph.set_entry_point("scan_folder")
    graph.add_edge("scan_folder", "check_live_schedule")
    graph.add_conditional_edges(
        "check_live_schedule",
        _route_after_schedule,
        {
            "dispatch_upload": "dispatch_upload",
            "check_stock_and_refill": "check_stock_and_refill",
            "report_telegram": "report_telegram",
        },
    )
    graph.add_edge("dispatch_upload", "verify_live_posts")
    graph.add_conditional_edges(
        "verify_live_posts",
        _route_after_verify,
        {
            "dispatch_upload": "dispatch_upload",
            "archive_folders": "archive_folders",
            "check_stock_and_refill": "check_stock_and_refill",
            "report_telegram": "report_telegram",
        },
    )
    graph.add_conditional_edges(
        "archive_folders",
        _route_after_archive,
        {
            "check_stock_and_refill": "check_stock_and_refill",
            "report_telegram": "report_telegram",
        },
    )
    graph.add_conditional_edges(
        "check_stock_and_refill",
        _route_after_refill,
        {
            "prepare_relook": "prepare_relook",
            "report_telegram": "report_telegram",
        },
    )
    graph.add_edge("prepare_relook", "scan_folder")
    graph.add_edge("report_telegram", END)
    return graph.compile()


def run_pipeline(
    channel: Optional[str] = None,
    slot: str = "both",
    hour: Optional[int] = None,
    minute: Optional[int] = None,
    start_date: str = "",
    max_date: str = "",
    days_ahead: Optional[int] = None,
    limit: int = 0,
    dry_run: bool = True,
    auto_archive: bool = False,
    auto_refill: bool = False,
    refill_only: bool = False,
    loop_after_refill: bool = False,
    max_loop_rounds: int = 1,
    min_stock: Optional[int] = None,
    target_stock: Optional[int] = None,
    notify_telegram: bool = True,
    max_retry_rounds: int = 1,
    config: Optional[dict[str, Any]] = None,
    db_path: Optional[str | Path] = None,
) -> PipelineState:
    """Executes the compiled LangGraph Meta Auto Post pipeline for one channel."""
    base_cfg = config or load_config()
    cfg = resolve_channel_config(base_cfg, channel)
    slot_clean = (slot or "both").lower()
    default_h, default_m = SLOT_DEFAULT_HOURS.get(slot_clean, (8, 0))
    init_state: PipelineState = {
        "channel": str(cfg.get("channel_name") or channel or "finance"),
        "slot": slot_clean,
        "hour": int(hour if hour is not None else default_h),
        "minute": int(minute if minute is not None else default_m),
        "start_date": start_date.strip(),
        "max_date": max_date.strip(),
        "days_ahead": int(days_ahead if days_ahead is not None else cfg.get("days_ahead", 25)),
        "limit": int(limit),
        "dry_run": bool(dry_run),
        "auto_archive": bool(auto_archive),
        "auto_refill": bool(auto_refill),
        "refill_only": bool(refill_only),
        "loop_after_refill": bool(loop_after_refill),
        "loop_round": 0,
        "max_loop_rounds": int(max_loop_rounds),
        "min_stock": int(min_stock if min_stock is not None else cfg.get("min_stock", 5)),
        "target_stock": int(target_stock if target_stock is not None else cfg.get("target_stock", 10)),
        "notify_telegram": bool(notify_telegram),
        "max_retry_rounds": int(max_retry_rounds),
        "config": cfg,
        "db_path": str(db_path) if db_path else "",
    }
    app = build_meta_autopost_graph()
    return app.invoke(init_state)


def run_all_channels(
    slot: str = "both",
    days_ahead: Optional[int] = None,
    dry_run: bool = True,
    auto_archive: bool = False,
    auto_refill: bool = False,
    loop_after_refill: bool = False,
    notify_telegram: bool = True,
    config: Optional[dict[str, Any]] = None,
    db_path: Optional[str | Path] = None,
) -> dict[str, PipelineState]:
    """Runs all configured channels (e.g. finance then car) sequentially to avoid Chrome/resource contention."""
    base_cfg = config or load_config()
    results: dict[str, PipelineState] = {}
    for ch in list_channels(base_cfg):
        if _REFILL_STOP_EVENT.is_set():
            break
        results[ch] = run_pipeline(
            channel=ch,
            slot=slot,
            days_ahead=days_ahead,
            dry_run=dry_run,
            auto_archive=auto_archive,
            auto_refill=auto_refill,
            loop_after_refill=loop_after_refill,
            notify_telegram=notify_telegram,
            config=base_cfg,
            db_path=db_path,
        )
    return results


def main() -> None:
    parser = argparse.ArgumentParser(description="LangGraph + Telegram Meta Reels Auto Post Pipeline")
    parser.add_argument("--channel", default="finance", help="finance, car, or all (default: finance)")
    parser.add_argument("--slot", choices=["morning", "evening", "both"], default="both")
    parser.add_argument("--hour", type=int, default=None)
    parser.add_argument("--minute", type=int, default=None)
    parser.add_argument("--start-date", default="")
    parser.add_argument("--max-date", default="")
    parser.add_argument("--days-ahead", type=int, default=None)
    parser.add_argument("--limit", type=int, default=0)
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--auto-archive", action="store_true")
    parser.add_argument("--auto-refill", action="store_true")
    parser.add_argument("--refill-only", action="store_true")
    parser.add_argument("--loop-after-refill", action="store_true")
    parser.add_argument("--min-stock", type=int, default=None)
    parser.add_argument("--target-stock", type=int, default=None)
    parser.add_argument("--no-telegram", action="store_true")
    args = parser.parse_args()

    if args.channel.strip().lower() == "all":
        res_map = run_all_channels(
            slot=args.slot,
            days_ahead=args.days_ahead,
            dry_run=args.dry_run,
            auto_archive=args.auto_archive,
            auto_refill=args.auto_refill,
            loop_after_refill=args.loop_after_refill,
            notify_telegram=not args.no_telegram,
        )
        print("\n\n".join(st.get("summary_text", "") for st in res_map.values()))
        return

    result = run_pipeline(
        channel=args.channel,
        slot=args.slot,
        hour=args.hour,
        minute=args.minute,
        start_date=args.start_date,
        max_date=args.max_date,
        days_ahead=args.days_ahead,
        limit=args.limit,
        dry_run=args.dry_run,
        auto_archive=args.auto_archive,
        auto_refill=args.auto_refill,
        refill_only=args.refill_only,
        loop_after_refill=args.loop_after_refill,
        min_stock=args.min_stock,
        target_stock=args.target_stock,
        notify_telegram=not args.no_telegram,
    )
    print(result.get("summary_text", ""))


if __name__ == "__main__":
    main()
