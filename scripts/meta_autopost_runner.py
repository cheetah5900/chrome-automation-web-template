#!/usr/bin/env python3
"""
Meta Reels Auto Post Runner CLI & Python Client
Enables automated headless batch scheduling to Meta Business Suite / Facebook Reels via 6969 FastAPI.

Usage:
    # 1. Scan and schedule automatically from a folder:
    python scripts/meta_autopost_runner.py \
        --main-folder "/Users/litar/Downloads/Reels" \
        --subfolders "1-5" \
        --prefix "combined" \
        --start-date "2026-10-20" \
        --start-hour 18

    # 2. Preview only (Dry run):
    python scripts/meta_autopost_runner.py \
        --main-folder "/path/to/folder" \
        --dry-run

    # 3. Custom items JSON list:
    python scripts/meta_autopost_runner.py \
        --items-json '[{"video_path": "/path/v.mp4", "caption": "Hello world", "scheduled_datetime": "2026-10-20T18:00"}]'
"""

import os
import re
import sys
import time
import json
import argparse
import requests
from typing import Any, Dict, List, Optional
from datetime import datetime, timedelta

API_DEFAULT_URL = "http://127.0.0.1:6969"


def _natural_sort_key(s: str) -> List[Any]:
    """Splits digits and text for deterministic natural sorting."""
    return [int(part) if part.isdigit() else part.lower() for part in re.split(r"(\d+)", s or "")]


def _read_caption_file(path: str) -> str:
    """Reads a UTF-8/BOM/Latin-1 caption file and returns stripped text."""
    if not path or not os.path.isfile(path):
        return ""
    for enc in ("utf-8", "utf-8-sig"):
        try:
            with open(path, "r", encoding=enc) as f:
                return f.read().strip()
        except UnicodeDecodeError:
            continue
        except Exception:
            return ""
    try:
        with open(path, "r", encoding="latin-1", errors="ignore") as f:
            return f.read().strip()
    except Exception:
        return ""


def _find_caption_in_dir(folder: str) -> str:
    """Finds the best caption file in a folder or its caption subdirectories."""
    if not folder or not os.path.isdir(folder):
        return ""

    search_dirs = []
    for sub in ("8 - Caption", "9 - Caption", "Caption", "caption"):
        cand = os.path.join(folder, sub)
        if os.path.isdir(cand):
            search_dirs.append(cand)
    search_dirs.append(folder)

    for c_dir in search_dirs:
        try:
            files = os.listdir(c_dir)
        except Exception:
            continue

        for f in files:
            full = os.path.join(c_dir, f)
            if f.lower() in ("caption.md", "captions.md") and os.path.isfile(full):
                return full

        for f in sorted(files, key=_natural_sort_key):
            full = os.path.join(c_dir, f)
            if any(f.lower().endswith(ext) for ext in (".md", ".txt")) and f.lower() != "title.txt" and os.path.isfile(full):
                return full

    for c_dir in search_dirs:
        title_cand = os.path.join(c_dir, "title.txt")
        if os.path.isfile(title_cand):
            return title_cand
    return ""


def normalize_runner_item(it: Dict[str, Any]) -> Dict[str, Any]:
    """Normalizes an item dict and resolves caption text from files or video folder."""
    norm = dict(it or {})
    video_path = str(
        norm.get("video_path") or norm.get("path") or norm.get("file") or norm.get("video_file") or norm.get("video") or ""
    ).strip()
    if video_path:
        norm["video_path"] = os.path.expanduser(video_path)
    v_path = norm.get("video_path", "")

    subfolder_name = str(
        norm.get("subfolder_name")
        or norm.get("folder_name")
        or norm.get("title")
        or norm.get("name")
        or (os.path.basename(os.path.dirname(v_path)) if v_path else "")
    ).strip()
    if subfolder_name:
        norm["subfolder_name"] = subfolder_name

    scheduled_dt = str(
        norm.get("scheduled_datetime") or norm.get("schedule_time") or norm.get("datetime") or norm.get("date") or ""
    ).strip()
    if scheduled_dt:
        norm["scheduled_datetime"] = scheduled_dt

    caption = ""
    for key in ("caption", "text", "caption_text", "description", "prompt", "prompt_text"):
        val = norm.get(key)
        if isinstance(val, str) and val.strip():
            caption = val.strip()
            break

    base_dirs: List[str] = []
    sub_path = str(norm.get("subfolder_path") or "").strip()
    if sub_path:
        base_dirs.append(os.path.expanduser(sub_path))
    if v_path:
        v_dir = os.path.dirname(v_path)
        if v_dir:
            base_dirs.append(v_dir)
            if os.path.basename(v_dir).lower() in ("6 - videos", "10 - final", "videos"):
                base_dirs.append(os.path.dirname(v_dir))

    if not caption:
        for key in ("caption_path", "caption_file"):
            raw_path = str(norm.get(key) or "").strip()
            if not raw_path:
                continue
            expanded = os.path.expanduser(raw_path)
            candidates = [expanded] if os.path.isabs(expanded) else [os.path.join(d, expanded) for d in base_dirs]
            for cand in candidates:
                text = _read_caption_file(cand)
                if text:
                    caption = text
                    break
            if caption:
                break

    if not caption:
        for d in base_dirs:
            found = _find_caption_in_dir(d)
            if found:
                text = _read_caption_file(found)
                if text:
                    caption = text
                    break

    norm["caption"] = caption
    norm["has_caption"] = bool(caption.strip())
    return norm

