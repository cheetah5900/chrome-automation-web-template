import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

from fastapi import HTTPException
from selenium.common.exceptions import NoAlertPresentException, UnexpectedAlertPresentException

import app.main as main_mod
import app.meta_autopost as meta_mod
from app.meta_autopost import (
    _safe_navigate_discarding_unsaved,
    _verify_caption_in_dom,
    block_web_push_notifications,
    resolve_item_caption,
    step_2_upload_video,
    step_3_insert_caption,
    step_4_click_share_tab,
    step_6_submit_schedule,
    wait_for_schedule_option_ready,
)
import scripts.meta_autopost_runner as runner_mod


class TestMetaAutopostScheduleReady(unittest.TestCase):
    def test_date_input_already_ready(self):
        mock_driver = MagicMock()
        mock_driver.execute_script.return_value = {
            "status": "date_input_ready",
            "message": "ช่องใส่วันที่และเวลาพร้อมใช้งานแล้ว"
        }
        res = wait_for_schedule_option_ready(mock_driver, timeout=2.0)
        self.assertTrue(res)

    def test_wait_until_upload_finishes_then_ready(self):
        mock_driver = MagicMock()
        # Call 1 & 2: disabled with upload progress
        # Call 3: ready
        mock_driver.execute_script.side_effect = [
            {"status": "disabled", "uploadText": "ความคืบหน้า 30%", "text": "Schedule for later"},
            {"status": "disabled", "uploadText": "ความคืบหน้า 70%", "text": "Schedule for later"},
            {"status": "ready", "uploadText": "", "text": "Schedule for later"},
            True, # click script return
            MagicMock(offsetParent=True) # date input check via fast_poll
        ]

        res = wait_for_schedule_option_ready(mock_driver, timeout=5.0)
        self.assertTrue(res)

    def test_timeout_raises_runtime_error(self):
        mock_driver = MagicMock()
        mock_driver.execute_script.return_value = {
            "status": "disabled",
            "uploadText": "กำลังอัปโหลดวิดีโอ... (50%)",
            "text": "Schedule for later"
        }

        with self.assertRaises(RuntimeError) as ctx:
            wait_for_schedule_option_ready(mock_driver, timeout=0.2)
        self.assertIn("Schedule for later", str(ctx.exception))
        self.assertIn("ยังไม่พร้อมใช้งาน", str(ctx.exception))


