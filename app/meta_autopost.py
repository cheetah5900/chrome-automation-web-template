import os
import re
import sys
import time
import random
import shutil
import tempfile
import subprocess
import argparse
import urllib.parse
from datetime import datetime
from pathlib import Path
from typing import Any, Callable, Optional
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.common.action_chains import ActionChains
from selenium.common.exceptions import UnexpectedAlertPresentException, NoAlertPresentException

from app.browser import browser_manager
from app.chrome_port_lock import chrome_port_lock

def log(msg: str) -> None:
    print(msg)
    try:
        from app.main import log_bus
        log_bus.publish(msg)
    except Exception:
        pass

def ensure_active_window(driver, target_url: str = "") -> str:
    """
    Ensures driver is switched to a valid, responsive window handle.
    If current window is dead or closed, safely switches to an active tab or creates one via CDP.
    Never raises 'no such window: target window already closed'.
    """
    if not driver:
        raise RuntimeError("WebDriver instance is None")

    # 1. Quick test if current handle is responsive
    current_ok = False
    try:
        _ = driver.current_window_handle
        _ = driver.title
        current_ok = True
    except Exception:
        current_ok = False

    # 2. Extract target domain to prioritize tabs matching target domain
    target_host = ""
    if target_url:
        try:
            target_host = urllib.parse.urlparse(target_url).netloc.lower()
        except Exception:
            target_host = ""

    # 3. Retrieve all window handles
    handles = []
    try:
        handles = driver.window_handles
    except Exception as e:
        log(f"[ensure_active_window] Error querying window_handles: {e}")

    live_handles = []
    matched_handle = None

    for h in handles:
        try:
            driver.switch_to.window(h)
            curr = driver.current_url.lower()
            live_handles.append(h)
            if target_host and target_host in curr:
                matched_handle = h
                break
            elif "business.facebook.com" in curr or "facebook.com" in curr:
                matched_handle = h
                break
        except Exception:
            continue

    if matched_handle:
        driver.switch_to.window(matched_handle)
        return matched_handle

    if live_handles:
        driver.switch_to.window(live_handles[0])
        return live_handles[0]

    # If currently responsive, keep current
    if current_ok:
        try:
            return driver.current_window_handle
        except Exception:
            pass

    # 4. If no live handle exists at all (e.g. user closed all tabs), create a new tab via CDP
    try:
        log("[ensure_active_window] ไม่พบแท็บที่เปิดอยู่ กำลังสร้างแท็บใหม่ผ่าน CDP...")
        driver.execute_cdp_cmd("Target.createTarget", {"url": target_url or "about:blank"})
        time.sleep(0.5)
        new_handles = driver.window_handles
        if new_handles:
            driver.switch_to.window(new_handles[-1])
            return new_handles[-1]
    except Exception as cdp_err:
        log(f"[ensure_active_window] CDP createTarget error: {cdp_err}")

    raise RuntimeError("ไม่สามารถเชื่อมต่อหน้าต่าง Chrome ได้ (กรุณาตรวจสอบว่าได้กด Launch Browser แล้ว)")

def cleanup_browser_tabs(driver, target_url: str = "") -> None:
    """Safely ensures active working window without aggressively closing user tabs."""
    try:
        ensure_active_window(driver, target_url=target_url)
    except Exception:
        pass

def get_browser_window_pid(port: int = 9222) -> Optional[int]:
    """Finds the exact Chrome process PID with an open window on the debug port."""
    try:
        res = subprocess.run(["lsof", "-ti", f":{port}"], capture_output=True, text=True, check=False)
        pids = [p.strip() for p in res.stdout.strip().split() if p.strip()]
        for pid in pids:
            check_script = f'''
            tell application "System Events"
                try
                    set p to first process whose unix id is {pid}
                    if (count of windows of p) > 0 then
                        return "FOUND"
                    end if
                end try
            end tell
            '''
            r = subprocess.run(["osascript", "-e", check_script], capture_output=True, text=True, check=False)
            if "FOUND" in r.stdout:
                return int(pid)
        return int(pids[0]) if pids else None
    except Exception:
        return None

def focus_9222_browser_tab(driver, port: int | None = None) -> None:
    """Safely ensures active tab focus without stealing user screen focus from macOS desktop."""
    if driver:
        try:
            ensure_active_window(driver)
            driver.execute_script("window.focus();")
        except Exception:
            pass

