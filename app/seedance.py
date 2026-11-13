import os
import sys
import re
import time
import random
import subprocess
import urllib.parse
from typing import Any, Callable, Optional, Union, List, Dict
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.common.action_chains import ActionChains

from app.browser import browser_manager

_seedance_stop_requested = False

def request_seedance_stop() -> None:
    global _seedance_stop_requested
    _seedance_stop_requested = True
    log("[Seedance] 🛑 ผู้ใช้สั่ง Force Stop การทำงาน")

def reset_seedance_stop() -> None:
    global _seedance_stop_requested
    _seedance_stop_requested = False

def is_seedance_stopped() -> bool:
    return _seedance_stop_requested

def log(msg: str) -> None:
    print(msg)
    try:
        from app.main import log_bus
        log_bus.publish(msg)
    except Exception:
        pass
    try:
        import os
        log_dir = os.path.join(os.path.dirname(os.path.dirname(__file__)), "runtime")
        os.makedirs(log_dir, exist_ok=True)
        with open(os.path.join(log_dir, "automation.log"), "a", encoding="utf-8") as f:
            f.write(f"{msg}\n")
    except Exception:
        pass

def parse_range_string(range_str: str) -> list[int]:
    """Parses range strings like '1-10, 15, 20-25', '_2, _3', '_2-_3' into a list of ints."""
    if not range_str or not range_str.strip():
        return []
    result = set()
    parts = [p.strip() for p in range_str.split(',') if p.strip()]
    for part in parts:
        clean_p = part.lstrip('_')
        if '-' in clean_p:
            sub = clean_p.split('-')
            if len(sub) == 2 and sub[0].strip().lstrip('_').isdigit() and sub[1].strip().lstrip('_').isdigit():
                start, end = int(sub[0].strip().lstrip('_')), int(sub[1].strip().lstrip('_'))
                for num in range(min(start, end), max(start, end) + 1):
                    result.add(num)
        elif clean_p.isdigit():
            result.add(int(clean_p))
    return sorted(list(result))

def extract_prompt_file_index(filename: str, fallback_idx: int = 1) -> int:
    """
    Extracts file numerical index from filenames like:
    'animation_prompt_1.md' -> 1
    'animation_prompt_2.md' -> 2
    '_3.md' -> 3
    'prompt-4.txt' -> 4
    """
    if not filename:
        return fallback_idx
    m = re.search(r'(?:[_\-\s]|^)(\d+)(?:\.[^.]+)?$', filename)
    if m:
        try:
            return int(m.group(1))
        except ValueError:
            pass
    m = re.search(r'(\d+)', filename)
    if m:
        try:
            return int(m.group(1))
        except ValueError:
            pass
    return fallback_idx

def parse_seedance_filter(subfolders_str: str = "", prompt_files_str: str = "") -> dict[str, Any]:
    """
    Parses subfolders/files filter strings.
    Supports:
      - subfolders_str: '1', '1-10', '1:2-3', '1_2-3', etc.
      - prompt_files_str: '2-3', '2, 3', '_2, _3', etc.
    Returns:
      {
        'folder_targets': set[int],
        'folder_file_map': dict[int, set[int]],
        'raw_numbers': list[int]
      }
    """
    filter_str = subfolders_str or ""
    folder_targets = set()
    folder_file_map = {}
    raw_numbers = set()

    if filter_str and filter_str.strip():
        parts = [p.strip() for p in filter_str.split(',') if p.strip()]
        for part in parts:
            # Check for folder:sub_files patterns e.g. 1:2-3, 1:2, 1_2-3, 1_2, 1.2-1.3, 1(2-3)
            m = re.match(r'^(\d+)\s*[:/_\.\(]\s*([0-9\-_,\s\)]+)$', part)
            if m:
                f_num = int(m.group(1))
                sub_str = m.group(2).rstrip(')')
                sub_nums = set()
                for s_part in sub_str.split(','):
                    clean_s = s_part.strip().lstrip('_')
                    if '-' in clean_s:
                        s_sub = clean_s.split('-')
                        if len(s_sub) == 2 and s_sub[0].strip().lstrip('_').isdigit() and s_sub[1].strip().lstrip('_').isdigit():
                            st, en = int(s_sub[0].strip().lstrip('_')), int(s_sub[1].strip().lstrip('_'))
                            for n in range(min(st, en), max(st, en) + 1):
                                sub_nums.add(n)
                    elif clean_s.isdigit():
                        sub_nums.add(int(clean_s))
                folder_targets.add(f_num)
                if f_num not in folder_file_map:
                    folder_file_map[f_num] = set()
                folder_file_map[f_num].update(sub_nums)
                raw_numbers.add(f_num)
                continue

            clean_part = part.lstrip('_')
            if '-' in clean_part:
                sub = clean_part.split('-')
                if len(sub) == 2 and sub[0].strip().lstrip('_').isdigit() and sub[1].strip().lstrip('_').isdigit():
                    start, end = int(sub[0].strip().lstrip('_')), int(sub[1].strip().lstrip('_'))
                    for num in range(min(start, end), max(start, end) + 1):
                        raw_numbers.add(num)
                        folder_targets.add(num)
            elif clean_part.isdigit():
                num = int(clean_part)
                raw_numbers.add(num)
                folder_targets.add(num)

    # Parse prompt_files_str if provided
    if prompt_files_str and prompt_files_str.strip():
        explicit_files = set(parse_range_string(prompt_files_str))
        if explicit_files:
            if folder_targets:
                for f_num in folder_targets:
                    if f_num not in folder_file_map:
                        folder_file_map[f_num] = set()
                    folder_file_map[f_num].update(explicit_files)
            raw_numbers.update(explicit_files)

    return {
        "folder_targets": folder_targets,
        "folder_file_map": folder_file_map,
        "raw_numbers": sorted(list(raw_numbers))
    }

def extract_leading_number(folder_name: str) -> Optional[int]:
    """Extracts leading number from folder name like '01_intro' -> 1, '15' -> 15."""
    match = re.match(r'^(\d+)', folder_name.strip())
    if match:
        return int(match.group(1))
    return None

def detect_clip_duration(prompt_file: str = "", prompt_text: str = "", subfolder_name: str = "", fallback: int = 15) -> int:
    """
    Detects the intended video duration (in seconds: 5, 10, 15) for a clip
    from its prompt filename, prompt text content, or subfolder name.
    """
    # 1. Check prompt_file for explicit duration (e.g. 'Direct 10s Animation Prompt.md', 'Part 01 - Direct 15s...md')
    if prompt_file:
        m = re.search(r'\b(5|10|15)\s*s(?:ec|econds?)?\b', prompt_file, re.IGNORECASE)
        if m:
            return int(m.group(1))

    # 2. Check prompt_text for explicit duration mentions
    if prompt_text:
        # e.g., 'exactly 10 seconds', 'exactly 15 seconds', 'exactly 5 seconds'
        m = re.search(r'exactly\s+(5|10|15)\s*seconds?', prompt_text, re.IGNORECASE)
        if m:
            return int(m.group(1))
        # e.g., '10s Animation Prompt', '15s Animation Prompt'
        m = re.search(r'\b(5|10|15)\s*s\s+animation\b', prompt_text, re.IGNORECASE)
        if m:
            return int(m.group(1))
        # e.g., 'duration: 10s', 'duration = 15'
        m = re.search(r'duration\s*[:=]\s*(5|10|15)\b', prompt_text, re.IGNORECASE)
        if m:
            return int(m.group(1))
        # e.g., 'Timeline: 0s-10.0s' or '0-10s'
        m = re.search(r'0s?\s*[-–]\s*(5|10|15)(?:\.0)?s\b', prompt_text, re.IGNORECASE)
        if m:
            return int(m.group(1))

    # 3. Check subfolder_name (e.g. '003 - ลิตาร์เห็นเค้ก 10s')
    if subfolder_name:
        m = re.search(r'\b(5|10|15)\s*s\b', subfolder_name, re.IGNORECASE)
        if m:
            return int(m.group(1))
        # 60s folders are split into 4 parts of 15s each
        if re.search(r'\b60\s*s\b', subfolder_name, re.IGNORECASE):
            return 15

    return fallback

def find_all_images_in_folder(
    folder_path: str,
    subfolder_name: str = "images"
) -> list[tuple[str, str]]:
    """
    Finds all image files in folder_path.
    If subfolder_name is provided and exists inside folder_path (e.g. 'images'),
    searches inside that subfolder first.
    Returns list of (filename, filepath) sorted naturally.
    """
    valid_exts = {'.png', '.jpg', '.jpeg', '.webp', '.bmp', '.tiff', '.tif'}
    if not os.path.isdir(folder_path):
        return []

    target_dir = folder_path
    if subfolder_name and subfolder_name.strip():
        clean_name = subfolder_name.strip().strip('/')
        sub_dir = os.path.join(folder_path, clean_name)
        if os.path.isdir(sub_dir):
            target_dir = sub_dir
        else:
            # Case-insensitive match for subfolder
            for entry in os.listdir(folder_path):
                if entry.lower() == clean_name.lower() and os.path.isdir(os.path.join(folder_path, entry)):
                    target_dir = os.path.join(folder_path, entry)
                    break

    candidates = []
    if os.path.isdir(target_dir):
        for fname in sorted(os.listdir(target_dir)):
            if fname.startswith('.'):
                continue
            ext = os.path.splitext(fname)[1].lower()
            if ext in valid_exts:
                candidates.append((fname, os.path.join(target_dir, fname)))

    # Fallback to parent folder if subfolder had no images and target_dir was a subfolder
    if not candidates and target_dir != folder_path and os.path.isdir(folder_path):
        for fname in sorted(os.listdir(folder_path)):
            if fname.startswith('.'):
                continue
            ext = os.path.splitext(fname)[1].lower()
            if ext in valid_exts:
                candidates.append((fname, os.path.join(folder_path, fname)))

    # Sort naturally (case-insensitive) by number if present (e.g. 1.png, 2.png, 10.png, baby, Orange Cat)
    def _sort_key(item):
        name = item[0]
        num = extract_leading_number(name)
        parts = [int(text) if text.isdigit() else text.lower() for text in re.split(r'(\d+)', name)]
        if num is not None:
            return (0, num, parts)
        return (1, 0, parts)

    candidates.sort(key=_sort_key)
    return candidates

def find_image_in_folder(
    folder_path: str,
    prefer_number: Optional[int] = None,
    subfolder_name: str = "images"
) -> tuple[Optional[str], Optional[str]]:
    """Finds an image file in folder_path or its images subfolder.
    Returns (filename, filepath) or (None, None).
    """
    all_imgs = find_all_images_in_folder(folder_path, subfolder_name)
    if not all_imgs:
        return None, None

    # 1. Match subfolder number (e.g. '01.png', '1.png', '1_cover.png')
    if prefer_number is not None:
        num_str = str(prefer_number)
        num_pad = f"{prefer_number:02d}"
        for fname, fpath in all_imgs:
            c_base = os.path.splitext(fname)[0].lower()
            if c_base == num_str or c_base == num_pad or c_base.startswith(f"{num_str}_") or c_base.startswith(f"{num_pad}_"):
                return fname, fpath

    # 2. Match keywords: 'storyboard', 'image', 'ref', 'char', 'cover', 'start'
    for kw in ['storyboard', 'ref', 'image', 'char', 'start', 'cover']:
        for fname, fpath in all_imgs:
            if kw in fname.lower():
                return fname, fpath

    # 3. Fallback: first candidate
    return all_imgs[0][0], all_imgs[0][1]

def clear_seedance_image(driver) -> bool:
    """Removes all currently attached reference images from Dreamina composer."""
    try:
        total_removed = 0
        for attempt in range(3):
            res = driver.execute_script("""
                let removedCount = 0;
                // Tier 1: Native omniReferenceManager API via React Fiber
                try {
                    const visibleEl = Array.from(document.querySelectorAll('.references-Rwg9Ir, [class*="references-"]'))
                                          .find(el => el.getBoundingClientRect().width > 0 && !el.closest('[class*="record"]')) || 
                                      document.querySelector('div.tiptap.ProseMirror');
                    const fKey = visibleEl ? Object.keys(visibleEl).find(k => k.startsWith('__reactFiber')) : null;
                    let f = fKey ? visibleEl[fKey] : null;
                    let vgm = null;
                    while (f) {
                        if (f.memoizedProps?.service?.videoGeneratorManager) {
                            vgm = f.memoizedProps.service.videoGeneratorManager;
                            break;
                        }
                        f = f.return;
                    }
                    const mgr = vgm?.omniReferenceManager;
                    if (mgr) {
                        const refs = mgr._dataStore?.references || [];
                        const count = refs.length;
                        if (count > 0) {
                            if (typeof mgr.resetData === 'function') {
                                mgr.resetData();
                                removedCount = count;
                            } else if (typeof mgr.removeReferenceResources === 'function') {
                                const ids = refs.map(r => r.id).filter(Boolean);
                                mgr.removeReferenceResources(ids);
                                removedCount = count;
                            }
                        }
                    }
                } catch(e) {
                    console.warn('VGM clear error:', e);
                }

                // Tier 2: DOM remove buttons inside reference items (only if Tier 1 did not clear)
                if (removedCount === 0) {
                    const composerRef = document.querySelector('[data-content-generator-references="true"], .references-Rwg9Ir, [class*="references-"]');
                    const removeButtons = composerRef ? Array.from(composerRef.querySelectorAll(
                        '[class*="remove-button-container"], [class*="remove-button"], [data-reference-remove-button="true"], .remove-button-container-gGjINO'
                    )).filter(b => {
                        const r = b.getBoundingClientRect();
                        return r.width > 0 && r.height > 0;
                    }) : [];

                    for (const btn of removeButtons) {
                        const pKey = Object.keys(btn).find(k => k.startsWith('__reactProps'));
                        if (pKey && btn[pKey] && typeof btn[pKey].onClick === 'function') {
                            btn[pKey].onClick({ stopPropagation: () => {}, preventDefault: () => {} });
                            removedCount++;
                        } else if (typeof btn.click === 'function') {
                            btn.click();
                            removedCount++;
                        }
                    }
                }

                // Tier 3: Verify remaining references in both VGM store and DOM
                let remainingVgm = 0;
                try {
                    const visibleEl = Array.from(document.querySelectorAll('.references-Rwg9Ir, [class*="references-"]'))
                                          .find(el => el.getBoundingClientRect().width > 0 && !el.closest('[class*="record"]')) || 
                                      document.querySelector('div.tiptap.ProseMirror');
                    const fKey = visibleEl ? Object.keys(visibleEl).find(k => k.startsWith('__reactFiber')) : null;
                    let f = fKey ? visibleEl[fKey] : null;
                    while (f) {
                        if (f.memoizedProps?.service?.videoGeneratorManager) {
                            const mgr = f.memoizedProps.service.videoGeneratorManager.omniReferenceManager;
                            remainingVgm = (mgr?._dataStore?.references || []).length;
                            break;
                        }
                        f = f.return;
                    }
                } catch(e) {}

                const composerRefs = Array.from(document.querySelectorAll('.references-Rwg9Ir, [class*="references-"]'))
                                          .filter(el => {
                                              const r = el.getBoundingClientRect();
                                              return r.width > 0 && r.top > 0 && !el.closest('[class*="record"]');
                                          });
                const domImgs = composerRefs.flatMap(c => Array.from(c.querySelectorAll('img')))
                                            .filter(img => img.getBoundingClientRect().width > 10);

                return {
                    removedCount,
                    remainingCount: Math.max(remainingVgm, domImgs.length)
                };
            """)

            time.sleep(0.4)
            rem_count = res.get("remainingCount", 0) if isinstance(res, dict) else 0
            rem_removed = res.get("removedCount", 0) if isinstance(res, dict) else 0
            total_removed += rem_removed

            if rem_count == 0:
                if total_removed > 0:
                    log(f"[Seedance] 🗑️ นำรูปภาพอ้างอิงทั้งหมด ({total_removed} รูป) ออกเรียบร้อยแล้ว")
                else:
                    log("[Seedance] 🗑️ ไม่มีรูปภาพอ้างอิงค้างอยู่บน Dreamina")
                return True

            time.sleep(0.4)

        log(f"[Seedance] ⚠️ ยังมีรูปภาพอ้างอิงเหลืออยู่ {rem_count} รูปบน Dreamina")
        return False

    except Exception as e:
        log(f"[Seedance] ⚠️ ข้อผิดพลาดขณะลบรูปภาพ: {e}")
        return False