def scan_meta_items(
    main_folder: str,
    subfolders: str = "",
    prefix: str = "combined",
    start_date: str = "",
    start_hour: int = 18,
    start_minute: Optional[int] = None,
    api_url: str = API_DEFAULT_URL
) -> List[Dict[str, Any]]:
    """Calls /api/meta-autopost/scan to detect videos and captions on disk."""
    url = f"{api_url.rstrip('/')}/api/meta-autopost/scan"
    payload = {
        "main_folder": main_folder,
        "subfolders_str": subfolders,
        "video_prefix": prefix,
        "start_date": start_date or datetime.now().strftime("%Y-%m-%d"),
        "start_hour": start_hour,
        "start_minute": start_minute,
        "folder_mode": "generic"
    }
    resp = requests.post(url, json=payload, timeout=30)
    if resp.status_code != 200:
        raise RuntimeError(f"Scan API failed ({resp.status_code}): {resp.text}")
    data = resp.json()
    return data.get("items", [])

def print_items_table(items: List[Dict[str, Any]]):
    """Prints a structured summary table of the items scheduled for posting."""
    print("\n" + "=" * 98)
    print(f"📋 รายการโพสต์ที่ตรวจพบ ({len(items)} รายการ):")
    print("=" * 98)
    print(f"{'#':<3} | {'โฟลเดอร์/ชื่อ':<25} | {'ไฟล์วิดีโอ':<22} | {'วัน-เวลาโพสต์':<16} | {'แคปชัน':<14} | {'สถานะ':<12}")
    print("-" * 98)
    for idx, it in enumerate(items, 1):
        name = (it.get("subfolder_name") or it.get("folder_name") or it.get("title") or f"Item {idx}")[:25]
        vid = (it.get("video_name") or os.path.basename(it.get("video_path", "")) or "ไม่พบวิดีโอ")[:22]
        sched = (it.get("scheduled_datetime") or it.get("schedule_time") or it.get("datetime") or "N/A")[:16]
        cap = (it.get("caption") or "").strip()
        cap_col = f"✅ {len(cap)} ตัว" if cap else "❌ ไม่มีแคปชัน"
        has_vid = bool(it.get("has_video", True) and it.get("video_path"))
        if not has_vid:
            status = "⚠️ ขาดไฟล์"
        elif not cap:
            status = "⚠️ ขาดแคปชัน"
        else:
            status = "✅ พร้อม"
        print(f"{idx:<3} | {name:<25} | {vid:<22} | {sched:<16} | {cap_col:<14} | {status:<12}")
    print("=" * 98 + "\n")

def _request_backend_stop(api_url: str) -> None:
    """Best-effort Force Stop notification to Port 6969 so stalled Chrome workers abort cleanly."""
    try:
        requests.post(f"{api_url.rstrip('/')}/api/meta-autopost/stop", timeout=5)
    except Exception:
        pass


