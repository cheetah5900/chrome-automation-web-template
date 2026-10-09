#!/usr/bin/env python3
"""
Seedance Runner CLI
Dispatches Seedance automation commands to the Core Controller server (port 6969).
Controls Chrome remote debugging (port 9222) via the Core Controller API.
"""

import argparse
import json
import os
import sys
import time
import urllib.request
import urllib.error
from pathlib import Path
from typing import Any, Dict, Optional

SERVER_URL = os.environ.get("SEEDANCE_SERVER_URL", "http://127.0.0.1:6969")
DEBUG_PORT = int(os.environ.get("CHROME_DEBUG_PORT", "9222"))
SEEDANCE_URL = "https://dreamina.capcut.com/ai-tool/generate?workspace=0&type=video"

# ==============================================================================
# 🔒 Locked Production Defaults (Always enforced for Seedance)
# ==============================================================================
LOCKED_MODEL = "fast"          # Dreamina Seedance 2.0 Fast
LOCKED_ASPECT_RATIO = "9:16"   # Vertical 9:16 720P
LOCKED_DURATION = 15           # 15 seconds

def format_prompt_with_image_tags(prompt_text: str, image_paths: list[str]) -> str:
    """
    Prepends @<image_name> at the very beginning of the prompt.
    E.g., @mom.png followed by the prompt text.
    """
    if not image_paths:
        return prompt_text.strip()
    
    tags = []
    for p in image_paths:
        fname = os.path.basename(p)
        tags.append(f"@{fname}")
    
    tags_prefix = " ".join(tags)
    clean_prompt = prompt_text.strip()
    return f"{tags_prefix} {clean_prompt}"

def post_json(endpoint: str, data: Dict[str, Any], timeout: float = 60.0) -> Dict[str, Any]:
    url = f"{SERVER_URL.rstrip('/')}{endpoint}"
    payload = json.dumps(data).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=payload,
        headers={"Content-Type": "application/json"}
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", errors="ignore")
        try:
            return {"ok": False, "status_code": e.code, "error": json.loads(body)}
        except Exception:
            return {"ok": False, "status_code": e.code, "error": body}
    except Exception as e:
        return {"ok": False, "error": str(e)}

def get_json(endpoint: str, timeout: float = 10.0) -> Dict[str, Any]:
    url = f"{SERVER_URL.rstrip('/')}{endpoint}"
    req = urllib.request.Request(url)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except Exception as e:
        return {"ok": False, "error": str(e)}

def check_server_status() -> bool:
    try:
        res = get_json("/api/config", timeout=3.0)
        return "theme" in res or "video_gen_mode" in res or res.get("ok") is True
    except Exception:
        return False

def check_chrome_debug_port(port: int = DEBUG_PORT) -> bool:
    try:
        req = urllib.request.Request(f"http://127.0.0.1:{port}/json/version")
        with urllib.request.urlopen(req, timeout=2.0) as resp:
            return resp.status == 200
    except Exception:
        return False

def get_chrome_tabs(port: int = DEBUG_PORT) -> list:
    try:
        req = urllib.request.Request(f"http://127.0.0.1:{port}/json")
        with urllib.request.urlopen(req, timeout=3.0) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except Exception:
        return []

def launch_chrome_seedance(profile_name: str = "Google Chrome") -> Dict[str, Any]:
    """Instructs 6969 server to launch/attach Chrome profile on 9222 and open Seedance."""
    print(f"[Seedance Runner] 🚀 ส่งคำสั่งเปิด Chrome ({profile_name}) ไปยัง 6969...")
    res = post_json("/api/profiles/launch", {"name": profile_name})
    return res