def clear_seedance_prompt(driver) -> bool:
    """Clears prompt text from ProseMirror editor on Dreamina."""
    try:
        cleared = driver.execute_script("""
        const editor = document.querySelector('div.tiptap.ProseMirror[contenteditable="true"]') ||
                       document.querySelector('div.tiptap.ProseMirror');
        if (editor) {
            // 1. TipTap API
            if (editor.editor && typeof editor.editor.commands?.setContent === 'function') {
                editor.editor.commands.setContent('');
            } else if (editor.editor && typeof editor.editor.commands?.clearContent === 'function') {
                editor.editor.commands.clearContent();
            }

            // 2. ProseMirror internal view transaction
            if (editor.pmViewDesc && editor.pmViewDesc.view) {
                try {
                    const view = editor.pmViewDesc.view;
                    const tr = view.state.tr;
                    tr.delete(0, view.state.doc.content.size);
                    view.dispatch(tr);
                } catch(e) {}
            }

            // 3. Selection delete
            editor.focus();
            const sel = window.getSelection();
            const range = document.createRange();
            range.selectNodeContents(editor);
            sel.removeAllRanges();
            sel.addRange(range);
            document.execCommand('delete', false, null);

            // 4. Force empty paragraph if text still remains
            if (editor.innerText && editor.innerText.trim() !== '') {
                editor.innerHTML = '<p></p>';
            }

            editor.dispatchEvent(new Event('input', { bubbles: true }));
            editor.dispatchEvent(new Event('change', { bubbles: true }));
            return true;
        }
        return false;
        """)
        time.sleep(0.3)
        if cleared:
            log("[Seedance] 🗑️ ลบข้อความ Prompt บน Dreamina เรียบร้อยแล้ว")
        return bool(cleared)
    except Exception as e:
        log(f"[Seedance] ⚠️ ข้อผิดพลาดขณะเคลียร์ Prompt: {e}")
        return False

def clear_seedance_image_and_prompt(driver) -> dict[str, bool]:
    """Clears both reference image and prompt text on Dreamina."""
    img_cleared = clear_seedance_image(driver)
    prompt_cleared = clear_seedance_prompt(driver)
    return {"image_cleared": img_cleared, "prompt_cleared": prompt_cleared}

def ensure_clean_composer(driver) -> dict[str, Any]:
    """
    Pre-flight inspection: Checks if prompt editor or reference image area has leftover content.
    If not empty, clears them completely before proceeding.
    """
    has_prompt = driver.execute_script("""
        const editor = document.querySelector('div.tiptap.ProseMirror');
        if (!editor) return false;
        if (editor.classList.contains('is-editor-empty')) return false;
        const text = editor.innerText.trim();
        const hasTags = editor.querySelectorAll('.node-reference-mention-tag, [class*="mention"]').length > 0;
        return text.length > 0 || hasTags;
    """)

    has_images = driver.execute_script("""
        const imgs = Array.from(document.querySelectorAll('img.image-DAOzUW, [class*="reference"] img')).filter(img => {
            const r = img.getBoundingClientRect();
            return r.top > 500 && r.height > 5;
        });
        return imgs.length > 0;
    """)

    cleared_prompt = False
    cleared_images = False

    if has_images:
        log("[Seedance] 🔍 ตรวจพบรูปภาพเดิมค้างอยู่ในช่อง -> กำลังล้างรูปภาพออก...")
        clear_seedance_image(driver)
        cleared_images = True
        time.sleep(0.3)

    if has_prompt:
        log("[Seedance] 🔍 ตรวจพบข้อความ/แท็กเดิมค้างอยู่ในกล่องข้อความ -> กำลังล้างข้อความออก...")
        clear_seedance_prompt(driver)
        cleared_prompt = True
        time.sleep(0.3)

    was_clean = (not has_prompt and not has_images)
    if was_clean:
        log("[Seedance] 🧼 ตรวจสอบความสะอาด: ช่องข้อความและรูปภาพว่างเปล่า พร้อมใช้งาน")

    return {
        "ok": True,
        "had_prompt": bool(has_prompt),
        "had_images": bool(has_images),
        "cleared_prompt": cleared_prompt,
        "cleared_images": cleared_images,
        "was_clean": was_clean
    }

def wait_for_seedance_upload_and_button_ready(driver, min_wait: float = 5.0, max_timeout: float = 30.0) -> bool:
    """
    Waits after attaching reference image(s):
    1. Waits at least min_wait seconds (default 5.0s) to allow image processing and upload.
    2. Polls Dreamina DOM to check if the reference thumbnail or Generate button is still spinning/loading.
    3. Waits until all loading spinners disappear and the button is ready.
    """
    log(f"[Seedance] ⏳ รอรูปภาพอัปโหลดและประมวลผลบน Dreamina อย่างน้อย {min_wait:.0f} วินาที...")
    start_t = time.time()

    # Minimum wait (5 seconds) with force-stop responsiveness
    while time.time() - start_t < min_wait:
        if is_seedance_stopped():
            return False
        time.sleep(0.5)

    # Poll until reference image spinners and button spinning indicators disappear
    last_log_t = time.time()
    while time.time() - start_t < max_timeout:
        if is_seedance_stopped():
            return False

        try:
            status = driver.execute_script("""
                const composerRefContainer = document.querySelector('[data-content-generator-references="true"]') ||
                                              document.querySelector('.references-Rwg9Ir, [class*="references-"]') ||
                                              document.querySelector('div[class*="content-generator-references"]');
                let refSpinners = [];
                if (composerRefContainer) {
                    refSpinners = Array.from(composerRefContainer.querySelectorAll(
                        '[class*="spin"], [class*="loading"], .spin-biqUgp, .loading-aAPnJQ, .lottie-player-o8evZm'
                    )).filter(el => {
                        const r = el.getBoundingClientRect();
                        return r.width > 0 && r.height > 0;
                    });
                } else {
                    refSpinners = Array.from(document.querySelectorAll(
                        '[class*="reference-item"] [class*="spin"], [class*="reference-item"] [class*="loading"]'
                    )).filter(el => {
                        const r = el.getBoundingClientRect();
                        return r.width > 0 && r.height > 0;
                    });
                }

                const submitButtons = Array.from(document.querySelectorAll('button[class*="submit-button"], button.submit-button-IG_OEx'));
                const activeSubmitBtn = submitButtons.find(b => {
                    const cls = b.className || '';
                    const isCollapsed = cls.includes('collapsed');
                    const r = b.getBoundingClientRect();
                    return !isCollapsed && r.width > 0 && r.height > 0;
                });

                const btnSpinning = activeSubmitBtn ? (
                    activeSubmitBtn.classList.contains('lv-btn-loading') ||
                    activeSubmitBtn.classList.contains('loading') ||
                    !!activeSubmitBtn.querySelector('[class*="loading"], [class*="spin"], svg.lv-icon-loading, .lottie-player-o8evZm')
                ) : false;

                return {
                    refSpinning: refSpinners.length > 0,
                    btnSpinning: btnSpinning
                };
            """)
        except Exception:
            status = {}

        ref_spinning = status.get("refSpinning", False)
        btn_spinning = status.get("btnSpinning", False)

        if not ref_spinning and not btn_spinning:
            elapsed = time.time() - start_t
            log(f"[Seedance] ✅ รูปภาพอัปโหลดเสร็จสมบูรณ์ และปุ่ม Generate หยุดหมุนพร้อมทำงานแล้ว (ใช้เวลารอ {elapsed:.1f}s)")
            return True

        now = time.time()
        if now - last_log_t >= 2.0:
            elapsed = now - start_t
            if btn_spinning:
                log(f"[Seedance] ⏳ ปุ่ม Generate ยังคงหมุนรอโหลดอยู่... (รอมาแล้ว {elapsed:.1f}s)")
            elif ref_spinning:
                log(f"[Seedance] ⏳ รูปภาพยังคงอัปโหลดอยู่ (พบ spinner)... (รอมาแล้ว {elapsed:.1f}s)")
            last_log_t = now

        time.sleep(0.5)

    elapsed = time.time() - start_t
    log(f"[Seedance] ⚠️ ครบกำหนดเวลาตรวจสอบอัปโหลด ({elapsed:.1f}s) ดำเนินการขั้นตอนถัดไป...")
    return True


def set_seedance_images(driver, image_paths: list[str]) -> bool:
    """Uploads/attaches multiple images to Dreamina via React handler, synthetic drop, or file input."""
    import base64
    import mimetypes

    valid_paths = [p for p in image_paths if p and os.path.isfile(p)]
    if not valid_paths:
        log("[Seedance] ⚠️ ไม่มีไฟล์รูปภาพที่ถูกต้องสำหรับอัปโหลด")
        return False

    log(f"[Seedance] 🖼️ กำลังแนบรูปภาพ {len(valid_paths)} รูป: {', '.join([os.path.basename(p) for p in valid_paths])}...")

    # Clear existing images if any first
    clear_seedance_image(driver)
    time.sleep(0.4)

    # Tier 1: Check if direct input[type="file"] is already present in DOM
    try:
        file_inp = driver.execute_script("""
            return document.querySelector('[data-content-generator-references="true"] input[type="file"]') ||
                   document.querySelector('input.file-input-AykBQ0') ||
                   document.querySelector('.reference-upload-goGAYf input[type="file"]') ||
                   document.querySelector('input[type="file"][accept*="image"]');
        """)
        if file_inp:
            for idx, img_path in enumerate(valid_paths):
                file_inp.send_keys(os.path.abspath(img_path))
                time.sleep(0.5)
            log(f"[Seedance] 📤 แนบไฟล์ผ่าน input[type=file] สำเร็จ {len(valid_paths)} รูป")
            time.sleep(0.5)
            return True
    except Exception as e:
        log(f"[Seedance] Direct file input check notice: {e}")

    # Tier 2 & 3: React Fiber onChange handler or synthetic onDrop
    payload = []
    for p in valid_paths:
        mime = mimetypes.guess_type(p)[0] or "image/jpeg"
        try:
            with open(p, "rb") as f:
                payload.append({
                    "name": os.path.basename(p),
                    "mime": mime,
                    "b64": base64.b64encode(f.read()).decode("utf-8")
                })
        except Exception as read_err:
            log(f"[Seedance] ⚠️ ไม่สามารถอ่านไฟล์รูป {os.path.basename(p)}: {read_err}")

    if not payload:
        return False

    res = driver.execute_script("""
        const payload = arguments[0];
        if (!payload || payload.length === 0) return { ok: false, error: "Empty payload" };

        // Convert base64 payload to File objects
        const files = payload.map(item => {
            const byteChars = atob(item.b64);
            const byteNumbers = new Array(byteChars.length);
            for (let i = 0; i < byteChars.length; i++) {
                byteNumbers[i] = byteChars.charCodeAt(i);
            }
            const byteArray = new Uint8Array(byteNumbers);
            const blob = new Blob([byteArray], { type: item.mime });
            return new File([blob], item.name, { type: item.mime, lastModified: Date.now() });
        });

        // Find visible reference upload button/container
        const visibleEl = Array.from(document.querySelectorAll(".reference-upload-goGAYf, div[class*=reference-upload]"))
                               .find(el => el.getBoundingClientRect().width > 0);
        if (!visibleEl) {
            return { ok: false, error: "ไม่พบปุ่มอัปโหลดรูปภาพบนหน้าเว็บ Dreamina" };
        }

        // Method A: React Fiber onChange handler (invokes videoGeneratorManager.importResourcesFromLocal)
        const fiberKey = Object.keys(visibleEl).find(k => k.startsWith("__reactFiber") || k.startsWith("__reactInternalInstance"));
        let f = visibleEl[fiberKey];
        let targetFn = null;
        while (f) {
            if (f.memoizedProps && typeof f.memoizedProps.onChange === "function") {
                targetFn = f.memoizedProps.onChange;
                break;
            }
            f = f.return;
        }

        if (targetFn) {
            try {
                targetFn(files);
                return { ok: true, method: "react_fiber_onChange", count: files.length };
            } catch (err) {
                console.warn("React fiber onChange error:", err);
            }
        }

        // Method B: Synthetic Drag & Drop Event
        const propsKey = Object.keys(visibleEl).find(k => k.startsWith("__reactProps"));
        if (propsKey && visibleEl[propsKey] && typeof visibleEl[propsKey].onDrop === "function") {
            try {
                const dt = new DataTransfer();
                for (const file of files) dt.items.add(file);
                const fakeEvent = {
                    preventDefault: () => {},
                    stopPropagation: () => {},
                    dataTransfer: dt
                };
                visibleEl[propsKey].onDrop(fakeEvent);
                return { ok: true, method: "react_props_onDrop", count: files.length };
            } catch (err) {
                console.warn("React props onDrop error:", err);
            }
        }

        // Method C: Native DOM drop dispatch
        try {
            const dt = new DataTransfer();
            for (const file of files) dt.items.add(file);
            const dropEvt = new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt });
            visibleEl.dispatchEvent(dropEvt);
            return { ok: true, method: "dom_dispatch_drop", count: files.length };
        } catch (err) {
            return { ok: false, error: err.message };
        }
    """, payload)

    if not res or not res.get("ok"):
        log(f"[Seedance] ⚠️ แนบรูปภาพไม่สำเร็จ: {res.get('error') if res else 'Unknown error'}")
        return False

    log(f"[Seedance] 📤 แนบไฟล์ผ่าน {res.get('method')} สำเร็จ {res.get('count')} รูป")
    time.sleep(0.5)

    # Verify upload thumbnail count in composer
    img_count = driver.execute_script("""
        return Array.from(document.querySelectorAll('img.image-DAOzUW, [class*="reference"] img')).filter(img => {
            const r = img.getBoundingClientRect();
            return r.top > 500 && r.height > 5;
        }).length;
    """)

    log(f"[Seedance] ✅ แนบรูปภาพสำเร็จ {len(valid_paths)} รูป (แสดงบนเว็บ {img_count} รูป)")
    return True

def set_seedance_image(driver, image_path: str) -> bool:
    """Uploads/attaches a single image to Dreamina."""
    if not image_path:
        return False
    return set_seedance_images(driver, [image_path])

def get_animation_prompt_files(folder_path: str) -> list[str]:
    """
    Returns list of animation prompt file names inside folder_path.
    Matches files with 'prompt' in filename ending in .md, .txt, or .markdown.
    If none matched, falls back to markdown files excluding captions.
    """
    if not folder_path or not os.path.isdir(folder_path):
        return []
    try:
        entries = sorted(os.listdir(folder_path))
    except Exception:
        return []

    prompt_files = [
        f for f in entries
        if not f.startswith('.')
        and f.lower().endswith(('.md', '.txt', '.markdown'))
        and 'prompt' in f.lower()
    ]
    if prompt_files:
        return prompt_files

    return [
        f for f in entries
        if not f.startswith('.')
        and f.lower().endswith(('.md', '.txt', '.markdown'))
        and not f.lower().startswith('caption')
    ]

