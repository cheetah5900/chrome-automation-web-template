# Meta Auto Post (`meta-autopost`)

Mandatory workflow skill for Meta Business Suite Reels Auto Post. Read this skill (or `.agents/skills/meta-autopost/SKILL.md`) before invoking or running Meta Auto Post.

## Architecture: Official Runner -> Port 6969

- **Official Runner**: `scripts/meta_autopost_runner.py`
- **Backend Processor**: FastAPI server on Port `6969` (`http://127.0.0.1:6969` -> `app/main.py` -> `app/meta_autopost.py`)

Do NOT execute `app/meta_autopost.py` directly or write temporary runner scripts that bypass Port `6969`. Always invoke `scripts/meta_autopost_runner.py`, which sends `/api/meta-autopost/scan` and `/api/meta-autopost/run` requests to Port `6969` and monitors `/api/meta-autopost/progress`.

## Quick Command

```bash
/Users/litarcopperkaikem/Documents/Repositiry/zoho-helper/venv/bin/python3 scripts/meta_autopost_runner.py \
  --main-folder "<MAIN_FOLDER_PATH>" \
  --subfolders "<SELECTOR>" \
  --prefix "combined" \
  --start-date "YYYY-MM-DD" \
  --start-hour 8 \
  --start-minute 0 \
  --port 9223 \
  --target-url "https://business.facebook.com/latest/reels_composer/?asset_id=<ASSET_ID>&business_id=<BUSINESS_ID>"
```

## Critical Constraints

1. **Always check Port 6969 is running fresh code**: Restart Uvicorn on `6969` after any change to `app/meta_autopost.py` or `app/main.py`.
2. **Respect Browser Port**: Pass `--port 9223` (or the user's specified port); never touch Port `9222` if used by another project.
3. **Never click `Customise post for Facebook and Instagram`**: Keep the switch OFF so FB and IG share one caption.
4. **Always use real captions (`Caption.md`)** and wait for 100% upload + settle before inserting/committing/verifying caption and clicking `Share`.
5. **Post-Schedule Check**: Verify on `scheduled_posts` that `aria-label='Tick item with caption "..."'` contains the real caption rather than `""`.