def run_meta_runner(
    main_folder: str = "",
    subfolders: str = "",
    prefix: str = "combined",
    start_date: str = "",
    start_hour: int = 18,
    start_minute: Optional[int] = None,
    target_url: str = "",
    preset_name: str = "",
    port: Optional[int] = None,
    delay_min: float = 5.0,
    delay_max: float = 15.0,
    items: Optional[List[Dict[str, Any]]] = None,
    api_url: str = API_DEFAULT_URL,
    poll_interval: float = 2.5,
    timeout_seconds: int = 86400,
    dry_run: bool = False,
    allow_empty_caption: bool = False,
    stall_timeout: float = 240.0,
) -> Dict[str, Any]:
    """
    Submits a batch auto-post job to Meta via 6969 FastAPI and monitors progress like a runner.
    """
    api_url = api_url.rstrip("/")

    # 1. Resolve Items
    if not items:
        if not main_folder and preset_name:
            try:
                cfg_resp = requests.get(f"{api_url}/api/config", timeout=10)
                if cfg_resp.status_code == 200:
                    cfg_data = cfg_resp.json()
                    for grp in ("facebook_presets", "meta_presets"):
                        presets = cfg_data.get(grp, {})
                        if isinstance(presets, dict):
                            for p_k, p_v in presets.items():
                                if p_k.strip().lower() == preset_name.strip().lower() and isinstance(p_v, dict):
                                    main_folder = p_v.get("main_folder") or main_folder
                                    if (not prefix or prefix == "combined") and p_v.get("video_prefix"):
                                        prefix = p_v.get("video_prefix")
                                    break
            except Exception:
                pass

        if not main_folder:
            raise ValueError("ต้องระบุ main_folder หรือส่ง items รายการโพสต์ หรือระบุ --preset ที่มี main_folder")
        print(f"🔍 [Runner] กำลังสแกนหาไฟล์วิดีโอและแคปชันใน: {main_folder}...")
        items = scan_meta_items(
            main_folder=main_folder,
            subfolders=subfolders,
            prefix=prefix,
            start_date=start_date,
            start_hour=start_hour,
            start_minute=start_minute,
            api_url=api_url
        )

    # Normalize items (caption/path/schedule/name) and filter to items having videos
    normalized_items = [normalize_runner_item(it) for it in items]
    valid_items = [it for it in normalized_items if it.get("video_path") and (it.get("checked", True) or it.get("has_video"))]
    if not valid_items:
        print("❌ ไม่พบไฟล์วิดีโอที่พร้อมสำหรับจัดตารางโพสต์")
        return {"ok": False, "error": "ไม่มีรายการวิดีโอที่พร้อมโพสต์", "total": 0}

    if allow_empty_caption:
        for it in valid_items:
            it["allow_empty_caption"] = True

    print_items_table(valid_items)

    if dry_run:
        print("💡 [Dry-Run] สแกนและแสดงแผนจัดตารางเวลาเรียบร้อย (ไม่ส่งคำสั่งรันจริง)")
        return {"ok": True, "dry_run": True, "total": len(valid_items), "items": valid_items}

    if not allow_empty_caption:
        missing_cap_names = [
            it.get("subfolder_name") or os.path.basename(it.get("video_path", "")) or f"Item #{idx}"
            for idx, it in enumerate(valid_items, 1)
            if not (it.get("caption") or "").strip()
        ]
        if missing_cap_names:
            err_msg = (
                f"พบรายการที่ไม่มีข้อความแคปชัน ({', '.join(missing_cap_names[:5])}) "
                "— ยกเลิกการส่งงานเพื่อป้องกันคลิปไม่มีแคปชัน (ใช้ --allow-empty-caption หากต้องการข้าม)"
            )
            print(f"❌ {err_msg}")
            raise ValueError(err_msg)

    # 2. Submit to API /api/meta-autopost/run
    print(f"🚀 [Runner] กำลังส่งคำสั่ง Auto Post {len(valid_items)} รายการไปยังระบบ 6969...")
    run_payload = {
        "items": valid_items,
        "target_url": target_url,
        "preset_name": preset_name,
        "port": port,
        "start_minute": start_minute,
        "delay_min": delay_min,
        "delay_max": delay_max
    }

    run_endpoint = f"{api_url}/api/meta-autopost/run"
    try:
        resp = requests.post(run_endpoint, json=run_payload, timeout=20)
    except Exception as ex:
        raise ConnectionError(f"ไม่สามารถเชื่อมต่อไปยังระบบ 6969 ที่ {api_url}: {ex}")

    if resp.status_code != 200:
        raise RuntimeError(f"API run failed ({resp.status_code}): {resp.text}")

    run_res = resp.json()
    print(f"⚡ [Runner] ได้รับการตอบรับ: {run_res.get('message', 'เริ่มกระบวนการเรียบร้อย')}")
    print(f"⏳ เริ่มติดตามความคืบหน้าแบบ Real-time (Poll ทุก {poll_interval}s)...\n")

    # 3. Poll Progress with stall timeout & clean interrupt stop
    prog_endpoint = f"{api_url}/api/meta-autopost/progress"
    start_time = time.time()
    last_state_change = start_time
    last_state = None
    last_msg = ""
    last_percent = -1

    try:
        while time.time() - start_time < timeout_seconds:
            time.sleep(poll_interval)
            try:
                p_resp = requests.get(prog_endpoint, timeout=10)
                if p_resp.status_code == 200:
                    prog = p_resp.json()
                    status = prog.get("status", "idle")
                    percent = prog.get("percent", 0)
                    current = prog.get("current", 0)
                    total = prog.get("total", len(valid_items))
                    msg = prog.get("message", "")
                    errors = prog.get("errors", [])

                    cur_state = (status, current, percent, msg)
                    if cur_state != last_state:
                        last_state = cur_state
                        last_state_change = time.time()

                    if percent != last_percent or msg != last_msg:
                        bar_len = 24
                        filled = int(bar_len * (percent / 100))
                        bar = "█" * filled + "░" * (bar_len - filled)
                        print(f"[{status.upper()}] [{bar}] {percent}% ({current}/{total}) - {msg}")
                        last_percent = percent
                        last_msg = msg

                    if status in ("completed", "completed_with_errors", "error"):
                        print("\n" + "=" * 80)
                        if status == "completed":
                            print(f"🎉 [Runner] สำเร็จสมบูรณ์! โพสต์ครบ {current}/{total} รายการ")
                        else:
                            print(f"⚠️ [Runner] เสร็จสิ้นด้วยสถานะ: {status} ({current}/{total} รายการ)")
                            if errors:
                                print("\nรายการข้อผิดพลาด:")
                                for err in errors:
                                    print(f"  - {err}")
                        print("=" * 80)
                        return prog

            except Exception as poll_err:
                print(f"⚠️ Polling warning: {poll_err}")

            if stall_timeout > 0 and (time.time() - last_state_change) >= stall_timeout:
                print(f"\n⚠️ [Runner] งานค้างไม่คืบหน้าเกิน {stall_timeout:.0f} วินาที -> ส่งคำสั่งหยุดระบบ 6969 ทันที...")
                _request_backend_stop(api_url)
                raise TimeoutError(f"งานค้างไม่คืบหน้าเกิน {stall_timeout:.0f} วินาที (สถานะล่าสุด: {last_msg})")
    except KeyboardInterrupt:
        print("\n🛑 [Runner] ได้รับคำสั่งยกเลิก -> ส่ง Force Stop ไปยังระบบ 6969...")
        _request_backend_stop(api_url)
        raise

    _request_backend_stop(api_url)
    raise TimeoutError(f"การทำงานเกินกำหนดเวลา {timeout_seconds} วินาที")