def get_seedance_subfolders_summary(
    main_folder: str,
    subfolders_str: str = "",
    prompt_files_str: str = ""
) -> dict[str, Any]:
    """
    Scans subfolders in main_folder and counts animation prompt files in each subfolder.
    Supports filtering by subfolder numbers and/or individual prompt file numbers (e.g. '2-3', '1:2-3', '1_2-3').
    """
    if not main_folder or not os.path.isdir(main_folder):
        return {
            "ok": False,
            "error": f"ไม่พบโฟลเดอร์หลัก: {main_folder}",
            "total_folders": 0,
            "total_prompt_files": 0,
            "folders": []
        }

    filter_data = parse_seedance_filter(subfolders_str, prompt_files_str)
    folder_targets = filter_data["folder_targets"]
    folder_file_map = filter_data["folder_file_map"]
    raw_numbers = filter_data["raw_numbers"]

    all_subdirs = []

    try:
        entries = sorted(os.listdir(main_folder))
    except Exception as ex:
        return {
            "ok": False,
            "error": f"ไม่สามารถเข้าถึงโฟลเดอร์: {ex}",
            "total_folders": 0,
            "total_prompt_files": 0,
            "folders": []
        }

    for entry in entries:
        full_path = os.path.join(main_folder, entry)
        if os.path.isdir(full_path) and not entry.startswith('.'):
            num = extract_leading_number(entry)
            if folder_targets:
                if num is not None and num in folder_targets:
                    all_subdirs.append((num, entry, full_path))
            else:
                all_subdirs.append((num if num is not None else 999999, entry, full_path))

    is_leaf = False
    # If main_folder has no subdirectories, check if main_folder itself has prompt files
    if not all_subdirs:
        direct_files = get_animation_prompt_files(main_folder)
        if direct_files:
            base_name = os.path.basename(main_folder.rstrip(os.sep))
            num = extract_leading_number(base_name)
            all_subdirs.append((num if num is not None else 999999, base_name, main_folder))
            is_leaf = True
        else:
            subdirs_present = [e for e in entries if os.path.isdir(os.path.join(main_folder, e)) and not e.startswith('.')]
            if len(subdirs_present) == 1:
                single_entry = subdirs_present[0]
                num = extract_leading_number(single_entry)
                all_subdirs.append((num if num is not None else 999999, single_entry, os.path.join(main_folder, single_entry)))
                is_leaf = True

    # Sort numerically by leading number then name
    all_subdirs.sort(key=lambda x: (x[0] is None, x[0], x[1]))

    folder_summaries = []
    total_prompt_files = 0

    for num, sub_name, sub_path in all_subdirs:
        files = get_animation_prompt_files(sub_path)
        allowed = folder_file_map.get(num) if num is not None else None
        if allowed is None and is_leaf and raw_numbers:
            allowed = set(raw_numbers)

        if allowed is not None:
            filtered_files = []
            for p_pos, f in enumerate(files, 1):
                f_idx = extract_prompt_file_index(f, fallback_idx=p_pos)
                if f_idx in allowed:
                    filtered_files.append(f)
            files = filtered_files

        count = len(files)
        total_prompt_files += count
        folder_summaries.append({
            "name": sub_name,
            "num": num if num != 999999 else None,
            "path": sub_path,
            "prompt_file_count": count,
            "prompt_files": files
        })

    return {
        "ok": True,
        "main_folder": main_folder,
        "subfolders_filter": subfolders_str,
        "prompt_files_filter": prompt_files_str,
        "total_folders": len(folder_summaries),
        "total_prompt_files": total_prompt_files,
        "folders": folder_summaries
    }

def scan_seedance_folders(
    main_folder: str,
    subfolders_str: str = "",
    image_mode: str = "none",
    character_sheet_path: str = "",
    image_subfolder: str = "images",
    prompt_files_str: str = ""
) -> dict[str, Any]:
    """
    Scans main folder, filters subfolders by numbers/ranges,
    and locates markdown prompt files containing 'prompt' (case-insensitive) in filename.
    Also detects images based on image_mode: 'subfolder', 'character_sheet', or 'none'.
    In 'subfolder' mode, searches for images in the folder named image_subfolder (default: 'images').
    Supports selecting specific prompt files via '2-3', '1:2-3', '1_2-3', or prompt_files_str.
    """
    if not main_folder or not os.path.isdir(main_folder):
        raise ValueError(f"ไม่พบโฟลเดอร์หลัก: {main_folder}")

    filter_data = parse_seedance_filter(subfolders_str, prompt_files_str)
    folder_targets = filter_data["folder_targets"]
    folder_file_map = filter_data["folder_file_map"]
    raw_numbers = filter_data["raw_numbers"]

    all_subdirs = []

    for entry in sorted(os.listdir(main_folder)):
        full_path = os.path.join(main_folder, entry)
        if os.path.isdir(full_path) and not entry.startswith('.'):
            num = extract_leading_number(entry)
            if folder_targets:
                if num is not None and num in folder_targets:
                    all_subdirs.append((num, entry, full_path))
            else:
                all_subdirs.append((num if num is not None else 999999, entry, full_path))

    is_leaf = False
    # If main_folder has no subdirectories, check if main_folder itself has prompt files
    if not all_subdirs:
        direct_files = get_animation_prompt_files(main_folder)
        if direct_files:
            base_name = os.path.basename(main_folder.rstrip(os.sep))
            num = extract_leading_number(base_name)
            all_subdirs.append((num if num is not None else 999999, base_name, main_folder))
            is_leaf = True
        else:
            subdirs_present = [e for e in sorted(os.listdir(main_folder)) if os.path.isdir(os.path.join(main_folder, e)) and not e.startswith('.')]
            if len(subdirs_present) == 1:
                single_entry = subdirs_present[0]
                num = extract_leading_number(single_entry)
                all_subdirs.append((num if num is not None else 999999, single_entry, os.path.join(main_folder, single_entry)))
                is_leaf = True

    # Sort numerically by leading number then name
    all_subdirs.sort(key=lambda x: (x[0] is None, x[0], x[1]))

    items = []
    global_id = 0
    for idx, (_, sub_name, sub_path) in enumerate(all_subdirs, 1):
        num = extract_leading_number(sub_name)

        # 1. Find animation prompt files
        all_prompt_files = get_animation_prompt_files(sub_path)
        if not all_prompt_files:
            for fname in sorted(os.listdir(sub_path)):
                if fname.lower().endswith('.md') and not fname.startswith('.'):
                    all_prompt_files = [fname]
                    break

        total_in_folder = len(all_prompt_files) if all_prompt_files else 1

        allowed = folder_file_map.get(num) if num is not None else None
        if allowed is None and is_leaf and raw_numbers:
            allowed = set(raw_numbers)

        prompt_targets = []
        if all_prompt_files:
            for p_pos, pf in enumerate(all_prompt_files, 1):
                f_idx = extract_prompt_file_index(pf, fallback_idx=p_pos)
                if allowed is None or f_idx in allowed:
                    prompt_targets.append((pf, f_idx))
        else:
            prompt_targets = [(None, 1)]

        # 2. Image Detection: Always scan subfolder images so UI or batch mode can access them
        subfolder_imgs = find_all_images_in_folder(sub_path, subfolder_name=image_subfolder)
        subfolder_image_files = [item[0] for item in subfolder_imgs]
        subfolder_image_paths = [item[1] for item in subfolder_imgs]

        image_files = []
        image_paths = []
        image_file = None
        image_path = None
        has_image = False

        if image_mode == "subfolder":
            if subfolder_imgs:
                image_files = subfolder_image_files
                image_paths = subfolder_image_paths
                image_file = ", ".join(image_files) if len(image_files) <= 2 else f"{len(image_files)} รูป ({', '.join(image_files[:2])}...)"
                image_path = image_paths[0]
                has_image = True
        elif image_mode == "character_sheet":
            if character_sheet_path and os.path.isfile(character_sheet_path):
                char_name = os.path.basename(character_sheet_path)
                image_files = [char_name]
                image_paths = [character_sheet_path]
                image_file = char_name
                image_path = character_sheet_path
                has_image = True
        # If "none", image_files and image_paths remain empty

        for prompt_file, p_idx in prompt_targets:
            global_id += 1
            prompt_path = os.path.join(sub_path, prompt_file) if prompt_file else None
            prompt_text = ""

            if prompt_path and os.path.isfile(prompt_path):
                try:
                    with open(prompt_path, 'r', encoding='utf-8', errors='ignore') as f:
                        prompt_text = f.read().strip()
                except Exception as ex:
                    log(f"[Seedance Scan] Warning: Cannot read {prompt_path}: {ex}")

            p_base = os.path.splitext(prompt_file)[0] if prompt_file else ""
            prompt_len = len(prompt_text)
            is_over_4000 = prompt_len > 4000

            # Check if this specific video file already exists on disk
            local_candidates = []
            if p_base:
                local_candidates.append(os.path.join(sub_path, f"{p_base}.mp4"))
            if total_in_folder > 1:
                local_candidates.append(os.path.join(sub_path, f"{sub_name}_{p_idx}.mp4"))
                local_candidates.append(os.path.join(sub_path, f"{sub_name}-{p_idx}.mp4"))
                if p_idx == 1:
                    local_candidates.append(os.path.join(sub_path, f"{sub_name}.mp4"))
            else:
                local_candidates.append(os.path.join(sub_path, f"{sub_name}.mp4"))

            local_mp4 = next((p for p in local_candidates if (p and os.path.isfile(p))), None)
            local_video_exists = bool(local_mp4)
            local_video_size_mb = round(os.path.getsize(local_mp4) / (1024 * 1024), 1) if local_video_exists else 0

            display_sub_name = f"{sub_name} [{p_idx}/{total_in_folder}] {prompt_file}" if total_in_folder > 1 else sub_name

            item_dur = detect_clip_duration(
                prompt_file=prompt_file or "",
                prompt_text=prompt_text or "",
                subfolder_name=sub_name or "",
                fallback=15
            )

            items.append({
                "id": global_id,
                "num": num,
                "sub_index": p_idx,
                "total_prompts": total_in_folder,
                "checked": True if (prompt_file and prompt_text) else False,
                "subfolder_name": sub_name,
                "display_name": display_sub_name,
                "subfolder_path": sub_path,
                "prompt_file": prompt_file or "ไม่พบไฟล์ prompt (.md)",
                "prompt_base_name": p_base,
                "prompt_path": prompt_path or "",
                "prompt_text": prompt_text,
                "prompt_length": prompt_len,
                "duration": item_dur,
                "is_over_4000": is_over_4000,
                "has_prompt": bool(prompt_file and prompt_text),
                "prompt_files": all_prompt_files,
                "prompt_file_count": len(all_prompt_files),
                "local_video_exists": local_video_exists,
                "local_video_path": local_mp4,
                "local_video_size_mb": local_video_size_mb,
                "image_mode": image_mode,
                "image_subfolder": image_subfolder,
                "image_file": image_file or "",
                "image_path": image_path or "",
                "image_files": image_files,
                "image_paths": image_paths,
                "subfolder_image_files": subfolder_image_files,
                "subfolder_image_paths": subfolder_image_paths,
                "has_image": has_image,
                "status": "ready" if (prompt_file and prompt_text) else "warning"
            })


    # Float items exceeding 4000 characters to the top, while maintaining numerical order within each group
    items.sort(key=lambda x: (
        not (len(x.get("prompt_text", "")) > 4000),
        x["num"] is None,
        x["num"] if x["num"] is not None else 999999,
        x["subfolder_name"],
        x.get("sub_index", 1)
    ))

    return {
        "ok": True,
        "total": len(items),
        "total_folders": len(all_subdirs),
        "valid_count": sum(1 for i in items if i["has_prompt"]),
        "over_4000_count": sum(1 for i in items if len(i.get("prompt_text", "")) > 4000),
        "items": items
    }

def fast_poll(driver, js_condition: str, timeout: float = 15.0, poll_interval: float = 0.2):
    """Executes a JS condition repeatedly until it returns a truthy value or timeout expires."""
    start = time.time()
    while time.time() - start < timeout:
        if is_seedance_stopped():
            raise RuntimeError("🛑 Force Stop: ผู้ใช้สั่งหยุดการทำงาน")
        try:
            res = driver.execute_script(js_condition)
            if res:
                return res
        except Exception:
            pass
        time.sleep(poll_interval)
    return None

def set_seedance_model(driver, model_key: str = "fast") -> str:
    """Selects model on Dreamina: 'mini', 'fast', '2.0', '2.5'."""
    key = (model_key or "fast").lower().strip()
    log(f"[Seedance] กำลังตั้งค่าโมเดลเป็น '{model_key}'...")

    # 1. Check current label
    current_label = driver.execute_script("""
        const l = document.querySelector('.toolbar-settings-content-XnYpIP .model-label-hyJIeF') ||
                  Array.from(document.querySelectorAll('.model-label-hyJIeF')).find(e => e.getBoundingClientRect().width > 0);
        return l ? l.innerText.trim() : '';
    """)
    if key in ("fast", "seedance 2.0 fast") and "2.0 Fast" in current_label:
        log(f"[Seedance] ✅ โมเดลตั้งเป็น '{current_label}' อยู่แล้ว")
        return current_label

    # 2. Click view selector of the specific Seedance model select element
    opened = driver.execute_script("""
        const modelSelect = Array.from(document.querySelectorAll('.toolbar-settings-content-XnYpIP .select-dij5qW')).find(el => {
            const t = el.innerText || '';
            return t.includes('Seedance') || t.includes('Mini') || t.includes('Fast') || t.includes('2.0') || t.includes('2.5');
        });
        if (!modelSelect) return false;
        const viewSelector = modelSelect.querySelector('.lv-select-view-selector') || modelSelect.querySelector('.model-label-hyJIeF') || modelSelect;
        viewSelector.click();
        return true;
    """)
    if not opened:
        raise RuntimeError("ไม่พบเมนูเลือกโมเดล (Model Selector) บนหน้าเว็บ Dreamina")
    time.sleep(0.5)

    # 3. Find and click target option
    res = driver.execute_script(r"""
        const key = arguments[0];
        const opts = Array.from(document.querySelectorAll('.lv-select-option, [role="option"]'));
        const target = opts.find(o => {
            const t = (o.innerText || '').toLowerCase();
            if (key === 'fast') return t.includes('seedance 2.0 fast') || (t.includes('2.0') && t.includes('fast'));
            if (key === 'mini') return t.includes('seedance 2.0 mini') || (t.includes('2.0') && t.includes('mini'));
            if (key === '2.0' || key === 'v2') return t.includes('seedance 2.0') && !t.includes('fast') && !t.includes('mini');
            if (key === '2.5') return t.includes('seedance 2.5');
            return t.includes(key);
        });
        if (target) {
            target.click();
            return (target.innerText || '').split('\n')[0];
        }
        return null;
    """, key)

    if not res:
        driver.execute_script("document.body.click();")
        raise RuntimeError(f"ไม่พบตัวเลือกโมเดล '{model_key}' ในรายการ")

    log(f"[Seedance] ✅ เลือกโมเดลสำเร็จ: {res}")
    time.sleep(0.4)
    return res

def set_seedance_aspect_ratio(driver, ratio_target: str = "9:16") -> bool:
    """Selects aspect ratio: '9:16', '16:9', '1:1', '4:3', '3:4', '21:9'."""
    target = (ratio_target or "9:16").strip()
    log(f"[Seedance] กำลังตั้งค่าอัตราส่วนภาพเป็น '{target}'...")

    from selenium.webdriver.common.by import By
    ratio_btns = [b for b in driver.find_elements(By.CSS_SELECTOR, ".toolbar-settings-content-XnYpIP button, [class*='toolbar-settings'] button, button") if ("16:9" in (b.get_attribute("innerText") or b.text or "") or "9:16" in (b.get_attribute("innerText") or b.text or "") or "1:1" in (b.get_attribute("innerText") or b.text or "") or "4:3" in (b.get_attribute("innerText") or b.text or "")) and (b.size.get("width", 0) > 0 or b.is_displayed())]
    if not ratio_btns:
        raise RuntimeError("ไม่พบปุ่มเลือกอัตราส่วน (Aspect Ratio Button)")
    btn = ratio_btns[0]
    btn_text = (btn.get_attribute("innerText") or btn.text or "").strip()
    if target in btn_text:
        log(f"[Seedance] ✅ อัตราส่วนภาพตั้งเป็น '{target}' อยู่แล้ว")
        return True

    # Open popover
    driver.execute_script("arguments[0].click();", btn)
    time.sleep(0.4)

    # Click ratio in popover
    selected = driver.execute_script("""
    const target = arguments[0].trim();
    const labels = Array.from(document.querySelectorAll('.lv-popover-content label, label.lv-radio, input[type="radio"], [role="radiogroup"] label, [role="dialog"] *'));
    for (const el of labels) {
        const t = (el.innerText || '').trim();
        if (t === target || el.value === target) {
            (el.tagName === 'INPUT' ? el.closest('label') || el : el).click();
            return true;
        }
    }
    return false;
    """, target)

    time.sleep(0.2)
    # Click same button again to fold the popover down cleanly
    driver.execute_script("arguments[0].click();", btn)
    if not selected:
        raise RuntimeError(f"ไม่พบตัวเลือกอัตราส่วน '{target}' ใน Popover")

    log(f"[Seedance] ✅ เลือกอัตราส่วนสำเร็จ: {target} (พับเมนูปิดเรียบร้อย)")
    time.sleep(0.4)
    return True