class TestMetaAutopostCaptionAndNavigationHardening(unittest.TestCase):
    def test_resolve_item_caption_from_path_and_folder(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            ep_dir = Path(tmpdir) / "19 - Test Episode"
            ep_dir.mkdir()
            video_file = ep_dir / "EP19_วิดีโอ.mp4"
            video_file.write_bytes(b"fake")
            cap_file = ep_dir / "EP19_แคปชั่น.txt"
            cap_file.write_text("  แคปชั่นทดสอบการเงิน\n#การเงิน #shorts  ", encoding="utf-8")

            # Explicit caption_path
            resolved_explicit = resolve_item_caption({"caption_path": str(cap_file)})
            self.assertIn("แคปชั่นทดสอบการเงิน", resolved_explicit)
            self.assertTrue(resolved_explicit.endswith("#shorts"))

            # Auto-discovery from video directory (e.g. EP19_แคปชั่น.txt)
            resolved_auto = resolve_item_caption({"video_path": str(video_file)})
            self.assertEqual(resolved_auto, resolved_explicit)

            # Priority check for Caption.md inside subfolder
            md_dir = Path(tmpdir) / "20 - Markdown"
            cap_subdir = md_dir / "8 - Caption"
            cap_subdir.mkdir(parents=True)
            (cap_subdir / "Caption.md").write_text("จาก Caption.md #shorts", encoding="utf-8")
            (md_dir / "other.txt").write_text("fallback txt", encoding="utf-8")
            vid_sub = md_dir / "6 - Videos"
            vid_sub.mkdir()
            vid2 = vid_sub / "combined.mp4"
            vid2.write_bytes(b"fake")
            self.assertEqual(resolve_item_caption({"video_path": str(vid2)}), "จาก Caption.md #shorts")

    def test_step3_empty_caption_raises_and_cdp_paste_succeeds_without_execcommand(self):
        mock_driver = MagicMock()
        with self.assertRaises(ValueError):
            step_3_insert_caption(mock_driver, "")

        expected = "กู้ 1 ล้าน ดอกเบี้ยต่างกัน 2 เท่า ทดสอบความยาวแคปชั่นจริง #ดอกเบี้ย #shorts"
        mock_tb = MagicMock()
        mock_tb.is_displayed.return_value = True
        mock_driver.find_elements.return_value = [mock_tb]

        script_calls = []

        def fake_execute_script(script, *args):
            script_calls.append(script)
            if "const candidates" in script and "tb.innerText !== undefined" in script:
                # 1st verify (pre_ver): empty; after Method A & post-blur: populated
                verify_count = sum(1 for s in script_calls if "tb.innerText !== undefined" in s and "getBoundingClientRect().height > 10" in s)
                return "" if verify_count == 1 else expected
            if "target.getBoundingClientRect()" in script:
                return {"x": 200.0, "y": 150.0, "w": 400.0, "h": 80.0, "text": ""}
            if "const tb = visible[0]" in script and "tb.scrollIntoView" in script:
                return mock_tb
            if "return tb;" in script:
                return mock_tb
            return False

        mock_driver.execute_script.side_effect = fake_execute_script

        fake_proc = MagicMock()
        with patch.object(sys, "platform", "darwin"), \
             patch("app.meta_autopost.time.sleep"), \
             patch("app.meta_autopost.subprocess.Popen", return_value=fake_proc):
            ok = step_3_insert_caption(mock_driver, expected)

        self.assertTrue(ok)
        self.assertFalse(any("execCommand" in s for s in script_calls))

        paste_calls = [
            call.args
            for call in mock_driver.execute_cdp_cmd.call_args_list
            if call.args and call.args[0] == "Input.dispatchKeyEvent"
            and call.args[1].get("commands") == ["paste"]
        ]
        self.assertTrue(paste_calls)
        self.assertEqual(paste_calls[0][1].get("modifiers"), 4)

    def test_verify_caption_in_dom_rejects_duplicate_hashtags_and_oversized_text(self):
        expected = "เนื้อหาแคปชั่นยาวพอสมควรเพื่อทดสอบการตรวจจับแฮชแท็กซ้ำ #ดอกเบี้ยคงที่ #shorts"

        # Exact match passes
        mock_driver = MagicMock()
        mock_driver.execute_script.return_value = expected
        self.assertTrue(_verify_caption_in_dom(mock_driver, expected)["ok"])

        # Duplicate hashtag fails even when prefix/tail match
        mock_driver.execute_script.return_value = f"#ดอกเบี้ยคงที่ {expected}"
        res_dup = _verify_caption_in_dom(mock_driver, expected)
        self.assertFalse(res_dup["ok"])
        self.assertIn("hashtag=False", res_dup["reason"])

        # Oversized corrupted text (>115%) fails even without duplicate first hashtag
        mock_driver.execute_script.return_value = f"{expected} " + ("ข้อความซ้ำเกินขนาด " * 10) + "#shorts"
        res_over = _verify_caption_in_dom(mock_driver, expected)
        self.assertFalse(res_over["ok"])
        self.assertIn("len=", res_over["reason"])

    def test_safe_navigate_discarding_unsaved_handles_alert_and_leave_modal(self):
        target_url = "https://business.facebook.com/latest/reels_composer/?asset_id=549757298219614"

        # Case 1: Native browser beforeunload alert triggers UnexpectedAlertPresentException
        driver_alert = MagicMock()
        driver_alert.current_url = target_url
        alert_obj = MagicMock()
        type(driver_alert.switch_to).alert = property(lambda self: alert_obj)
        alert_obj.accept.side_effect = [NoAlertPresentException("none"), None]
        driver_alert.get.side_effect = [UnexpectedAlertPresentException("Changes you made may not be saved"), None]
        driver_alert.execute_script.return_value = None

        with patch("app.meta_autopost.time.sleep"):
            _safe_navigate_discarding_unsaved(driver_alert, target_url)

        self.assertEqual(driver_alert.get.call_count, 2)
        self.assertGreaterEqual(alert_obj.accept.call_count, 2)

        # Case 2: In-page Meta Leave/Discard modal detected after get(), clicks Leave and finishes navigation
        driver_modal = MagicMock()
        type(driver_modal).current_url = property(lambda self: "https://business.facebook.com/latest/posts/scheduled_posts" if driver_modal.get.call_count < 2 else target_url)
        alert_none = MagicMock()
        alert_none.accept.side_effect = NoAlertPresentException("none")
        type(driver_modal.switch_to).alert = property(lambda self: alert_none)
        driver_modal.execute_script.side_effect = [
            None,    # clear onbeforeunload
            "leave", # _dismiss_unsaved_leave_dialogs clicked 'leave'
        ]

        with patch("app.meta_autopost.time.sleep"):
            _safe_navigate_discarding_unsaved(driver_modal, target_url)

        self.assertEqual(driver_modal.get.call_count, 2)

    def test_step6_submit_schedule_handles_confirm_and_error_modals_without_driver_get(self):
        # Case 1: Confirm modal clicked cleanly, then redirects away from reels_composer
        mock_driver = MagicMock()
        submit_el = MagicMock()
        submit_el.get_attribute.return_value = None
        url_state = {"val": "https://business.facebook.com/latest/reels_composer/?asset_id=549757298219614"}
        type(mock_driver).current_url = property(lambda self: url_state["val"])

        call_seq = {"n": 0}

        def fake_exec(script, *args):
            if "const isSubmitText" in script:
                return submit_el
            if "const dlg = dialogs[i]" in script:
                call_seq["n"] += 1
                if call_seq["n"] == 1:
                    return {
                        "action": "modal",
                        "text": "Confirm schedule changes?",
                        "buttons": [{"text": "Confirm", "disabled": False}, {"text": "Cancel", "disabled": False}],
                    }
                url_state["val"] = "https://business.facebook.com/latest/posts/scheduled_posts"
                return None
            if "clicked_label" in script or "const b = Array.from(dialogs[i]" in script:
                return "Confirm"
            return None

        mock_driver.execute_script.side_effect = fake_exec

        with patch("app.meta_autopost.time.sleep"), \
             patch("app.meta_autopost._save_step6_screenshot"):
            self.assertTrue(step_6_submit_schedule(mock_driver))
        mock_driver.get.assert_not_called()

        # Case 2: Error modal raises RuntimeError immediately without calling driver.get()
        err_driver = MagicMock()
        err_submit = MagicMock()
        err_submit.get_attribute.return_value = None
        err_driver.current_url = "https://business.facebook.com/latest/reels_composer/?asset_id=549757298219614"

        def fake_err_exec(script, *args):
            if "const isSubmitText" in script:
                return err_submit
            if "const dlg = dialogs[i]" in script:
                return {
                    "action": "modal",
                    "text": "Something went wrong. Couldn't schedule post.",
                    "buttons": [{"text": "OK", "disabled": False}],
                }
            return None

        err_driver.execute_script.side_effect = fake_err_exec

        with patch("app.meta_autopost.time.sleep"), \
             patch("app.meta_autopost._save_step6_screenshot"):
            with self.assertRaises(RuntimeError) as ctx:
                step_6_submit_schedule(err_driver)
        self.assertIn("Meta แจ้งข้อผิดพลาด", str(ctx.exception))
        err_driver.get.assert_not_called()

    def test_runner_normalizes_and_refuses_empty_caption(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            cap_path = Path(tmpdir) / "EP15_แคปชั่น.txt"
            cap_path.write_text("แคปชั่น EP15 ทดสอบ #shorts", encoding="utf-8")
            vid_path = Path(tmpdir) / "EP15_วิดีโอ.mp4"
            vid_path.write_bytes(b"fake")

            norm = runner_mod.normalize_runner_item({
                "folder_name": "15 - Test",
                "video_path": str(vid_path),
                "caption_path": str(cap_path),
                "schedule_time": "2026-12-06T18:00",
            })
            self.assertEqual(norm["subfolder_name"], "15 - Test")
            self.assertEqual(norm["scheduled_datetime"], "2026-12-06T18:00")
            self.assertEqual(norm["caption"], "แคปชั่น EP15 ทดสอบ #shorts")
            self.assertTrue(norm["has_caption"])

            # Empty caption in an isolated directory must refuse to submit to 6969
            empty_dir = Path(tmpdir) / "empty_ep"
            empty_dir.mkdir()
            with patch("scripts.meta_autopost_runner.requests.post") as mock_post:
                with self.assertRaises(ValueError):
                    runner_mod.run_meta_runner(
                        items=[{"video_path": str(empty_dir / "empty.mp4"), "scheduled_datetime": "2026-12-11T18:00"}]
                    )
                mock_post.assert_not_called()

    def test_main_normalizes_caption_path_and_raises_400_on_empty_caption(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            cap_path = Path(tmpdir) / "EP19_แคปชั่น.txt"
            cap_path.write_text("แคปชั่น API ทดสอบ #shorts", encoding="utf-8")
            norm = main_mod._normalize_meta_post_items([{
                "folder_name": "19 - Test",
                "video_path": str(Path(tmpdir) / "EP19_วิดีโอ.mp4"),
                "caption_path": str(cap_path),
                "schedule_time": "2026-12-10T18:00",
            }])
            self.assertEqual(norm[0]["caption"], "แคปชั่น API ทดสอบ #shorts")
            self.assertEqual(norm[0]["subfolder_name"], "19 - Test")
            self.assertEqual(norm[0]["scheduled_datetime"], "2026-12-10T18:00")

        with tempfile.TemporaryDirectory() as empty_dir:
            req = main_mod.MetaRunRequest(
                items=[{"video_path": str(Path(empty_dir) / "nonexistent.mp4"), "scheduled_datetime": "2026-12-20T18:00"}]
            )
            with self.assertRaises(HTTPException) as ctx:
                main_mod.run_meta_autopost(req)
        self.assertEqual(ctx.exception.status_code, 400)
        self.assertIn("ไม่มีข้อความแคปชั่น", ctx.exception.detail)

    def test_step2_zero_stall_raises_fast(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            vid = Path(tmpdir) / "stall.mp4"
            vid.write_bytes(b"fake")

            mock_driver = MagicMock()
            add_btn = MagicMock()
            stealth_input = MagicMock()
            mock_driver.find_element.return_value = stealth_input

            def fake_exec(script, *args):
                if "window.__stealthInput = null" in script:
                    return None
                if "Add video" in script:
                    return add_btn
                if "arguments[0].click();" in script:
                    return None
                if "const hasVideo =" in script:
                    return True
                if "progressVal" in script:
                    return {
                        "done": False,
                        "shareEnabled": False,
                        "progressVal": 0,
                        "has100": False,
                        "hasPartial": True,
                        "hasThumbnailBlock": False,
                        "partialPct": "0%",
                    }
                return None

            mock_driver.execute_script.side_effect = fake_exec

            fake_clock = {"t": 100.0}

            def fake_time():
                fake_clock["t"] += 15.0
                return fake_clock["t"]

            with patch("app.meta_autopost.time.time", side_effect=fake_time), \
                 patch("app.meta_autopost.time.sleep"):
                with self.assertRaises(RuntimeError) as ctx:
                    step_2_upload_video(mock_driver, str(vid), upload_100_timeout=180.0, zero_stall_timeout=40.0)
            self.assertIn("0%", str(ctx.exception))

    def test_step4_share_stall_raises_fast(self):
        mock_driver = MagicMock()

        def fake_exec(script, *args):
            if "scheduling options" in script:
                return False
            if "shareBtn" in script:
                return {"found": True, "enabled": False, "uploadText": "Loading...%"}
            return None

        mock_driver.execute_script.side_effect = fake_exec
        fake_clock = {"t": 200.0}

        def fake_time():
            fake_clock["t"] += 10.0
            return fake_clock["t"]

        with patch("app.meta_autopost.time.time", side_effect=fake_time), \
             patch("app.meta_autopost.time.sleep"):
            with self.assertRaises(RuntimeError) as ctx:
                step_4_click_share_tab(mock_driver, timeout=90.0, stall_timeout=45.0)
        self.assertIn("แท็บ Share ค้าง", str(ctx.exception))

    def test_runner_stall_timeout_calls_stop_and_raises(self):
        run_resp = MagicMock()
        run_resp.status_code = 200
        run_resp.json.return_value = {"ok": True, "message": "started"}

        stop_resp = MagicMock()
        stop_resp.status_code = 200

        prog_resp = MagicMock()
        prog_resp.status_code = 200
        prog_resp.json.return_value = {
            "status": "running",
            "percent": 10,
            "current": 3,
            "total": 20,
            "message": "[3/20] กำลังโพสต์: EP22",
            "errors": [],
        }

        post_calls = []

        def fake_post(url, **kwargs):
            post_calls.append(url)
            if url.endswith("/run"):
                return run_resp
            return stop_resp

        fake_clock = {"t": 500.0}

        def fake_time():
            fake_clock["t"] += 90.0
            return fake_clock["t"]

        with patch("scripts.meta_autopost_runner.requests.post", side_effect=fake_post), \
             patch("scripts.meta_autopost_runner.requests.get", return_value=prog_resp), \
             patch("scripts.meta_autopost_runner.time.time", side_effect=fake_time), \
             patch("scripts.meta_autopost_runner.time.sleep"):
            with self.assertRaises(TimeoutError) as ctx:
                runner_mod.run_meta_runner(
                    items=[{
                        "video_path": "/tmp/v.mp4",
                        "caption": "ทดสอบแคปชั่น #shorts",
                        "scheduled_datetime": "2026-12-01T08:00",
                    }],
                    stall_timeout=240.0,
                )
        self.assertIn("ค้างไม่คืบหน้า", str(ctx.exception))
        self.assertTrue(any(u.endswith("/api/meta-autopost/stop") for u in post_calls))

    def test_stage_video_locally_stages_and_cleans_up(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            vid = Path(tmpdir) / "ep40_sample.mp4"
            payload = b"fake-mp4-data-" * 1024
            vid.write_bytes(payload)

            staged_dirs = []
            real_stage = meta_mod._stage_video_locally_if_needed

            def capture_stage(p):
                staged_path, sdir = real_stage(p)
                staged_dirs.append((staged_path, sdir))
                return staged_path, sdir

            with patch("app.meta_autopost._is_cloud_or_dataless_file", return_value=True):
                staged_path, stage_dir = meta_mod._stage_video_locally_if_needed(str(vid))
                self.assertIsNotNone(stage_dir)
                self.assertNotEqual(staged_path, str(vid))
                self.assertEqual(Path(staged_path).name, vid.name)
                self.assertEqual(Path(staged_path).read_bytes(), payload)
                if stage_dir:
                    meta_mod.shutil.rmtree(stage_dir, ignore_errors=True)

                mock_driver = MagicMock()
                mock_driver.execute_script.return_value = None  # causes fast_poll to fail -> error path cleanup
                with patch("app.meta_autopost._stage_video_locally_if_needed", side_effect=capture_stage), \
                     patch("app.meta_autopost.fast_poll", return_value=None):
                    with self.assertRaises(RuntimeError):
                        step_2_upload_video(mock_driver, str(vid))

            self.assertEqual(len(staged_dirs), 1)
            self.assertIsNotNone(staged_dirs[0][1])
            self.assertFalse(Path(staged_dirs[0][1]).exists())

    def test_wait_for_schedule_option_not_found_fails_fast(self):
        mock_driver = MagicMock()
        mock_driver.execute_script.return_value = {
            "status": "not_found",
            "uploadText": "",
            "message": "ยังไม่พบตัวเลือก Schedule for later บนหน้าจอ",
        }
        fake_clock = {"t": 1000.0}

        def fake_time():
            return fake_clock["t"]

        def fake_sleep(_sec):
            fake_clock["t"] += 5.0

        with patch("app.meta_autopost.time.time", side_effect=fake_time), \
             patch("app.meta_autopost.time.sleep", side_effect=fake_sleep):
            with self.assertRaises(RuntimeError) as ctx:
                wait_for_schedule_option_ready(mock_driver, timeout=120.0, not_found_timeout=35.0)
        self.assertIn("ไม่พบตัวเลือก 'Schedule for later'", str(ctx.exception))
        self.assertLess(fake_clock["t"], 1050.0)

    def test_block_web_push_notifications_calls_cdp_and_dismisses_inpage_modal(self):
        mock_driver = MagicMock()
        mock_driver.execute_script.side_effect = [None, "Block"]

        res = block_web_push_notifications(
            mock_driver,
            target_url="https://business.facebook.com/latest/reels_composer/?asset_id=549757298219614",
        )

        self.assertIn("https://business.facebook.com", res["blocked_origins"])
        self.assertIn("https://www.facebook.com", res["blocked_origins"])
        self.assertTrue(res["dismissed_inpage"])

        cdp_calls = [call.args for call in mock_driver.execute_cdp_cmd.call_args_list]
        perm_notif_calls = [
            args[1]
            for args in cdp_calls
            if args[0] == "Browser.setPermission" and args[1].get("permission") == {"name": "notifications"}
        ]
        self.assertEqual(
            {c["origin"] for c in perm_notif_calls},
            {"https://business.facebook.com", "https://www.facebook.com"},
        )
        self.assertTrue(all(c["setting"] == "denied" for c in perm_notif_calls))
        self.assertTrue(any(args[0] == "Page.addScriptToEvaluateOnNewDocument" for args in cdp_calls))
        self.assertEqual(mock_driver.execute_script.call_count, 2)


if __name__ == "__main__":
    unittest.main()