def open_seedance_tab() -> Dict[str, Any]:
    """Ensures Chrome on 9222 has the Seedance (Dreamina) tab open."""
    # Check if tab already exists via CDP
    tabs = get_chrome_tabs(DEBUG_PORT)
    seedance_tab = next((t for t in tabs if "dreamina" in t.get("url", "").lower() or "workspace=0&type=video" in t.get("url", "").lower()), None)
    if seedance_tab:
        print(f"[Seedance Runner] ✅ พบแท็บ Seedance อยู่แล้ว: {seedance_tab.get('title', '')}")
        # Activate tab silently inside Chrome without activating macOS window
        try:
            req = urllib.request.Request(f"http://127.0.0.1:{DEBUG_PORT}/json/activate/{seedance_tab['id']}")
            urllib.request.urlopen(req, timeout=3.0)
        except Exception:
            pass
        step_res = post_json("/api/seedance/debug-step", {"step": "tab"})
        return {"ok": True, "tab": seedance_tab, "step_res": step_res}
    
    # Open new tab via CDP using PUT request (Chrome 130+)
    print(f"[Seedance Runner] 🌐 ไม่พบแท็บ Seedance กำลังเปิดแท็บใหม่: {SEEDANCE_URL}")
    try:
        url_enc = urllib.parse.quote(SEEDANCE_URL, safe="")
        req = urllib.request.Request(f"http://127.0.0.1:{DEBUG_PORT}/json/new?{url_enc}", method="PUT")
        with urllib.request.urlopen(req, timeout=5.0) as resp:
            new_tab = json.loads(resp.read().decode("utf-8"))
            time.sleep(2.0)
            step_res = post_json("/api/seedance/debug-step", {"step": "tab"})
            return {"ok": True, "tab": new_tab, "step_res": step_res}
    except Exception as e:
        return {"ok": False, "error": f"เปิดแท็บบน Chrome 9222 ไม่สำเร็จ: {e}"}