def set_seedance_duration(driver, duration_seconds: int = 15) -> bool:
    """Selects duration: 5, 10, 15."""
    target_sec = str(duration_seconds or 15).strip()
    log(f"[Seedance] กำลังตั้งค่าระยะเวลาวิดีโอเป็น {target_sec}s...")

    from selenium.webdriver.common.by import By
    dur_btns = [b for b in driver.find_elements(By.CSS_SELECTOR, ".toolbar-settings-content-XnYpIP button, [class*='toolbar-settings'] button, button") if "s" in (b.get_attribute("innerText") or b.text or "") and any(c.isdigit() for c in (b.get_attribute("innerText") or b.text or "")) and (b.size.get("width", 0) > 0 or b.is_displayed())]
    if not dur_btns:
        raise RuntimeError("ไม่พบปุ่มเลือกระยะเวลา (Duration Button)")
    btn = dur_btns[0]
    btn_text = (btn.get_attribute("innerText") or btn.text or "").strip()
    if f"{target_sec}s" in btn_text or (btn_text == target_sec):
        log(f"[Seedance] ✅ ระยะเวลาตั้งเป็น '{btn_text}' อยู่แล้ว")
        return True

    # Open popover
    driver.execute_script("arguments[0].click();", btn)
    time.sleep(0.4)

    # Click duration tick button inside popover (matches tick-button-lu_pEe or any tick-button)
    clicked = driver.execute_script("""
    const target = arguments[0];
    const ticks = Array.from(document.querySelectorAll('button[class*="tick-button"], [class*="tick-label"], .lv-popover-content button'));
    const matched = ticks.find(el => (el.innerText || '').trim() === target || (el.innerText || '').trim() === target + 's');
    if (matched) {
        matched.click();
        return true;
    }
    return false;
    """, target_sec)

    time.sleep(0.2)
    # Click same button again to fold the popover down cleanly
    driver.execute_script("arguments[0].click();", btn)
    if not clicked:
        raise RuntimeError(f"ไม่พบตัวเลือกระยะเวลา '{target_sec}s' ใน Popover")
    log(f"[Seedance] ✅ เลือกระยะเวลาสำเร็จ: {target_sec}s")
    time.sleep(0.4)
    return True
def resolve_and_prepare_seedance_prompt(prompt_text: str, search_dirs: list[str]) -> tuple[str, list[str]]:
    """
    Parses standard reference headers from prompt_text:
      - @img1 = Orange Cat: ...
      - @img1 is Orange Cat, ...
    Searches for matching image files (.png/.jpg/.webp) in search_dirs.
    Replaces @imgX with @<BaseName> in the prompt body.
    Returns: (cleaned_prompt_with_names, resolved_image_paths)
    """
    import re

    # ตรวจจับเฉพาะตัวเชื่อม '=' เท่านั้น ป้องกันความสับสนจากคำอื่น
    pattern = r"^[\s\-\*]*@img(\d+)\s*=\s*([^,:\n]+)"
    mapping = {}
    for line in prompt_text.splitlines():
        m = re.search(pattern, line)
        if m:
            idx = m.group(1)
            raw_name = m.group(2).strip()
            clean_name = re.sub(r"^(the|a|an)\s+", "", raw_name, flags=re.IGNORECASE).strip()
            mapping[f"@img{idx}"] = (clean_name, raw_name)

    all_files = []
    for d in search_dirs:
        if d and os.path.isdir(d):
            for f in os.listdir(d):
                if f.lower().endswith((".png", ".jpg", ".jpeg", ".webp")):
                    all_files.append((f, os.path.join(d, f)))

    resolved_paths = []
    resolved_tags = {}
    missing_assets = []
    for tag, (clean_name, raw_name) in mapping.items():
        clean_lower = clean_name.lower()
        raw_lower = raw_name.lower()

        # 1. ตรงกับ Base Name พอดี (Case-insensitive)
        match = next((path for fname, path in all_files if os.path.splitext(fname)[0].strip().lower() == clean_lower), None)
        if not match:
            # 2. ตรงกับชื่อดิบพอดี
            match = next((path for fname, path in all_files if os.path.splitext(fname)[0].strip().lower() == raw_lower), None)
        if not match:
            # 3. ตรวจสอบชื่อเต็มในไฟล์ (เช่น 'Garden Pond Lawn' อยู่ใน 'Location - Garden Pond Lawn.png')
            match = next((path for fname, path in all_files if clean_lower in os.path.splitext(fname)[0].strip().lower()), None)

        if match:
            base_name = os.path.splitext(os.path.basename(match))[0]
            if match not in resolved_paths:
                resolved_paths.append(match)
            resolved_tags[tag] = base_name
        else:
            missing_assets.append(f"{tag} ({raw_name})")

    # กฎเหล็ก: หากหาไฟล์ใดไฟล์หนึ่งไม่พบ ต้องหยุดทันที ห้ามดำเนินการต่อเด็ดขาดเพื่อป้องกันการแนบรูปผิด
    if missing_assets:
        error_msg = f"❌ ขาดไฟล์รูปภาพอ้างอิง: {', '.join(missing_assets)} ระบบหยุดทำงานทันทีเพื่อป้องกันการแนบรูปภาพผิด กรุณาสร้างไฟล์ให้ครบก่อน"
        log(f"[Seedance] {error_msg}")
        raise FileNotFoundError(error_msg)

    # Replace @imgX with @<BaseName> in prompt text
    processed_prompt = prompt_text
    for tag, base_name in resolved_tags.items():
        processed_prompt = re.sub(re.escape(tag) + r"\b", f"@{base_name}", processed_prompt)

    # Filter out markdown title `# Direct 15s Animation Prompt ...` if present
    lines = processed_prompt.splitlines()
    filtered_lines = []
    for l in lines:
        if l.startswith("# ") and "prompt" in l.lower():
            continue
        filtered_lines.append(l)
    final_prompt = "\n".join(filtered_lines).strip()

    return final_prompt, resolved_paths

def set_seedance_prompt_with_mentions(driver, prompt_text: str, image_paths: list[str] = None) -> bool:
    """
    Inserts native mention chips via DOM click on li.lv-select-option (zero Enter keys),
    then safely appends the prompt text.
    """
    clear_seedance_prompt(driver)
    time.sleep(0.3)

    # 1. Native mention tags via DOM click
    if image_paths:
        driver.execute_async_script("""
            const done = arguments[arguments.length - 1];
            const targetNames = arguments[0];
            const editor = document.querySelector("div.tiptap.ProseMirror");
            if (!editor) { done(false); return; }

            const sel = window.getSelection();

            (async () => {
                for (const name of targetNames) {
                    editor.focus();
                    sel.selectAllChildren(editor);
                    sel.collapseToEnd();

                    const btns = Array.from(document.querySelectorAll("button[class*=toolbar-button]"));
                    const atBtn = btns.find(b => b.innerText.trim() === "");
                    if (!atBtn) continue;
                    atBtn.click();

                    let popup = null;
                    for (let i = 0; i < 20; i++) {
                        popup = document.querySelector(".lv-select-popup-inner");
                        if (popup && popup.querySelectorAll(".lv-select-option").length > 0) break;
                        await new Promise(r => setTimeout(r, 50));
                    }
                    if (!popup) continue;

                    const options = Array.from(popup.querySelectorAll(".lv-select-option"));
                    const target = options.find(o => o.innerText.toLowerCase().includes(name.toLowerCase()));
                    if (target) {
                        target.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, view: window }));
                        target.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true, view: window }));
                        target.click();
                        await new Promise(r => setTimeout(r, 250));

                        sel.selectAllChildren(editor);
                        sel.collapseToEnd();
                        document.execCommand("insertText", false, " ");
                        await new Promise(r => setTimeout(r, 50));
                    }
                }
                done(true);
            })();
        """, [os.path.splitext(os.path.basename(p))[0] for p in image_paths])
        time.sleep(0.3)

    # 2. Append prompt text safely via insertText (zero Enter keys)
    clean_prompt = (prompt_text or "").strip()
    if clean_prompt:
        driver.execute_script("""
            const textToInsert = arguments[0];
            const editor = document.querySelector("div.tiptap.ProseMirror");
            if (!editor) return false;
            editor.focus();

            const sel = window.getSelection();
            const range = document.createRange();
            range.selectNodeContents(editor);
            range.collapse(false);
            sel.removeAllRanges();
            sel.addRange(range);

            document.execCommand("insertText", false, "\\n" + textToInsert);
            editor.dispatchEvent(new Event("input", { bubbles: true }));
            return true;
        """, clean_prompt)
        time.sleep(0.3)

    log(f"[Seedance] ✅ สร้าง Native Mention Tags ผ่าน li.lv-select-option และวาง Prompt สำเร็จ ({len(clean_prompt)} ตัวอักษร)")
    return True




def set_seedance_prompt(driver, prompt_text: str, image_paths: Optional[list[str]] = None) -> bool:
    """
    Inserts prompt text into ProseMirror/TipTap editor cleanly.
    Automatically detects uploaded reference images on Dreamina and replaces
    @img1, @img2, @image1, @1 or character mentions with official Dreamina native
    reference-mention-tag nodes.
    """
    if not prompt_text or not prompt_text.strip():
        raise ValueError("ข้อความ Prompt ว่างเปล่า")

    clean_prompt = prompt_text.strip()
    log(f"[Seedance] กำลังวาง Prompt ({len(clean_prompt)} ตัวอักษร)...")

    # Locate visible editor (avoid hidden sizer measuring element)
    editor = fast_poll(driver, """
        const editors = Array.from(document.querySelectorAll('div.tiptap.ProseMirror[contenteditable="true"], [contenteditable="true"]'));
        return editors.find(el => {
            const r = el.getBoundingClientRect();
            const s = window.getComputedStyle(el);
            return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
        }) || editors[0] || null;
    """, timeout=10.0, poll_interval=0.2)

    if not editor:
        raise RuntimeError("ไม่พบกล่องข้อความ Prompt (ProseMirror Editor)")

    target_paths = image_paths or []

    res = driver.execute_script("""
    const cleanText = arguments[0];
    const targetPaths = arguments[1] || [];
    const editors = Array.from(document.querySelectorAll('div.tiptap.ProseMirror[contenteditable="true"], [contenteditable="true"]'));
    const editor = editors.find(el => {
        const r = el.getBoundingClientRect();
        const s = window.getComputedStyle(el);
        return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
    }) || editors[0];

    if (!editor) return false;
    editor.focus();

    const ed = editor.editor;
    const hasTagNode = ed && ed.schema && ed.schema.nodes["reference-mention-tag"];
    const hasMentionPattern = /(@img\\d+|@image\\d+|@\\d+)/i.test(cleanText);

    // 1. If no tags or no mention node supported, set plain text
    if (!hasTagNode || !hasMentionPattern) {
        let success = false;
        if (ed && typeof ed.commands?.setContent === 'function') {
            try {
                ed.commands.setContent(cleanText);
                success = true;
            } catch(e) {}
        }
        if (!success || !editor.innerText || editor.innerText.trim() === '') {
            try {
                const sel = window.getSelection();
                const range = document.createRange();
                range.selectNodeContents(editor);
                sel.removeAllRanges();
                sel.addRange(range);
                document.execCommand('delete', false, null);
                document.execCommand('insertText', false, cleanText);
            } catch(e) {
                editor.innerHTML = '<p>' + cleanText.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') + '</p>';
            }
        }
        editor.dispatchEvent(new Event('input', { bubbles: true }));
        editor.dispatchEvent(new Event('change', { bubbles: true }));
        return { method: "plain_text" };
    }

    // 2. Discover available uploaded references
    let refs = [];
    try {
        const visibleEl = document.querySelector(".references-Rwg9Ir, [class*='references-']") ||
                          document.querySelector("[data-content-generator-references=true]") ||
                          document.querySelector("div[class*=content-generator-references]") ||
                          document.querySelector("div.tiptap.ProseMirror");
        const fKey = visibleEl ? Object.keys(visibleEl).find(k => k.startsWith("__reactFiber")) : null;
        let f = fKey ? visibleEl[fKey] : null;
        let vgm = null;
        while (f) {
            if (f.memoizedProps?.service?.videoGeneratorManager) {
                vgm = f.memoizedProps.service.videoGeneratorManager;
                break;
            }
            f = f.return;
        }

        const rawList = vgm?.omniReferenceManager?._dataStore?.references ||
                        vgm?.data?.omniReference?.resources ||
                        vgm?.data?.referenceImages || [];

        refs = Array.from(rawList).map((r, i) => ({
            index: i + 1,
            id: r.id,
            name: (r.file?.name || r.name || "").replace(/\\.[^/.]+$/, "").trim()
        })).filter(r => r.id);
    } catch(e) {
        console.warn("Notice reading Dreamina references:", e);
    }

    // 3. Fallback: If refs empty, try reading DOM reference item elements
    if (refs.length === 0) {
        try {
            const domItems = Array.from(document.querySelectorAll("[class*=reference-item], [data-index]"));
            domItems.forEach((el, i) => {
                const fKey = Object.keys(el).find(k => k.startsWith("__reactFiber"));
                let f = el[fKey];
                while (f) {
                    if (f.memoizedProps && (f.memoizedProps.id || f.memoizedProps.resource?.id)) {
                        const id = f.memoizedProps.id || f.memoizedProps.resource?.id;
                        const name = f.memoizedProps.name || f.memoizedProps.resource?.name || `Image ${i+1}`;
                        refs.push({ index: i + 1, id: id, name: name });
                        break;
                    }
                    f = f.return;
                }
            });
        } catch(e) {}
    }

    // 4. Build comprehensive tag-to-id dictionary
    const tagToId = {};
    if (refs.length > 0) {
        // A. 1-based index mapping: @img1, @image1, @1
        refs.forEach((r, idx) => {
            const num = idx + 1;
            tagToId[`@img${num}`] = r.id;
            tagToId[`@image${num}`] = r.id;
            tagToId[`@${num}`] = r.id;
        });

        // B. Target image file path order mapping (if runner provided image_paths)
        if (Array.isArray(targetPaths) && targetPaths.length > 0) {
            targetPaths.forEach((p, idx) => {
                const baseName = (p || "").split("/").pop().split("\\\\").pop().replace(/\\.[^/.]+$/, "").trim().toLowerCase();
                const matchedRef = refs.find(r => r.name.toLowerCase() === baseName || baseName.includes(r.name.toLowerCase()));
                if (matchedRef) {
                    const num = idx + 1;
                    tagToId[`@img${num}`] = matchedRef.id;
                    tagToId[`@image${num}`] = matchedRef.id;
                }
            });
        }

        // C. Declaration-based mapping in prompt header:
        // Matches e.g. "- @img1 = Orange Cat:" or "@image1: Black Cat"
        const declRegex = /(@(?:img|image)?\\d+)\\s*[:=]\\s*([^\\n:,]+)/gi;
        let dMatch;
        while ((dMatch = declRegex.exec(cleanText)) !== null) {
            const tagKey = dMatch[1].toLowerCase();
            const declName = dMatch[2].trim().toLowerCase();
            let matchedRef = refs.find(r => r.name.toLowerCase().includes(declName) || declName.includes(r.name.toLowerCase()));
            if (!matchedRef && declName.startsWith("location")) {
                matchedRef = refs.find(r => r.name.toLowerCase().startsWith("location"));
            }
            if (!matchedRef && declName.startsWith("equipment")) {
                matchedRef = refs.find(r => r.name.toLowerCase().startsWith("equipment"));
            }
            if (matchedRef) {
                tagToId[tagKey] = matchedRef.id;
            }
        }
    }

    // 5. If no tags could be resolved, fallback to normal setContent
    if (Object.keys(tagToId).length === 0) {
        ed.commands.setContent(cleanText);
        editor.dispatchEvent(new Event('input', { bubbles: true }));
        editor.dispatchEvent(new Event('change', { bubbles: true }));
        return { method: "plain_fallback" };
    }

    // 6. Build TipTap document with native reference-mention-tag nodes
    const lines = cleanText.split("\\n");
    const docContent = [];
    const tagRegex = /(@img\\d+|@image\\d+|@\\d+)/gi;

    for (const line of lines) {
        if (!line.trim()) {
            docContent.push({ type: "paragraph" });
            continue;
        }

        let lastIdx = 0;
        let pContent = [];
        let m;
        tagRegex.lastIndex = 0;

        while ((m = tagRegex.exec(line)) !== null) {
            const start = m.index;
            const matched = m[0];
            if (start > lastIdx) {
                pContent.push({ type: "text", text: line.substring(lastIdx, start) });
            }
            const refId = tagToId[matched.toLowerCase()] || tagToId[matched];
            if (refId) {
                pContent.push({
                    type: "reference-mention-tag",
                    attrs: { id: refId, isContinuationPromptBlockPart: false }
                });
            } else {
                pContent.push({ type: "text", text: matched });
            }
            lastIdx = tagRegex.lastIndex;
        }

        if (lastIdx < line.length) {
            pContent.push({ type: "text", text: line.substring(lastIdx) });
        }

        docContent.push({ type: "paragraph", content: pContent });
    }

    ed.commands.setContent({
        type: "doc",
        content: docContent
    });

    editor.dispatchEvent(new Event('input', { bubbles: true }));
    editor.dispatchEvent(new Event('change', { bubbles: true }));
    return {
        method: "native_mention_tags",
        resolvedCount: Object.keys(tagToId).length
    };
    """, clean_prompt, target_paths)

    time.sleep(0.4)
    res_method = res.get("method") if isinstance(res, dict) else "ok"
    if res_method == "native_mention_tags":
        log(f"[Seedance] 🏷️ แปลง @img เป็น Native Reference Tag ของ Dreamina สำเร็จ ({res.get('resolvedCount', 0)} แท็ก)")
    else:
        log(f"[Seedance] ✅ วางข้อความ Prompt สำเร็จ ({len(clean_prompt)} ตัวอักษร)")
    return bool(res)


