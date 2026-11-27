---
name: meta-autopost
description: Mandatory guide for scheduling Meta Business Suite Reels via the official Port 6969 runner (`scripts/meta_autopost_runner.py`). Always read this skill before calling or running Meta Auto Post.
---

# Meta Auto Post Skill (Official Port 6969 Runner Workflow)

## 1. Official Entry Point & Architecture

- **Official Runner File**: `scripts/meta_autopost_runner.py`
- **How It Works**:
  1. The runner (`scripts/meta_autopost_runner.py`) NEVER drives Selenium or the browser directly.
  2. It sends HTTP requests to the local **FastAPI server on Port 6969** (`http://127.0.0.1:6969`):
     - `POST /api/meta-autopost/scan` — scans episode subfolders, finds video files (`combined*` etc.) and `Caption.md`, and builds schedule datetimes.
     - `POST /api/meta-autopost/run` — enqueues the job to Port 6969 (`app/main.py` -> `_meta_autopost_worker` -> `app/meta_autopost.py`), attaching to the requested Chrome/Brave debug port (e.g. `9223`).
     - `GET /api/meta-autopost/progress` — polls real-time job status and errors until completion.
  3. All browser automation logic lives inside the 6969 backend (`app/meta_autopost.py`).
- **Deprecated/Legacy Wrapper**: `scripts/meta_autopost.py` simply forwards to `scripts/meta_autopost_runner.py`. Never write ad-hoc scripts that import `app.meta_autopost` directly to bypass Port 6969.

## 2. Standard CLI Invocation

```bash
/Users/litarcopperkaikem/Documents/Repositiry/zoho-helper/venv/bin/python3 scripts/meta_autopost_runner.py \
  --main-folder "<MAIN_FOLDER_PATH>" \
  --subfolders "<EPISODE_SELECTOR>" \
  --prefix "combined" \
  --start-date "YYYY-MM-DD" \
  --start-hour 8 \
  --start-minute 0 \
  --port 9223 \
  --target-url "https://business.facebook.com/latest/reels_composer/?asset_id=<ASSET_ID>&business_id=<BUSINESS_ID>"
```

Useful flags:
- `--dry-run`: Preview scanned episodes, videos, and scheduled times without submitting to Meta.
- `--port 9223`: Instruct Port 6969 to attach to Chrome/Brave debug Port `9223` (never touch Port `9222` if reserved for another workflow).
- `--start-minute 0`: Set a deterministic minute instead of random `0-59`.

## 3. Mandatory Safety & Reliability Rules

1. **Always dispatch through Port 6969**: Verify `http://127.0.0.1:6969` is running before invoking the runner (`lsof -i :6969` or `curl http://127.0.0.1:6969/api/meta-autopost/progress`). If `app/meta_autopost.py` or `app/main.py` was modified, restart the Uvicorn process on Port 6969 before running.
2. **NEVER click `Customise post for Facebook and Instagram`**: That toggle switch (`input[role="switch"][aria-label*="Customise" i]`) must remain OFF so Facebook and Instagram share the exact same caption.
3. **Always use real captions from `Caption.md`**: Never substitute placeholder or test captions during runs.
4. **Wait for 100% video upload before caption insertion**: Meta Business Suite renders the `Thumbnail` block and re-renders `Reel details` when upload hits 100%, which wipes uncommitted Lexical editor state and shifts the textbox down under the bottom footer bar. Always scroll the textbox to viewport center (`{block: 'center'}`), paste real text (`pbcopy` + `Cmd+V` / CDP `Input.insertText`), dismiss hashtag autocomplete (`Escape`), blur onto `Reel details`, and verify DOM match.
5. **Pre-Share & Post-Schedule Verification**:
   - Re-verify the caption inside the Description textbox before clicking the `Share` tab.
   - After scheduling, confirm on `scheduled_posts` (`aria-label='Tick item with caption "..."'`) that the caption is genuinely saved for both Facebook and Instagram (not `"Your reel"` with `caption ""`).