def main():
    parser = argparse.ArgumentParser(description="Seedance Automation Runner (Core 6969 Bridge)")
    parser.add_argument("--status", action="store_true", help="Check status of 6969 Core Server and 9222 Chrome Debug Port")
    parser.add_argument("--open", action="store_true", help="Launch Chrome on port 9222 and navigate to Seedance (without touching UI/projects)")
    parser.add_argument("--step", type=str, default="", help="Execute a specific debug step on 6969 (e.g. tab, clear_prompt, clear_image)")
    parser.add_argument("--profile", type=str, default="Google Chrome", help="Chrome profile name (default: Google Chrome)")
    parser.add_argument("--apply", action="store_true", help="Apply locked settings (Fast, 9:16, 15s), attach image, and place prompt with image tag (NEVER GENERATES)")
    parser.add_argument("--prompt", type=str, default="A gentle mother smiling warmly in cinematic golden hour lighting, 4k ultra realistic, smooth slow motion.", help="Prompt text to place")
    parser.add_argument("--image", type=str, default="", help="Path to single image to attach")
    parser.add_argument("--images", nargs="+", default=[], help="Paths to multiple images to attach")
    parser.add_argument("--prompt-file", type=str, default="", help="Path to markdown/text file containing prompt")
    parser.add_argument("--episode-dir", type=str, default="", help="Path to episode folder containing location/equipment images")
    parser.add_argument("--character-dir", type=str, default="", help="Path to character sheet folder")
    parser.add_argument("--generate", action="store_true", help="Explicitly click generate button when user authorizes")
    
    args = parser.parse_args()

    # 1. Status Check
    server_alive = check_server_status()
    chrome_alive = check_chrome_debug_port(DEBUG_PORT)
    
    if args.status or (not args.open and not args.step and not args.apply):
        print(f"[Core Server 6969]: {'🟢 ACTIVE' if server_alive else '🔴 DOWN'}")
        print(f"[Chrome Port {DEBUG_PORT}]: {'🟢 CONNECTED' if chrome_alive else '⚪ DISCONNECTED'}")
        print(f"[Locked Settings]: Model={LOCKED_MODEL} (2.0 Fast) | Ratio={LOCKED_ASPECT_RATIO} | Duration={LOCKED_DURATION}s")
        if chrome_alive:
            tabs = get_chrome_tabs(DEBUG_PORT)
            print(f"[Chrome Tabs Total]: {len(tabs)}")
            for idx, t in enumerate(tabs[:5]):
                print(f"  [{idx+1}] {t.get('title', 'No Title')[:45]} ({t.get('url', '')[:55]})")
        return

    # Ensure 6969 is running
    if not server_alive:
        print("[Seedance Runner] ❌ Core Server 6969 ยังไม่ได้เปิดทำงาน กรุณารัน runserver.command ก่อน")
        sys.exit(1)

    # 2. Open Chrome and Navigate to Seedance
    if args.open:
        print("[Seedance Runner] 🎯 กำลังเชื่อมต่อและสั่งการ Chrome บนพอร์ต 9222...")
        if not chrome_alive:
            launch_res = launch_chrome_seedance(args.profile)
            print(f"[Seedance Runner] ผลการเปิด Chrome: {launch_res}")
            for _ in range(15):
                time.sleep(1)
                if check_chrome_debug_port(DEBUG_PORT):
                    chrome_alive = True
                    break
            if not chrome_alive:
                print(f"[Seedance Runner] ❌ Chrome ไม่ตอบสนองบนพอร์ต {DEBUG_PORT}")
                sys.exit(1)

        tab_res = open_seedance_tab()
        print(f"[Seedance Runner] ผลการไปยังหน้า Seedance: {tab_res}")
        print("[Seedance Runner] 🔒 ควบคุม Chrome 9222 สำเร็จ: อยู่ที่หน้าแรก Seedance (ไม่เลือกโปรเจค/ไม่กดสร้างตามคำสั่ง)")

    # 3. Apply locked settings, attach image, tag prompt via simulated keyboard (NEVER GENERATE)
    if args.apply:
        print(f"[Seedance Runner] ⚙️ บังคับใช้การตั้งค่ามาตรฐานถาวร: Model={LOCKED_MODEL} (Fast), Ratio={LOCKED_ASPECT_RATIO}, Duration={LOCKED_DURATION}s")
        
        # Collect manual image paths if explicitly given
        img_paths = []
        if args.images:
            for p in args.images:
                if p and os.path.isfile(p):
                    img_paths.append(os.path.abspath(p))
        elif args.image and os.path.isfile(args.image):
            img_paths.append(os.path.abspath(args.image))

        print(f"[Seedance Runner] 🚀 ส่งข้อมูลไปยัง Core Server 6969 เพื่อคัดกรองส่วนหัวและค้นหารูปอัตโนมัติ...")
        payload = {
            "step": "all",
            "model": LOCKED_MODEL,
            "aspect_ratio": LOCKED_ASPECT_RATIO,
            "duration": LOCKED_DURATION,
            "prompt_file": os.path.abspath(args.prompt_file) if args.prompt_file and os.path.isfile(args.prompt_file) else None,
            "episode_dir": os.path.abspath(args.episode_dir) if args.episode_dir and os.path.isdir(args.episode_dir) else None,
            "character_dir": os.path.abspath(args.character_dir) if args.character_dir and os.path.isdir(args.character_dir) else None,
            "image_paths": img_paths,
            "prompt_text": args.prompt.strip() if args.prompt and not args.prompt_file else None,
            "click_generate": bool(args.generate)
        }
        res = post_json("/api/seedance/debug-step", payload)
        print(f"[Seedance Runner] ผลการตั้งค่าและวาง Prompt: {res}")
        if args.generate:
            print("[Seedance Runner] ⚡ ได้รับคำสั่งอนุญาต: กดปุ่ม Generate เรียบร้อยแล้ว")
        else:
            print("[Seedance Runner] 🛑 ยืนยัน: ไม่มีการกดปุ่ม Generate อย่างเด็ดขาดตามคำสั่ง")

    # 4. Specific debug step
    if args.step:
        print(f"[Seedance Runner] ⚡ ส่งคำสั่ง debug-step '{args.step}' ไปยัง 6969...")
        res = post_json("/api/seedance/debug-step", {"step": args.step})
        print(f"[Seedance Runner] ผลลัพธ์: {res}")

if __name__ == "__main__":
    import urllib.parse
    main()