def click_seedance_generate(driver, timeout: float = 20.0) -> bool:
    """Clicks the active Generate/Submit button on Dreamina ONCE, handles confirmation dialogs, and verifies generation starts without duplicate clicks."""
    time.sleep(0.5)  # Allow React state to settle
    start_t = time.time()
    last_spin_log = 0.0

    # Record count before click
    init_record_count = driver.execute_script("""
        return document.querySelectorAll('.record-ej3loR.standard-Afgbma.video-record-FTTE4w, [class*="video-record"]').length;
    """) or 0

    clicked_once = False

    while time.time() - start_t < timeout:
        if is_seedance_stopped():
            return False

        res = driver.execute_script("""
        const buttons = Array.from(document.querySelectorAll('button[class*="submit-button"], button.submit-button-IG_OEx'));
        const activeBtn = buttons.find(b => {
            const cls = b.className || '';
            const isCollapsed = cls.includes('collapsed');
            const rect = b.getBoundingClientRect();
            return !isCollapsed && rect.width > 0 && rect.height > 0;
        });

        // ป้องกันการกด Generate เปล่าประโยชน์: ต้องมีข้อความ Prompt ในช่องอย่างน้อย 20 ตัวอักษร
        const editor = document.querySelector('div.tiptap.ProseMirror');
        const promptText = editor ? editor.innerText.trim() : '';
        if (promptText.length < 20) {
            return { status: 'empty_prompt', text_len: promptText.length };
        }

        const isSpinning = activeBtn.classList.contains('lv-btn-loading') ||
                           activeBtn.classList.contains('loading') ||
                           !!activeBtn.querySelector('[class*="loading"], [class*="spin"], svg.lv-icon-loading, .lottie-player-o8evZm');

        if (isSpinning) {
            return { status: 'spinning' };
        }

        const isDisabled = activeBtn.disabled || activeBtn.classList.contains('lv-btn-disabled') || activeBtn.getAttribute('aria-disabled') === 'true';
        if (isDisabled) {
            return { status: 'disabled' };
        }

        activeBtn.scrollIntoView({ block: 'nearest' });
        activeBtn.click();
        return { status: 'clicked' };
        """)
        if dialog_res and dialog_res.get("clicked"):
            log(f"[Seedance] ✅ กดยืนยันเครดิต '{dialog_res.get('text')}' เรียบร้อย")
            time.sleep(1.0)
            return True
        elif status == "empty_prompt":
            text_len = res.get("text_len", 0)
            err = f"❌ ปฏิเสธการกดปุ่ม Generate: กล่องข้อความ Prompt ว่างเปล่าหรือสั้นเกินไป ({text_len} ตัวอักษร) ระงับเพื่อป้องกันการเสียเครดิตโดยเปล่าประโยชน์"
            log(f"[Seedance] {err}")
            raise RuntimeError(err)
        elif status == "spinning":
            now = time.time()
            if now - last_spin_log >= 2.0:
                elapsed = now - start_t
                log(f"[Seedance] ⏳ ปุ่ม Generate ยังคงหมุนรอโหลดอยู่... (รอมาแล้ว {elapsed:.1f}s)")
                last_spin_log = now

        time.sleep(0.4)

    if clicked_once:
        return True
    raise RuntimeError("ไม่สามารถกดปุ่ม Generate ได้ (ปุ่มยังคง Disabled หรือไม่พบปุ่ม Generate ที่พร้อมใช้งาน)")

def ensure_seedance_ai_video_mode(driver) -> bool:
    """Ensures Dreamina is switched to 'AI Video' mode tab (strictly scoped to generator mode-tabs)."""
    try:
        res = driver.execute_script("""
            const modeContainer = document.querySelector('[class*="mode-tabs"], .generator-wjG76T, .tabs-mE6Jic.home-tabs-wUiUZ8');
            if (!modeContainer) return { found: false, reason: "no_mode_container" };
            const buttons = Array.from(modeContainer.querySelectorAll('button'));
            const videoTab = buttons.find(b => (b.innerText || '').trim() === 'AI Video');
            if (!videoTab) return { found: false, reason: "video_btn_not_found" };
            const wasActive = videoTab.className.includes('active') || videoTab.getAttribute('aria-selected') === 'true';
            if (!wasActive) {
                videoTab.click();
            }
            return { found: true, wasActive: wasActive };
        """)
        if res and res.get("found"):
            if not res.get("wasActive"):
                log("[Seedance] 🎥 สลับแท็บโหมดการทำงานไปยัง 'AI Video' เรียบร้อยแล้ว")
                time.sleep(1.0)
            return True
    except Exception as e:
        log(f"[Seedance Mode Warning] {e}")
    return False

def ensure_seedance_tab(bot) -> bool:
    """
    Ensures Selenium driver is switched to the Dreamina Create/Generate tab
    preserving whatever workspace the user is currently on (supports any workspace id),
    and enforces AI Video mode.
    """
    if not bot or not bot.driver:
        return False

    driver = bot.driver

    # 1. Prefer tab already on ai-tool/generate
    switched = False
    for target in ["ai-tool/generate", "type=video"]:
        if bot.switch_to_tab_containing(target):
            switched = True
            break

    # 2. Fallback to any Dreamina tab
    if not switched:
        for target in ["dreamina.capcut.com", "dreamina"]:
            if bot.switch_to_tab_containing(target):
                switched = True
                break

    if not switched and not driver:
        return False

    # 3. Verify that the tab is on the Create page (/ai-tool/generate)
    try:
        curr_url = driver.current_url or ""
        if "dreamina.capcut.com" in curr_url and "/ai-tool/generate" not in curr_url:
            log(f"[Seedance] 🔄 กำลังนำทางกลับมาที่หน้า Create จาก '{curr_url}' โดยคง Workspace เดิม...")
            # Try clicking the 'Create' button in the sidebar first (preserves active workspace in SPA)
            clicked_create = driver.execute_script("""
                const navBtns = Array.from(document.querySelectorAll('button[class*="navigation-item"], a[class*="navigation-item"], button'));
                const createBtn = navBtns.find(b => (b.innerText || '').trim() === 'Create');
                if (createBtn) {
                    createBtn.click();
                    return true;
                }
                return false;
            """)
            if clicked_create:
                time.sleep(1.0)
                curr_url = driver.current_url or ""

            # If still not on /ai-tool/generate, navigate directly preserving workspace query param
            if "/ai-tool/generate" not in curr_url:
                parsed = urllib.parse.urlparse(curr_url)
                qs = urllib.parse.parse_qs(parsed.query)
                workspace_param = qs.get("workspace", [None])[0]
                if workspace_param is not None:
                    target_url = f"https://dreamina.capcut.com/ai-tool/generate?workspace={workspace_param}&type=video"
                else:
                    target_url = "https://dreamina.capcut.com/ai-tool/generate?type=video"
                log(f"[Seedance] 🌐 นำทางตรงไปยัง: {target_url}")
                driver.get(target_url)
                time.sleep(2.0)
    except Exception as nav_ex:
        log(f"[Seedance Tab Warning] {nav_ex}")

    # 4. Enforce AI Video mode
    try:
        ensure_seedance_ai_video_mode(driver)
    except Exception:
        pass

    return True

def toggle_seedance_download_enhancer(driver, enabled: Optional[bool] = None) -> dict[str, Any]:
    """
    Ensures download buttons remain at their normal size and removes any previously injected enlarged styles.
    """
    script = """
    const STYLE_ID = "seedance-always-download-style";
    const existing = document.getElementById(STYLE_ID);
    if (existing) existing.remove();
    if (window.__seedanceObserver) {
        window.__seedanceObserver.disconnect();
        window.__seedanceObserver = null;
    }
    if (window.__seedanceInterval) {
        clearInterval(window.__seedanceInterval);
        window.__seedanceInterval = null;
    }
    document.querySelectorAll(".dreamina-download-enlarged").forEach(el => {
        el.classList.remove("dreamina-download-enlarged");
        el.style.transform = "";
        el.style.filter = "";
        el.style.zIndex = "";
    });
    window.__seedanceDownloadEnhancerActive = false;
    return {
        ok: true,
        enabled: false,
        count: 0,
        message: "ปุ่ม Download ขนาดปกติเรียบร้อยแล้ว (ไม่ขยายขนาด)"
    };
    """
    try:
        res = driver.execute_script(script)
        if not isinstance(res, dict):
            res = {"ok": True, "enabled": False, "count": 0, "message": "ปุ่ม Download ขนาดปกติเรียบร้อยแล้ว"}
        log("[Seedance] 📥 คืนค่าขนาดปุ่ม Download บน Dreamina ให้เป็นขนาดปกติเรียบร้อยแล้ว")
        return res
    except Exception as e:
        log(f"[Seedance] ⚠️ ข้อผิดพลาดขณะคืนค่าขนาดปุ่ม Download: {e}")
        return {"ok": False, "detail": str(e)}

def extract_prompt_search_snippets(prompt_text: str) -> list[str]:
    """Extracts distinctive scene snippets and dialogue quotes from prompt_text to match against Dreamina web cards."""
    if not prompt_text:
        return []

    BOILERPLATE = [
        "attach the product image",
        "strict visual reference",
        "vertical 9:16",
        "ultra-realistic",
        "setting:",
        "characters:",
        "dialogue & audio style:",
        "style requirements:",
        "negative constraints:",
        "no subtitles",
        "no on-screen text",
        "fictional characters",
        "polished ai realism",
        "handheld phone-video energy",
        "negative:",
        "camera:",
        "audio:",
        "aspect ratio",
        "cinematic thai social drama",
        "spoken thai dialogue",
        "dramatic contrast between",
        "dialogue & audio",
        "shallow depth of field",
        "natural handheld micro-shake",
        "vertical social-media composition",
        "no kids",
        "no children",
        "adults only",
        "photorealistic",
        "raw eyewitness",
        "eyewitness footage",
        "one continuous shot",
        "use a fully realistic",
        "mimic exactly",
        "everything must look",
        "9:16",
        "preset คนแคระ",
        "preset dwarf",
        "preset dwarfs",
        "preset dwarves",
        "preset",
        "seedance",
        "dreamina"
    ]

    lines = [l.strip() for l in prompt_text.split("\n") if l.strip()]
    snippets = []

    # 1. Distinctive disaster / crisis facing phrases (e.g. "facing a colossal dark green tsunami wall", "facing a violent brown flash flood torrent")
    facing_matches = re.findall(r'facing\s+(?:a\s+)?([^,.\n]{15,70})', prompt_text, re.IGNORECASE)
    for fm in facing_matches:
        clean = fm.strip()
        if clean[:80] not in snippets and not any(bp in clean.lower() for bp in BOILERPLATE):
            snippets.append(clean[:80])
        if len(snippets) >= 12:
            break

    # 2. Distinctive scene phrases (e.g. "miniature coastal town tsunami scene", "miniature city flash flood scene")
    scene_matches = re.findall(r'([^,.\n]{8,60}\s+scene)', prompt_text, re.IGNORECASE)
    for sm in scene_matches:
        clean = sm.strip()
        if not any(bp in clean.lower() for bp in BOILERPLATE):
            if clean[:80] not in snippets:
                snippets.append(clean[:80])
        if len(snippets) >= 12:
            break

    # 3. Extract dialogue quotes in quotes (Thai or English) e.g. "..." or “...”
    quotes = re.findall(r'["“]([^\n"“”]{8,120})["”]', prompt_text)
    for q in quotes:
        clean_q = q.strip()
        if len(clean_q) >= 10 and not any(bp in clean_q.lower() for bp in BOILERPLATE):
            if clean_q[:80] not in snippets:
                snippets.append(clean_q[:80])
        if len(snippets) >= 12:
            break

    # 4. Timeline action cues embedded in continuous text (e.g. 0-2s: ..., 2-2.5s: ..., 0:00-0:02 — ...)
    time_matches = re.findall(
        r'(?:\d+(?:\.\d+)?\s*-\s*\d+(?:\.\d+)?s|\d+:\d+\s*-\s*\d+:\d+)\s*[:—\-]\s*([^,\n.]{15,90})',
        prompt_text,
        re.IGNORECASE
    )
    for tm in time_matches:
        clean = tm.strip()
        if len(clean) >= 15 and not any(bp in clean.lower() for bp in BOILERPLATE):
            if clean[:80] not in snippets:
                snippets.append(clean[:80])
        if len(snippets) >= 12:
            break

    # 5. Action lines with timestamps (e.g. 0:00-0:02, 0s-3s, etc.)
    scene_lines = [l for l in lines if any(k in l for k in ["0s-", "3s-", "6s-", "9s-", "12s-", "0:", "1:"])]
    for sl in scene_lines:
        clean = sl.replace('"', '').replace("'", '').strip()
        if not any(bp in clean.lower() for bp in BOILERPLATE) and len(clean) >= 15:
            if "—" in clean:
                distinctive = clean.split("—", 1)[1].strip()
            elif "-" in clean:
                distinctive = clean.split("-", 1)[1].strip()
            else:
                distinctive = clean
            if len(distinctive) >= 15 and distinctive[:80] not in snippets:
                snippets.append(distinctive[:80])
            elif clean[:80] not in snippets:
                snippets.append(clean[:80])
        if len(snippets) >= 12:
            break

    # 6. First line (if not boilerplate, often contains sequence number or specific title e.g. "44 - น้ำอาบไหลช้า...")
    if lines:
        first_line = lines[0].strip()
        if not any(bp in first_line.lower() for bp in BOILERPLATE) and len(first_line) >= 6:
            if first_line[:80] not in snippets:
                snippets.append(first_line[:80])

    # 7. Other non-boilerplate lines
    for l in lines:
        clean = l.replace('"', '').replace("'", '').strip()
        if len(clean) >= 20 and not any(bp in clean.lower() for bp in BOILERPLATE):
            if clean[:80] not in snippets:
                snippets.append(clean[:80])
        if len(snippets) >= 12:
            break

    return snippets[:12]


