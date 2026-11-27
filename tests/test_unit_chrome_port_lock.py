import json
import os
import shutil
import subprocess
import tempfile
import threading
import time
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

from app.chrome_port_lock import chrome_port_lock, get_profile_lock_conflict

PLATE_FINDER_JOB_LOCK = Path("/Users/litarcopperkaikem/Documents/Repositiry/plate-finder/src/job-lock.js")


class TestChromePortLock(unittest.TestCase):
    def setUp(self):
        self.tmp_dir = Path(tempfile.mkdtemp(prefix="test_chrome_port_lock_"))

    def tearDown(self):
        shutil.rmtree(self.tmp_dir, ignore_errors=True)

    def test_acquire_and_release_schema(self):
        lock_path = self.tmp_dir / "chrome-port-9223.lock"
        state_path = self.tmp_dir / "jobs-state.json"

        with chrome_port_lock(
            9223,
            job_name="Meta Auto Post (1/6)",
            base_last_name="Meta Auto Post",
            data_dir=self.tmp_dir,
        ) as info:
            self.assertEqual(info["port"], 9223)
            self.assertTrue(lock_path.is_file())
            payload = json.loads(lock_path.read_text(encoding="utf-8"))
            self.assertEqual(payload["name"], "Meta Auto Post (1/6)")
            self.assertEqual(payload["lane"], "scrape")
            self.assertEqual(payload["cdpPort"], 9223)
            self.assertEqual(payload["pid"], os.getpid())
            self.assertTrue(payload["token"])
            self.assertTrue(payload["startedAt"].endswith("Z"))

        self.assertFalse(lock_path.exists())
        self.assertTrue(state_path.is_file())
        state = json.loads(state_path.read_text(encoding="utf-8"))
        self.assertEqual(state["waiting"], [])
        self.assertIn("Meta Auto Post", state["last"])
        self.assertTrue(state["last"]["Meta Auto Post"]["ok"])
        self.assertEqual(state["last"]["Meta Auto Post"]["lane"], "scrape")

    def test_contention_waiter_registration_and_on_wait(self):
        lock_path = self.tmp_dir / "chrome-port-9223.lock"
        state_path = self.tmp_dir / "jobs-state.json"

        holder_payload = {
            "name": "ดันโพสต์",
            "lane": "comment",
            "cdpPort": 9223,
            "pid": os.getpid(),
            "token": f"{os.getpid()}:999:holder",
            "startedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z",
        }
        lock_path.write_text(json.dumps(holder_payload), encoding="utf-8")

        wait_events = []
        acquired_event = threading.Event()
        done_event = threading.Event()
        errors = []

        def _worker():
            try:
                with chrome_port_lock(
                    9223,
                    job_name="Meta Auto Post (1/2)",
                    poll_interval=0.05,
                    on_wait=lambda info: wait_events.append(info),
                    data_dir=self.tmp_dir,
                ):
                    acquired_event.set()
            except Exception as exc:
                errors.append(exc)
            finally:
                done_event.set()

        t = threading.Thread(target=_worker, daemon=True)
        t.start()

        deadline = time.monotonic() + 3.0
        seen_waiting = None
        while time.monotonic() < deadline:
            if state_path.is_file():
                st = json.loads(state_path.read_text(encoding="utf-8"))
                if st.get("waiting"):
                    seen_waiting = st["waiting"]
                    break
            time.sleep(0.03)

        self.assertIsNotNone(seen_waiting)
        self.assertEqual(len(seen_waiting), 1)
        w = seen_waiting[0]
        self.assertEqual(w["name"], "Meta Auto Post (1/2)")
        self.assertEqual(w["lane"], "scrape")
        self.assertEqual(w["priority"], 3.0)
        self.assertEqual(w["lockScope"], "profile")
        self.assertEqual(w["cdpPort"], 9223)
        self.assertFalse(acquired_event.is_set())
        self.assertGreaterEqual(len(wait_events), 1)

        # Release holder lock
        lock_path.unlink(missing_ok=True)
        self.assertTrue(done_event.wait(timeout=3.0))
        self.assertEqual(errors, [])
        self.assertTrue(acquired_event.is_set())
        self.assertFalse(lock_path.exists())

    def test_priority_ordering_comment_meta_scrape(self):
        lock_path = self.tmp_dir / "chrome-port-9223.lock"
        state_path = self.tmp_dir / "jobs-state.json"

        holder_payload = {
            "name": "สแกนกลุ่มขายรถ",
            "lane": "scrape",
            "cdpPort": 9223,
            "pid": os.getpid(),
            "token": f"{os.getpid()}:100:init",
            "startedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z",
        }
        lock_path.write_text(json.dumps(holder_payload), encoding="utf-8")

        # Seed priority 2 scrape waiter and priority 1 comment waiter with different timestamps
        state = {
            "waiting": [
                {
                    "name": "สแกนกลุ่มขายรถ",
                    "lane": "scrape",
                    "priority": 2,
                    "pid": os.getpid(),
                    "token": "scrape-waiter",
                    "since": "2026-11-27T00:00:01.000Z",
                    "cdpPort": 9223,
                    "lockScope": "profile",
                },
                {
                    "name": "ดันโพสต์",
                    "lane": "comment",
                    "priority": 1,
                    "pid": os.getpid(),
                    "token": "urgent-comment-waiter",
                    "since": "2026-11-27T00:00:03.000Z",
                    "cdpPort": 9223,
                    "lockScope": "profile",
                },
            ],
            "last": {},
        }
        state_path.write_text(json.dumps(state), encoding="utf-8")

        acquired_order = []
        stop_flag = [False]

        def _meta_worker():
            with chrome_port_lock(
                9223,
                job_name="Meta Auto Post (1/1)",
                lane="scrape",
                priority=3.0,
                poll_interval=0.05,
                should_stop=lambda: stop_flag[0],
                data_dir=self.tmp_dir,
            ):
                acquired_order.append("meta")

        t = threading.Thread(target=_meta_worker, daemon=True)
        t.start()

        # Verify Meta inserted at priority 3 after priority 1 (comment) and priority 2 (scrape)
        deadline = time.monotonic() + 2.0
        sorted_names = []
        while time.monotonic() < deadline:
            st = json.loads(state_path.read_text(encoding="utf-8"))
            names = [w["name"] for w in st.get("waiting", [])]
            if len(names) == 3:
                sorted_names = names
                break
            time.sleep(0.02)

        self.assertEqual(sorted_names, ["ดันโพสต์", "สแกนกลุ่มขายรถ", "Meta Auto Post (1/1)"])

        # Release initial lock; urgent-comment-waiter (priority 1) blocks Meta until removed
        lock_path.unlink(missing_ok=True)
        time.sleep(0.15)
        self.assertEqual(acquired_order, [])

        # Remove urgent-comment-waiter; scrape-waiter (priority 2) still blocks Meta (priority 3)
        st = json.loads(state_path.read_text(encoding="utf-8"))
        st["waiting"] = [w for w in st["waiting"] if w["token"] != "urgent-comment-waiter"]
        state_path.write_text(json.dumps(st), encoding="utf-8")
        time.sleep(0.15)
        self.assertEqual(acquired_order, [])

        # Remove scrape-waiter; Meta (priority 3) now acquires
        st = json.loads(state_path.read_text(encoding="utf-8"))
        st["waiting"] = [w for w in st["waiting"] if w["token"] != "scrape-waiter"]
        state_path.write_text(json.dumps(st), encoding="utf-8")

        t.join(timeout=2.0)
        self.assertEqual(acquired_order, ["meta"])

    def test_dead_pid_and_stale_recovery_and_should_stop(self):
        lock_path = self.tmp_dir / "chrome-port-9223.lock"
        state_path = self.tmp_dir / "jobs-state.json"

        # 1. Dead PID lock should be cleared automatically
        dead_payload = {
            "name": "dead-job",
            "lane": "scrape",
            "cdpPort": 9223,
            "pid": 999999,
            "token": "999999:1:dead",
            "startedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z",
        }
        lock_path.write_text(json.dumps(dead_payload), encoding="utf-8")
        self.assertIsNone(get_profile_lock_conflict(self.tmp_dir, 9223))
        self.assertFalse(lock_path.exists())

        # 2. Stale lock (>45 min) with alive PID should be cleared automatically
        stale_ts = (datetime.now(timezone.utc) - timedelta(minutes=60)).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"
        stale_payload = {
            "name": "stale-job",
            "lane": "scrape",
            "cdpPort": 9223,
            "pid": os.getpid(),
            "token": f"{os.getpid()}:1:stale",
            "startedAt": stale_ts,
        }
        lock_path.write_text(json.dumps(stale_payload), encoding="utf-8")
        self.assertIsNone(get_profile_lock_conflict(self.tmp_dir, 9223))
        self.assertFalse(lock_path.exists())

        # 3. should_stop removes waiter cleanly
        alive_payload = {
            "name": "active-job",
            "lane": "comment",
            "cdpPort": 9223,
            "pid": os.getpid(),
            "token": f"{os.getpid()}:2:alive",
            "startedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z",
        }
        lock_path.write_text(json.dumps(alive_payload), encoding="utf-8")
        stop_flag = [False]

        def _trigger_stop():
            time.sleep(0.12)
            stop_flag[0] = True

        threading.Thread(target=_trigger_stop, daemon=True).start()
        with self.assertRaises(RuntimeError):
            with chrome_port_lock(
                9223,
                job_name="Meta Auto Post (stop-test)",
                poll_interval=0.04,
                should_stop=lambda: stop_flag[0],
                data_dir=self.tmp_dir,
            ):
                pass

        st = json.loads(state_path.read_text(encoding="utf-8"))
        self.assertEqual(st.get("waiting"), [])

    def test_node_plate_finder_interop(self):
        node_bin = shutil.which("node") or "/opt/homebrew/bin/node"
        if not Path(node_bin).exists() or not PLATE_FINDER_JOB_LOCK.is_file():
            self.skipTest("node or plate-finder/src/job-lock.js not available")

        env = {**os.environ, "PLATE_FINDER_DATA_DIR": str(self.tmp_dir)}
        js_url = PLATE_FINDER_JOB_LOCK.as_uri()

        # Case A: Python holds lock on 9223 -> Node sees conflict + runningProfiles
        with chrome_port_lock(9223, job_name="Meta Auto Post (1/6)", data_dir=self.tmp_dir):
            out = subprocess.check_output(
                [
                    node_bin,
                    "--input-type=module",
                    "-e",
                    (
                        f'import {{ readJobState, getProfileLockConflict }} from "{js_url}";'
                        "const st = readJobState();"
                        "const c = getProfileLockConflict(9223);"
                        "console.log(JSON.stringify({ st, c }));"
                    ),
                ],
                env=env,
                text=True,
            )
            parsed = json.loads(out)
            self.assertIsNotNone(parsed["c"])
            self.assertEqual(parsed["c"]["name"], "Meta Auto Post (1/6)")
            self.assertEqual(parsed["c"]["cdpPort"], 9223)
            self.assertEqual(parsed["c"]["lane"], "scrape")
            self.assertEqual(len(parsed["st"]["runningProfiles"]), 1)
            self.assertEqual(parsed["st"]["runningProfiles"][0]["cdpPort"], 9223)

        # Case B: Python is waiting in queue while holder owns 9223 -> Node hasPendingCommentWaiter(9223) is true
        lock_path = self.tmp_dir / "chrome-port-9223.lock"
        lock_path.write_text(
            json.dumps(
                {
                    "name": "สแกนกลุ่มขายรถ",
                    "lane": "scrape",
                    "cdpPort": 9223,
                    "pid": os.getpid(),
                    "token": f"{os.getpid()}:55:scrape",
                    "startedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z",
                }
            ),
            encoding="utf-8",
        )

        done_evt = threading.Event()

        def _waiter():
            with chrome_port_lock(9223, job_name="Meta Auto Post (2/6)", poll_interval=0.05, data_dir=self.tmp_dir):
                pass
            done_evt.set()

        t = threading.Thread(target=_waiter, daemon=True)
        t.start()

        state_path = self.tmp_dir / "jobs-state.json"
        deadline = time.monotonic() + 2.0
        while time.monotonic() < deadline:
            if state_path.is_file() and json.loads(state_path.read_text(encoding="utf-8")).get("waiting"):
                break
            time.sleep(0.03)

        out_wait = subprocess.check_output(
            [
                node_bin,
                "--input-type=module",
                "-e",
                (
                    f'import {{ readJobState, hasPendingCommentWaiter }} from "{js_url}";'
                    "console.log(JSON.stringify({"
                    "  pending9223: hasPendingCommentWaiter(9223),"
                    "  pending9224: hasPendingCommentWaiter(9224),"
                    "  waiting: readJobState().waiting"
                    "}));"
                ),
            ],
            env=env,
            text=True,
        )
        wait_res = json.loads(out_wait)
        self.assertFalse(wait_res["pending9223"])
        self.assertFalse(wait_res["pending9224"])
        self.assertEqual(len(wait_res["waiting"]), 1)
        self.assertEqual(wait_res["waiting"][0]["name"], "Meta Auto Post (2/6)")
        self.assertEqual(wait_res["waiting"][0]["priority"], 3)
        self.assertEqual(wait_res["waiting"][0]["lane"], "scrape")

        lock_path.unlink(missing_ok=True)
        self.assertTrue(done_evt.wait(timeout=3.0))


if __name__ == "__main__":
    unittest.main()
