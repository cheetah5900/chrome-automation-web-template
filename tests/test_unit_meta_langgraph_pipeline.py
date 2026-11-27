import tempfile
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from unittest.mock import MagicMock, patch

from automation.meta_langgraph_pipeline import (
    inspect_scheduled_posts_cdp,
    request_refill_stop,
    reset_refill_stop,
    run_pipeline,
)
from automation.state_store import EpisodeStateStore
from automation.telegram_bot import handle_command


def _make_sample_workspace(root: Path, ep_nums: tuple[int, ...] = (60, 61)) -> tuple[dict, list[Path]]:
    main_dir = root / "finance_videos"
    main_dir.mkdir()
    created = []
    for ep_num in ep_nums:
        ep_dir = main_dir / f"{ep_num} - Episode {ep_num}"
        ep_dir.mkdir()
        (ep_dir / f"EP{ep_num}_วิดีโอ.mp4").write_bytes(b"fake-video")
        (ep_dir / f"EP{ep_num}_แคปชั่น.txt").write_text(
            f"แคปชั่นตอนที่ {ep_num} ทดสอบระบบอัตโนมัติ #การเงิน #shorts",
            encoding="utf-8",
        )
        created.append(ep_dir)

    cfg = {
        "bot_token": "dummy-bot-token",
        "chat_id": "123456789",
        "page_name": "Test Finance Page",
        "composer_url": "https://business.facebook.com/latest/reels_composer/?asset_id=111",
        "scheduled_url": "https://business.facebook.com/latest/posts/scheduled_posts?asset_id=111",
        "main_folder": str(main_dir),
        "archive_folder": "archived",
        "slots": ["08:00", "18:00"],
        "days_ahead": 25,
        "min_stock": 5,
        "target_stock": 15,
        "producer_project_dir": str(root),
        "producer_script": "scripts/new_episode.sh",
        "voicestudio_url": "http://127.0.0.1:3900/profiles",
        "debug_port": 9223,
        "api_base": "http://127.0.0.1:6969",
        "delay_min": 0.0,
        "delay_max": 0.0,
        "stall_timeout": 60.0,
    }
    return cfg, created