def find_record_on_dreamina(
    driver,
    num: Optional[Any] = None,
    name: str = "",
    prompt_snippet: Union[str, list[str]] = "",
    full_prompt: str = "",
    scroll_to_found: bool = True,
    click_download: bool = False
) -> dict[str, Any]:
    """
    Searches for a record card on Dreamina virtual list matching full prompt text, distinctive phrases, or num/name.
    Compares distinctive keyword overlap across the entire prompt text, excluding generic boilerplate words.
    Checks current viewport first; if not found with high confidence, scans through the viewport scroll positions.
    Returns:
      {
        "found": bool,
        "score": int,
        "matchType": str,
        "matchedWords": int,
        "text": str,
        "hasVideo": bool,
        "videoSrc": str or None,
        "isGenerating": bool,
        "hasDlBtn": bool,
        "buttonClicked": bool
      }
    """
    if not driver:
        return {"found": False, "reason": "no_driver"}

    num_str = str(num) if num is not None else ""
    name = (name or "").strip()
    full_prompt = (full_prompt or "").strip()

    if not full_prompt and isinstance(prompt_snippet, str) and len(prompt_snippet) > 80:
        full_prompt = prompt_snippet.strip()

    if isinstance(prompt_snippet, list):
        snippets_list = prompt_snippet
    elif prompt_snippet and len(prompt_snippet) > 80:
        snippets_list = extract_prompt_search_snippets(prompt_snippet)
    elif prompt_snippet:
        snippets_list = [prompt_snippet.strip().replace("\n", " ")[:80]]
    elif full_prompt:
        snippets_list = extract_prompt_search_snippets(full_prompt)
    else:
        snippets_list = []

    check_code = r"""
    function checkTarget(num, name, snips, fullPrompt) {
        const snipList = Array.isArray(snips) ? snips : (snips ? [snips] : []);
        const rawItems = document.querySelectorAll('[class*="record-ej"], [class*="video-record"], .content-_w2B98 > div > div, [class*="record-item"]');
        const seen = new Set();
        const uniqueCards = [];
        for (const el of rawItems) {
            if (el.classList.contains('record-list-container-GKMHFh') || el.classList.contains('record-virtual-list')) continue;
            const card = el.closest('[class*="record-ej"], [class*="video-record-FTTE4w"]') || el;
            if (!seen.has(card)) {
                seen.add(card);
                uniqueCards.push(card);
            }
        }

        function norm(str) {
            if (!str) return "";
            return str.replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
        }
        function compact(str) {
            if (!str) return "";
            return str.replace(/[\r\n\t\s]+/g, "").toLowerCase();
        }

        const normP = norm(fullPrompt);
        const compP = compact(fullPrompt);

        let bestCard = null;
        let bestScore = 0;
        let bestMatchType = '';
        let bestText = '';
        let bestMatchedWords = 0;

        for (let idx = 0; idx < uniqueCards.length; idx++) {
            const el = uniqueCards[idx];
            let text = (el.innerText || el.textContent || '').trim();
            const titledEls = el.querySelectorAll('[title]');
            for (const te of titledEls) {
                const tVal = te.getAttribute('title');
                if (tVal && tVal.length > 20) {
                    text += ' ' + tVal;
                }
            }
            if (!text) continue;

            const normC = norm(text);
            const compC = compact(text);

            // Sequence number conflict check:
            // If card starts with a leading sequence number (e.g. "139 Duration:..."), extract it
            const cardNumMatch = /^(\d+)[\s\-:]/.exec(normC);
            const cardLeadingNum = cardNumMatch ? parseInt(cardNumMatch[1], 10) : null;
            const targetNum = (num !== null && num !== undefined && String(num).trim() !== '') ? parseInt(num, 10) : null;
            if (cardLeadingNum !== null && targetNum !== null && !isNaN(cardLeadingNum) && !isNaN(targetNum) && cardLeadingNum !== targetNum) {
                continue; // Sequence number conflict!
            }

            let isMatched = false;
            let matchType = '';
            let score = 0;

            // 1. Exact Full Prompt Match (all characters match, stripping newlines & whitespace)
            if ((normP && normC.includes(normP)) || (compP && compC.includes(compP))) {
                isMatched = true;
                matchType = 'exact_full';
                score = 1000;
            }
            // 2. Card text is completely inside prompt (in case Dreamina truncated long card >= 120 chars)
            else if (compC.length >= 120 && compP.includes(compC)) {
                isMatched = true;
                matchType = 'exact_card_in_prompt';
                score = 900;
            }
            // 3. Exact Substantial Prefix Match (first 180 characters match identically without newlines)
            else if (compP.length >= 180 && compC.includes(compP.slice(0, 180))) {
                isMatched = true;
                matchType = 'exact_prefix';
                score = 800;
            }
            // 4. Exact Episode Number and Part Number Match
            else {
                function extractPart(s) {
                    if (!s) return null;
                    const m = s.match(/part\s*(\d+)/i);
                    return m ? parseInt(m[1], 10) : null;
                }
                const tPart = extractPart(name) || extractPart(fullPrompt);
                const cPart = extractPart(text);
                if (cardLeadingNum !== null && targetNum !== null && cardLeadingNum === targetNum) {
                    if (tPart !== null && cPart !== null && tPart === cPart) {
                        isMatched = true;
                        matchType = 'exact_episode_and_part';
                        score = 950;
                    }
                }
            }

            if (isMatched && score > bestScore) {
                bestScore = score;
                bestCard = el;
                bestMatchType = matchType;
                bestText = text;
                bestMatchedWords = compP.length;
            }
        }

        if (bestCard && bestScore >= 100) {
            const vid = bestCard.querySelector('video');
            let videoSrc = null;
            if (vid) {
                videoSrc = vid.currentSrc || vid.src || vid.getAttribute('src');
                if (!videoSrc) {
                    const sourceEl = vid.querySelector('source');
                    if (sourceEl) videoSrc = sourceEl.src || sourceEl.getAttribute('src');
                }
            }
            const isGen = !!bestCard.querySelector('[class*="generating"], [class*="progress"], [class*="loading"]');
            const dlBtn = bestCard.querySelector('.dreamina-download-enlarged, [class*="button-group-top"] span, [class*="download"]');
            return {
                found: true,
                score: bestScore,
                matchType: bestMatchType,
                matchedWords: bestMatchedWords,
                text: bestText.slice(0, 400),
                hasVideo: !!vid,
                videoSrc: videoSrc,
                isGenerating: isGen,
                hasDlBtn: !!dlBtn,
                el: bestCard
            };
        }
        return null;
    }

    function getScrollContainer() {
        const card = document.querySelector('[class*="record-ej"], [class*="video-record"], [class*="record-item"]');
        if (card) {
            let curr = card.parentElement;
            while (curr && curr !== document.body) {
                if (curr.scrollHeight > curr.clientHeight + 100) return curr;
                curr = curr.parentElement;
            }
        }
        const viewports = Array.from(document.querySelectorAll('div[class*="viewport-"], div[class*="viewport"]'));
        return viewports.find(v => v.scrollHeight > v.clientHeight + 100) || document.querySelector('.viewport-j2F4pH') || document.querySelector('.viewport-M4gznV') || document.documentElement;
    }
    """

    try:
        res = driver.execute_script(check_code + r"""
            const found = checkTarget(arguments[0], arguments[1], arguments[2], arguments[3]);
            if (found) {
                if (arguments[4] && found.el) {
                    found.el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }
                let clickedDl = false;
                if (arguments[5] && found.el) {
                    found.el.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
                    found.el.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
                    const dlBtn = found.el.querySelector('.dreamina-download-enlarged, [class*="button-group-top"] span, [class*="download"]');
                    if (dlBtn) {
                        dlBtn.click();
                        clickedDl = true;
                    }
                }
                return {
                    found: true,
                    score: found.score,
                    matchType: found.matchType,
                    matchedWords: found.matchedWords,
                    text: found.text,
                    hasVideo: found.hasVideo,
                    videoSrc: found.videoSrc,
                    isGenerating: found.isGenerating,
                    hasDlBtn: found.hasDlBtn,
                    buttonClicked: clickedDl
                };
            }
            const vp = getScrollContainer();
            return {
                found: false,
                maxScroll: vp ? vp.scrollHeight : 0,
                clientHeight: vp ? vp.clientHeight : 800,
                currScroll: vp ? vp.scrollTop : 0
            };
        """, num_str, name, snippets_list, full_prompt, scroll_to_found, click_download)

        if isinstance(res, dict) and res.get("found"):
            if res.get("score", 0) >= 280:
                return res

        best_match = res if (isinstance(res, dict) and res.get("found")) else None

        max_scroll = res.get("maxScroll", 0) if isinstance(res, dict) else 0
        client_h = res.get("clientHeight", 800) if isinstance(res, dict) else 800
        curr_scroll = res.get("currScroll", 0) if isinstance(res, dict) else 0

        if max_scroll <= client_h:
            return best_match if best_match else {"found": False}

        # Step-scan through virtual list: start from bottom (newest items) upwards to top
        step = 600
        pos = max_scroll

        while pos >= 0:
            if is_seedance_stopped():
                log("[Seedance Find Record] 🛑 ยกเลิกการค้นหาเนื่องจากคำสั่ง Force Stop")
                return {"found": False, "stopped": True}
            driver.execute_script(check_code + r"""
                const vp = getScrollContainer();
                if (vp) {
                    vp.scrollTop = arguments[0];
                    vp.dispatchEvent(new Event('scroll', { bubbles: true }));
                }
            """, pos)
            time.sleep(0.15)
            match = driver.execute_script(check_code + r"""
                const found = checkTarget(arguments[0], arguments[1], arguments[2], arguments[3]);
                if (found) {
                    if (arguments[4] && found.el) {
                        found.el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    }
                    let clickedDl = false;
                    if (arguments[5] && found.el) {
                        found.el.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
                        found.el.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
                        const dlBtn = found.el.querySelector('.dreamina-download-enlarged, [class*="button-group-top"] span, [class*="download"]');
                        if (dlBtn) {
                            dlBtn.click();
                            clickedDl = true;
                        }
                    }
                    return {
                        found: true,
                        score: found.score,
                        matchType: found.matchType,
                        matchedWords: found.matchedWords,
                        text: found.text,
                        hasVideo: found.hasVideo,
                        videoSrc: found.videoSrc,
                        isGenerating: found.isGenerating,
                        hasDlBtn: found.hasDlBtn,
                        buttonClicked: clickedDl
                    };
                }
                const vp = getScrollContainer();
                return {
                    found: false,
                    newMaxScroll: vp ? vp.scrollHeight : 0
                };
            """, num_str, name, snippets_list, full_prompt, scroll_to_found, click_download)
            if match and isinstance(match, dict) and match.get("found"):
                if match.get("score", 0) >= 280:
                    return match
                if not best_match or match.get("score", 0) > best_match.get("score", 0):
                    best_match = match

            pos -= step

        if best_match and best_match.get("score", 0) >= 90:
            return best_match

    except Exception as ex:
        log(f"[Seedance Find Record Warning] {ex}")

    return {"found": False}