def main():
    parser = argparse.ArgumentParser(description="Meta Reels Auto Post Runner (6969 Client)")
    parser.add_argument("--main-folder", default="", help="Main folder containing episode/asset subfolders")
    parser.add_argument("--subfolders", default="", help="Subfolder selector (e.g. 1-10 or 438 or 1,2,3)")
    parser.add_argument("--prefix", default="combined", help="Video prefix matching (e.g. combined, Part, final)")
    parser.add_argument("--start-date", default=datetime.now().strftime("%Y-%m-%d"), help="Schedule start date (YYYY-MM-DD)")
    parser.add_argument("--start-hour", type=int, default=18, help="Schedule start hour 0-23 (default: 18)")
    parser.add_argument("--start-minute", type=int, default=None, help="Schedule minute 0-59 (default: random)")
    parser.add_argument("--target-url", default="", help="Target Meta Composer / Page URL")
    parser.add_argument("--preset", "--preset-name", default="", help="Preset name configured in 6969 (e.g. ป้ายยา, ผักกาด)")
    parser.add_argument("--port", type=int, default=None, help="Browser debug port to instruct 6969 to use (e.g. 9223)")
    parser.add_argument("--delay-min", type=float, default=5.0, help="Min delay between posts (seconds)")
    parser.add_argument("--delay-max", type=float, default=15.0, help="Max delay between posts (seconds)")
    parser.add_argument("--api-url", default=API_DEFAULT_URL, help=f"6969 FastAPI base URL (default: {API_DEFAULT_URL})")
    parser.add_argument("--items-json", default="", help="Optional JSON string or file path containing items list")
    parser.add_argument("--dry-run", action="store_true", help="Scan and preview schedule table only without posting")
    parser.add_argument("--allow-empty-caption", action="store_true", help="Allow posting even if an item has no caption")
    parser.add_argument("--stall-timeout", type=float, default=240.0, help="Seconds with no progress update before stopping backend (default: 240)")

    args = parser.parse_args()

    items = None
    if args.items_json:
        raw = args.items_json.strip()
        if os.path.isfile(raw):
            with open(raw, "r", encoding="utf-8") as f:
                items = json.load(f)
        else:
            items = json.loads(raw)

    try:
        run_meta_runner(
            main_folder=args.main_folder,
            subfolders=args.subfolders,
            prefix=args.prefix,
            start_date=args.start_date,
            start_hour=args.start_hour,
            start_minute=args.start_minute,
            target_url=args.target_url,
            preset_name=args.preset,
            port=args.port,
            delay_min=args.delay_min,
            delay_max=args.delay_max,
            items=items,
            api_url=args.api_url,
            dry_run=args.dry_run,
            allow_empty_caption=args.allow_empty_caption,
            stall_timeout=args.stall_timeout,
        )
    except Exception as ex:
        print(f"\n❌ Error: {ex}")
        sys.exit(1)

if __name__ == "__main__":
    main()