class TestMetaLangGraphPipeline(unittest.TestCase):
    def setUp(self):
        reset_refill_stop()

    def tearDown(self):
        reset_refill_stop()

    def test_state_store_upsert_is_done_and_transitions(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            db_path = Path(tmpdir) / "state.db"
            store = EpisodeStateStore(db_path)

            store.upsert_episode(
                episode_key="EP60",
                subfolder_name="60 - Test",
                video_path="/tmp/ep60.mp4",
                scheduled_datetime="2026-12-20T08:00",
                slot_type="morning",
                status="uploading",
                increment_attempts=True,
            )
            self.assertFalse(store.is_done("EP60"))
            self.assertEqual(store.get_episode("EP60")["attempts"], 1)

            store.upsert_episode(
                episode_key="EP60",
                subfolder_name="60 - Test",
                video_path="/tmp/ep60.mp4",
                status="scheduled",
                increment_attempts=True,
            )
            rec = store.get_episode("EP60")
            self.assertEqual(rec["scheduled_datetime"], "2026-12-20T08:00")
            self.assertEqual(rec["attempts"], 2)

            store.mark_status("EP60", "verified")
            self.assertTrue(store.is_done("EP60"))

            store.mark_status("EP60", "archived")
            self.assertTrue(store.is_done("EP60"))
            self.assertEqual(len(store.list_recent(limit=5)), 1)

    def test_pipeline_dry_run_skips_upload_and_sends_telegram_preview(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            cfg, _ = _make_sample_workspace(root)
            db_path = root / "state.db"

            live_schedule = {
                "ok": True,
                "slots": {
                    "2026-12-19T08:00": ["Existing Dec 19 08:00 caption"],
                },
                "error": "",
            }

            with patch("automation.meta_langgraph_pipeline.inspect_scheduled_posts_cdp", return_value=live_schedule), \
                 patch("automation.meta_langgraph_pipeline.run_meta_runner") as mock_runner, \
                 patch("automation.meta_langgraph_pipeline.send_message") as mock_tg:
                res = run_pipeline(
                    slot="morning",
                    max_date="2026-12-25",
                    dry_run=True,
                    notify_telegram=True,
                    config=cfg,
                    db_path=db_path,
                )

            mock_runner.assert_not_called()
            mock_tg.assert_called_once()
            self.assertEqual(len(res["planned_items"]), 2)
            self.assertEqual(res["planned_items"][0]["scheduled_datetime"], "2026-12-20T08:00")
            self.assertEqual(res["planned_items"][1]["scheduled_datetime"], "2026-12-21T08:00")
            self.assertIn("DRY-RUN", res["summary_text"])

    def test_pipeline_partial_verify_triggers_targeted_retry_then_archives(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            cfg, created_dirs = _make_sample_workspace(root)
            db_path = root / "state.db"

            inspect_seq = [
                {"ok": True, "slots": {"2026-12-19T08:00": ["Existing EP59"]}, "error": ""},
                {"ok": True, "slots": {"2026-12-20T08:00": ["แคปชั่นตอนที่ 60 OK"]}, "error": ""},
                {
                    "ok": True,
                    "slots": {
                        "2026-12-20T08:00": ["แคปชั่นตอนที่ 60 OK"],
                        "2026-12-21T08:00": ["แคปชั่นตอนที่ 61 OK"],
                    },
                    "error": "",
                },
            ]
            runner_batches = []

            def fake_runner(**kwargs):
                runner_batches.append([it["episode_key"] for it in kwargs["items"]])
                return {"ok": True}

            with patch("automation.meta_langgraph_pipeline.inspect_scheduled_posts_cdp", side_effect=inspect_seq), \
                 patch("automation.meta_langgraph_pipeline.run_meta_runner", side_effect=fake_runner), \
                 patch("automation.meta_langgraph_pipeline.send_message") as mock_tg:
                res = run_pipeline(
                    slot="morning",
                    max_date="2026-12-25",
                    dry_run=False,
                    auto_archive=True,
                    notify_telegram=True,
                    max_retry_rounds=1,
                    config=cfg,
                    db_path=db_path,
                )

            self.assertEqual(runner_batches, [["EP60", "EP61"], ["EP61"]])
            self.assertEqual(res["missing_items"], [])
            self.assertEqual(sorted(res["verified_slots"]), ["2026-12-20T08:00", "2026-12-21T08:00"])
            self.assertEqual(len(res["archived_folders"]), 2)
            self.assertFalse(created_dirs[0].exists())
            self.assertTrue((Path(cfg["main_folder"]) / "archived" / created_dirs[0].name).exists())
            self.assertGreaterEqual(mock_tg.call_count, 2)

            store = EpisodeStateStore(db_path)
            self.assertEqual(store.get_episode("EP60")["status"], "archived")
            self.assertEqual(store.get_episode("EP61")["status"], "archived")

    def test_dual_slot_25_day_autofill_fills_missing_morning_and_evening(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            cfg, _ = _make_sample_workspace(root, ep_nums=(60, 61, 62))
            db_path = root / "state.db"

            d1 = (datetime.now() + timedelta(days=1)).strftime("%Y-%m-%d")
            d2 = (datetime.now() + timedelta(days=2)).strftime("%Y-%m-%d")
            live_schedule = {
                "ok": True,
                "slots": {
                    f"{d1}T08:00": ["Already scheduled morning d1"],
                },
                "error": "",
            }

            with patch("automation.meta_langgraph_pipeline.inspect_scheduled_posts_cdp", return_value=live_schedule), \
                 patch("automation.meta_langgraph_pipeline.send_message"):
                res = run_pipeline(
                    slot="both",
                    days_ahead=25,
                    dry_run=True,
                    notify_telegram=False,
                    config=cfg,
                    db_path=db_path,
                )

            planned_slots = [it["scheduled_datetime"] for it in res["planned_items"]]
            self.assertEqual(planned_slots, [f"{d1}T18:00", f"{d2}T08:00", f"{d2}T18:00"])

    def test_archive_folders_moves_and_renames_date(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            cfg, created_dirs = _make_sample_workspace(root, ep_nums=(60,))
            cfg["archive_folder"] = "ลงแล้ว ลงถึง 14-12-26"
            cfg["archive_prefix"] = "ลงแล้ว ลงถึง "
            (Path(cfg["main_folder"]) / "ลงแล้ว ลงถึง 14-12-26").mkdir()
            db_path = root / "state.db"

            d_target = "2026-12-25T18:00"
            inspect_seq = [
                {"ok": True, "slots": {}, "error": ""},
                {"ok": True, "slots": {d_target: ["แคปชั่นตอนที่ 60 OK"]}, "error": ""},
            ]

            with patch("automation.meta_langgraph_pipeline.inspect_scheduled_posts_cdp", side_effect=inspect_seq), \
                 patch("automation.meta_langgraph_pipeline.run_meta_runner"), \
                 patch("automation.meta_langgraph_pipeline.send_message"):
                res = run_pipeline(
                    slot="evening",
                    start_date="2026-12-25",
                    max_date="2026-12-25",
                    dry_run=False,
                    auto_archive=True,
                    notify_telegram=False,
                    config=cfg,
                    db_path=db_path,
                )

            renamed_archive = Path(cfg["main_folder"]) / "ลงแล้ว ลงถึง 25-12-26"
            self.assertTrue(renamed_archive.exists())
            self.assertFalse((Path(cfg["main_folder"]) / "ลงแล้ว ลงถึง 14-12-26").exists())
            self.assertTrue((renamed_archive / created_dirs[0].name).exists())
            self.assertEqual(res["archive_dir_name"], "ลงแล้ว ลงถึง 25-12-26")

    def test_low_stock_refill_voicestudio_offline_and_online(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            cfg, _ = _make_sample_workspace(root, ep_nums=(60,))
            cfg["min_stock"] = 3
            cfg["target_stock"] = 3
            db_path = root / "state.db"

            # Case 1: VoiceStudio offline -> skips subprocess and reports voicestudio_offline
            with patch("automation.meta_langgraph_pipeline.inspect_scheduled_posts_cdp", return_value={"ok": True, "slots": {}, "error": ""}), \
                 patch("automation.meta_langgraph_pipeline._check_voicestudio_ready", return_value=False), \
                 patch("automation.meta_langgraph_pipeline.subprocess.run") as mock_sub, \
                 patch("automation.meta_langgraph_pipeline.send_message"):
                res_off = run_pipeline(
                    slot="both",
                    dry_run=False,
                    auto_refill=True,
                    refill_only=True,
                    notify_telegram=False,
                    config=cfg,
                    db_path=db_path,
                )
            mock_sub.assert_not_called()
            self.assertEqual(res_off["refill_status"], "voicestudio_offline")

            # Case 2: VoiceStudio online -> spawns producer script until target_stock=3 reached
            next_ep = {"num": 61}

            def fake_producer(*args, **kwargs):
                ep_dir = Path(cfg["main_folder"]) / f"{next_ep['num']} - Generated"
                ep_dir.mkdir(exist_ok=True)
                (ep_dir / f"EP{next_ep['num']}_วิดีโอ.mp4").write_bytes(b"gen-mp4")
                (ep_dir / f"EP{next_ep['num']}_แคปชั่น.txt").write_text("generated caption #shorts", encoding="utf-8")
                next_ep["num"] += 1
                m_res = MagicMock()
                m_res.returncode = 0
                m_res.stdout = "== finished"
                m_res.stderr = ""
                return m_res

            with patch("automation.meta_langgraph_pipeline.inspect_scheduled_posts_cdp", return_value={"ok": True, "slots": {}, "error": ""}), \
                 patch("automation.meta_langgraph_pipeline._check_voicestudio_ready", return_value=True), \
                 patch("automation.meta_langgraph_pipeline.subprocess.run", side_effect=fake_producer) as mock_sub_on, \
                 patch("automation.meta_langgraph_pipeline.send_message"):
                res_on = run_pipeline(
                    slot="both",
                    dry_run=False,
                    auto_refill=True,
                    refill_only=True,
                    notify_telegram=False,
                    config=cfg,
                    db_path=db_path,
                )

            self.assertEqual(mock_sub_on.call_count, 2)
            self.assertEqual(res_on["generated_count"], 2)
            self.assertEqual(res_on["remaining_stock"], 3)
            self.assertEqual(res_on["refill_status"], "completed")

    def test_telegram_bot_auth_help_and_commands(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            cfg = {
                "bot_token": "dummy-bot-token",
                "chat_id": "123456789",
                "api_base": "http://127.0.0.1:6969",
                "debug_port": 9223,
                "days_ahead": 25,
                "target_stock": 15,
            }
            db_path = str(Path(tmpdir) / "state.db")

            self.assertIsNone(handle_command("/status", chat_id="999999", config=cfg, db_path=db_path))

            help_reply = handle_command("/help", chat_id="123456789", config=cfg, db_path=db_path)
            self.assertIn("/run_auto", help_reply)
            self.assertIn("/refill", help_reply)
            self.assertIn("/stop", help_reply)

            with patch("automation.telegram_bot._check_port_6969", return_value=(True, {"status": "idle", "message": "ready"})), \
                 patch("automation.telegram_bot._check_chrome_port", return_value=True), \
                 patch("automation.telegram_bot.resolve_plate_finder_data_dir", return_value=Path(tmpdir)), \
                 patch("automation.telegram_bot.get_profile_lock_conflict", return_value=None):
                status_free = handle_command("/status", chat_id="123456789", config=cfg, db_path=db_path)
            self.assertIn("พร้อม", status_free)
            self.assertIn("เปิดอยู่", status_free)
            self.assertIn("คิวพอร์ต 9223: <b>ว่าง</b>", status_free)

            with patch("automation.telegram_bot._check_port_6969", return_value=(True, {"status": "idle", "message": "ready"})), \
                 patch("automation.telegram_bot._check_chrome_port", return_value=True), \
                 patch("automation.telegram_bot.resolve_plate_finder_data_dir", return_value=Path(tmpdir)), \
                 patch("automation.telegram_bot.get_profile_lock_conflict", return_value={"name": "สแกนกลุ่ม A"}):
                status_busy = handle_command("/status", chat_id="123456789", config=cfg, db_path=db_path)
            self.assertIn("คิวพอร์ต 9223: <b>ไม่ว่าง</b>", status_busy)
            self.assertIn("สแกนกลุ่ม A", status_busy)

            spawned = []
            with patch("automation.telegram_bot.run_pipeline") as mock_pipe:
                auto_reply = handle_command(
                    "/run_auto",
                    chat_id="123456789",
                    config=cfg,
                    runner_spawner=lambda fn: spawned.append(fn),
                    db_path=db_path,
                )
                self.assertIn("/run_auto", auto_reply)
                self.assertEqual(len(spawned), 1)
                spawned[0]()
                self.assertTrue(mock_pipe.called)
                self.assertEqual(mock_pipe.call_args.kwargs["slot"], "both")
                self.assertTrue(mock_pipe.call_args.kwargs["auto_archive"])
                self.assertTrue(mock_pipe.call_args.kwargs["auto_refill"])

            spawned.clear()
            with patch("automation.telegram_bot.run_pipeline") as mock_pipe_refill:
                refill_reply = handle_command(
                    "/refill",
                    chat_id="123456789",
                    config=cfg,
                    runner_spawner=lambda fn: spawned.append(fn),
                    db_path=db_path,
                )
                self.assertIn("/refill", refill_reply)
                spawned[0]()
                self.assertTrue(mock_pipe_refill.call_args.kwargs["refill_only"])

            mock_stop_resp = MagicMock(ok=True)
            with patch("automation.telegram_bot.requests.post", return_value=mock_stop_resp):
                stop_reply = handle_command("/stop", chat_id="123456789", config=cfg, db_path=db_path)
            self.assertIn("หยุด", stop_reply)

    def test_inspect_scheduled_posts_uses_level3_chrome_port_lock(self):
        lock_calls = []

        class FakeLockCM:
            def __init__(self, port, **kwargs):
                lock_calls.append((port, kwargs))

            def __enter__(self):
                return {"port": 9223}

            def __exit__(self, exc_type, exc, tb):
                return False

        with patch("automation.meta_langgraph_pipeline.chrome_port_lock", side_effect=FakeLockCM), \
             patch("automation.meta_langgraph_pipeline.urllib.request.urlopen", side_effect=OSError("no browser")):
            res = inspect_scheduled_posts_cdp(
                port=9223,
                scheduled_url="https://business.facebook.com/latest/posts/scheduled_posts?asset_id=549757298219614",
            )

        self.assertFalse(res["ok"])
        self.assertEqual(len(lock_calls), 1)
        port_arg, kw = lock_calls[0]
        self.assertEqual(port_arg, 9223)
        self.assertEqual(kw["lane"], "scrape")
        self.assertEqual(kw["priority"], 3.0)


if __name__ == "__main__":
    unittest.main()