def pair_seedance_items(driver, local_items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """
    Pairs scanned local items with corresponding generation records on Dreamina web tab.
    Checks:
      1. Local disk: does subfolder have prompt, image, and already existing .mp4?
      2. Dreamina web: does record exist on page, is video ready to download, or still generating?
    """
    paired = []
    
    # Revert download enhancer so buttons stay normal size
    if driver:
        try:
            toggle_seedance_download_enhancer(driver, enabled=False)
        except Exception:
            pass

    for item in local_items:
        if is_seedance_stopped():
            log("[Seedance Matcher] 🛑 ยกเลิกการจับคู่เนื่องจากคำสั่ง Force Stop")
            break
        sub_name = item.get("subfolder_name", "")
        sub_path = item.get("subfolder_path", "")
        num = item.get("num")
        prompt_text = item.get("prompt_text", "")
        prompt_snippets = extract_prompt_search_snippets(prompt_text)

        # Check local mp4 (support sub_name.mp4, prompt_base_name.mp4, and sub_name_index.mp4)
        p_base = item.get("prompt_base_name")
        total_p = item.get("total_prompts", 1)
        sub_idx = item.get("sub_index", 1)

        local_candidates = []
        if p_base:
            local_candidates.append(os.path.join(sub_path, f"{p_base}.mp4"))
        if total_p > 1:
            local_candidates.append(os.path.join(sub_path, f"{sub_name}_{sub_idx}.mp4"))
            local_candidates.append(os.path.join(sub_path, f"{sub_name}-{sub_idx}.mp4"))
            if sub_idx == 1:
                local_candidates.append(os.path.join(sub_path, f"{sub_name}.mp4"))
        else:
            local_candidates.append(os.path.join(sub_path, f"{sub_name}.mp4"))

        local_mp4 = next((p for p in local_candidates if (p and os.path.isfile(p))), None)
        local_video_exists = bool(local_mp4)
        local_video_size_mb = round(os.path.getsize(local_mp4) / (1024 * 1024), 1) if local_video_exists else 0

        # Check Dreamina web
        web_matched = False
        web_has_video = False
        web_video_src = None
        web_status = "offline"
        web_snippet = ""
        web_score = 0
        web_match_type = ""
        web_matched_words = 0

        if driver:
            try:
                web_res = find_record_on_dreamina(
                    driver,
                    num=num,
                    name=sub_name,
                    prompt_snippet=prompt_snippets,
                    full_prompt=prompt_text,
                    scroll_to_found=False
                )
                if web_res.get("found"):
                    web_matched = True
                    web_has_video = bool(web_res.get("hasVideo") and web_res.get("videoSrc"))
                    web_video_src = web_res.get("videoSrc")
                    web_snippet = web_res.get("text", "")
                    web_score = web_res.get("score", 0)
                    web_match_type = web_res.get("matchType", "")
                    web_matched_words = web_res.get("matchedWords", 0)
                    if web_has_video:
                        web_status = "ready"
                    elif web_res.get("isGenerating"):
                        web_status = "generating"
                    else:
                        web_status = "card_no_video"
                else:
                    web_status = "not_found"
            except Exception as ex:
                log(f"[Seedance Pair Warning] {ex}")
                web_status = "error"
        else:
            web_status = "offline"

        paired.append({
            **item,
            "local_video_exists": local_video_exists,
            "local_video_path": local_mp4 if local_video_exists else None,
            "local_video_size_mb": local_video_size_mb,
            "web_matched": web_matched,
            "web_has_video": web_has_video,
            "web_video_src": web_video_src,
            "web_status": web_status,
            "web_snippet": web_snippet,
            "web_score": web_score,
            "web_match_type": web_match_type,
            "web_matched_words": web_matched_words,
            "can_download": web_has_video
        })

    return paired


def inspect_seedance_errors(
    driver,
    main_folder: str = "",
    subfolders_str: str = ""
) -> dict[str, Any]:
    """
    Inspects video generation tasks and error states on the Dreamina web tab.
    Scans the virtual list to detect tasks that failed, particularly those flagged
    with 'วิดีโอนี้อาจมีเนื้อหาของบุคคลที่สาม' (third-party content / copyright / policy violation).
    Returns a structured summary of all errors found and maps them to local items if available.
    """
    if not driver:
        return {"ok": False, "detail": "เบราว์เซอร์ Chrome 9222 ไม่ได้เปิดใช้งาน หรือไม่พบหน้าต่าง Dreamina"}

    reset_seedance_stop()

    try:
        vp_info = driver.execute_script(r"""
            const vp = document.querySelector('.viewport-M4gznV') || document.querySelector('[class*="viewport"]');
            return {
                max: vp ? vp.scrollHeight : 0,
                clientH: vp ? vp.clientHeight : 800,
                currScroll: vp ? vp.scrollTop : 0
            };
        """)
    except Exception as e:
        return {"ok": False, "detail": f"ไม่สามารถอ่านข้อมูลหน้าเว็บ Dreamina ได้: {str(e)}"}

    max_h = vp_info.get("max", 0) if isinstance(vp_info, dict) else 0
    client_h = (vp_info.get("clientH", 800) if isinstance(vp_info, dict) else 800) or 800
    orig_scroll = vp_info.get("currScroll", 0) if isinstance(vp_info, dict) else 0

    scan_js = r"""
    const items = document.querySelectorAll('.content-_w2B98 > div > div, [class*="record-item"], [class*="slot-card"], [class*="record-card"]');
    const results = [];

    for (const el of items) {
        if (el.classList.contains('record-list-container-GKMHFh') || el.classList.contains('record-virtual-list')) continue;
        const text = (el.innerText || '').trim();
        if (!text) continue;

        const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
        const firstLine = lines[0] || '';
        if (firstLine === 'วันนี้' || firstLine === 'เมื่อวาน' || firstLine.startsWith('7 วันที่ผ่านมา')) continue;

        const vid = el.querySelector('video');
        const hasVid = !!(vid && (vid.src || vid.currentSrc));
        const isGen = !!el.querySelector('[class*="generating"], [class*="progress"], [class*="loading"]');

        let errorReason = '';
        const errTextEl = el.querySelector('[class*="error-tips-text"]');
        if (errTextEl) {
            errorReason = errTextEl.innerText.trim();
        } else {
            const errEl = el.querySelector('[data-ccfmp-content-type="error"], [class*="error-tips"]');
            if (errEl) {
                const clone = errEl.cloneNode(true);
                const btns = clone.querySelectorAll('button, [class*="button"]');
                btns.forEach(b => b.remove());
                errorReason = clone.innerText.trim();
            } else {
                const errNodes = el.querySelectorAll('[class*="error"], [class*="fail"]');
                for (const en of errNodes) {
                    const t = (en.innerText || '').trim();
                    if (t.includes('บุคคลที่สาม') || t.includes('ข้อผิดพลาด') || t.includes('ล้มเหลว') || t.includes('third-party') || t.includes('failed') || t.includes('error')) {
                        errorReason = t;
                        break;
                    }
                }
            }
        }

        const hasError = !hasVid && !isGen && (!!errorReason || el.innerHTML.includes('data-ccfmp-content-type="error"'));
        if (hasError && !errorReason) {
            errorReason = 'เกิดข้อผิดพลาดในการสร้างวิดีโอ (Failed / Error)';
        }

        const promptEl = el.querySelector('[class*="prompt"], [class*="desc"], [class*="text-content"]');
        const cardPrompt = promptEl ? (promptEl.innerText || '').trim() : '';

        results.push({
            firstLine: firstLine,
            cardPrompt: cardPrompt,
            hasVid: hasVid,
            isGenerating: isGen,
            hasError: hasError,
            errorReason: errorReason,
            fullText: text
        });
    }
    return results;
    """

    all_records = {}
    error_records = {}

    positions = list(range(0, max_h + client_h, int(client_h * 0.85))) if max_h > client_h else [0]
    for pos in positions:
        if is_seedance_stopped():
            log("[Seedance Inspector] 🛑 หยุดการตรวจสอบเนื่องจาก Force Stop")
            break
        try:
            driver.execute_script(r"""
                const vp = document.querySelector('.viewport-M4gznV') || document.querySelector('[class*="viewport"]');
                if (vp) vp.scrollTop = arguments[0];
            """, pos)
            time.sleep(0.10)

            batch = driver.execute_script(scan_js)
            if isinstance(batch, list):
                for b in batch:
                    key = b.get("firstLine", "")
                    if key and key not in all_records:
                        all_records[key] = b
                        if b.get("hasError"):
                            error_records[key] = b
        except Exception as scan_err:
            log(f"[Seedance Inspector Step Warning] {scan_err}")

    # Restore scroll position
    try:
        driver.execute_script(r"""
            const vp = document.querySelector('.viewport-M4gznV') || document.querySelector('[class*="viewport"]');
            if (vp) vp.scrollTop = arguments[0];
        """, orig_scroll)
    except Exception:
        pass

    # Match with local items if main_folder is provided
    local_map = {}
    if main_folder and os.path.isdir(main_folder):
        try:
            scan_res = scan_seedance_folders(main_folder, subfolders_str)
            for item in scan_res.get("items", []):
                item_num = item.get("num")
                if item_num is not None:
                    local_map[item_num] = item
        except Exception:
            pass

    parsed_errors = []
    for k, v in error_records.items():
        first_line = v.get("firstLine", "")
        num = extract_leading_number(first_line)
        reason = v.get("errorReason", "")
        is_third_party = ("บุคคลที่สาม" in reason) or ("third-party" in reason.lower())

        # Clean prompt snippet: prefer matched local prompt or card prompt
        card_prompt = v.get("cardPrompt", "")
        matched_local = local_map.get(num) if num is not None else None
        if matched_local and matched_local.get("prompt_text"):
            raw_p = matched_local.get("prompt_text", "").strip().replace("\n", " ")
            snippet = raw_p[:140] + ("..." if len(raw_p) > 140 else "")
            full_prompt = matched_local.get("prompt_text", "").strip()
        elif card_prompt:
            raw_p = card_prompt.strip().replace("\n", " ")
            snippet = raw_p[:140] + ("..." if len(raw_p) > 140 else "")
            full_prompt = card_prompt.strip()
        else:
            snippet = first_line[:140]
            full_prompt = v.get("fullText", "").strip() or first_line

        matched_local = local_map.get(num) if num is not None else None
        sub_name = matched_local.get("subfolder_name") if matched_local else (str(num) if num is not None else "")
        sub_path = matched_local.get("subfolder_path") if matched_local else ""

        parsed_errors.append({
            "num": num,
            "title": first_line[:60],
            "reason": reason,
            "is_third_party": is_third_party,
            "prompt_snippet": snippet,
            "full_prompt": full_prompt,
            "subfolder_name": sub_name,
            "subfolder_path": sub_path
        })

    # Sort parsed errors by number
    parsed_errors.sort(key=lambda x: (x["num"] is None, x["num"] or 0))

    failed_numbers = [e["num"] for e in parsed_errors if e["num"] is not None]
    failed_numbers_str = ", ".join(str(n) for n in failed_numbers)
    third_party_count = sum(1 for e in parsed_errors if e["is_third_party"])
    other_errors_count = sum(1 for e in parsed_errors if not e["is_third_party"])

    story_title = os.path.basename(main_folder.rstrip("/\\")) if main_folder else ""

    log(f"[Seedance Inspector] 🔎 ตรวจสอบเสร็จสิ้น: พบทั้งหมด {len(all_records)} รายการ | ติด Error {len(parsed_errors)} รายการ (บุคคลที่สาม: {third_party_count}, อื่นๆ: {other_errors_count})")

    return {
        "ok": True,
        "total_scanned": len(all_records),
        "total_errors": len(parsed_errors),
        "third_party_count": third_party_count,
        "other_errors_count": other_errors_count,
        "failed_numbers": failed_numbers,
        "failed_numbers_str": failed_numbers_str,
        "story_title": story_title,
        "errors": parsed_errors
    }


def download_seedance_videos(
    driver,
    items: list[dict[str, Any]],
    save_to_subfolder: bool = True,
    progress_callback: Optional[Callable[[dict[str, Any]], None]] = None
) -> dict[str, Any]:
    """
    Downloads generated videos from Dreamina for the specified items.
    For each item:
      1. Uses already paired videoSrc or locates record in Dreamina DOM via smart scroll search.
      2. Clicks download button on Dreamina.
      3. Streams and saves the MP4 directly into the item's subfolder (or ~/Downloads as fallback).
    """
    if not items:
        return {"ok": False, "detail": "ไม่มีรายการที่เลือกสำหรับดาวน์โหลด"}

    # Ensure download buttons stay at normal size
    try:
        toggle_seedance_download_enhancer(driver, enabled=False)
    except Exception as enh_err:
        log(f"[Seedance Download Enhancer Warning]: {enh_err}")

    # 0. Fast Batch Scan: pre-pair all items from Dreamina feed in a single bottom-up sweep
    unmatched_items = [it for it in items if not it.get("web_video_src")]
    if unmatched_items:
        try:
            log(f"[Seedance Download] ⚡ ทำการสแกนค้นหาวิดีโอแบบรวดเร็ว (Fast Batch Scan) สำหรับ {len(unmatched_items)} รายการ...")
            vp_info = driver.execute_script("""
                const vp = document.querySelector('.viewport-j2F4pH') || document.querySelector('div[class*="viewport"]');
                if (!vp) return null;
                vp.scrollTop = vp.scrollHeight;
                return { scrollHeight: vp.scrollHeight, clientHeight: vp.clientHeight };
            """)
            if vp_info and vp_info.get("scrollHeight"):
                max_h = vp_info["scrollHeight"]
                step = 600
                pos = max_h
                fast_found = {}

                def _get_item_key(it):
                    n = it.get("num")
                    p_file = it.get("prompt_file") or it.get("prompt_base_name") or ""
                    p_match = re.search(r'part\s*(\d+)', p_file, re.IGNORECASE)
                    p_num = int(p_match.group(1)) if p_match else it.get("sub_index", 1)
                    return (n, p_num) if n is not None else None

                needed_keys = set(filter(None, [_get_item_key(it) for it in unmatched_items]))

                while pos >= 0 and len(fast_found) < len(needed_keys):
                    if is_seedance_stopped():
                        break
                    cards = driver.execute_script("""
                        const raw = Array.from(document.querySelectorAll('[class*="record-ej"], [class*="video-record-FTTE4w"]'));
                        return raw.map(c => {
                            const vid = c.querySelector('video');
                            return {
                                text: (c.innerText || '').slice(0, 200),
                                videoSrc: vid ? (vid.currentSrc || vid.src || null) : null
                            };
                        });
                    """)
                    if isinstance(cards, list):
                        for c in cards:
                            txt = c.get('text', '')
                            m = re.search(r'(\d{3})\s*-\s*.*?Part\s*(\d+)', txt, re.IGNORECASE)
                            if m and c.get('videoSrc'):
                                k = (int(m.group(1)), int(m.group(2)))
                                if k in needed_keys and k not in fast_found:
                                    fast_found[k] = c['videoSrc']

                    pos -= step
                    driver.execute_script(f"""
                        const vp = document.querySelector('.viewport-j2F4pH') || document.querySelector('div[class*="viewport"]');
                        if (vp) {{
                            vp.scrollTop = {pos};
                            vp.dispatchEvent(new Event('scroll', {{ bubbles: true }}));
                        }}
                    """)
                    time.sleep(0.10)

                for it in items:
                    k = _get_item_key(it)
                    if k and k in fast_found and not it.get("web_video_src"):
                        it["web_video_src"] = fast_found[k]
                log(f"[Seedance Download] ⚡ Fast Batch Scan สำเร็จ: พบ {len(fast_found)} / {len(needed_keys)} วิดีโอ")
        except Exception as f_err:
            log(f"[Seedance Download Fast Scan Warning]: {f_err}")

    results = []
    success_count = 0
    total = len(items)

    for idx, item in enumerate(items):
        if is_seedance_stopped():
            log("[Seedance Download] 🛑 ยกเลิกการดาวน์โหลดเนื่องจากคำสั่ง Force Stop")
            break

        num = item.get("num")
        sub_name = item.get("subfolder_name", f"Item #{idx+1}")
        sub_path = item.get("subfolder_path", "")
        prompt_text = item.get("prompt_text", "")
        prompt_snippets = extract_prompt_search_snippets(prompt_text)

        log(f"[Seedance Download] 🔍 กำลังค้นหาวิดีโอสำหรับ [{idx+1}/{total}] {sub_name} (เลข: {num})...")
        if progress_callback:
            progress_callback({
                "current": idx,
                "total": total,
                "percent": int((idx / max(total, 1)) * 100),
                "message": f"กำลังดาวน์โหลด [{idx+1}/{total}] {sub_name}..."
            })

        video_src = item.get("web_video_src")
        btn_clicked = False

        if not video_src:
            # 1. Fallback to individual smart scroll search
            match_res = find_record_on_dreamina(
                driver,
                num=num,
                name=sub_name,
                prompt_snippet=prompt_snippets,
                full_prompt=prompt_text,
                scroll_to_found=True,
                click_download=True
            )
            is_matched = bool(match_res and match_res.get("found"))
            video_src = match_res.get("videoSrc") if is_matched else None
            btn_clicked = bool(match_res.get("buttonClicked")) if (match_res and match_res.get("found")) else False

        if not video_src:
            err_msg = f"ไม่พบคลิปสำหรับ '{sub_name}' บนหน้า Dreamina ในขณะนี้"
            log(f"[Seedance Download Warning] ⚠️ {err_msg}")
            results.append({
                "num": num,
                "name": sub_name,
                "prompt_file": item.get("prompt_file"),
                "sub_index": item.get("sub_index"),
                "ok": False,
                "detail": err_msg
            })
            continue

        saved_file = None
        if video_src and save_to_subfolder:
            # Determine destination folder
            dest_dir = sub_path if (sub_path and os.path.isdir(sub_path)) else os.path.expanduser("~/Downloads")
            p_base = item.get("prompt_base_name")
            total_prompts = item.get("total_prompts", 1)
            sub_index = item.get("sub_index", 1)

            if p_base and total_prompts > 1:
                dest_filename = f"{p_base}.mp4"
            elif total_prompts > 1:
                dest_filename = f"{sub_name}_{sub_index}.mp4"
            else:
                dest_filename = f"{sub_name}.mp4"
            dest_path = os.path.join(dest_dir, dest_filename)

            try:
                import urllib.request
                cookie_str = "; ".join([f"{c['name']}={c['value']}" for c in driver.get_cookies()])
                headers = {
                    "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
                    "Referer": "https://dreamina.capcut.com/",
                    "Cookie": cookie_str
                }
                req = urllib.request.Request(
                    video_src,
                    headers=headers
                )
                with urllib.request.urlopen(req, timeout=45) as resp, open(dest_path, "wb") as out_f:
                    while chunk := resp.read(65536):
                        if is_seedance_stopped():
                            log("[Seedance Download] 🛑 ยกเลิกการดาวน์โหลดไฟล์เนื่องจากคำสั่ง Force Stop")
                            break
                        out_f.write(chunk)
                saved_file = dest_path
                file_size_mb = round(os.path.getsize(dest_path) / (1024 * 1024), 1)
                log(f"[Seedance Download] ✅ ดาวน์โหลดไฟล์ MP4 สำเร็จ: {dest_filename} ({file_size_mb} MB) -> {dest_path}")
            except Exception as dl_err:
                log(f"[Seedance Download Warning] ไม่สามารถบันทึกไฟล์ MP4 โดยตรงได้: {dl_err}")

        success_count += 1
        results.append({
            "num": num,
            "name": sub_name,
            "prompt_file": item.get("prompt_file"),
            "sub_index": item.get("sub_index"),
            "ok": True,
            "button_clicked": btn_clicked,
            "video_src": video_src,
            "saved_file": saved_file
        })

        if idx < total - 1:
            time.sleep(1.5)

    if progress_callback:
        progress_callback({
            "current": total,
            "total": total,
            "percent": 100,
            "message": f"✅ ดาวน์โหลดเสร็จสิ้น {success_count}/{total} รายการ"
        })

    return {
        "ok": success_count > 0,
        "total": total,
        "success_count": success_count,
        "results": results
    }

def apply_all_seedance_settings(
    driver,
    model: Optional[str] = None,
    aspect_ratio: Optional[str] = None,
    duration: Optional[Any] = None,
    prompt_text: Optional[str] = None,
    image_path: Optional[str] = None,
    image_paths: Optional[list[str]] = None,
    clear_image: bool = False,
    clear_mode: str = "both",
    click_generate: bool = False,
    prompt_file: str = "",
    subfolder_name: str = ""
) -> dict[str, Any]:
    """Applies generation settings (prompt, image) to Dreamina and optionally clicks generate."""
    bot = browser_manager.get()
    if bot:
        ensure_seedance_tab(bot)

    results = {}
    if model:
        results["model"] = set_seedance_model(driver, model)
    if aspect_ratio:
        results["aspect_ratio"] = set_seedance_aspect_ratio(driver, aspect_ratio)

    target_dur = None
    if duration is not None:
        if str(duration).strip().lower() == "auto":
            target_dur = detect_clip_duration(
                prompt_file=prompt_file or "",
                prompt_text=prompt_text or "",
                subfolder_name=subfolder_name or "",
                fallback=15
            )
        else:
            try:
                target_dur = int(duration)
            except (ValueError, TypeError):
                target_dur = None

    if target_dur and target_dur > 0:
        results["duration"] = set_seedance_duration(driver, target_dur)

    # Determine target image paths
    target_imgs = []
    if image_paths:
        target_imgs = [p for p in image_paths if p and os.path.isfile(p)]
    elif image_path and os.path.isfile(image_path):
        target_imgs = [image_path]

    # 1. Handle Image based on clear_mode (แนบรูปก่อน)
    if clear_mode in ("both", "image"):
        if target_imgs:
            results["image"] = set_seedance_images(driver, target_imgs)
        else:
            results["image"] = clear_seedance_image(driver)
    else:
        # clear_mode == "prompt" -> Do NOT clear image on Dreamina unless target_imgs provided or clear_image explicitly set
        if target_imgs:
            results["image"] = set_seedance_images(driver, target_imgs)
        elif clear_image:
            results["image"] = clear_seedance_image(driver)

    # 2. Handle Prompt based on clear_mode (วาง Prompt หลังแนบรูป)
    if prompt_text and prompt_text.strip():
        results["prompt"] = set_seedance_prompt(driver, prompt_text, image_paths=target_imgs)
    elif clear_mode in ("both", "prompt"):
        results["prompt"] = clear_seedance_prompt(driver)

    # 3. Wait 5s and check spinner BEFORE clicking Generate (รอ 5 วินาที จากนั้นเช็คเรื่อง spinner)
    if click_generate:
        if target_imgs:
            wait_for_seedance_upload_and_button_ready(driver, min_wait=5.0, max_timeout=30.0)

        results["generate"] = click_seedance_generate(driver)

        # 4. Post-Generate Clearing (ล้างข้อมูลหลังกดสั่งงานและกดส่งเรียบร้อยแล้ว)
        time.sleep(3.0)
        if clear_mode in ("both", "prompt"):
            log("[Seedance] 🧹 กำลังล้างข้อความ Prompt หลังกดส่งตาม Clear Mode...")
            results["post_clear_prompt"] = clear_seedance_prompt(driver)
        if clear_mode in ("both", "image"):
            log("[Seedance] 🧹 กำลังล้างรูปภาพอ้างอิงหลังกดส่งตาม Clear Mode...")
            results["post_clear_image"] = clear_seedance_image(driver)

    return results

def run_seedance_batch(
    items: list[dict[str, Any]],
    model: Optional[str] = None,
    aspect_ratio: Optional[str] = None,
    duration: Optional[Any] = None,
    delay_min: float = 5.0,
    delay_max: float = 15.0,
    click_generate: bool = False,
    image_mode: str = "none",
    character_sheet_path: str = "",
    image_subfolder: str = "images",
    clear_mode: str = "both",
    progress_callback: Optional[Callable[[dict[str, Any]], None]] = None
) -> dict[str, Any]:
    """
    Runs a batch of Seedance prompt submissions.
    If click_generate is False, only sets the prompt and image without submitting.
    """
    bot = browser_manager.get()
    if not bot or not bot.driver:
        raise RuntimeError("เบราว์เซอร์ Chrome 9222 ไม่ได้เปิดใช้งาน")

    driver = bot.driver
    total = len(items)
    errors = []
    success_count = 0
    reset_seedance_stop()

    # Determine if a fixed duration override was provided (e.g. 5, 10, 15)
    fixed_duration = None
    if duration is not None and str(duration).strip().lower() != "auto":
        try:
            fixed_duration = int(duration)
        except (ValueError, TypeError):
            fixed_duration = None

    model_desc = model or "คงเดิม"
    ratio_desc = aspect_ratio or "คงเดิม"
    dur_desc = f"{fixed_duration}s (Fixed)" if fixed_duration else "✨ Auto (ตามคลิป 5s/10s/15s)"
    log(f"[Seedance Engine] เริ่มกระบวนการ Seedance Batch จำนวน {total} รายการ (Model: {model_desc}, Ratio: {ratio_desc}, Duration: {dur_desc}, Image Mode: {image_mode}, Clear Mode: {clear_mode}, Submit: {click_generate})...")

    # Switch to Dreamina tab & enforce AI Video mode
    ensure_seedance_tab(bot)
    ensure_seedance_ai_video_mode(driver)

    # 1. Apply global settings upfront before item loop
    try:
        if model:
            set_seedance_model(driver, model)
        if aspect_ratio:
            set_seedance_aspect_ratio(driver, aspect_ratio)
        if fixed_duration and fixed_duration > 0:
            set_seedance_duration(driver, fixed_duration)
    except Exception as setup_err:
        log(f"[Seedance Setup Warning] {setup_err}")

    # For character sheet mode, check if global character sheet path exists
    char_sheet_valid = character_sheet_path and os.path.isfile(character_sheet_path)
    if image_mode == "character_sheet" and not char_sheet_valid:
        log(f"[Seedance Warning] ⚠️ ไม่พบไฟล์ Character Sheet: {character_sheet_path}")

    for idx, item in enumerate(items):
        if is_seedance_stopped():
            log("[Seedance] 🛑 ยกเลิกรายการที่เหลือเนื่องจากคำสั่ง Force Stop")
            errors.append("🛑 การทำงานถูกยกเลิกด้วย Force Stop")
            break

        # Random anti-bot delay between items
        if idx > 0 and (delay_max > 0 or delay_min > 0):
            actual_min = min(float(delay_min), float(delay_max))
            actual_max = max(float(delay_min), float(delay_max))
            rand_delay = round(random.uniform(actual_min, actual_max), 1)
            log(f"[Seedance] ⏳ สุ่มหน่วงเวลา {rand_delay} วินาที ก่อนเริ่มรายการที่ {idx + 1}/{total}...")
            if progress_callback:
                progress_callback({
                    "current": idx,
                    "total": total,
                    "percent": int((idx / max(total, 1)) * 100),
                    "message": f"⏳ สุ่มหน่วงเวลา {rand_delay}s ก่อนเริ่มรายการถัดไป..."
                })

            wait_start = time.time()
            while time.time() - wait_start < rand_delay:
                if is_seedance_stopped():
                    break
                time.sleep(0.3)

            if is_seedance_stopped():
                errors.append("🛑 บังคับหยุดทำงาน (Force Stop)")
                break

        try:
            prompt_text = item.get("prompt_text") or item.get("prompt") or item.get("text", "")
            sub_name = item.get("subfolder_name", f"Item #{idx+1}")
            item_mode = image_mode or item.get("image_mode", "none")
            item_img_paths = item.get("image_paths") or item.get("subfolder_image_paths") or ([item.get("image_path")] if item.get("image_path") else [])
            item_img_paths = [p for p in item_img_paths if p and os.path.isfile(p)]

            # If subfolder mode but paths are empty, dynamically scan subfolder_path on disk
            if item_mode == "subfolder" and not item_img_paths:
                sub_path = item.get("subfolder_path")
                if sub_path and os.path.isdir(sub_path):
                    found_imgs = find_all_images_in_folder(sub_path, subfolder_name=image_subfolder)
                    if found_imgs:
                        item_img_paths = [tpl[1] for tpl in found_imgs]
                        log(f"[Seedance] 🔍 ค้นพบรูปภาพเพิ่มเติมใน '{sub_name}': {len(item_img_paths)} รูป")
            p_file = item.get("prompt_file") or ""
            p_file_str = f" • ไฟล์: {p_file}" if p_file else ""

            # Determine duration for this item (Fixed override vs Detected/Saved)
            item_dur = fixed_duration or item.get("duration") or detect_clip_duration(
                prompt_file=p_file,
                prompt_text=prompt_text,
                subfolder_name=sub_name,
                fallback=15
            )

            # Apply duration for this item on Dreamina
            try:
                set_seedance_duration(driver, item_dur)
            except Exception as dur_err:
                log(f"[Seedance Duration Warning] {dur_err}")

            log(f"[Seedance] 🎬 กำลังประมวลผล [{idx+1}/{total}] โฟลเดอร์: {sub_name}{p_file_str} (⏱️ {item_dur}s, Image Mode: {item_mode}, Clear: {clear_mode})...")

            if progress_callback:
                progress_callback({
                    "current": idx,
                    "total": total,
                    "percent": int((idx / max(total, 1)) * 100),
                    "message": f"[{idx+1}/{total}] กำลังตั้งค่าและวางข้อมูลสำหรับ โฟลเดอร์ {sub_name}{p_file_str}..."
                })

            # 0. Anti-duplicate check: If record already exists on Dreamina feed, skip generation!
            if click_generate and prompt_text:
                try:
                    num_val = item.get("num")
                    p_match = re.search(r'part\s*(\d+)', p_file, re.IGNORECASE)
                    p_idx = int(p_match.group(1)) if p_match else item.get("sub_index", 1)
                    existing = driver.execute_script("""
                        const recs = Array.from(document.querySelectorAll('.record-ej3loR, [class*="video-record"]'));
                        const n = arguments[0];
                        const p = arguments[1];
                        return recs.some(r => {
                            const txt = r.innerText || '';
                            if (n && !txt.includes(String(n))) return false;
                            return txt.includes('Part ' + p) || txt.includes('Part 0' + p);
                        });
                    """, num_val, p_idx)
                    if existing:
                        log(f"[Seedance Anti-Duplicate] ⏭️ ตรวจพบคลิปหรือคิวเรนเดอร์ของ {sub_name} (Part {p_idx}) อยู่บนหน้าเว็บแล้ว -> ข้ามการสั่งซ้ำเพื่อประหยัดเครดิต")
                        success_count += 1
                        continue
                except Exception as dup_err:
                    log(f"[Seedance Anti-Duplicate Notice]: {dup_err}")

            # 1. Handle Image Attachment based on mode and clear_mode (แนบรูปก่อน)
            if clear_mode in ("both", "image"):
                if item_mode == "subfolder":
                    if item_img_paths:
                        log(f"[Seedance] 🖼️ กำลังแนบรูปภาพประจำโฟลเดอร์ {len(item_img_paths)} รูป: {', '.join([os.path.basename(p) for p in item_img_paths])}")
                        set_seedance_images(driver, item_img_paths)
                    else:
                        log(f"[Seedance] ℹ️ โฟลเดอร์ {sub_name} ไม่มีไฟล์รูปภาพ -> ลบรูปอ้างอิงเดิม (ถ้ามี)")
                        clear_seedance_image(driver)
                elif item_mode == "character_sheet":
                    target_char_img = character_sheet_path or (item_img_paths[0] if item_img_paths else None)
                    if target_char_img and os.path.isfile(target_char_img):
                        has_img = driver.execute_script("""
                            return Array.from(document.querySelectorAll('img.image-DAOzUW, [class*="reference"] img')).some(img => {
                                const r = img.getBoundingClientRect();
                                return r.top > 500 && r.height > 5;
                            });
                        """)
                        if not has_img:
                            log(f"[Seedance] 👤 แนบรูป Character Sheet: {os.path.basename(target_char_img)}")
                            set_seedance_images(driver, [target_char_img])
                    else:
                        clear_seedance_image(driver)
                elif item_mode == "none":
                    clear_seedance_image(driver)
            else:
                # clear_mode == "prompt" -> Do NOT clear existing image on Dreamina!
                if item_mode == "subfolder" and item_img_paths:
                    set_seedance_images(driver, item_img_paths)
                elif item_mode == "character_sheet":
                    target_char_img = character_sheet_path or (item_img_paths[0] if item_img_paths else None)
                    if target_char_img and os.path.isfile(target_char_img):
                        has_img = driver.execute_script("""
                            return Array.from(document.querySelectorAll('img.image-DAOzUW, [class*="reference"] img')).some(img => {
                                const r = img.getBoundingClientRect();
                                return r.top > 500 && r.height > 5;
                            });
                        """)
                        if not has_img:
                            set_seedance_images(driver, [target_char_img])
                else:
                    log("[Seedance] ℹ️ ข้ามการลบรูปภาพตาม Clear Mode: ล้างเฉพาะ Prompt (คงรูปเดิมไว้)")

            # 2. Handle Prompt based on clear_mode (วาง Prompt หลังแนบรูป)
            if prompt_text and prompt_text.strip():
                set_seedance_prompt(driver, prompt_text, image_paths=item_img_paths)
            elif clear_mode in ("both", "prompt"):
                clear_seedance_prompt(driver)

            # 3. Wait 5s and check spinner BEFORE clicking Generate (รอ 5 วินาที จากนั้นเช็คเรื่อง spinner)
            if click_generate:
                if (item_mode == "subfolder" and item_img_paths) or (item_mode == "character_sheet"):
                    wait_for_seedance_upload_and_button_ready(driver, min_wait=5.0, max_timeout=30.0)

                log(f"[Seedance] 🚀 กำลังกดปุ่ม Generate สำหรับ {sub_name}...")
                click_seedance_generate(driver)

                # Post-Generate Clearing (ล้างข้อมูลหลังกดสั่งงานและกดส่งเรียบร้อยแล้ว)
                time.sleep(2.5)
                if clear_mode in ("both", "prompt"):
                    log(f"[Seedance] 🧹 ล้างข้อความ Prompt หลังส่งสำเร็จ ({sub_name})")
                    clear_seedance_prompt(driver)
                if clear_mode in ("both", "image"):
                    log(f"[Seedance] 🧹 ล้างรูปภาพหลังส่งสำเร็จ ({sub_name})")
                    clear_seedance_image(driver)
            else:
                log(f"[Seedance] 🛡️ โหมด Safe: ตั้งค่าและวาง Prompt/รูปภาพ เรียบร้อยแล้ว (ไม่กด Generate ตามคำสั่ง)")

            success_count += 1

        except Exception as e:
            if is_seedance_stopped():
                errors.append("🛑 บังคับหยุดทำงาน (Force Stop)")
                break
            err_msg = f"[{idx+1}/{total}] {item.get('subfolder_name', 'Item')}: {str(e)}"
            log(f"[Seedance Item Error] {err_msg}")
            errors.append(err_msg)

    if progress_callback:
        progress_callback({
            "current": total,
            "total": total,
            "percent": 100,
            "status": "completed" if not errors else "completed_with_errors",
            "message": f"✅ ดำเนินการสำเร็จ {success_count}/{total} รายการ" if not errors else f"เสร็จสิ้น {success_count}/{total} (พบข้อผิดพลาด {len(errors)} รายการ)",
            "errors": errors
        })

    return {
        "ok": len(errors) == 0,
        "total": total,
        "success_count": success_count,
        "errors": errors
    }