def upload_macos_file_dialog_fast(file_path: str, port: int = 9222) -> bool:
    """Sends keystrokes to the open macOS file sheet for the 9222 window."""
    if sys.platform != "darwin":
        return False
    escaped_path = file_path.replace('"', '\\"')

    # 1. Set system clipboard directly via pbcopy
    try:
        p = subprocess.Popen(["pbcopy"], stdin=subprocess.PIPE)
        p.communicate(input=file_path.encode('utf-8'))
    except Exception as pb_err:
        log(f"[Meta Upload Dialog] pbcopy error: {pb_err}")

    # 2. Send keystrokes to the open file sheet
    script = f"""
    set the clipboard to "{escaped_path}"
    tell application "System Events"
        delay 0.8
        
        -- Press Cmd + Shift + G to open path sheet
        key code 5 using {{command down, shift down}}
        delay 0.8
        
        -- Select all existing text in sheet (Cmd + A) and delete
        key code 0 using {{command down}}
        delay 0.15
        key code 51
        delay 0.2
        
        -- Press Cmd + V to paste filepath (key code 9 is 'v' on any keyboard layout)
        key code 9 using {{command down}}
        delay 0.8
        
        -- Return to confirm path sheet
        key code 36
        delay 1.2
        
        -- Return to confirm open file dialog
        key code 36
    end tell
    """
    try:
        subprocess.run(["osascript", "-e", script], check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return True
    except Exception as e:
        log(f"[Meta Auto Post Dialog Error] {e}")
        return False

_meta_stop_requested = False

def request_meta_stop():
    global _meta_stop_requested
    _meta_stop_requested = True

def reset_meta_stop():
    global _meta_stop_requested
    _meta_stop_requested = False

def is_meta_stopped() -> bool:
    global _meta_stop_requested
    return _meta_stop_requested

def fast_poll(driver, js_expr: str, timeout: float = 30.0, poll_interval: float = 0.2, *args, **kwargs) -> Any:
    """Polls JavaScript expression until truthy or timeout."""
    start_t = time.time()
    js_args = kwargs.get("js_args", args)
    if isinstance(js_args, (list, tuple)):
        call_args = list(js_args)
    elif js_args is not None:
        call_args = [js_args]
    else:
        call_args = []

    while time.time() - start_t < timeout:
        if is_meta_stopped():
            raise RuntimeError("🛑 Force Stop: ผู้ใช้สั่งหยุดการทำงาน")
        try:
            res = driver.execute_script(js_expr, *call_args)
            if res:
                return res
        except Exception:
            pass
        time.sleep(poll_interval)
    return None

# ==============================================================================
# Caption Resolution & Safe Navigation Helpers
# ==============================================================================

_UNSAVED_DIALOG_KEYWORDS = (
    "leave", "discard", "unsaved", "changes you made", "lose your",
    "ละทิ้ง", "ออกจากการ", "ยังไม่ได้บันทึก", "ยกเลิกการแก้ไข",
)
_LEAVE_CONFIRM_LABELS = (
    "leave", "leave page", "leave without saving", "discard", "discard post",
    "discard changes", "confirm", "ok", "yes",
    "ออก", "ออกจากหน้านี้", "ละทิ้ง", "ยืนยัน",
)
_LEAVE_CANCEL_LABELS = ("cancel", "stay", "keep editing", "ยกเลิก", "อยู่ต่อ")


def _natural_sort_key_local(s: str) -> list[Any]:
    """Splits text into lowercase strings and integers for deterministic sorting."""
    return [int(part) if part.isdigit() else part.lower() for part in re.split(r"(\d+)", s or "")]


def _read_caption_file_utf8(file_path: str) -> str:
    """Reads a caption file trying utf-8, utf-8-sig, then latin-1."""
    if not file_path or not os.path.isfile(file_path):
        return ""
    for enc in ("utf-8", "utf-8-sig"):
        try:
            with open(file_path, "r", encoding=enc) as f:
                return f.read().strip()
        except UnicodeDecodeError:
            continue
        except Exception:
            return ""
    try:
        with open(file_path, "r", encoding="latin-1", errors="ignore") as f:
            return f.read().strip()
    except Exception:
        return ""


def _find_caption_file_in_folder(folder_path: str) -> str:
    """Discovers the best caption file inside a folder or its caption subdirectories."""
    if not folder_path or not os.path.isdir(folder_path):
        return ""

    search_dirs = []
    for sub in ("8 - Caption", "9 - Caption", "Caption", "caption"):
        cand = os.path.join(folder_path, sub)
        if os.path.isdir(cand):
            search_dirs.append(cand)
    search_dirs.append(folder_path)

    for c_dir in search_dirs:
        try:
            files = os.listdir(c_dir)
        except Exception:
            continue

        for f in files:
            full = os.path.join(c_dir, f)
            if f.lower() in ("caption.md", "captions.md") and os.path.isfile(full):
                return full

        for f in sorted(files, key=_natural_sort_key_local):
            full = os.path.join(c_dir, f)
            if any(f.lower().endswith(ext) for ext in (".md", ".txt")) and f.lower() != "title.txt" and os.path.isfile(full):
                return full

    for c_dir in search_dirs:
        title_cand = os.path.join(c_dir, "title.txt")
        if os.path.isfile(title_cand):
            return title_cand
    return ""


def resolve_item_caption(item: dict[str, Any]) -> str:
    """Resolves non-empty caption text from direct fields, explicit file paths, or video folder."""
    if not isinstance(item, dict):
        return ""

    for key in ("caption", "text", "caption_text", "description", "prompt", "prompt_text"):
        val = item.get(key)
        if isinstance(val, str) and val.strip():
            return val.strip()

    video_path = str(
        item.get("video_path") or item.get("path") or item.get("file") or item.get("video_file") or item.get("video") or ""
    ).strip()
    base_dirs = []
    sub_path = str(item.get("subfolder_path") or "").strip()
    if sub_path:
        base_dirs.append(os.path.expanduser(sub_path))
    if video_path:
        v_dir = os.path.dirname(os.path.expanduser(video_path))
        if v_dir:
            base_dirs.append(v_dir)
            if os.path.basename(v_dir).lower() in ("6 - videos", "10 - final", "videos"):
                base_dirs.append(os.path.dirname(v_dir))

    for key in ("caption_path", "caption_file"):
        raw_path = str(item.get(key) or "").strip()
        if not raw_path:
            continue
        expanded = os.path.expanduser(raw_path)
        candidates = [expanded] if os.path.isabs(expanded) else [os.path.join(d, expanded) for d in base_dirs]
        for cand in candidates:
            content = _read_caption_file_utf8(cand)
            if content:
                return content

    for d in base_dirs:
        found = _find_caption_file_in_folder(d)
        if found:
            content = _read_caption_file_utf8(found)
            if content:
                return content

    return ""


def _accept_js_alert_if_present(driver) -> bool:
    """Accepts any native browser JavaScript alert or beforeunload dialog."""
    try:
        driver.switch_to.alert.accept()
        return True
    except NoAlertPresentException:
        return False
    except Exception:
        try:
            driver.execute_cdp_cmd("Page.handleJavaScriptDialog", {"accept": True})
            return True
        except Exception:
            return False


def _dismiss_unsaved_leave_dialogs(driver, timeout: float = 3.0) -> bool:
    """Dismisses native JS alerts and Meta in-page Leave/Discard modals during intentional navigation."""
    deadline = time.time() + max(0.0, timeout)
    dismissed = False
    while time.time() <= deadline:
        if is_meta_stopped():
            raise RuntimeError("🛑 Force Stop: ผู้ใช้สั่งหยุดการทำงาน")

        if _accept_js_alert_if_present(driver):
            dismissed = True
            time.sleep(0.3)

        try:
            clicked_modal = driver.execute_script(
                """
                const kw = arguments[0];
                const confirmLabels = arguments[1];
                const cancelLabels = arguments[2];
                const dialogs = Array.from(document.querySelectorAll('[role="dialog"], [role="alertdialog"], [aria-modal="true"]'));
                for (const dlg of dialogs) {
                    const text = (dlg.innerText || '').toLowerCase();
                    if (!kw.some(k => text.includes(k))) continue;
                    const btns = Array.from(dlg.querySelectorAll('button, [role="button"]'));
                    for (const btn of btns) {
                        const label = (btn.innerText || btn.getAttribute('aria-label') || '').trim().toLowerCase();
                        if (!label || cancelLabels.includes(label)) continue;
                        if (confirmLabels.includes(label) && btn.getAttribute('aria-disabled') !== 'true' && !btn.disabled) {
                            btn.click();
                            return label;
                        }
                    }
                }
                return null;
                """,
                list(_UNSAVED_DIALOG_KEYWORDS),
                list(_LEAVE_CONFIRM_LABELS),
                list(_LEAVE_CANCEL_LABELS),
            )
            if isinstance(clicked_modal, str) and clicked_modal:
                log(f"[Meta Nav] ✅ ยืนยันออกจากหน้าเดิม (คลิก '{clicked_modal}' ในกล่องแจ้งเตือน)")
                dismissed = True
                time.sleep(0.5)
                _accept_js_alert_if_present(driver)
                return True
        except Exception:
            pass

        time.sleep(0.25)

    return dismissed


def _safe_navigate_discarding_unsaved(driver, target_url: str) -> None:
    """Navigates to target_url cleanly even if an unsaved-changes prompt or modal blocks leaving."""
    _accept_js_alert_if_present(driver)
    try:
        driver.execute_script("try { window.onbeforeunload = null; } catch (e) {}")
    except Exception:
        pass

    try:
        driver.get(target_url)
    except UnexpectedAlertPresentException:
        _accept_js_alert_if_present(driver)
        time.sleep(0.3)
        driver.get(target_url)
    except Exception:
        if _accept_js_alert_if_present(driver):
            time.sleep(0.3)
            driver.get(target_url)
        else:
            raise

    dismissed = _dismiss_unsaved_leave_dialogs(driver, timeout=2.5)
    if dismissed:
        parsed_target = urllib.parse.urlparse(target_url)
        target_host = parsed_target.netloc.lower()
        target_path = parsed_target.path.rstrip("/").lower()
        try:
            curr_parsed = urllib.parse.urlparse((driver.current_url or "").lower())
            if target_host not in curr_parsed.netloc or (target_path and target_path not in curr_parsed.path):
                driver.get(target_url)
        except Exception:
            driver.get(target_url)


# ==============================================================================
# Modular Step Functions (Callable individually or in batch)
# ==============================================================================

_NOTIF_OVERRIDE_JS = """
(() => {
    try {
        if (window.__metaNotifBlocked) return;
        window.__metaNotifBlocked = true;
        if (typeof window.Notification !== 'undefined') {
            try {
                Object.defineProperty(window.Notification, 'requestPermission', {
                    configurable: true,
                    writable: true,
                    value: function(cb) {
                        if (typeof cb === 'function') {
                            try { cb('denied'); } catch (e) {}
                        }
                        return Promise.resolve('denied');
                    }
                });
            } catch (e) {
                try {
                    window.Notification.requestPermission = function(cb) {
                        if (typeof cb === 'function') {
                            try { cb('denied'); } catch (err) {}
                        }
                        return Promise.resolve('denied');
                    };
                } catch (e2) {}
            }
        }
    } catch (e) {}
})();
"""


def _dismiss_inpage_notification_prompt(driver) -> bool:
    """Dismisses Meta in-page notification prompt dialogs by clicking Block / Don't allow / Not now."""
    try:
        clicked_label = driver.execute_script("""
            const dialogs = Array.from(document.querySelectorAll('[role="dialog"], [aria-modal="true"]'));
            const promptKeywords = [
                'show notifications',
                'turn on notifications',
                'allow notifications',
                'push notifications',
                'การแจ้งเตือน'
            ];
            const denyLabels = [
                'block',
                "don't allow",
                'dont allow',
                'not now',
                'deny',
                'บล็อก',
                'ไม่อนุญาต',
                'ไว้ทีหลัง'
            ];
            for (const dlg of dialogs) {
                if (!dlg || dlg.offsetParent === null) continue;
                const txt = (dlg.innerText || '').toLowerCase();
                if (!promptKeywords.some(k => txt.includes(k))) continue;
                const btns = Array.from(dlg.querySelectorAll('button, [role="button"]'));
                const target = btns.find(b => {
                    if (!b || b.offsetParent === null) return false;
                    if (b.getAttribute('aria-disabled') === 'true' || b.disabled === true) return false;
                    const t = (b.innerText || b.getAttribute('aria-label') || '').trim().toLowerCase();
                    if (!t || t.length > 30) return false;
                    return denyLabels.some(lbl => t === lbl || t.startsWith(lbl));
                });
                if (target) {
                    target.click();
                    return (target.innerText || target.getAttribute('aria-label') || 'block').trim();
                }
            }
            return null;
        """)
        if clicked_label:
            log(f"[Meta Guard] 🔕 ปิดป๊อปอัป Notification ในหน้าเว็บแล้ว (คลิก '{clicked_label}')")
            return True
    except Exception:
        pass
    return False


def block_web_push_notifications(driver, target_url: str = "") -> dict[str, Any]:
    """Blocks Chrome Web Push Notifications ('Show notifications') via CDP permissions, JS hook, and DOM fallback."""
    origins: list[str] = ["https://business.facebook.com", "https://www.facebook.com"]
    if target_url:
        try:
            parsed = urllib.parse.urlparse(target_url.strip())
            if parsed.scheme in ("http", "https") and parsed.netloc:
                origin = f"{parsed.scheme}://{parsed.netloc}"
                if origin not in origins:
                    origins.append(origin)
        except Exception:
            pass

    blocked_origins: list[str] = []
    if hasattr(driver, "execute_cdp_cmd"):
        for origin in origins:
            try:
                driver.execute_cdp_cmd("Browser.setPermission", {
                    "origin": origin,
                    "permission": {"name": "notifications"},
                    "setting": "denied",
                })
                blocked_origins.append(origin)
            except Exception:
                pass
            try:
                driver.execute_cdp_cmd("Browser.setPermission", {
                    "origin": origin,
                    "permission": {"name": "push", "userVisibleOnly": True},
                    "setting": "denied",
                })
            except Exception:
                pass

        try:
            driver.execute_cdp_cmd("Page.addScriptToEvaluateOnNewDocument", {"source": _NOTIF_OVERRIDE_JS})
        except Exception:
            pass

    try:
        driver.execute_script(_NOTIF_OVERRIDE_JS)
    except Exception:
        pass

    dismissed = _dismiss_inpage_notification_prompt(driver)
    if blocked_origins:
        log(f"[Meta Guard] 🔕 บล็อก Web Push Notifications แล้ว ({', '.join(blocked_origins)})")
    return {
        "blocked_origins": blocked_origins,
        "dismissed_inpage": dismissed,
    }


def step_1_open_composer(driver, composer_url: str) -> bool:
    """Step 1: Safely focus/recover browser tab, navigate to composer URL, and verify URL & composer readiness."""
    composer_url = (composer_url or "").strip()
    if "/latest/posts/scheduled_posts" in composer_url:
        composer_url = composer_url.replace("/latest/posts/scheduled_posts", "/latest/reels_composer")
    elif "/latest/composer?" in composer_url:
        composer_url = composer_url.replace("/latest/composer?", "/latest/reels_composer?")
    elif composer_url.endswith("/latest/composer"):
        composer_url = composer_url.replace("/latest/composer", "/latest/reels_composer")

    if not composer_url or not (composer_url.startswith("http://") or composer_url.startswith("https://")):
        raise ValueError(f"URL ไม่ถูกต้อง: '{composer_url}' (ต้องขึ้นต้นด้วย http:// หรือ https://)")

    # 1. Ensure driver has a live window handle and focus it
    ensure_active_window(driver, target_url=composer_url)
    block_web_push_notifications(driver, target_url=composer_url)
    focus_9222_browser_tab(driver)
    time.sleep(0.2)

    log(f"[Meta Step 1] กำลังเปิดหน้าต่าง Composer: {composer_url}")

    # Check if already on this exact composer URL or need to navigate
    needs_navigate = True
    try:
        curr_url = driver.current_url
        if curr_url.split("?")[0] == composer_url.split("?")[0] and "reels_composer" in curr_url:
            log("[Meta Step 1] กำลังอยู่ในหน้า Composer เดิม ทำการรีเฟรชเพื่อให้ได้ฟอร์มใหม่...")
            _safe_navigate_discarding_unsaved(driver, composer_url)
            needs_navigate = False
    except Exception:
        needs_navigate = True

    if needs_navigate:
        try:
            _safe_navigate_discarding_unsaved(driver, composer_url)
        except Exception as get_err:
            log(f"[Meta Step 1 Warning] navigation failed ({get_err}), attempting recovery...")
            ensure_active_window(driver, target_url=composer_url)
            _safe_navigate_discarding_unsaved(driver, composer_url)

    # 2. VERIFY URL NAVIGATION: Check whether browser has actually reached the target link
    log("[Meta Step 1] 🔍 กำลังตรวจสอบการเปิดลิงก์บนเบราว์เซอร์...")
    parsed_target = urllib.parse.urlparse(composer_url)
    target_host = parsed_target.netloc.lower()

    nav_start = time.time()
    navigated = False
    last_detected_url = ""
    target_needs_composer = "reels_composer" in composer_url.lower()

    while time.time() - nav_start < 20.0:
        if is_meta_stopped():
            raise RuntimeError("🛑 Force Stop: ผู้ใช้สั่งหยุดการทำงาน")
        try:
            curr = driver.current_url.lower()
            last_detected_url = curr
            if "login" in curr or "checkpoint" in curr:
                raise RuntimeError(f"⚠️ เบราว์เซอร์ถูกเปลี่ยนเส้นทางไปหน้า Login ({curr}) กรุณาเข้าสู่ระบบ Facebook บนเบราว์เซอร์นี้ก่อนรัน Auto Post")
            if target_host in curr and (not target_needs_composer or "reels_composer" in curr):
                navigated = True
                break
        except Exception as e:
            if "login" in str(e).lower():
                raise
        time.sleep(0.5)

    if not navigated:
        raise RuntimeError(
            f"❌ ไม่สามารถเปิดลิงก์ Meta ได้: เบราว์เซอร์ยังคงอยู่ที่ '{last_detected_url or 'ไม่ทราบ URL'}' "
            f"(ไม่ตรงกับปลายทาง {target_host}) กรุณาตรวจสอบว่าเปิด Chrome ถูกต้องและไม่ได้ติดบล็อก"
        )

    log(f"[Meta Step 1] 🌐 ยืนยันการเปิดลิงก์สำเร็จ: {driver.current_url[:80]}...")

    # 3. VERIFY COMPOSER DOM READINESS
    log("[Meta Step 1] ⏳ รอหน้าต่าง Composer โหลดองค์ประกอบ (Add video / Upload input)...")
    ready = fast_poll(driver, '''
        if (document.readyState !== 'complete') return false;

        // 1. Check for Add video button (English / Thai)
        const allBtns = Array.from(document.querySelectorAll('div[role="button"], button, span, div'));
        const addBtn = allBtns.find(el => {
            const txt = (el.innerText || '').trim();
            const rect = el.getBoundingClientRect();
            const isVis = rect.width > 10 && rect.height > 10;
            return isVis && (
                txt.includes('Add video') || 
                txt.includes('Add Video') || 
                txt.includes('Upload video') || 
                txt.includes('เพิ่มวิดีโอ')
            );
        });
        if (addBtn) return true;

        // 2. Check for file input accepting video
        const fileInput = document.querySelector('input[type="file"][accept*="video"], input[type="file"]');
        if (fileInput) return true;

        // 3. Check for specific Reels composer dialog
        const composerDialog = document.querySelector('div[aria-label*="Reel" i], div[aria-label*="Composer" i], div[data-pagelet*="Composer" i]');
        if (composerDialog) return true;

        return false;
    ''', timeout=40.0, poll_interval=0.3)

    if not ready:
        raise RuntimeError("หน้าต่าง Composer ไม่พร้อมทำงานภายในเวลา 40 วินาที (ไม่พบปุ่ม Add video หรือช่องอัปโหลดวิดีโอ)")

    _dismiss_inpage_notification_prompt(driver)
    log("[Meta Step 1] ✅ หน้าต่าง Composer พร้อมใช้งานเรียบร้อยแล้ว")
    return True

_UF_DATALESS = 0x40000000


def _is_cloud_or_dataless_file(path: str) -> bool:
    """Returns True if the video resides in CloudStorage or has macOS UF_DATALESS flag."""
    if "/Library/CloudStorage/" in os.path.abspath(path):
        return True
    try:
        st = os.stat(path)
        return bool(getattr(st, "st_flags", 0) & _UF_DATALESS)
    except OSError:
        return False


def _stage_video_locally_if_needed(video_path: str) -> tuple[str, Optional[str]]:
    """Hydrates and copies CloudStorage/dataless videos to a local temp directory in 4MB chunks."""
    if not _is_cloud_or_dataless_file(video_path):
        return (video_path, None)

    tmp_dir = tempfile.mkdtemp(prefix="meta_video_stage_")
    staged_path = os.path.join(tmp_dir, os.path.basename(video_path))
    start_ts = time.time()
    chunk_size = 4 * 1024 * 1024
    log(f"[Meta Step 2] ⬇️ กำลังดึงไฟล์จาก Cloud มาพักบนเครื่อง: {os.path.basename(video_path)}")

    try:
        with open(video_path, "rb") as src, open(staged_path, "wb") as dst:
            while True:
                if is_meta_stopped():
                    raise RuntimeError("🛑 Force Stop: ผู้ใช้สั่งหยุดการทำงาน")
                chunk = src.read(chunk_size)
                if not chunk:
                    break
                dst.write(chunk)
        size_bytes = os.path.getsize(staged_path)
        if size_bytes <= 0:
            raise RuntimeError(f"ไฟล์ที่คัดลอกมีขนาด 0 ไบต์: {staged_path}")
        size_mb = size_bytes / (1024 * 1024)
        elapsed = time.time() - start_ts
        log(f"[Meta Step 2] ✅ พักไฟล์ลงเครื่องเรียบร้อย ({size_mb:.1f} MB ใน {elapsed:.1f}s)")
        return (staged_path, tmp_dir)
    except Exception:
        shutil.rmtree(tmp_dir, ignore_errors=True)
        raise


def step_2_upload_video(
    driver,
    video_path: str,
    port: int = 9222,
    upload_100_timeout: float = 180.0,
    zero_stall_timeout: float = 40.0,
    mid_stall_timeout: float = 60.0,
) -> bool:
    """Step 2: Uploads video silently without opening system dialog and waits for 100% upload settle."""
    if not os.path.exists(video_path):
        raise FileNotFoundError(f"ไม่พบไฟล์วิดีโอ: {video_path}")

    upload_path, stage_dir = _stage_video_locally_if_needed(video_path)
    try:
        log(f"[Meta Step 2] กำลังเตรียมอัปโหลดไฟล์วิดีโอ (โหมดเบื้องหลัง Stealth): {os.path.basename(video_path)}")

        # 1. Install stealth interceptor for input[type="file"]
        driver.execute_script('''
            window.__stealthInput = null;
            const origClick = HTMLInputElement.prototype.click;
            HTMLInputElement.prototype.click = function() {
                if (this.type === "file") {
                    this.id = "meta_stealth_file_input";
                    this.style.display = "block";
                    this.style.opacity = "0.01";
                    this.style.position = "fixed";
                    this.style.top = "0px";
                    this.style.left = "0px";
                    if (!document.body.contains(this)) {
                        document.body.appendChild(this);
                    }
                    window.__stealthInput = this;
                    return;
                }
                return origClick.apply(this, arguments);
            };
        ''')

        # 2. Locate and click Add video button
        target_btn = fast_poll(driver, '''
            const allBtns = Array.from(document.querySelectorAll('div[role="button"], button'));
            const direct = allBtns.find(b => {
                const txt = (b.innerText || '').trim();
                const rect = b.getBoundingClientRect();
                const isVis = rect.width > 10 && rect.height > 10;
                const isEnabled = b.getAttribute('aria-disabled') !== 'true';
                return isVis && isEnabled && (txt.includes('Add video') || txt.includes('Add Video') || txt.includes('Upload video') || txt.includes('เพิ่มวิดีโอ'));
            });
            if (direct) return direct;

            const textEls = Array.from(document.querySelectorAll('div, span, button')).filter(el => {
                const t = (el.innerText || '').trim();
                return (t === 'Add video' || t === 'Add Video' || t === 'Upload video' || t === 'Add photo/video') && el.children.length === 0;
            });
            for (const tEl of textEls) {
                const btnParent = tEl.closest('[role="button"], button');
                if (btnParent) {
                    const rect = btnParent.getBoundingClientRect();
                    if (rect.width > 10 && rect.height > 10 && btnParent.getAttribute('aria-disabled') !== 'true') {
                        return btnParent;
                    }
                }
            }
            return null;
        ''', timeout=35.0, poll_interval=0.2)

        if not target_btn:
            raise RuntimeError("ไม่พบปุ่ม Add video ที่พร้อมคลิกบนหน้าจอ (หมดเวลา 35 วินาที)")

        try:
            driver.execute_script("arguments[0].click();", target_btn)
        except Exception:
            ActionChains(driver).move_to_element(target_btn).pause(0.05).click().perform()

        time.sleep(0.5)

        # 3. Locate stealth file input and send file path directly
        stealth_el = None
        try:
            stealth_el = driver.find_element(By.ID, "meta_stealth_file_input")
        except Exception:
            pass

        if stealth_el:
            stealth_el.send_keys(upload_path)
            log(f"[Meta Step 2] ✅ ส่งไฟล์วิดีโอเข้า Input สำเร็จแบบเงียบ (ไม่แย่งโฟกัสหน้าจอ)")
        else:
            log("[Meta Step 2] ⚠️ ไม่พบ stealth input -> ลอง fallback ผ่าน Dialog...")
            upload_macos_file_dialog_fast(upload_path, port=port)

        # 4. Poll until upload starts / UI recognizes the video
        upload_started = fast_poll(driver, '''
            const hasVideo = !!document.querySelector('video, div[role="progressbar"], div[class*="thumbnail" i], div[class*="preview" i]');
            const shareActive = !!Array.from(document.querySelectorAll('div[role="button"], button')).find(b => b.innerText && b.innerText.trim().startsWith('Share') && b.getAttribute('aria-disabled') !== 'true');
            return hasVideo || shareActive;
        ''', timeout=25.0, poll_interval=0.25)

        if not upload_started:
            log(f"[Meta Step 2] ⚠️ ยังไม่พบแถบอัปโหลดภายใน 25 วินาที รอดูความคืบหน้าต่อ: {os.path.basename(video_path)}")

        # 5. Wait until video upload reaches 100% AND Thumbnail/UI layout settles BEFORE caption insertion.
        # Otherwise Meta mounts the Thumbnail section when hitting 100%, which re-renders Reel details
        # and shifts/wipes uncommitted editor state.
        log(f"[Meta Step 2] ⏳ กำลังรอวิดีโออัปโหลดครบ 100% ก่อนวาง Caption (Stall timeout: 0%>{zero_stall_timeout:.0f}s, mid>{mid_stall_timeout:.0f}s)...")
        wait_start = time.time()
        last_log = 0.0
        upload_done = False
        best_progress: float = -1.0
        last_progress_time: float = wait_start

        while time.time() - wait_start < upload_100_timeout:
            if is_meta_stopped():
                raise RuntimeError("🛑 Force Stop: ผู้ใช้สั่งหยุดการทำงาน")

            state = driver.execute_script('''
                const allBtns = Array.from(document.querySelectorAll('div[role="button"], button'));
                const shareBtn = allBtns.find(b => {
                    const txt = (b.innerText || '').trim().toLowerCase();
                    return (txt.startsWith('share') || txt.startsWith('แชร์')) && b.getBoundingClientRect().y < 150;
                });
                const shareEnabled = !!(shareBtn && shareBtn.getAttribute('aria-disabled') !== 'true');

                let progressVal = null;
                const pb = document.querySelector('[role="progressbar"]');
                if (pb) {
                    const rawVal = pb.getAttribute('aria-valuenow') || pb.getAttribute('aria-valuetext') || '';
                    const m = String(rawVal).match(/([0-9]+(?:\\.[0-9]+)?)/);
                    if (m) progressVal = parseFloat(m[1]);
                }

                const bodyText = document.body ? (document.body.innerText || '') : '';
                const has100 = /\\b100%/.test(bodyText) || (progressVal !== null && progressVal >= 100);
                const partialMatch = bodyText.match(/\\b([0-9]|[1-9][0-9])%/);
                const hasPartial = (progressVal !== null && progressVal < 100) || (!!partialMatch && !has100);

                const hasThumbnailBlock = Array.from(document.querySelectorAll('div, span, h2, h3')).some(el => {
                    const t = (el.innerText || '').trim().toLowerCase();
                    return el.offsetParent !== null && (
                        t === 'choose thumbnail' ||
                        t.startsWith('choose thumbnail') ||
                        t === 'thumbnail' ||
                        t.includes('ภาพขนาดย่อ')
                    );
                });
                const hasVideoEl = !!document.querySelector('video');
                const tb = document.querySelector('div[role="textbox"][contenteditable="true"]');

                const done = !!tb && !hasPartial && (shareEnabled || has100 || (hasThumbnailBlock && hasVideoEl));
                return {
                    done: done,
                    shareEnabled: shareEnabled,
                    progressVal: progressVal,
                    has100: has100,
                    hasPartial: hasPartial,
                    hasThumbnailBlock: hasThumbnailBlock,
                    partialPct: partialMatch ? partialMatch[0] : (progressVal !== null ? progressVal + '%' : '')
                };
            ''')

            if state and state.get("done"):
                upload_done = True
                break

            now = time.time()
            prog: Optional[float] = None
            if isinstance(state, dict):
                pv = state.get("progressVal")
                if isinstance(pv, (int, float)) and not isinstance(pv, bool):
                    prog = float(pv)
                else:
                    pct_raw = state.get("partialPct") or ""
                    m_pct = re.search(r"([0-9]+(?:\.[0-9]+)?)", str(pct_raw))
                    if m_pct:
                        prog = float(m_pct.group(1))
                    elif state.get("has100"):
                        prog = 100.0
                    elif state.get("hasPartial"):
                        prog = 0.0

            if prog is not None and prog > best_progress:
                best_progress = prog
                last_progress_time = now

            stalled_sec = now - last_progress_time
            if best_progress <= 0 and (now - wait_start) >= zero_stall_timeout:
                raise RuntimeError(f"อัปโหลดวิดีโอค้างที่ 0% เกิน {zero_stall_timeout:.0f} วินาที ({os.path.basename(video_path)}) — สั่งรีเฟรชอัปโหลดใหม่")
            if best_progress > 0 and stalled_sec >= mid_stall_timeout:
                raise RuntimeError(f"อัปโหลดวิดีโอค้างที่ {best_progress:.0f}% ไม่คืบหน้าเกิน {mid_stall_timeout:.0f} วินาที ({os.path.basename(video_path)}) — สั่งรีเฟรชอัปโหลดใหม่")

            if now - last_log >= 5.0:
                last_log = now
                pct_info = state.get("partialPct") if isinstance(state, dict) else ""
                pct_str = f" ({pct_info})" if pct_info else ""
                log(f"[Meta Step 2] ⏳ รออัปโหลดครบ 100%{pct_str} ({now - wait_start:.1f}s / {upload_100_timeout:.0f}s)...")

            time.sleep(0.5)

        # Settle pause so Thumbnail + Reel details finish re-rendering cleanly
        time.sleep(1.5)

        if not upload_done:
            raise RuntimeError(f"อัปโหลดวิดีโอไม่สำเร็จภายใน {upload_100_timeout:.0f} วินาที ({os.path.basename(video_path)}) — สั่งรีเฟรชอัปโหลดใหม่")

        log(f"[Meta Step 2] ✅ อัปโหลดวิดีโอครบ 100% และฟอร์มเสถียรเรียบร้อย: {os.path.basename(video_path)}")
        return True
    finally:
        if stage_dir:
            shutil.rmtree(stage_dir, ignore_errors=True)


def _normalize_caption_text(text: str) -> str:
    """Collapses whitespace/newlines for reliable DOM caption comparison."""
    return re.sub(r'\s+', ' ', (text or '')).strip()


def _ensure_customise_switch_off(driver) -> None:
    """Strict guard: NEVER enable 'Customise post for Facebook and Instagram'. Turn it off if somehow on."""
    try:
        turned_off = driver.execute_script('''
            const switches = Array.from(document.querySelectorAll('input[role="switch"], [role="switch"]'));
            let changed = false;
            for (const sw of switches) {
                const aria = (sw.getAttribute('aria-label') || '').toLowerCase();
                let ctx = aria;
                let p = sw.parentElement;
                for (let i = 0; i < 4 && p && p !== document.body; i++) {
                    ctx += ' ' + (p.innerText || '').toLowerCase();
                    p = p.parentElement;
                }
                if (ctx.includes('customise') || ctx.includes('customize') || ctx.includes('กำหนดเอง')) {
                    const checked = sw.getAttribute('aria-checked') === 'true' || sw.checked === true;
                    if (checked) {
                        sw.click();
                        changed = true;
                    }
                }
            }
            return changed;
        ''')
        if turned_off:
            log("[Meta Guard] ⚠️ ตรวจพบสวิตช์ Customise post เปิดอยู่ -> สั่งปิดกลับทันที (ใช้แคปชั่นเดียวกันทั้งหมด)")
            time.sleep(0.5)
    except Exception as e:
        log(f"[Meta Guard] Customise switch check warning: {e}")


_FIND_CAPTION_TEXTBOX_JS = """
const candidates = Array.from(document.querySelectorAll(
    'div[role="textbox"][contenteditable="true"], div[contenteditable="true"][aria-label*="Write in the dialogue box"]'
)).filter(el => !(el.getAttribute('aria-label') || '').toLowerCase().includes('comment as'));
const visible = candidates.filter(el => el.offsetParent !== null && el.getBoundingClientRect().height > 10);
const tb = visible[0] || candidates[0] || null;
"""


def _verify_caption_in_dom(driver, expected_caption: str) -> dict[str, Any]:
    """Reads live textbox innerText and verifies normalized bounds, prefix, tail, and no duplicate hashtags."""
    expected_norm = _normalize_caption_text(expected_caption)
    if not expected_norm:
        return {"ok": True, "actual": "", "actual_norm": "", "len": 0, "reason": "empty_expected"}

    try:
        actual_raw = driver.execute_script(f"""
            {_FIND_CAPTION_TEXTBOX_JS}
            if (!tb) return null;
            return (tb.innerText !== undefined ? tb.innerText : tb.textContent) || '';
        """)
    except Exception as e:
        return {"ok": False, "actual": "", "actual_norm": "", "len": 0, "reason": f"js_error: {e}"}

    if actual_raw is None:
        return {"ok": False, "actual": "", "actual_norm": "", "len": 0, "reason": "textbox_not_found"}

    actual_norm = _normalize_caption_text(actual_raw)
    if not actual_norm:
        return {"ok": False, "actual": "", "actual_norm": "", "len": 0, "reason": "textbox_empty"}

    min_len = max(1, int(len(expected_norm) * 0.85))
    max_len = max(len(expected_norm) + 20, int(len(expected_norm) * 1.15))
    prefix_len = min(30, len(expected_norm))
    expected_prefix = expected_norm[:prefix_len]
    tokens = expected_norm.split()
    last_token = tokens[-1] if tokens else ""

    tags = re.findall(r"#\S+", expected_norm)
    hashtag_ok = True
    if tags:
        hashtag_ok = (actual_norm.count(tags[0]) <= expected_norm.count(tags[0])) and all(
            actual_norm.count(t) <= expected_norm.count(t) for t in set(tags)
        )

    len_ok = min_len <= len(actual_norm) <= max_len
    prefix_ok = expected_prefix in actual_norm
    tail_ok = (last_token in actual_norm) if (last_token and len(expected_norm) > 20) else True

    ok = bool(len_ok and prefix_ok and tail_ok and hashtag_ok)
    reason = (
        "matched"
        if ok
        else f"mismatch(len={len(actual_norm)}/{len(expected_norm)}, prefix={prefix_ok}, tail={tail_ok}, hashtag={hashtag_ok})"
    )
    return {
        "ok": ok,
        "actual": actual_raw,
        "actual_norm": actual_norm,
        "len": len(actual_norm),
        "expected_len": len(expected_norm),
        "reason": reason,
    }


def _scroll_and_find_textbox(driver):
    """Scrolls Description textbox to viewport center so bottom footer bar never intercepts it."""
    driver.execute_script(f"""
        {_FIND_CAPTION_TEXTBOX_JS}
        if (tb) {{
            tb.scrollIntoView({{block: 'center', inline: 'nearest'}});
        }}
    """)
    time.sleep(0.35)
    tbs = driver.find_elements(
        By.CSS_SELECTOR,
        'div[role="textbox"][contenteditable="true"], div[contenteditable="true"][aria-label*="Write in the dialogue box"]',
    )
    filtered = []
    for el in tbs:
        try:
            aria = (el.get_attribute("aria-label") or "").lower()
            if "comment as" in aria:
                continue
            filtered.append(el)
            if el.is_displayed():
                return el
        except Exception:
            continue
    return filtered[0] if filtered else (tbs[0] if tbs else None)


def _send_cdp_key(
    driver,
    key: str,
    code: str,
    vk: int,
    modifiers: int = 0,
    commands: Optional[list[str]] = None,
) -> None:
    """Dispatches a rawKeyDown + keyUp pair via Chrome DevTools Protocol."""
    down_params: dict[str, Any] = {
        "type": "rawKeyDown",
        "modifiers": modifiers,
        "key": key,
        "code": code,
        "windowsVirtualKeyCode": vk,
    }
    if commands:
        down_params["commands"] = commands
    up_params: dict[str, Any] = {
        "type": "keyUp",
        "modifiers": modifiers,
        "key": key,
        "code": code,
        "windowsVirtualKeyCode": vk,
    }
    driver.execute_cdp_cmd("Input.dispatchKeyEvent", down_params)
    driver.execute_cdp_cmd("Input.dispatchKeyEvent", up_params)


def _focus_and_click_textbox_via_cdp(driver, tb=None) -> str:
    """Scrolls caption editor to center, clicks its coordinates via CDP, and returns current text."""
    rect_info = None
    try:
        rect_info = driver.execute_script(f"""
            {_FIND_CAPTION_TEXTBOX_JS}
            const target = arguments[0] || tb;
            if (!target) return null;
            target.scrollIntoView({{block: 'center', inline: 'nearest'}});
            target.focus();
            const r = target.getBoundingClientRect();
            const txt = (target.innerText !== undefined ? target.innerText : target.textContent) || '';
            return {{x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height, text: txt}};
        """, tb)
    except Exception:
        rect_info = None

    clicked = False
    if isinstance(rect_info, dict) and (rect_info.get("w") or 0) > 0:
        cx, cy = float(rect_info["x"]), float(rect_info["y"])
        try:
            driver.execute_cdp_cmd("Input.dispatchMouseEvent", {"type": "mouseMoved", "x": cx, "y": cy})
            driver.execute_cdp_cmd("Input.dispatchMouseEvent", {"type": "mousePressed", "x": cx, "y": cy, "button": "left", "clickCount": 1})
            driver.execute_cdp_cmd("Input.dispatchMouseEvent", {"type": "mouseReleased", "x": cx, "y": cy, "button": "left", "clickCount": 1})
            clicked = True
        except Exception:
            clicked = False

    if not clicked and tb is not None:
        try:
            ActionChains(driver).move_to_element(tb).click().pause(0.15).perform()
        except Exception:
            try:
                tb.click()
            except Exception:
                pass

    if isinstance(rect_info, dict) and isinstance(rect_info.get("text"), str):
        return rect_info["text"]
    return ""


def _clear_textbox_via_cdp(driver, tb=None) -> None:
    """Clears caption editor content cleanly via CDP SelectAll + Backspace without execCommand."""
    _focus_and_click_textbox_via_cdp(driver, tb)
    time.sleep(0.15)
    modifiers = 4 if sys.platform == "darwin" else 2
    try:
        _send_cdp_key(driver, "a", "KeyA", 65, modifiers=modifiers, commands=["selectAll"])
        time.sleep(0.08)
        _send_cdp_key(driver, "Backspace", "Backspace", 8)
        time.sleep(0.2)
    except Exception as e:
        log(f"[Meta Step 3] CDP clear fallback warning: {e}")


def _dismiss_autocomplete_and_commit_caption(driver) -> None:
    """Dismisses hashtag autocomplete popup and blurs textbox onto neutral heading so Lexical commits."""
    try:
        _send_cdp_key(driver, "Escape", "Escape", 27)
        time.sleep(0.15)
    except Exception:
        try:
            ActionChains(driver).send_keys(Keys.ESCAPE).pause(0.15).perform()
        except Exception:
            pass
    try:
        driver.execute_script(f"""
            const escEvt = new KeyboardEvent('keydown', {{ key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }});
            document.dispatchEvent(escEvt);
            {_FIND_CAPTION_TEXTBOX_JS}
            if (tb) {{
                tb.dispatchEvent(new Event('input', {{ bubbles: true }}));
                tb.dispatchEvent(new Event('change', {{ bubbles: true }}));
                tb.blur();
            }}
            if (document.activeElement && typeof document.activeElement.blur === 'function') {{
                document.activeElement.blur();
            }}
            const headings = Array.from(document.querySelectorAll('span, div, h1, h2, h3, [role="heading"]'));
            const neutral = headings.find(h => {{
                const t = (h.innerText || '').trim().toLowerCase();
                return h.offsetParent !== null && (t === 'reel details' || t.startsWith('รายละเอียด') || t === 'description' || t === 'post details');
            }});
            if (neutral) {{
                neutral.dispatchEvent(new MouseEvent('mousedown', {{ bubbles: true }}));
                neutral.dispatchEvent(new MouseEvent('mouseup', {{ bubbles: true }}));
                neutral.click();
            }}
        """)
    except Exception:
        pass


def step_3_insert_caption(driver, caption: str, allow_empty: bool = False) -> bool:
    """Step 3: Scroll Description box into center, insert real Caption safely, commit Lexical state, and verify exact match."""
    if not caption or not str(caption).strip():
        if allow_empty:
            log("[Meta Step 3] ไม่มีข้อความ Caption (allow_empty=True) ข้ามขั้นตอนนี้")
            return True
        raise ValueError("ไม่มีข้อความ Caption — ยกเลิกการโพสต์เพื่อป้องกันคลิปไม่มีแคปชั่น")

    caption_clean = str(caption).strip()
    log(f"[Meta Step 3] กำลังรอช่องข้อความ Description เพื่อวาง Caption ({len(caption_clean)} ตัวอักษร)...")

    # Strict guard: ensure Customise switch is NEVER turned on
    _ensure_customise_switch_off(driver)

    # Loop check: locate visible textbox
    tb_ready = fast_poll(driver, f"""
        {_FIND_CAPTION_TEXTBOX_JS}
        return tb;
    """, timeout=15.0, poll_interval=0.2)

    if not tb_ready:
        raise RuntimeError("ไม่พบกล่องข้อความ Description บนหน้าจอ")

    tb = _scroll_and_find_textbox(driver)
    if not tb:
        raise RuntimeError("ไม่พบกล่องข้อความ Description ที่มองเห็นได้บนหน้าจอ")

    # Check if exact expected caption is already present
    pre_ver = _verify_caption_in_dom(driver, caption_clean)
    if pre_ver.get("ok"):
        _dismiss_autocomplete_and_commit_caption(driver)
        time.sleep(0.5)
        post_ver = _verify_caption_in_dom(driver, caption_clean)
        if post_ver.get("ok"):
            log(f"[Meta Step 3] ✅ ตรวจสอบพบข้อความ Caption ตรงกันเรียบร้อย ({post_ver.get('len')} ตัวอักษร)")
            return True

    max_paste_attempts = 3
    last_reason = ""

    for attempt in range(1, max_paste_attempts + 1):
        _ensure_customise_switch_off(driver)
        tb = _scroll_and_find_textbox(driver)
        if not tb:
            raise RuntimeError("กล่องข้อความ Description หายไปจากหน้าจอระหว่างวาง Caption")

        log(f"[Meta Step 3] 📝 กำลังวางข้อความ Description (ครั้งที่ {attempt}/{max_paste_attempts})...")

        # Put caption on macOS clipboard with UTF-8 locale
        if sys.platform == "darwin":
            try:
                env = dict(os.environ)
                env["LANG"] = "en_US.UTF-8"
                env["LC_ALL"] = "en_US.UTF-8"
                env["LC_CTYPE"] = "UTF-8"
                p = subprocess.Popen(["pbcopy"], stdin=subprocess.PIPE, env=env)
                p.communicate(input=caption_clean.encode("utf-8"))
            except Exception as pb_err:
                log(f"[Meta Step 3] pbcopy warning: {pb_err}")

        current_txt = _focus_and_click_textbox_via_cdp(driver, tb)
        if current_txt.strip():
            _clear_textbox_via_cdp(driver, tb)

        # Method A (Primary — Native CDP Paste on macOS)
        if sys.platform == "darwin":
            try:
                _send_cdp_key(driver, "v", "KeyV", 86, modifiers=4, commands=["paste"])
                time.sleep(0.8)
            except Exception as cdp_paste_err:
                log(f"[Meta Step 3] ⚠️ Method A (Native CDP paste) error: {cdp_paste_err}")

        ver_a = _verify_caption_in_dom(driver, caption_clean)

        # Method B (Fallback 1 — Synthetic ClipboardEvent paste)
        if not ver_a.get("ok"):
            log(f"[Meta Step 3] ⚙️ Method A ยังไม่ผ่าน ({ver_a.get('reason')}) -> ลอง Method B (ClipboardEvent)...")
            cur_b = _focus_and_click_textbox_via_cdp(driver, tb)
            if cur_b.strip():
                _clear_textbox_via_cdp(driver, tb)
            try:
                driver.execute_script(f"""
                    {_FIND_CAPTION_TEXTBOX_JS}
                    const target = arguments[1] || tb;
                    if (!target) return false;
                    target.focus();
                    const dt = new DataTransfer();
                    dt.setData('text/plain', arguments[0]);
                    const evt = new ClipboardEvent('paste', {{
                        clipboardData: dt,
                        bubbles: true,
                        cancelable: true,
                    }});
                    return target.dispatchEvent(evt);
                """, caption_clean, tb)
                time.sleep(0.8)
            except Exception as clip_err:
                log(f"[Meta Step 3] Method B error: {clip_err}")

            ver_b = _verify_caption_in_dom(driver, caption_clean)
        else:
            ver_b = ver_a

        # Method C (Fallback 2 — CDP Input.insertText)
        if not ver_b.get("ok"):
            log(f"[Meta Step 3] ⚙️ Method B ยังไม่ผ่าน ({ver_b.get('reason')}) -> ลอง Method C (CDP Input.insertText)...")
            cur_c = _focus_and_click_textbox_via_cdp(driver, tb)
            if cur_c.strip():
                _clear_textbox_via_cdp(driver, tb)
            try:
                driver.execute_cdp_cmd("Input.insertText", {"text": caption_clean})
                time.sleep(0.5)
            except Exception as cdp_err:
                log(f"[Meta Step 3] Method C (CDP Input.insertText) error: {cdp_err}")

        # Dismiss hashtag autocomplete & blur onto neutral heading so Lexical commits
        _dismiss_autocomplete_and_commit_caption(driver)

        # Wait 1.0s settle delay and verify caption strictly matches expected_caption
        time.sleep(1.0)
        ver = _verify_caption_in_dom(driver, caption_clean)
        last_reason = ver.get("reason", "unknown")
        if ver.get("ok"):
            log(f"[Meta Step 3] ✅ ยืนยัน Caption จริงใน Lexical/DOM สำเร็จหลัง Blur ({ver.get('len')}/{ver.get('expected_len')} ตัวอักษร)")
            return True

        log(f"[Meta Step 3] ⚠️ Recheck หลัง Blur ครั้งที่ {attempt} ยังไม่ผ่าน ({last_reason})")

    raise RuntimeError(f"ไม่สามารถยืนยันข้อความ Caption จริงในกล่อง Description ได้หลังพยายาม {max_paste_attempts} ครั้ง ({last_reason})")


_IS_ON_SHARE_SCREEN_JS = """
const dateInp = document.querySelector('input[placeholder="dd/mm/yyyy"]');
if (dateInp && dateInp.offsetParent !== null) return true;
return !!Array.from(document.querySelectorAll('div, span, label, [role="radio"], h1, h2, h3, [role="heading"]')).find(el => {
    if (el.offsetParent === null) return false;
    if (el.closest('nav, [role="tablist"], [role="listitem"]')) return false;
    const txt = (el.innerText || '').trim().toLowerCase();
    if (!txt || txt.length > 60) return false;
    return (
        txt === 'scheduling options' ||
        txt === 'ตัวเลือกการกำหนดเวลา' ||
        txt === 'share now' ||
        txt === 'แชร์เลย' ||
        txt === 'schedule for later' ||
        txt === 'กำหนดเวลาในภายหลัง'
    );
});
"""


def step_4_click_share_tab(
    driver,
    timeout: float = 90.0,
    expected_caption: str = "",
    stall_timeout: float = 45.0,
) -> bool:
    """Step 4: Poll until 'Share' tab is enabled, recheck caption BEFORE leaving Create, click, and poll verify Step 3 screen."""
    log(f"[Meta Step 4] กำลังตรวจสอบสถานะความพร้อมของแท็บ 'Share' (Timeout {timeout:.0f}s, Stall {stall_timeout:.0f}s)...")
    start_time = time.time()
    last_log_time = 0.0
    last_upload_text: Optional[str] = None
    last_change_time = start_time
    share_clicked = False
    caption_rechecked = False

    def _recheck_caption_before_share():
        nonlocal caption_rechecked
        if caption_rechecked:
            return
        _ensure_customise_switch_off(driver)
        if not expected_caption or not str(expected_caption).strip():
            caption_rechecked = True
            return
        # Check only if Description textbox is visible on current Create screen
        ver = _verify_caption_in_dom(driver, expected_caption)
        if ver.get("reason") == "textbox_not_found":
            caption_rechecked = True
            return
        if not ver.get("ok"):
            log(f"[Meta Step 4] ⚠️ Pre-Share Recheck พบว่า Caption หายหรือไม่ตรง ({ver.get('reason')}) -> กำลังวาง Caption ใหม่อัตโนมัติ...")
            step_3_insert_caption(driver, expected_caption)
            ver2 = _verify_caption_in_dom(driver, expected_caption)
            if not ver2.get("ok"):
                raise RuntimeError(f"Caption Verification Failed ก่อนเข้าหน้า Share: {ver2.get('reason')}")
            log(f"[Meta Step 4] ✅ กู้คืนและยืนยัน Caption ก่อนกด Share สำเร็จ ({ver2.get('len')} ตัวอักษร)")
        else:
            log(f"[Meta Step 4] ✅ Pre-Share Recheck ยืนยัน Caption ยังอยู่ครบถ้วน ({ver.get('len')} ตัวอักษร)")
        caption_rechecked = True

    while time.time() - start_time < timeout:
        if is_meta_stopped():
            raise RuntimeError("🛑 Force Stop: ผู้ใช้สั่งหยุดการทำงาน")

        # 1. Check if already on Step 3 (Share screen)
        already_on_step3 = driver.execute_script(_IS_ON_SHARE_SCREEN_JS)
        if already_on_step3:
            log("[Meta Step 4] ✅ ตรวจพบหน้า Step 3 (Share Screen) พร้อมใช้งานแล้ว")
            share_clicked = True
            break

        # 2. Check if top Share tab button is enabled
        res = driver.execute_script('''
            const allBtns = Array.from(document.querySelectorAll('div[role="button"], button'));
            const shareBtn = allBtns.find(b => {
                const txt = (b.innerText || '').trim().toLowerCase();
                const isShare = txt.startsWith('share') || txt.startsWith('แชร์');
                return isShare && b.getBoundingClientRect().y < 120;
            });
            const isEnabled = shareBtn && shareBtn.getAttribute('aria-disabled') !== 'true';

            // Detect upload progress percentage if available
            let uploadText = '';
            const progressEl = document.querySelector('[role="progressbar"], div[class*="progress" i]');
            if (progressEl) {
                const val = progressEl.getAttribute('aria-valuenow') || progressEl.getAttribute('aria-valuetext');
                if (val) uploadText = `${val}%`;
            }
            if (!uploadText) {
                const allTextEls = Array.from(document.querySelectorAll('div, span, p'));
                const uEl = allTextEls.find(e => {
                    if (e.children.length > 2) return false;
                    const t = (e.innerText || '').toLowerCase();
                    return (t.includes('upload') || t.includes('อัปโหลด') || t.includes('%')) && t.length < 50;
                });
                if (uEl) uploadText = (uEl.innerText || '').trim();
            }

            return {
                found: !!shareBtn,
                enabled: isEnabled,
                uploadText: uploadText
            };
        ''')

        if res and res.get("enabled"):
            _recheck_caption_before_share()
            log("[Meta Step 4] แท็บ Share เปิดใช้งานแล้ว! กำลังคลิกเข้าสู่หน้า Share...")
            try:
                driver.execute_script('''
                    const allBtns = Array.from(document.querySelectorAll('div[role="button"], button'));
                    const shareBtn = allBtns.find(b => {
                        const txt = (b.innerText || '').trim().toLowerCase();
                        const isShare = txt.startsWith('share') || txt.startsWith('แชร์');
                        return isShare && b.getBoundingClientRect().y < 120 && b.getAttribute('aria-disabled') !== 'true';
                    });
                    if (shareBtn) shareBtn.click();
                ''')
            except Exception as e:
                log(f"[Meta Step 4] คลิกแท็บ Share ผ่าน JS ไม่สำเร็จ: {e}")
            share_clicked = True
            break

        now = time.time()
        cur_text = (res.get("uploadText") or "").strip() if isinstance(res, dict) else ""
        if cur_text != last_upload_text:
            last_upload_text = cur_text
            last_change_time = now
        if (now - last_change_time) >= stall_timeout:
            raise RuntimeError(f"แท็บ Share ค้างไม่พร้อมใช้งานเกิน {stall_timeout:.0f} วินาที ({cur_text or 'disabled'}) — สั่งรีเฟรชเริ่มใหม่")

        if now - last_log_time >= 5.0:
            last_log_time = now
            elapsed = now - start_time
            info = f" ({cur_text})" if cur_text else ""
            log(f"[Meta Step 4] ⏳ กำลังรอวิดีโออัปโหลดและแท็บ 'Share' เปิดใช้งาน{info} ({elapsed:.1f}s / {timeout:.0f}s)...")

        time.sleep(0.5)

    if share_clicked:
        on_step3_quick = fast_poll(driver, _IS_ON_SHARE_SCREEN_JS, timeout=5.0, poll_interval=0.2)
        if not on_step3_quick:
            log("[Meta Step 4] ⚠️ คลิก Share แล้วหน้า Step 3 ยังไม่แสดง -> ลองคลิก Share ด้วย ActionChains...")
            share_el = driver.execute_script('''
                const allBtns = Array.from(document.querySelectorAll('div[role="button"], button'));
                return allBtns.find(b => {
                    const txt = (b.innerText || '').trim().toLowerCase();
                    const isShare = txt.startsWith('share') || txt.startsWith('แชร์');
                    return isShare && b.getBoundingClientRect().y < 120 && b.getAttribute('aria-disabled') !== 'true';
                }) || null;
            ''')
            if share_el:
                try:
                    ActionChains(driver).move_to_element(share_el).pause(0.1).click().perform()
                except Exception:
                    try:
                        driver.execute_script("arguments[0].click();", share_el)
                    except Exception:
                        pass
                on_step3_quick = fast_poll(driver, _IS_ON_SHARE_SCREEN_JS, timeout=3.0, poll_interval=0.2)

            if not on_step3_quick:
                for next_idx in range(2):
                    next_btn = driver.execute_script('''
                        const allBtns = Array.from(document.querySelectorAll('div[role="button"], button'));
                        return allBtns.find(b => {
                            const txt = (b.innerText || '').trim().toLowerCase();
                            const isNext = txt === 'next' || txt.startsWith('next') || txt === 'ถัดไป' || txt.startsWith('ถัดไป');
                            return isNext && b.getAttribute('aria-disabled') !== 'true' && b.offsetParent !== null;
                        }) || null;
                    ''')
                    if not next_btn:
                        break
                    log(f"[Meta Step 4] ⚙️ ลองกดปุ่ม Next เข้าสู่หน้า Share (ครั้งที่ {next_idx + 1}/2)...")
                    try:
                        ActionChains(driver).move_to_element(next_btn).pause(0.1).click().perform()
                    except Exception:
                        try:
                            driver.execute_script("arguments[0].click();", next_btn)
                        except Exception:
                            pass
                    if fast_poll(driver, _IS_ON_SHARE_SCREEN_JS, timeout=3.0, poll_interval=0.2):
                        break

    if not share_clicked:
        _recheck_caption_before_share()
        log("[Meta Step 4] แท็บ Share ด้านบนยังไม่พร้อม ลองกดปุ่ม Next...")
        step1_next = fast_poll(driver, '''
            const allBtns = Array.from(document.querySelectorAll('div[role="button"], button'));
            return allBtns.find(b => {
                const txt = (b.innerText || '').trim().toLowerCase();
                const isNext = txt === 'next' || txt.startsWith('next') || txt === 'ถัดไป' || txt.startsWith('ถัดไป');
                return isNext && b.getAttribute('aria-disabled') !== 'true' && b.offsetParent !== null;
            });
        ''', timeout=10.0, poll_interval=0.3)
        if step1_next:
            try:
                ActionChains(driver).move_to_element(step1_next).pause(0.1).click().perform()
            except Exception:
                driver.execute_script("arguments[0].click();", step1_next)

    # Loop check: verify Step 3 screen is active
    on_step3 = fast_poll(driver, _IS_ON_SHARE_SCREEN_JS, timeout=8.0, poll_interval=0.2)

    if not on_step3:
        raise RuntimeError("ไม่สามารถเข้าสู่หน้า Step 3 (Share Screen) ได้")

    # Reset scroll to top so Scheduling options is in view
    try:
        driver.execute_script('''
            window.scrollTo(0, 0);
            document.querySelectorAll('div').forEach(d => {
                if (d.scrollHeight > d.clientHeight && d.clientHeight > 200) {
                    d.scrollTop = 0;
                }
            });
        ''')
    except Exception:
        pass

    log("[Meta Step 4] ✅ เข้าสู่หน้า Step 3 (Share Screen) เรียบร้อยแล้ว")
    return True

def detect_schedule_platforms(driver) -> dict[str, Any]:
    """Inspects the Schedule section to detect date/time inputs for Facebook and Instagram.
    Returns details on whether an Instagram scheduling box is present or absent, allowing the system
    to skip Instagram cleanly if missing and proceed directly to Schedule button.
    """
    try:
        res = driver.execute_script('''
            const dateInputs = Array.from(document.querySelectorAll('input[placeholder="dd/mm/yyyy"]'));
            const hoursInputs = Array.from(document.querySelectorAll('input[aria-label="hours"]'));
            const minsInputs = Array.from(document.querySelectorAll('input[aria-label="minutes"]'));

            const items = dateInputs.map((inp, idx) => {
                let cur = inp;
                let detectedPlatform = null;
                for (let i = 0; i < 8 && cur && cur !== document.body; i++) {
                    const text = (cur.innerText || '').toLowerCase();
                    const aria = (cur.getAttribute('aria-label') || '').toLowerCase();
                    const hasIg = text.includes('instagram') || aria.includes('instagram') || !!cur.querySelector('[aria-label*="Instagram" i], svg[aria-label*="Instagram" i]');
                    const hasFb = text.includes('facebook') || aria.includes('facebook') || !!cur.querySelector('[aria-label*="Facebook" i], svg[aria-label*="Facebook" i]');
                    if (hasIg && !hasFb) {
                        detectedPlatform = 'instagram';
                        break;
                    }
                    if (hasFb && !hasIg) {
                        detectedPlatform = 'facebook';
                        break;
                    }
                    cur = cur.parentElement;
                }
                if (!detectedPlatform) {
                    detectedPlatform = idx === 0 ? 'facebook' : (idx === 1 ? 'instagram' : `platform_${idx}`);
                }
                return {
                    idx: idx,
                    platform: detectedPlatform,
                    hasHours: idx < hoursInputs.length,
                    hasMins: idx < minsInputs.length
                };
            });

            // True check: Instagram box exists if any item is 'instagram' OR if there are >= 2 date inputs
            const hasFb = dateInputs.length > 0;
            const hasIg = dateInputs.length >= 2 || items.some(it => it.platform === 'instagram');

            return {
                totalDateInputs: dateInputs.length,
                totalHoursInputs: hoursInputs.length,
                totalMinsInputs: minsInputs.length,
                hasFb: hasFb,
                hasIg: hasIg,
                platforms: items
            };
        ''')
        return res or {"totalDateInputs": 0, "hasFb": False, "hasIg": False, "platforms": []}
    except Exception as e:
        log(f"[Meta Step 5] ⚠️ ไม่สามารถตรวจจับแพลตฟอร์มผ่านสคริปต์ได้ ({e}) -> ใช้ fallback ตรวจตามจำนวนช่อง")
        d_len = len(driver.find_elements(By.CSS_SELECTOR, 'input[placeholder="dd/mm/yyyy"]'))
        return {
            "totalDateInputs": d_len,
            "hasFb": d_len > 0,
            "hasIg": d_len >= 2,
            "platforms": [{"idx": i, "platform": "facebook" if i == 0 else "instagram"} for i in range(d_len)]
        }

def wait_for_schedule_option_ready(
    driver,
    timeout: float = 120.0,
    not_found_timeout: float = 35.0,
) -> bool:
    """Checks whether 'Schedule for later' (or 'Schedule') option is ready and clickable.
    If the video is still uploading or processing, Facebook keeps this option disabled.
    Polls continuously until the option becomes enabled, clicks it, and confirms the date input appears.
    Fails fast after `not_found_timeout` if the Schedule option never renders on screen.
    """
    log(f"[Meta Step 5] ⏳ กำลังตรวจสอบความพร้อมของตัวเลือก 'Schedule for later' (Timeout {timeout:.0f}s, Not-found {not_found_timeout:.0f}s)...")
    start_time = time.time()
    last_log_time = 0.0
    not_found_since: Optional[float] = None
    reclick_tried: bool = False

    while time.time() - start_time < timeout:
        if is_meta_stopped():
            raise RuntimeError("🛑 Force Stop: ผู้ใช้สั่งหยุดการทำงาน")

        res = driver.execute_script('''
            return (() => {
                // 1. Check if date input is ALREADY visible and interactable
                const existingDateInput = document.querySelector('input[placeholder="dd/mm/yyyy"]');
                if (existingDateInput && existingDateInput.offsetParent !== null && !existingDateInput.disabled && existingDateInput.getAttribute('aria-disabled') !== 'true') {
                    return {
                        status: 'date_input_ready',
                        message: 'ช่องใส่วันที่และเวลาพร้อมใช้งานแล้ว'
                    };
                }

                // 2. Detect upload progress from progressbars or status text
                let uploadText = '';
                const progressEl = document.querySelector('[role="progressbar"], div[class*="progress" i]');
                if (progressEl) {
                    const val = progressEl.getAttribute('aria-valuenow') || progressEl.getAttribute('aria-valuetext');
                    if (val) uploadText = `ความคืบหน้า ${val}%`;
                }
                if (!uploadText) {
                    const allTextEls = Array.from(document.querySelectorAll('div, span, p'));
                    const uEl = allTextEls.find(e => {
                        if (e.children.length > 2) return false;
                        const t = (e.innerText || '').toLowerCase();
                        return (t.includes('uploading') || t.includes('กำลังอัปโหลด') || t.includes('processing') || t.includes('กำลังประมวลผล')) && t.length < 80;
                    });
                    if (uEl) {
                        uploadText = (uEl.innerText || '').trim();
                    }
                }

                // 3. Find Schedule for later / Schedule radio element
                // Keywords: 'schedule for later', 'schedule', 'กำหนดเวลาในภายหลัง', 'กำหนดเวลา'
                const targetKeywords = ['schedule for later', 'schedule', 'กำหนดเวลาในภายหลัง', 'กำหนดเวลา'];
                const allCandidates = Array.from(document.querySelectorAll('[role="radio"], [role="button"], input[type="radio"], div, span, label'));

                let foundOption = null;
                for (const el of allCandidates) {
                    if (el.closest('nav, [role="tablist"], [role="listitem"]')) continue;

                    const rawText = (el.innerText || el.textContent || '').trim().toLowerCase();
                    const ariaLabel = (el.getAttribute('aria-label') || '').trim().toLowerCase();

                    const matched = targetKeywords.some(kw => rawText === kw || rawText.startsWith(kw) || ariaLabel === kw || ariaLabel.startsWith(kw));
                    if (!matched) continue;

                    const clickable = el.closest('[role="radio"], [role="button"], label, div[tabindex]') || el;

                    // Ensure element belongs to the Scheduling options section (not bottom action bar or modal footer)
                    let isUnderSchedulingOptions = false;
                    let container = clickable.parentElement;
                    for (let depth = 0; depth < 8 && container && container !== document.body; depth++) {
                        const cText = (container.innerText || '').toLowerCase();
                        if (cText.includes('share now') || cText.includes('scheduling options') || cText.includes('ตัวเลือกการกำหนดเวลา') || cText.includes('แชร์เลย')) {
                            isUnderSchedulingOptions = true;
                            break;
                        }
                        container = container.parentElement;
                    }
                    if (!isUnderSchedulingOptions) continue;

                    // Scroll element into view so it is never skipped due to container scrolling
                    try { clickable.scrollIntoView({block: 'center', inline: 'nearest'}); } catch (e) {}

                    // Check disabled state on element or ancestors
                    let isDisabled = false;
                    let curr = clickable;
                    for (let depth = 0; depth < 5 && curr && curr !== document.body; depth++) {
                        if (curr.getAttribute('aria-disabled') === 'true' || curr.disabled === true || curr.classList.contains('disabled')) {
                            isDisabled = true;
                            break;
                        }
                        curr = curr.parentElement;
                    }

                    // Check if radio input inside is disabled
                    const innerInput = clickable.querySelector('input[type="radio"]');
                    if (innerInput && (innerInput.disabled || innerInput.getAttribute('aria-disabled') === 'true')) {
                        isDisabled = true;
                    }

                    const isChecked = clickable.getAttribute('aria-checked') === 'true' || (innerInput && innerInput.checked);

                    foundOption = {
                        isDisabled: isDisabled,
                        isChecked: isChecked,
                        text: (clickable.innerText || rawText).split('\\n')[0].trim()
                    };
                    break;
                }

                if (!foundOption) {
                    return {
                        status: 'not_found',
                        uploadText: uploadText,
                        message: 'ยังไม่พบตัวเลือก Schedule for later บนหน้าจอ'
                    };
                }

                if (foundOption.isDisabled) {
                    return {
                        status: 'disabled',
                        uploadText: uploadText || 'วิดีโอยังอัปโหลดไม่เสร็จ',
                        text: foundOption.text,
                        message: `ตัวเลือก '${foundOption.text}' ยังไม่พร้อมใช้งาน (Disabled)`
                    };
                }

                return {
                    status: 'ready',
                    uploadText: uploadText,
                    isChecked: foundOption.isChecked,
                    text: foundOption.text,
                    message: `ตัวเลือก '${foundOption.text}' พร้อมใช้งานแล้ว`
                };
            })();
        ''')

        status = res.get("status") if isinstance(res, dict) else "unknown"
        upload_info = res.get("uploadText", "") if isinstance(res, dict) else ""
        opt_text = res.get("text", "Schedule for later") if isinstance(res, dict) else "Schedule for later"

        now = time.time()
        if status == "not_found":
            if not_found_since is None:
                not_found_since = now
            not_found_elapsed = now - not_found_since
            if not reclick_tried and not_found_elapsed >= 12.0:
                reclick_tried = True
                log("[Meta Step 5] ⚠️ ยังไม่พบ 'Schedule for later' หลัง 12s -> ลองคลิกแท็บ 'Share' ด้านบนซ้ำ...")
                try:
                    driver.execute_script('''
                        const allBtns = Array.from(document.querySelectorAll('div[role="button"], button'));
                        const shareBtn = allBtns.find(b => {
                            const txt = (b.innerText || '').trim().toLowerCase();
                            const isShare = txt.startsWith('share') || txt.startsWith('แชร์');
                            return isShare && b.getBoundingClientRect().y < 120 && b.getAttribute('aria-disabled') !== 'true';
                        });
                        if (shareBtn) shareBtn.click();
                    ''')
                except Exception:
                    pass
            if not_found_elapsed >= not_found_timeout:
                raise RuntimeError(f"ไม่พบตัวเลือก 'Schedule for later' บนหน้าจอเกิน {not_found_timeout:.0f} วินาที (อาจยังไม่ได้อยู่หน้า Share) — สั่งรีเฟรชเริ่มใหม่")
        else:
            not_found_since = None

        # Case 1: Date input already ready!
        if status == "date_input_ready":
            log("[Meta Step 5] ✅ ช่องตั้งเวลา (Date & Time) พร้อมใช้งานแล้ว")
            return True

        # Case 2: Schedule option is enabled / ready to click
        if status == "ready":
            elapsed = time.time() - start_time
            log(f"[Meta Step 5] ✅ ตัวเลือก '{opt_text}' พร้อมใช้งานแล้ว (รอไป {elapsed:.1f}s) -> กำลังคลิกเลือก...")
            
            # Click the radio element
            driver.execute_script('''
                const targetKeywords = ['schedule for later', 'schedule', 'กำหนดเวลาในภายหลัง', 'กำหนดเวลา'];
                const allCandidates = Array.from(document.querySelectorAll('[role="radio"], [role="button"], input[type="radio"], div, span, label'));
                for (const el of allCandidates) {
                    if (el.closest('nav, [role="tablist"], [role="listitem"]')) continue;
                    const rawText = (el.innerText || el.textContent || '').trim().toLowerCase();
                    const ariaLabel = (el.getAttribute('aria-label') || '').trim().toLowerCase();
                    if (!targetKeywords.some(kw => rawText === kw || rawText.startsWith(kw) || ariaLabel === kw || ariaLabel.startsWith(kw))) continue;

                    const clickable = el.closest('[role="radio"], [role="button"], label, div[tabindex]') || el;

                    let isUnderSchedulingOptions = false;
                    let container = clickable.parentElement;
                    for (let depth = 0; depth < 8 && container && container !== document.body; depth++) {
                        const cText = (container.innerText || '').toLowerCase();
                        if (cText.includes('share now') || cText.includes('scheduling options') || cText.includes('ตัวเลือกการกำหนดเวลา') || cText.includes('แชร์เลย')) {
                            isUnderSchedulingOptions = true;
                            break;
                        }
                        container = container.parentElement;
                    }
                    if (!isUnderSchedulingOptions) continue;

                    try { clickable.scrollIntoView({block: 'center', inline: 'nearest'}); } catch (e) {}
                    clickable.click();
                    const radio = clickable.querySelector('input[type="radio"]');
                    if (radio && !radio.checked) radio.click();
                    return true;
                }
                return false;
            ''')

            # Wait briefly to see if date input appears
            date_ready = fast_poll(driver, '''
                const d = document.querySelector('input[placeholder="dd/mm/yyyy"]');
                return d && d.offsetParent !== null;
            ''', timeout=3.0, poll_interval=0.2)

            if date_ready:
                log(f"[Meta Step 5] ✅ เปิดกล่องใส่วันที่และเวลาของ '{opt_text}' สำเร็จ")
                return True
            else:
                log(f"[Meta Step 5] ⏳ คลิก '{opt_text}' แล้ว แต่ช่องใส่วันที่ยังไม่ปรากฏ กำลังตรวจสอบซ้ำ...")

        # Case 3: Option exists but disabled (waiting for upload to complete)
        elapsed = now - start_time
        if now - last_log_time >= 4.0:
            last_log_time = now
            if status == "disabled":
                info_str = f" ({upload_info})" if upload_info else " (วิดีโอยังอัปโหลดไม่เสร็จ)"
                log(f"[Meta Step 5] ⏳ ปุ่ม '{opt_text}' ยังไม่พร้อมใช้งาน{info_str} -> กำลังรอความพร้อม ({elapsed:.1f}s / {timeout:.0f}s)...")
            else:
                log(f"[Meta Step 5] ⏳ กำลังรอตัวเลือก 'Schedule for later' ปรากฏบนหน้าจอ ({elapsed:.1f}s / {timeout:.0f}s)...")

        time.sleep(0.5)

    # If timeout exceeded
    raise RuntimeError(
        f"ปุ่ม 'Schedule for later' บน Facebook ยังไม่พร้อมใช้งานภายใน {timeout:.0f} วินาที "
        f"(วิดีโออาจยังอัปโหลดไม่เสร็จ หรือระบบ Facebook กำลังประมวลผล กรุณาลองใหม่อีกครั้ง)"
    )

def step_5_set_schedule(driver, scheduled_dt_str: str) -> bool:
    """Step 5: Poll for Schedule option (waiting for video upload if needed), select it, input Date via Calendar & Time via spinbutton, loop verify values.
    Specifically checks if an Instagram schedule box exists; if not, skips Instagram and proceeds to Schedule submit."""
    log("[Meta Step 5] กำลังรอตัวเลือก 'Schedule for later' พร้อมใช้งาน...")
    
    # 1. Wait for "Schedule for later" / "Schedule" to be enabled and click it (Timeout 120s, Not-found 35s)
    wait_for_schedule_option_ready(driver, timeout=120.0, not_found_timeout=35.0)

    if scheduled_dt_str:
        try:
            dt = datetime.fromisoformat(scheduled_dt_str)
            target_day = dt.day
            target_month = dt.month
            target_month_name = dt.strftime('%B')
            target_year = dt.year
            # Format according to d/m/yyyy as supported by Meta input (e.g. 1/10/2026)
            date_str = f"{target_day}/{target_month}/{target_year}"
            target_date_label = f"{target_day} {target_month_name} {target_year}"
            hour_str = f"{dt.hour:02d}"
            min_str = f"{dt.minute:02d}"

            log(f"[Meta Step 5] กำหนดวันโพสต์: {target_date_label} ({date_str}), เวลา: {hour_str}:{min_str}")

            # 1. Detect platforms (Check if Instagram date/time box exists)
            platform_info = detect_schedule_platforms(driver)
            has_ig = platform_info.get("hasIg", False)
            date_inputs = driver.find_elements(By.CSS_SELECTOR, 'input[placeholder="dd/mm/yyyy"]')
            platform_count = len(date_inputs)

            if not has_ig:
                log(f"[Meta Step 5] 🔍 ตรวจสอบแพลตฟอร์ม: ตรวจพบช่องตั้งเวลาเฉพาะ Facebook ({platform_count} ช่อง) | ไม่พบช่อง Instagram")
                log(f"[Meta Step 5] ⏩ ระบบจะตั้งเวลาเฉพาะ Facebook และข้าม Instagram เพื่อไปกดยืนยัน Schedule ทันที")
            else:
                log(f"[Meta Step 5] 🔍 ตรวจสอบแพลตฟอร์ม: ตรวจพบช่องตั้งเวลาครบทั้ง Facebook และ Instagram ({platform_count} ช่อง)")

            now = datetime.now()
            months_ahead = (target_year - now.year) * 12 + (target_month - now.month)
            log(f"[Meta Step 5] เป้าหมาย: วันที่ {target_day} เดือน {target_month_name} {target_year} (ต้องเลื่อนเดือนไปข้างหน้า {months_ahead} ครั้ง)")

            # Set Date for available platforms dynamically via Calendar Navigation
            for d_idx, date_input in enumerate(date_inputs):
                plat_label = "Facebook" if d_idx == 0 else ("Instagram" if d_idx == 1 else f"Platform #{d_idx}")
                log(f"[Meta Step 5] แพลตฟอร์ม {plat_label} (#{d_idx}): กำลังเปิดปฏิทินเพื่อเลือกวัน...")
                try:
                    driver.execute_script("arguments[0].scrollIntoView({block: 'center'}); arguments[0].click();", date_input)
                except Exception:
                    date_input.click()
                time.sleep(0.4)

                # If target month is ahead, click Next Month
                if months_ahead > 0:
                    for m_step in range(months_ahead):
                        log(f"[Meta Step 5] แพลตฟอร์ม {plat_label} (#{d_idx}): คลิกปุ่มเดือนถัดไป (ครั้งที่ {m_step + 1}/{months_ahead})...")
                        debug_date_click_next_month(driver)
                        time.sleep(0.25)

                # Pick target day
                log(f"[Meta Step 5] แพลตฟอร์ม {plat_label} (#{d_idx}): คลิกเลือกวันที่ {target_day} ในปฏิทิน...")
                debug_date_pick_day(driver, day_str=str(target_day), date_val=date_str)
                time.sleep(0.3)

            # If no IG was found, log that IG is skipped
            if not has_ig:
                log("[Meta Step 5] ℹ️ ไม่มีช่องวันที่/เวลาของ Instagram -> ข้ามขั้นตอนของ IG เรียบร้อย")

            # Loop check: verify all Date values updated to target day/month
            fast_poll(driver, '''
                const dates = Array.from(document.querySelectorAll('input[placeholder="dd/mm/yyyy"]'));
                const dayNum = String(arguments[0]);
                const monthName = String(arguments[1]);
                const yearNum = String(arguments[2]);
                return dates.length > 0 && dates.every(d => {
                    const v = d.value || '';
                    return (v.includes(dayNum) && v.includes(yearNum)) || v.includes(monthName);
                });
            ''', timeout=5.0, poll_interval=0.2, js_args=[target_day, target_month_name, target_year])

            # 2. Set Hours for ALL available platforms
            hours_inputs = driver.find_elements(By.CSS_SELECTOR, 'input[aria-label="hours"], input[aria-label*="hour" i], input[aria-label*="ชั่วโมง"]')
            mins_inputs = driver.find_elements(By.CSS_SELECTOR, 'input[aria-label="minutes"], input[aria-label*="minute" i], input[aria-label*="นาที"]')

            if not hours_inputs or not mins_inputs:
                spinbuttons = driver.find_elements(By.CSS_SELECTOR, 'input[role="spinbutton"], input[type="number"]')
                if len(spinbuttons) >= 2:
                    if not hours_inputs:
                        hours_inputs = [spinbuttons[0]]
                    if not mins_inputs:
                        mins_inputs = [spinbuttons[1]]

            for h_input in hours_inputs:
                try:
                    driver.execute_script("arguments[0].focus(); arguments[0].select();", h_input)
                except Exception:
                    pass
                try:
                    h_input.click()
                except Exception:
                    driver.execute_script("arguments[0].click();", h_input)
                time.sleep(0.05)
                h_input.send_keys(Keys.COMMAND, "a")
                h_input.send_keys(Keys.BACKSPACE, hour_str)
                driver.execute_script("""
                    arguments[0].value = arguments[1];
                    arguments[0].dispatchEvent(new Event('input', { bubbles: true }));
                    arguments[0].dispatchEvent(new Event('change', { bubbles: true }));
                    arguments[0].dispatchEvent(new Event('blur', { bubbles: true }));
                """, h_input, hour_str)

            # 3. Set Minutes for ALL available platforms
            for m_input in mins_inputs:
                try:
                    driver.execute_script("arguments[0].focus(); arguments[0].select();", m_input)
                except Exception:
                    pass
                try:
                    m_input.click()
                except Exception:
                    driver.execute_script("arguments[0].click();", m_input)
                time.sleep(0.05)
                m_input.send_keys(Keys.COMMAND, "a")
                m_input.send_keys(Keys.BACKSPACE, min_str)
                driver.execute_script("""
                    arguments[0].value = arguments[1];
                    arguments[0].dispatchEvent(new Event('input', { bubbles: true }));
                    arguments[0].dispatchEvent(new Event('change', { bubbles: true }));
                    arguments[0].dispatchEvent(new Event('blur', { bubbles: true }));
                """, m_input, min_str)

            # Loop check: verify all hours and minutes values
            try:
                fast_poll(driver, '''
                    const hList = Array.from(document.querySelectorAll('input[aria-label="hours"], input[role="spinbutton"]'));
                    const mList = Array.from(document.querySelectorAll('input[aria-label="minutes"], input[role="spinbutton"]'));
                    const hOk = hList.length > 0 && hList.some(h => (h.getAttribute('aria-valuenow') || h.value) === arguments[0]);
                    const mOk = mList.length > 0 && mList.some(m => (m.getAttribute('aria-valuenow') || m.value) === arguments[1]);
                    return hOk && mOk;
                ''', timeout=3.0, poll_interval=0.2, js_args=[hour_str, min_str])
            except Exception:
                pass

            # Commit input values, trigger React validation, and close lingering calendar overlays
            driver.execute_script('''
                const escEvt = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true });
                document.dispatchEvent(escEvt);
                const dialog = document.querySelector('[role="dialog"]') || document.body;
                const neutralHeader = dialog.querySelector('h1, h2, h3, [role="heading"]') || dialog;
                neutralHeader.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
            ''')
            time.sleep(0.3)

            if not has_ig:
                log(f"[Meta Step 5] ✅ กำหนดวัน-เวลา Facebook เรียบร้อยแล้ว (ไม่มีช่อง Instagram จึงข้าม) -> พร้อมกดปุ่ม Schedule ทันที")
            else:
                log(f"[Meta Step 5] ✅ กำหนดวัน-เวลา Facebook & Instagram ({platform_count} แพลตฟอร์ม) สำเร็จเรียบร้อยแล้ว -> พร้อมกดปุ่ม Schedule ทันที")
            return True

        except Exception as ex_dt:
            log(f"[Meta Step 5 Error] แปลงหรือใส่วัน-เวลา '{scheduled_dt_str}' ไม่ถูกต้อง: {ex_dt}")
            raise ex_dt
    return True

# --- Granular Date Debug Helpers for Step-by-Step UI Control ---
def debug_date_open_calendar(driver, platform_idx: str = "all") -> dict[str, Any]:
    """Calendar Step 1: Click date input to open the Calendar popup.
    Gracefully detects if Instagram is requested but not present."""
    date_inputs = driver.find_elements(By.CSS_SELECTOR, 'input[placeholder="dd/mm/yyyy"]')
    if not date_inputs:
        return {"success": False, "error": "ไม่พบช่อง input[placeholder='dd/mm/yyyy'] บนหน้าจอ"}
    
    # Check if Instagram is specifically selected but no IG box exists
    if platform_idx == "1" and len(date_inputs) < 2:
        return {
            "success": True,
            "skipped": True,
            "has_ig": False,
            "message": "ℹ️ ตรวจสอบแล้ว: ไม่พบช่องวันที่และเวลาของ Instagram บนหน้านี้ (มีเฉพาะ Facebook) -> ข้ามการตั้งค่า IG เรียบร้อย สามารถไปขั้นตอนกดปุ่ม Schedule ได้เลย"
        }

    targets = date_inputs if platform_idx == "all" else [date_inputs[int(platform_idx)]] if int(platform_idx) < len(date_inputs) else []
    if not targets:
        return {"success": False, "error": f"ไม่พบช่องตาม index {platform_idx}"}
    
    target = targets[0]
    try:
        ActionChains(driver).move_to_element(target).pause(0.1).click().perform()
    except Exception:
        driver.execute_script("arguments[0].click();", target)
    time.sleep(0.35)
    
    status = driver.execute_script('''
        const grid = document.querySelector('[role="grid"]');
        const dialog = document.querySelector('div[role="dialog"]');
        const cells = document.querySelectorAll('[role="gridcell"]');
        return {
            hasGrid: !!grid,
            hasDialog: !!dialog,
            cellsCount: cells.length
        };
    ''')
    return {"success": True, "data": status, "message": f"คลิกเปิดปฏิทินสำเร็จ (ตรวจพบ {status.get('cellsCount', 0)} วันในตาราง)"}

def debug_date_click_next_month(driver) -> dict[str, Any]:
    """Calendar Step 2: Click the 'Next Month' button in the open Calendar."""
    res = driver.execute_script('''
        const allEls = Array.from(document.querySelectorAll('div, span, button, a'));
        
        // 1. By innerText or aria-label containing "next month" / "เดือนถัดไป"
        let nextEl = allEls.find(el => {
            const t = (el.innerText || '').toLowerCase().trim();
            const aria = (el.getAttribute('aria-label') || '').toLowerCase();
            const isNext = t.includes('next month') || t.includes('เดือนถัดไป') || aria.includes('next month') || aria.includes('เดือนถัดไป');
            const isEnabled = el.getAttribute('aria-disabled') !== 'true';
            return isNext && isEnabled && el.offsetWidth > 15 && el.offsetWidth < 120 && el.offsetHeight > 15 && el.offsetHeight < 120;
        });

        // 2. By chevron-right SVG icon
        if (!nextEl) {
            nextEl = allEls.find(b => {
                const isEnabled = b.getAttribute('aria-disabled') !== 'true';
                if (!isEnabled || b.offsetWidth < 15 || b.offsetWidth > 120) return false;
                const html = b.innerHTML.toLowerCase();
                return (html.includes('chevron-right') || html.includes('arrow-right') || html.includes('chevron_right')) && b.querySelector('svg');
            });
        }

        // 3. Fallback: buttons positioned in calendar header above the true calendar grid
        if (!nextEl) {
            const calGrid = Array.from(document.querySelectorAll('[role="grid"]')).find(g => g.querySelectorAll('[role="gridcell"]').length >= 20);
            if (calGrid) {
                const popover = calGrid.closest('div[role="dialog"]') || calGrid.parentElement?.parentElement?.parentElement || document.body;
                const gRect = calGrid.getBoundingClientRect();
                const topBtns = Array.from(popover.querySelectorAll('button, div[role="button"], div[tabindex="0"]')).filter(b => {
                    const bRect = b.getBoundingClientRect();
                    return bRect.y < gRect.y && b.offsetWidth > 15 && b.offsetHeight > 15 && b.getAttribute('aria-disabled') !== 'true';
                });
                if (topBtns.length >= 2) {
                    topBtns.sort((a, b) => a.getBoundingClientRect().x - b.getBoundingClientRect().x);
                    nextEl = topBtns[topBtns.length - 1]; // Rightmost is Next Month
                } else if (topBtns.length === 1) {
                    nextEl = topBtns[0];
                }
            }
        }

        if (nextEl) {
            const clickBtn = nextEl.closest('[role="button"]') || nextEl.querySelector('[role="button"]') || nextEl;
            const info = {
                text: (clickBtn.innerText || '').trim(),
                ariaLabel: clickBtn.getAttribute('aria-label') || '',
                tag: clickBtn.tagName
            };
            clickBtn.click();
            return { success: true, info: info };
        }
        return { success: false, error: "ไม่พบปุ่มเดือนถัดไป (Next Month)" };
    ''')
    
    time.sleep(0.35)
    if res.get("success"):
        return {"success": True, "data": res.get("info"), "message": f"กดปุ่มเดือนถัดไปสำเร็จ: {res.get('info')}"}
    return {"success": False, "error": res.get("error", "ไม่พบปุ่มเดือนถัดไป")}

def debug_date_pick_day(driver, day_str: str = "1", date_val: str = "1/10/2026") -> dict[str, Any]:
    """Calendar Step 3: Click target day in the open Calendar grid."""
    day_num = "1"
    month_name = ""
    try:
        if "/" in date_val:
            parts = date_val.split("/")
            day_num = parts[0].strip()
            month_idx = int(parts[1].strip())
            from datetime import date
            month_name = date(2026, month_idx, 1).strftime('%B')
        elif "-" in date_val:
            dt = datetime.fromisoformat(date_val)
            day_num = str(dt.day)
            month_name = dt.strftime('%B')
        else:
            day_num = day_str.strip()
    except Exception:
        day_num = day_str.strip() or "1"
        
    res = driver.execute_script('''
        const targetDay = String(arguments[0]);
        const targetMonth = (arguments[1] || '').toLowerCase();
        
        // Find the actual calendar grid (must have >= 20 cells)
        const calGrid = Array.from(document.querySelectorAll('[role="grid"]')).find(g => g.querySelectorAll('[role="gridcell"]').length >= 20);
        const searchScope = calGrid || document;
        const allCandidates = Array.from(searchScope.querySelectorAll('[role="button"], div[role="gridcell"], button, div'));

        // Strategy 1: Match by exact text and small button dimensions (15px to 60px)
        let dayEl = allCandidates.find(b => {
            if ((b.innerText || '').trim() !== targetDay) return false;
            const isEnabled = b.getAttribute('aria-disabled') !== 'true';
            return isEnabled && b.offsetWidth > 15 && b.offsetWidth < 60 && b.offsetHeight > 15 && b.offsetHeight < 60;
        });

        // Strategy 2: Match by aria-label containing day number and month
        if (!dayEl) {
            dayEl = allCandidates.find(el => {
                const aria = (el.getAttribute('aria-label') || '').toLowerCase();
                if (!aria) return false;
                const hasDay = aria.includes(targetDay);
                const hasMonth = targetMonth ? (aria.includes(targetMonth) || (targetMonth === 'october' && aria.includes('ตุลาคม'))) : true;
                const isDisabled = el.getAttribute('aria-disabled') === 'true';
                return hasDay && hasMonth && !isDisabled;
            });
        }

        if (dayEl) {
            const clickTarget = dayEl.querySelector('[role="button"]') || dayEl;
            const info = {
                text: (clickTarget.innerText || '').trim(),
                ariaLabel: clickTarget.getAttribute('aria-label') || '',
                tag: clickTarget.tagName
            };
            clickTarget.click();
            return { success: true, info: info };
        }
        return { success: false, error: `ไม่พบวันที่ ${targetDay} ในปฏิทิน` };
    ''', day_num, month_name)

    time.sleep(0.4)
    date_inputs = driver.find_elements(By.CSS_SELECTOR, 'input[placeholder="dd/mm/yyyy"]')
    current_values = [d.get_attribute("value") for d in date_inputs]
    
    if res.get("success"):
        return {"success": True, "data": res.get("info"), "current_values": current_values, "message": f"เลือกวันที่ {day_num} ในปฏิทินสำเร็จ ค่าช่องวันที่ปัจจุบัน: {current_values}"}
    return {"success": False, "error": res.get("error", f"ไม่พบวันที่ {day_num}"), "current_values": current_values}

def debug_date_calendar_full_flow(driver, date_val: str = "1/10/2026", platform_idx: str = "all") -> dict[str, Any]:
    """Full Calendar Flow: Open Calendar -> Click Next Month if target is future month -> Pick Day.
    Specifically checks for Instagram: if no IG box exists, skips IG and reports ready for Schedule submit."""
    date_inputs = driver.find_elements(By.CSS_SELECTOR, 'input[placeholder="dd/mm/yyyy"]')
    if not date_inputs:
        return {"success": False, "error": "ไม่พบช่อง input[placeholder='dd/mm/yyyy']"}
        
    plat_info = detect_schedule_platforms(driver)
    has_ig = plat_info.get("hasIg", False)

    # If Instagram was selected specifically but no IG box exists
    if platform_idx == "1" and not has_ig:
        return {
            "success": True,
            "skipped": True,
            "has_ig": False,
            "message": "ℹ️ ตรวจสอบแล้ว: ไม่พบช่องวันที่และเวลาของ Instagram บนหน้านี้ (มีเฉพาะ Facebook) -> ข้ามการตั้งค่า IG เรียบร้อย สามารถไปขั้นตอนกดปุ่ม Schedule ได้เลย"
        }

    day_num = 1
    month_num = 10
    year_num = 2026
    try:
        if "/" in date_val:
            parts = date_val.split("/")
            day_num = int(parts[0].strip())
            month_num = int(parts[1].strip())
            year_num = int(parts[2].strip())
        elif "-" in date_val:
            dt = datetime.fromisoformat(date_val)
            day_num = dt.day
            month_num = dt.month
            year_num = dt.year
    except Exception:
        pass
        
    now = datetime.now()
    months_ahead = (year_num - now.year) * 12 + (month_num - now.month)
    
    targets = date_inputs if platform_idx == "all" else [date_inputs[int(platform_idx)]] if int(platform_idx) < len(date_inputs) else []

    results = []
    for idx, inp in enumerate(targets):
        plat_label = "Facebook" if idx == 0 else ("Instagram" if idx == 1 else f"Platform #{idx}")
        # 1. Open calendar
        try:
            driver.execute_script("arguments[0].scrollIntoView({block: 'center'}); arguments[0].click();", inp)
        except Exception:
            inp.click()
        time.sleep(0.4)
        
        # 2. Click next month if target is ahead
        if months_ahead > 0:
            for m in range(months_ahead):
                debug_date_click_next_month(driver)
                time.sleep(0.3)
                
        # 3. Pick day
        pick_res = debug_date_pick_day(driver, day_str=str(day_num), date_val=date_val)
        results.append({"platform_idx": idx, "platform_label": plat_label, "pick_result": pick_res})
        time.sleep(0.4)

    time.sleep(0.3)
    final_inputs = driver.find_elements(By.CSS_SELECTOR, 'input[placeholder="dd/mm/yyyy"]')
    final_values = [d.get_attribute("value") for d in final_inputs]
    
    if not has_ig:
        msg = f"รัน Calendar Flow ครบทุกขั้นตอนสำเร็จ (Facebook: ตั้งค่าเรียบร้อย | ไม่มีช่อง Instagram จึงข้ามและพร้อมกดปุ่ม Schedule) ค่าที่ได้: {final_values}"
    else:
        msg = f"รัน Calendar Flow ครบทุกขั้นตอนสำเร็จ (Facebook & Instagram: ตั้งค่าเรียบร้อย) ค่าที่ได้: {final_values}"
        
    return {
        "success": True,
        "results": results,
        "final_values": final_values,
        "has_ig": has_ig,
        "skipped_ig": not has_ig,
        "message": msg
    }

# Backward compatible simulated keystroke helpers
def debug_date_focus_select(driver, platform_idx: str = "all") -> dict[str, Any]:
    return debug_date_open_calendar(driver, platform_idx=platform_idx)

def debug_date_type_first(driver, date_str: str, platform_idx: str = "all") -> dict[str, Any]:
    return debug_date_click_next_month(driver)

def debug_date_type_remaining(driver, date_str: str, platform_idx: str = "all") -> dict[str, Any]:
    return debug_date_pick_day(driver, date_val=date_str)

def debug_date_tab_out(driver, platform_idx: str = "all") -> dict[str, Any]:
    date_inputs = driver.find_elements(By.CSS_SELECTOR, 'input[placeholder="dd/mm/yyyy"]')
    values = [d.get_attribute("value") for d in date_inputs]
    return {"success": True, "values": values, "message": f"ค่าปัจจุบันในช่อง: {values}"}

def debug_date_full_simulate(driver, date_str: str, platform_idx: str = "all") -> dict[str, Any]:
    return debug_date_calendar_full_flow(driver, date_val=date_str, platform_idx=platform_idx)

def step_set_playlist(driver, playlist_name: str) -> bool:
    """Step 5.5: Toggle on 'Add to playlist' switch if needed and select the target playlist from combobox."""
    if not playlist_name or not str(playlist_name).strip():
        return True

    playlist_clean = str(playlist_name).strip()
    log(f"[Meta Step Playlist] กำลังตั้งค่า Playlist: '{playlist_clean}'...")

    # 1. Locate and toggle on 'Add to playlist' switch if not already enabled
    toggled = fast_poll(driver, '''
        const toggle = document.querySelector('input[aria-label="Add to playlist"][role="switch"], input[role="switch"][aria-label*="playlist" i]');
        if (toggle) {
            const wasChecked = toggle.getAttribute("aria-checked") === "true";
            if (!wasChecked) {
                toggle.click();
            }
            return { ok: true, nowChecked: toggle.getAttribute("aria-checked") };
        }
        // Fallback: look for text "Add to playlist"
        const headings = Array.from(document.querySelectorAll("span, div, h2, h3")).filter(el => {
            const t = (el.innerText || '').trim();
            return (t === 'Add to playlist' || t.includes('เพลย์ลิสต์')) && el.children.length === 0;
        });
        for (const h of headings) {
            let p = h.parentElement;
            for (let i = 0; i < 5 && p; i++) {
                const sw = p.querySelector('input[type="checkbox"], [role="switch"]');
                if (sw) {
                    const wasChecked = sw.getAttribute("aria-checked") === "true";
                    if (!wasChecked) sw.click();
                    return { ok: true, nowChecked: sw.getAttribute("aria-checked") };
                }
                p = p.parentElement;
            }
        }
        return null;
    ''', timeout=15.0, poll_interval=0.3)

    if not toggled:
        log("[Meta Step Playlist Warning] ไม่พบสวิตช์ 'Add to playlist' บนหน้าจอ")
        return False

    time.sleep(1.0)

    # 2. Click the combobox to open the playlists listbox
    combo_clicked = fast_poll(driver, '''
        const combo = document.querySelector('div[role="combobox"][aria-haspopup="listbox"], [aria-haspopup="listbox"]');
        if (combo) {
            combo.click();
            return true;
        }
        return false;
    ''', timeout=10.0, poll_interval=0.3)

    if not combo_clicked:
        log("[Meta Step Playlist Warning] ไม่พบกล่องเลือก Playlist (Combobox)")
        return False

    time.sleep(0.8)

    # 3. Find and click the target option
    escaped_target = playlist_clean.replace('"', '\\"')
    opt_selected = driver.execute_script(f'''
        const targetText = "{escaped_target}".toLowerCase();
        const options = Array.from(document.querySelectorAll('[role="option"]'));
        const found = options.find(o => (o.innerText || '').toLowerCase().includes(targetText));
        if (found) {{
            found.click();
            return {{ ok: true, text: found.innerText }};
        }}
        return {{ ok: false, count: options.length }};
    ''')

    if opt_selected and opt_selected.get("ok"):
        log(f"[Meta Step Playlist] ✅ เลือก Playlist '{playlist_clean}' สำเร็จ: {opt_selected.get('text')}")
        time.sleep(0.5)
        return True
    else:
        log(f"[Meta Step Playlist Warning] ไม่พบ Playlist '{playlist_clean}' ในรายการตัวเลือก")
        try:
            driver.execute_script('''
                const escEvt = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true });
                document.dispatchEvent(escEvt);
            ''')
        except Exception:
            pass
        return False

def _save_step6_screenshot(driver, tag: str) -> None:
    """Saves a debug screenshot of the composer to runtime/meta_debug for Step 6 diagnosis."""
    try:
        out_dir = Path(__file__).resolve().parent.parent / "runtime" / "meta_debug"
        out_dir.mkdir(parents=True, exist_ok=True)
        path = out_dir / f"step6_{tag}_{datetime.now().strftime('%Y%m%d_%H%M%S')}.png"
        driver.save_screenshot(str(path))
        log(f"[Meta Step 6] 📸 บันทึกภาพหน้าจอ: {path}")
    except Exception as e:
        log(f"[Meta Step 6] Screenshot error: {e}")

def step_6_submit_schedule(driver) -> bool:
    """Step 6: Submit schedule button using verified semantic targeting."""
    return _real_step_6_submit_schedule(driver)

def _real_step_6_submit_schedule(driver) -> bool:
    """Step 6: Poll for final Schedule submit button (distinguished from Radio and Nav Header) and click."""
    log("[Meta Step 6] กำลังตรวจจับปุ่มกดยืนยัน Schedule (ตัดตัวเลือก Radio และแท็บด้านบนออก)...")

    # Ensure any lingering overlays or active input focus are settled and spinbuttons commit cleanly
    try:
        driver.execute_script('''
            const escEvt = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true });
            document.dispatchEvent(escEvt);
            if (document.activeElement && typeof document.activeElement.blur === 'function') {
                document.activeElement.blur();
            }
            const dialog = document.querySelector('[role="dialog"]') || document.body;
            const schedHeading = Array.from(dialog.querySelectorAll('h1, h2, h3, [role="heading"], span, div')).find(el => {
                const t = (el.innerText || '').trim().toLowerCase();
                return el.offsetParent !== null && (t === 'scheduling options' || t === 'ตัวเลือกการกำหนดเวลา');
            });
            const heading = schedHeading || dialog.querySelector('h1, h2, h3, [role="heading"]') || dialog;
            heading.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
        ''')
    except Exception:
        pass
    time.sleep(0.4)

    sched_submit_el = fast_poll(driver, '''
        const allBtns = Array.from(document.querySelectorAll('button, div[role="button"]'));

        // Helper to check if button text matches submit action (Schedule / Share)
        const isSubmitText = (t) => {
            const clean = (t || '').trim().toLowerCase().replace(/\\s+/g, ' ');
            const isOption = clean.includes('option') || clean.includes('ตัวเลือก') || clean.includes('draft') || clean.includes('ฉบับร่าง');
            if (isOption) return false;
            return clean === 'schedule' || clean.startsWith('schedule') || clean.includes('schedule')
                || clean === 'กำหนดเวลา' || clean.startsWith('กำหนดเวลา') || clean.includes('กำหนดเวลา')
                || clean === 'share' || clean.startsWith('share')
                || clean === 'แชร์' || clean.startsWith('แชร์');
        };

        // Strategy A: Find submit button in dialog footer by traversing ancestors from Back/Cancel button up to 4 levels
        const backBtn = allBtns.find(b => {
            const t = (b.innerText || '').trim().toLowerCase();
            return t === 'back' || t === 'ย้อนกลับ' || t === 'cancel' || t === 'ยกเลิก';
        });

        if (backBtn) {
            let container = backBtn.parentElement;
            for (let i = 0; i < 4 && container && container !== document.body; i++) {
                const siblingBtns = Array.from(container.querySelectorAll('button, div[role="button"]'));
                const siblingSubmit = siblingBtns.find(b => {
                    if (b === backBtn) return false;
                    const t = b.innerText || b.textContent || '';
                    if (!isSubmitText(t)) return false;
                    const isRadio = b.getAttribute('role') === 'radio'
                                 || !!b.querySelector('input[type="radio"], [role="radio"]')
                                 || !!b.closest('[role="radiogroup"], [role="radio"]');
                    const isEnabled = b.getAttribute('aria-disabled') !== 'true' && !b.disabled;
                    const isVisible = b.offsetWidth > 20 && b.offsetHeight > 20;
                    return !isRadio && isVisible && isEnabled;
                });
                if (siblingSubmit) return siblingSubmit;
                container = container.parentElement;
            }
        }

        // Strategy B: Semantic filtering across all buttons, sorted bottom-most & right-most (Footer Action Button)
        const candidates = allBtns.filter(b => {
            const t = b.innerText || b.textContent || '';
            if (!isSubmitText(t)) return false;
            const isNavHeader = !!b.closest('[role="listitem"], [role="list"], nav, header') || b.getBoundingClientRect().y < 150;
            const isRadio = b.getAttribute('role') === 'radio'
                         || !!b.querySelector('input[type="radio"], [role="radio"]')
                         || !!b.closest('[role="radiogroup"], [role="radio"]');
            const isVisible = b.offsetWidth > 20 && b.offsetHeight > 20;
            const isEnabled = b.getAttribute('aria-disabled') !== 'true' && !b.disabled;
            return !isNavHeader && !isRadio && isVisible && isEnabled;
        });

        if (candidates.length > 0) {
            // Sort bottom-most first, then right-most first
            candidates.sort((a, b) => {
                const rectA = a.getBoundingClientRect();
                const rectB = b.getBoundingClientRect();
                if (Math.abs(rectA.bottom - rectB.bottom) > 10) {
                    return rectB.bottom - rectA.bottom;
                }
                return rectB.right - rectA.right;
            });
            return candidates[0];
        }

        return null;
    ''', timeout=20.0, poll_interval=0.1)

    if not sched_submit_el:
        # Fallback query without waiting for aria-disabled / disabled if it lags
        sched_submit_el = fast_poll(driver, '''
            const allBtns = Array.from(document.querySelectorAll('button, div[role="button"]'));
            const isSubmitText = (t) => {
                const clean = (t || '').trim().toLowerCase().replace(/\\s+/g, ' ');
                const isOption = clean.includes('option') || clean.includes('ตัวเลือก') || clean.includes('draft') || clean.includes('ฉบับร่าง');
                if (isOption) return false;
                return clean === 'schedule' || clean.startsWith('schedule') || clean.includes('schedule')
                    || clean === 'กำหนดเวลา' || clean.startsWith('กำหนดเวลา') || clean.includes('กำหนดเวลา')
                    || clean === 'share' || clean.startsWith('share')
                    || clean === 'แชร์' || clean.startsWith('แชร์');
            };
            const candidates = allBtns.filter(b => {
                const t = b.innerText || b.textContent || '';
                if (!isSubmitText(t)) return false;
                const isNavHeader = !!b.closest('[role="listitem"], [role="list"], nav, header') || b.getBoundingClientRect().y < 150;
                const isRadio = b.getAttribute('role') === 'radio'
                             || !!b.querySelector('input[type="radio"], [role="radio"]')
                             || !!b.closest('[role="radiogroup"], [role="radio"]');
                const isVisible = b.offsetWidth > 20 && b.offsetHeight > 20;
                return !isNavHeader && !isRadio && isVisible;
            });
            if (candidates.length > 0) {
                candidates.sort((a, b) => {
                    const rectA = a.getBoundingClientRect();
                    const rectB = b.getBoundingClientRect();
                    if (Math.abs(rectA.bottom - rectB.bottom) > 10) {
                        return rectB.bottom - rectA.bottom;
                    }
                    return rectB.right - rectA.right;
                });
                return candidates[0];
            }
            return null;
        ''', timeout=5.0, poll_interval=0.2)

    if sched_submit_el:
        # Wait up to 10s if button is temporarily aria-disabled
        is_enabled = False
        for _ in range(20):
            if sched_submit_el.get_attribute("aria-disabled") != "true" and not sched_submit_el.get_attribute("disabled"):
                is_enabled = True
                break
            time.sleep(0.5)

        _save_step6_screenshot(driver, "before_click")
        if not is_enabled:
            raise RuntimeError("ปุ่ม Schedule ยังกดไม่ได้ (disabled) หลังรอ 10 วินาที - วัน/เวลาอาจยังไม่ถูกบันทึก")

        try:
            driver.execute_script("arguments[0].click();", sched_submit_el)
        except Exception:
            try:
                ActionChains(driver).move_to_element(sched_submit_el).pause(0.1).click().perform()
            except Exception:
                pass
    else:
        raise RuntimeError("ไม่พบปุ่ม Schedule ยืนยันที่พร้อมคลิก (กรุณาตรวจสอบว่ากรอกวัน-เวลาถูกต้อง)")

    log("[Meta Step 6] ✅ กดปุ่ม Schedule ยืนยันเรียบร้อยแล้ว (กำลังรอการบันทึกข้อมูลโพสต์)...")
    time.sleep(3.0)

    # Poll for navigation away from composer, Done popup, confirmation modal, or Meta errors.
    # NEVER call driver.get() or refresh while saving.
    confirmed = False
    confirmed_modal_clicked = False
    error_keywords = ("couldn't", "unable", "something went wrong", "error", "failed", "ไม่สามารถ", "เกิดข้อผิดพลาด")
    unsaved_keywords = ("leave page", "discard", "unsaved", "ละทิ้ง")
    confirm_keywords = ("confirm", "schedule", "continue", "publish", "ยืนยัน", "กำหนดเวลา")
    confirm_btn_labels = ("confirm", "schedule", "continue", "save", "ยืนยัน", "กำหนดเวลา")
    stay_btn_labels = ("stay", "cancel", "keep editing", "อยู่ต่อ")

    for _ in range(40):
        if is_meta_stopped():
            raise RuntimeError("🛑 Force Stop: ผู้ใช้สั่งหยุดการทำงาน")

        raw_url = getattr(driver, "current_url", "")
        curr_href = raw_url.lower() if isinstance(raw_url, str) else ""
        if curr_href and (
            any(k in curr_href for k in ("planner", "posts", "content_calendar"))
            or "reels_composer" not in curr_href
        ):
            confirmed = True
            break

        modal_state = None
        try:
            modal_state = driver.execute_script('''
                const btns = Array.from(document.querySelectorAll('div[role="button"], button'));
                const doneBtn = btns.find(b => {
                    const t = (b.innerText || '').trim().toLowerCase();
                    return (t === 'done' || t === 'เรียบร้อย' || t === 'เสร็จสิ้น')
                        && b.offsetWidth > 0
                        && b.getAttribute('aria-disabled') !== 'true'
                        && !b.disabled;
                });
                if (doneBtn) {
                    doneBtn.click();
                    return { action: 'done_clicked' };
                }

                const dialogs = Array.from(document.querySelectorAll('[role="dialog"], [role="alertdialog"], [aria-modal="true"]'))
                    .filter(d => d.offsetParent !== null && d.getBoundingClientRect().width > 50);
                // Inspect top-most modal that is not the full Share-step composer container itself
                for (let i = dialogs.length - 1; i >= 0; i--) {
                    const dlg = dialogs[i];
                    const txt = (dlg.innerText || '').trim();
                    const low = txt.toLowerCase();
                    if (!txt) continue;
                    if (low.includes('scheduling options') && (low.includes('share now') || low.includes('save as draft'))) {
                        continue;
                    }
                    const dBtns = Array.from(dlg.querySelectorAll('button, div[role="button"]')).map(b => ({
                        text: (b.innerText || b.getAttribute('aria-label') || '').trim(),
                        disabled: b.getAttribute('aria-disabled') === 'true' || !!b.disabled
                    })).filter(b => b.text);
                    return { action: 'modal', text: txt, buttons: dBtns };
                }
                return null;
            ''')
        except Exception as poll_err:
            if "Force Stop" in str(poll_err):
                raise
            modal_state = None

        if isinstance(modal_state, dict):
            action = modal_state.get("action")
            if action == "done_clicked":
                log("[Meta Step 6] ✅ ตรวจพบและคลิกปุ่ม Done (Reel scheduled) สำเร็จ")
                time.sleep(2.0)
                confirmed = True
                break

            if action == "modal":
                dialog_text = str(modal_state.get("text") or "").strip()
                dialog_low = dialog_text.lower()
                buttons = modal_state.get("buttons") or []

                if any(kw in dialog_low for kw in error_keywords):
                    _save_step6_screenshot(driver, "error_dialog")
                    raise RuntimeError(f"Meta แจ้งข้อผิดพลาดหลังกด Schedule: {dialog_text[:200]}")

                if any(kw in dialog_low for kw in unsaved_keywords):
                    stay_clicked = driver.execute_script('''
                        const labels = arguments[0];
                        const dialogs = Array.from(document.querySelectorAll('[role="dialog"], [role="alertdialog"], [aria-modal="true"]'));
                        for (let i = dialogs.length - 1; i >= 0; i--) {
                            const b = Array.from(dialogs[i].querySelectorAll('button, div[role="button"]')).find(el => {
                                const t = (el.innerText || el.getAttribute('aria-label') || '').trim().toLowerCase();
                                return labels.includes(t) && el.getAttribute('aria-disabled') !== 'true' && !el.disabled;
                            });
                            if (b) { b.click(); return b.innerText || 'stay'; }
                        }
                        return null;
                    ''', list(stay_btn_labels))
                    log(f"[Meta Step 6] ⚠️ ตรวจพบหน้าต่างเตือนออกหน้าจอระหว่างบันทึก -> กดปุ่มอยู่ต่อ ({stay_clicked})")
                    time.sleep(0.8)
                    continue

                if not confirmed_modal_clicked and any(kw in dialog_low for kw in confirm_keywords):
                    has_match = any(
                        (b.get("text") or "").strip().lower() in confirm_btn_labels and not b.get("disabled")
                        for b in buttons
                    )
                    if has_match:
                        clicked_label = driver.execute_script('''
                            const labels = arguments[0];
                            const dialogs = Array.from(document.querySelectorAll('[role="dialog"], [role="alertdialog"], [aria-modal="true"]'));
                            for (let i = dialogs.length - 1; i >= 0; i--) {
                                const b = Array.from(dialogs[i].querySelectorAll('button, div[role="button"]')).find(el => {
                                    const t = (el.innerText || el.getAttribute('aria-label') || '').trim().toLowerCase();
                                    return labels.includes(t) && el.getAttribute('aria-disabled') !== 'true' && !el.disabled;
                                });
                                if (b) { b.click(); return (b.innerText || '').trim(); }
                            }
                            return null;
                        ''', list(confirm_btn_labels))
                        if clicked_label:
                            log(f"[Meta Step 6] ✅ คลิกปุ่มยืนยัน '{clicked_label}' ในหน้าต่าง Confirm สำเร็จ")
                            confirmed_modal_clicked = True
                            time.sleep(1.0)
                            continue

        raw_url_after = getattr(driver, "current_url", "")
        curr_href_after = raw_url_after.lower() if isinstance(raw_url_after, str) else ""
        if curr_href_after and (
            any(k in curr_href_after for k in ("planner", "posts", "content_calendar"))
            or "reels_composer" not in curr_href_after
        ):
            confirmed = True
            break
        time.sleep(1.0)

    if not confirmed:
        _save_step6_screenshot(driver, "not_confirmed")
        raise RuntimeError("กดปุ่ม Schedule แล้วแต่ไม่พบการยืนยันจาก Meta (ยังค้างอยู่หน้า Composer)")

    # Extra safety delay so Facebook finishes saving
    time.sleep(5.0)

    log("[Meta Step 6] ✅ การตั้งเวลาโพสต์เสร็จสมบูรณ์")
    return True

def get_scheduled_posts_url(composer_url: str) -> str:
    """Extracts asset_id and business_id from composer_url to build the scheduled posts URL."""
    url = (composer_url or "").strip()
    if not url:
        return "https://business.facebook.com/latest/posts/scheduled_posts"
    
    asset_id = ""
    business_id = ""
    
    # 1. Parse URL query params
    try:
        from urllib.parse import urlparse, parse_qs
        parsed = urlparse(url)
        params = parse_qs(parsed.query)
        asset_id = params.get("asset_id", [""])[0] or params.get("page_id", [""])[0]
        business_id = params.get("business_id", [""])[0]
    except Exception:
        pass

    # 2. Regex fallback
    if not asset_id:
        m = re.search(r'asset_id=(\d+)', url) or re.search(r'page_id=(\d+)', url)
        if m:
            asset_id = m.group(1)
    if not business_id:
        m = re.search(r'business_id=(\d+)', url)
        if m:
            business_id = m.group(1)

    query_params = []
    if asset_id:
        query_params.append(f"asset_id={asset_id}")
    if business_id:
        query_params.append(f"business_id={business_id}")
        
    q_str = f"?{'&'.join(query_params)}" if query_params else ""
    return f"https://business.facebook.com/latest/posts/scheduled_posts{q_str}"

def step_7_view_scheduled(driver, composer_url: str) -> bool:
    """Step 7: Navigate directly to Scheduled Posts management page and poll until ready."""
    sched_url = get_scheduled_posts_url(composer_url)
    log(f"[Meta Step 7] กำลังเปิดหน้ารายการโพสต์ที่ตั้งเวลาไว้ (Scheduled Posts): {sched_url}")
    try:
        driver.execute_script("window.location.assign(arguments[0]);", sched_url)
    except Exception:
        driver.get(sched_url)

    fast_poll(driver, '''
        return document.readyState === 'complete' && window.location.href.includes('scheduled_posts');
    ''', timeout=15.0, poll_interval=0.2)

    log(f"[Meta Step 7] ✅ เปิดหน้ารายการ Scheduled Posts สำเร็จ: {sched_url}")
    return True

def delete_scheduled_post(driver, index: int = 0) -> dict[str, Any]:
    """
    Deletes a video from the Meta Business Suite Scheduled Posts page.
    - Strictly checks the currently open tab without switching windows or stealing screen focus.
    - If not on the scheduled posts page, halts immediately and prompts the user.
    """
    from selenium.webdriver.support.ui import WebDriverWait
    from selenium.webdriver.support import expected_conditions as EC

    if not driver:
        raise RuntimeError("WebDriver instance is None")

    # 1. Strictly check current window URL without searching or switching windows
    try:
        current_url = driver.current_url or ""
    except Exception as e:
        raise RuntimeError(f"ไม่สามารถตรวจสอบหน้าต่างปัจจุบันได้: {e}")

    is_meta_domain = "business.facebook.com" in current_url
    is_sched_url = "scheduled_posts" in current_url

    is_scheduled_tab = False
    if is_meta_domain:
        try:
            is_scheduled_tab = driver.execute_script("""
                const url = window.location.href;
                if (url.includes('scheduled_posts')) return true;
                const schedTab = Array.from(document.querySelectorAll('[role="tab"]')).find(t => (t.innerText || '').trim() === 'Scheduled');
                if (schedTab && schedTab.getAttribute('aria-selected') === 'true') return true;
                return false;
            """)
        except Exception:
            is_scheduled_tab = False

    if not (is_sched_url or is_scheduled_tab):
        raise ValueError(
            f"เบราว์เซอร์ไม่ได้อยู่ที่หน้า Meta Scheduled Posts (ปัจจุบันอยู่ที่: '{current_url}') "
            "ระบบหยุดการทำงานทันที กรุณาเปิดหน้า Scheduled Posts บนแท็บของท่านแล้วลองใหม่อีกครั้ง"
        )

    log("[Meta Delete] 🔍 ตรวจสอบพบว่าอยู่บนหน้า Scheduled Posts ปัจจุบันเรียบร้อย (ทำงานแบบเบื้องหลังไม่ดึงหน้าจอ)")

    # Step 2: Delete via row dropdown menu (Reels standard) or Actions drawer
    log(f"[Meta Delete] กำลังเปิดเมนูของโพสต์รายการที่ {index + 1}...")
    opened = driver.execute_script("""
        const targetIdx = arguments[0];
        const dropdowns = Array.from(document.querySelectorAll('*')).filter(el => (el.innerText || '').trim() === 'Open Drop-down');
        if (dropdowns.length > targetIdx) {
            const dd = dropdowns[targetIdx];
            const btn = dd.closest('button, [role="button"]') || dd.parentElement;
            btn.click();
            return true;
        }
        return false;
    """, index)

    if opened:
        time.sleep(1.0)
        # Try clicking Manage post to open submenu
        mp_clicked = driver.execute_script("""
            const mp = Array.from(document.querySelectorAll('*')).find(el => 
                (el.innerText || '').trim().startsWith('Manage post') && 
                (el.getAttribute('role') === 'button' || el.getAttribute('role') === 'menuitem' || el.tagName === 'BUTTON' || (el.parentElement && el.parentElement.getAttribute('role') === 'button'))
            );
            if (mp) {
                mp.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
                mp.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
                mp.click();
                return true;
            }
            return false;
        """)
        time.sleep(1.0)

        # Try clicking Delete post in submenu
        dp_clicked = driver.execute_script("""
            const dp = Array.from(document.querySelectorAll('*')).find(el => (el.innerText || '').trim() === 'Delete post');
            if (dp) {
                const btn = dp.querySelector('.x1i10hfl') || dp.closest('.x1i10hfl') || dp;
                btn.click();
                return true;
            }
            return false;
        """)
        time.sleep(1.2)

        # Confirm Delete in dialog if dialog is open
        dialog_confirmed = driver.execute_script("""
            const dialog = document.querySelector('[role="dialog"], [aria-modal="true"]');
            if (dialog) {
                const btn = Array.from(dialog.querySelectorAll('button, div[role="button"]')).find(b => (b.innerText || '').trim() === 'Delete' || (b.innerText || '').trim() === 'ลบ');
                if (btn) {
                    btn.click();
                    return { ok: true, text: dialog.innerText.slice(0, 100) };
                }
            }
            return null;
        """)
        if dialog_confirmed:
            log("[Meta Delete] ✅ กดยืนยันการลบเรียบร้อยแล้ว กำลังรอระบบบันทึกผล...")
            time.sleep(3.0)
            return {
                "ok": True,
                "message": "ลบวิดีโอที่ตั้งเวลาไว้ในหน้า Scheduled สำเร็จเรียบร้อย",
                "dialog": dialog_confirmed.get("text", "")
            }

    # Step 3 Fallback: Locate and click Actions button in drawer if open
    log("[Meta Delete] ⚙️ กำลังตรวจสอบเมนู Actions ใน Drawer...")
    action_btns = WebDriverWait(driver, 4).until(
        EC.presence_of_all_elements_located((By.XPATH, "//div[text()='Actions']/ancestor::*[@role='button'][1] | //*[@aria-label='Actions']"))
    )
    driver.execute_script("arguments[0].click();", action_btns[0])
    time.sleep(1.0)

    # Step 4: Locate and click Delete post
    log("[Meta Delete] 🗑️ กำลังเลือกเมนู Delete post...")
    del_items = WebDriverWait(driver, 4).until(
        EC.presence_of_all_elements_located((By.XPATH, "//*[@role='menuitem'][contains(., 'Delete post')]"))
    )
    driver.execute_script("arguments[0].click();", del_items[0])
    time.sleep(1.5)

    # Step 5: Locate confirmation dialog and confirm Delete
    log("[Meta Delete] ⚠️ ตรวจสอบหน้าต่างยืนยันการลบ...")
    dialogs = WebDriverWait(driver, 4).until(
        EC.presence_of_all_elements_located((By.XPATH, "//*[@role='dialog' or @aria-modal='true']"))
    )
    dialog = dialogs[-1]
    dialog_text = dialog.text.strip().replace('\n', ' ')

    confirm_btns = dialog.find_elements(By.XPATH, ".//div[@role='button' or self::button][normalize-space()='Delete' or normalize-space()='ลบ']")
    if not confirm_btns:
        confirm_btns = [b for b in dialog.find_elements(By.XPATH, ".//div[@role='button' or self::button]") if b.text.strip() == 'Delete']

    if not confirm_btns:
        raise RuntimeError("ไม่พบปุ่มยืนยัน Delete ในหน้าต่างแจ้งเตือน")

    driver.execute_script("arguments[0].click();", confirm_btns[0])
    log("[Meta Delete] ✅ กดยืนยันการลบเรียบร้อยแล้ว กำลังรอระบบบันทึกผล...")
    time.sleep(2.5)

    return {
        "ok": True,
        "message": "ลบวิดีโอที่ตั้งเวลาไว้ในหน้า Scheduled สำเร็จเรียบร้อย",
        "dialog": dialog_text
    }

# ==============================================================================
# Full Single Post & Batch Runner
# ==============================================================================

def _post_single_reel_core(
    driver,
    item: dict[str, Any],
    composer_url: str,
    item_idx: int = 1,
    total_items: int = 1,
    progress_callback: Optional[Callable[[dict[str, Any]], None]] = None,
    attempt: int = 1,
    port: int = 9222
) -> bool:
    subfolder_name = item.get("subfolder_name", "")
    video_name = item.get("video_name", "")
    video_path = item.get("video_path", "")
    caption = resolve_item_caption(item)
    allow_empty = bool(item.get("allow_empty_caption", False))
    scheduled_dt_str = item.get("scheduled_datetime", "")

    if not caption and not allow_empty:
        raise ValueError(f"ไม่พบข้อความ Caption สำหรับ '{subfolder_name or video_name}' — ยกเลิกก่อนอัปโหลด")

    attempt_str = f" (รอบที่ {attempt})" if attempt > 1 else ""
    msg = f"[{item_idx}/{total_items}] กำลังโพสต์: {subfolder_name or video_name}{attempt_str}"
    log(f"[Meta Auto Post Script] {msg} (Target: {scheduled_dt_str})")
    if progress_callback:
        progress_callback({
            "current": item_idx,
            "total": total_items,
            "percent": int(((item_idx - 1) / max(total_items, 1)) * 100),
            "message": msg
        })

    # Step 1: Open Composer
    step_1_open_composer(driver, composer_url)

    # Step 2: Upload Video and wait for 100% completion + UI settle
    step_2_upload_video(driver, video_path, port=port)

    # Step 3: Insert Caption and verify Lexical/DOM match after blur
    step_3_insert_caption(driver, caption, allow_empty=allow_empty)

    # Step 4: Click Share Tab (with Pre-Share Caption Recheck) to reach Step 3
    step_4_click_share_tab(driver, timeout=90.0, expected_caption=caption)

    # Step 5: Set Schedule Date & Time (Calendar Navigation)
    step_5_set_schedule(driver, scheduled_dt_str)

    # Step 5.5: Set Playlist (if specified)
    playlist_name = item.get("playlist_name") or ""
    if playlist_name:
        step_set_playlist(driver, playlist_name)

    # Step 6: Submit Schedule
    step_6_submit_schedule(driver)

    log(f"[Meta Auto Post Script] ✅ สำเร็จการตั้งเวลาโพสต์รายการที่ {item_idx}/{total_items}: {subfolder_name or video_name} (Caption {len((caption or '').strip())} ตัวอักษร)")
    return True

def post_single_reel(
    driver,
    item: dict[str, Any],
    composer_url: str,
    item_idx: int = 1,
    total_items: int = 1,
    progress_callback: Optional[Callable[[dict[str, Any]], None]] = None,
    port: int = 9222
) -> bool:
    """Executes single reel post sequence with auto-refresh retry on failure."""
    max_retries = 3
    for attempt in range(1, max_retries + 1):
        try:
            return _post_single_reel_core(
                driver=driver,
                item=item,
                composer_url=composer_url,
                item_idx=item_idx,
                total_items=total_items,
                progress_callback=progress_callback,
                attempt=attempt,
                port=port
            )
        except Exception as ex:
            log(f"[Meta Auto Post Script] ⚠️ Error on attempt {attempt}/{max_retries}: {ex}")
            ex_str = str(ex)
            # If the error is an unrecoverable navigation/login/URL/missing-caption error, don't blindly retry
            if any(k in ex_str for k in ["Login", "login", "URL ไม่ถูกต้อง", "ไม่สามารถเปิดลิงก์", "Force Stop", "ไม่มีข้อความ Caption", "ไม่พบข้อความ Caption"]):
                raise ex
            if attempt < max_retries:
                log(f"[Meta Auto Post Script] 🔄 Refreshing composer page and restarting flow in 2s...")
                try:
                    ensure_active_window(driver, target_url=composer_url)
                    _safe_navigate_discarding_unsaved(driver, composer_url)
                    time.sleep(2.0)
                except Exception:
                    pass
            else:
                raise ex
    return False

def run_meta_autopost_batch(
    posts: list[dict[str, Any]],
    target_url: str = "",
    delay_min: float = 5.0,
    delay_max: float = 15.0,
    progress_callback: Optional[Callable[[dict[str, Any]], None]] = None,
    port: Optional[int] = None
) -> dict[str, Any]:
    """Runs a batch of scheduled posts through the fast script engine with per-clip cross-system port locking."""
    resolved_port = int(port) if port else (getattr(browser_manager, "_current_port", None) or 9222)
    total = len(posts)

    composer_url = target_url.strip() if target_url else ""
    if not composer_url:
        raise ValueError("กรุณาระบุ URL ของเพจ/Composer ใน Preset หรือช่อง URL ก่อนเริ่มทำงาน")

    errors = []
    success_count = 0
    reset_meta_stop()

    log(f"[Meta Auto Post Script Engine] Starting batch of {total} posts on port {resolved_port} (Random delay between posts: {delay_min}s - {delay_max}s)...")

    for idx, post in enumerate(posts):
        if is_meta_stopped():
            log("[Meta Auto Post] 🛑 ยกเลิกการโพสต์รายการที่เหลือเนื่องจากคำสั่ง Force Stop")
            errors.append("🛑 การทำงานถูกยกเลิกด้วย Force Stop")
            break

        # Random anti-bot delay before starting next round (from 2nd post onwards), outside Chrome lock
        if idx > 0 and (delay_max > 0 or delay_min > 0):
            actual_min = min(float(delay_min), float(delay_max))
            actual_max = max(float(delay_min), float(delay_max))
            rand_delay = round(random.uniform(actual_min, actual_max), 1)
            log(f"[Meta Auto Post] ⏳ สุ่มหน่วงเวลา {rand_delay} วินาที (สุ่มระหว่าง {actual_min}-{actual_max}s) ก่อนเริ่มโพสต์ที่ {idx + 1}/{total} เพื่อป้องกันบอท...")
            if progress_callback:
                progress_callback({
                    "current": idx,
                    "total": total,
                    "percent": int((idx / max(total, 1)) * 100),
                    "message": f"⏳ สุ่มหน่วงเวลา {rand_delay}s ก่อนเริ่มโพสต์ที่ {idx + 1}/{total}..."
                })
            
            wait_start = time.time()
            while time.time() - wait_start < rand_delay:
                if is_meta_stopped():
                    log("[Meta Auto Post] 🛑 หยุดทำงานระหว่างหน่วงเวลาตามคำสั่ง Force Stop")
                    break
                time.sleep(0.3)

            if is_meta_stopped():
                errors.append("🛑 บังคับหยุดทำงาน (Force Stop)")
                break

        try:
            last_wait_log = [0.0]

            def _on_lock_wait(info: dict[str, Any], _idx: int = idx, _last_log: list[float] = last_wait_log) -> None:
                holder = info.get("holder") or {}
                holder_name = str(holder.get("name") or "งานอื่น")
                waited = int(info.get("waited_sec") or 0)
                wait_msg = f"⏳ รอคิว Chrome พอร์ต {resolved_port} ({holder_name} กำลังใช้งาน, รอแล้ว {waited}s)..."
                now_mono = time.monotonic()
                if _last_log[0] == 0.0 or (now_mono - _last_log[0] >= 15.0):
                    if _last_log[0] > 0.0:
                        log(f"[Meta Auto Post] {wait_msg}")
                    _last_log[0] = now_mono
                if progress_callback:
                    progress_callback({
                        "current": _idx,
                        "total": total,
                        "percent": int((_idx / max(total, 1)) * 100),
                        "message": wait_msg,
                    })

            with chrome_port_lock(
                resolved_port,
                job_name=f"Meta Auto Post ({idx + 1}/{total})",
                base_last_name="Meta Auto Post",
                lane="scrape",
                priority=3.0,
                should_stop=is_meta_stopped,
                on_wait=_on_lock_wait,
                log_fn=log,
            ):
                bot = browser_manager.get(target_port=resolved_port)
                if not bot or not bot.driver:
                    raise RuntimeError(f"ไม่สามารถเชื่อมต่อ Chrome Debug Port ({resolved_port}) ได้")
                driver = bot.driver
                try:
                    block_web_push_notifications(driver, target_url=composer_url)
                except Exception:
                    pass

                ok = post_single_reel(
                    driver=driver,
                    item=post,
                    composer_url=composer_url,
                    item_idx=idx + 1,
                    total_items=total,
                    progress_callback=progress_callback,
                    port=resolved_port
                )
                if ok:
                    success_count += 1
        except Exception as e:
            err_str = str(e)
            if is_meta_stopped() or "Force Stop" in err_str:
                log("[Meta Auto Post] 🛑 หยุดทำงานทันทีตามคำสั่ง Force Stop")
                errors.append("🛑 บังคับหยุดทำงาน (Force Stop)")
                break

            err_msg = f"[{idx+1}/{total}] {post.get('subfolder_name', 'Item')}: {err_str}"
            log(f"[Meta Auto Post Script Item Error] {err_msg}")
            errors.append(err_msg)

            # CRITICAL CHECK: If fatal error (cannot open link, not logged in, window/driver dead, composer failed to load),
            # ABORT ENTIRE BATCH IMMEDIATELY to avoid futile loop of failing all remaining queue items.
            is_fatal = any(k in err_str for k in [
                "ไม่สามารถเปิดลิงก์", "Login", "login", "URL ไม่ถูกต้อง",
                "no such window", "web view not found", "connection refused",
                "Session info", "target window already closed", "not reachable",
                "ไม่พร้อมทำงานภายในเวลา"
            ])
            if is_fatal:
                fatal_msg = f"🛑 หยุดกระบวนการทั้งหมดทันทีเนื่องจาก: {err_str}"
                log(f"[Meta Auto Post Fatal] {fatal_msg}")
                errors.append(fatal_msg)
                break

    if progress_callback:
        progress_callback({
            "current": total,
            "total": total,
            "percent": 100,
            "status": "completed" if not errors else "completed_with_errors",
            "message": f"✅ โพสต์ตามคิวสำเร็จ {success_count}/{total} รายการ" if not errors else f"เสร็จสิ้น {success_count}/{total} (พบข้อผิดพลาด {len(errors)} รายการ)",
            "errors": errors
        })

    return {
        "ok": len(errors) == 0,
        "total": total,
        "success_count": success_count,
        "errors": errors
    }

def main():
    parser = argparse.ArgumentParser(description="Meta Reels Fast Auto Post Script")
    parser.add_argument("--main-folder", required=True, help="Main folder containing asset subfolders")
    parser.add_argument("--subfolders", default="", help="Subfolder selector (e.g. 1-10 or 1,2,3)")
    parser.add_argument("--prefix", default="combined", help="Video prefix matching (default: combined)")
    parser.add_argument("--start-date", default=datetime.now().strftime("%Y-%m-%d"), help="Start date (YYYY-MM-DD)")
    parser.add_argument("--start-hour", type=int, default=18, help="Start hour 0-23 (default: 18)")
    parser.add_argument("--playlist", default="", help="Playlist name to add the reel to")
    parser.add_argument("--target-url", default="", help="Target Meta Composer / Page URL")
    args = parser.parse_args()

    # Import scan helper
    from app.main import scan_meta_autopost, MetaScanRequest
    scan_req = MetaScanRequest(
        main_folder=args.main_folder,
        subfolders_str=args.subfolders,
        video_prefix=args.prefix,
        start_date=args.start_date,
        start_hour=args.start_hour,
        playlist_name=args.playlist
    )
    scan_res = scan_meta_autopost(scan_req)
    items = scan_res.get("items", [])
    if not items:
        print(f"❌ ไม่พบรายการวิดีโอที่ตรงกับเงื่อนไขใน: {args.main_folder}")
        sys.exit(1)

    print(f"🚀 พบ {len(items)} รายการ กำลังเริ่มรัน Auto Post Script Engine...")
    res = run_meta_autopost_batch(items, target_url=args.target_url)
    print("✨ ผลการทำงาน:", res)

if __name__ == "__main__":
    main()
