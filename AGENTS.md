# Project Overview & Current Status

This project is a web-based automation controller for managing Google Chrome profiles, launching remote debugging sessions, and running automated workflows (including image/video generation and lakorn media import).

## Key Features
1. **Profile Launching**: Launches Chrome with a specified remote debugging port (default: `9222`) and user data directory. Supports setting up to 3 startup URLs.
2. **Lakorn Import Automation**: Functional scripts to automate lakorn import workflows.
3. **AI Image/Video Generation Automation**:
   - Automates prompt submission in Gemini/ChatGPT/Google Flow.
   - Flow Kit Extension Bridge (WebSocket `ws://127.0.0.1:9225` + HTTP callback `http://127.0.0.1:6969`) for direct API interaction with Google Flow.
   - Supports both **Standard Image-to-Video Mode** and **Prompt-Only (Text-to-Video) Mode** with unified 3-card UI layout.
   - Direct Google Flow project creation via `+ New Project` button and `/api/batch-uploader/create-project` tRPC bridge.
4. **Dynamic Tooltips & Status Polling**:
   - Pure CSS absolute-positioned glassmorphism tooltips added to all functional buttons.
   - Real-time Extension connection status polling (`Connected` / `Disconnected`).

## Project Architecture
- **`app/main.py`**: FastAPI backend exposing endpoints for configuration (`/api/config`), profile launcher (`/api/profiles/launch`), and selenium automation tasks.
- **`app/browser.py`**: Handles Chrome profile processes and subprocess management.
- **`agent/main.py`**: FastAPI + WebSocket agent server entry point managing Flow Kit extension connections on `ws://127.0.0.1:9225`.
- **`agent/services/flow_client.py`**: High-level client communicating with Google Flow API via Chrome Extension bridge.
- **`agent/api/batch_uploader.py`**: Batch uploader endpoints for scanning prompts, creating projects, and submitting generation tasks.
- **`extension/background.js`**: Chrome Extension background service worker intercepting Bearer tokens (`flowKey`) and proxying API calls through browser context.
- **`web/index.html`**: Main UI dashboard layout with modern dark glassmorphism theme.
- **`web/app.js`**: Dynamic frontend script managing API updates, project dropdowns, and batch operations.

## Current Runtime Status
- **Backend Server**: Running locally on `http://127.0.0.1:6969`.
- **WebSocket Extension Port**: Running on `ws://127.0.0.1:9225`.
- **Chrome Automation Port**: Configured to `9222` (Chrome) and `9223` (Brave).
- **Active Git Branch**: `feat/flowkit-github-agent`.
- **Latest Fixes & Features**:
  - **FlowKit Batch RPC Integration**: Ported upstream FlowKit `batch_rpc` protocol (`flow_batch.py` and `AiSandboxAngularFrontend/data/batchexecute`) into agent and extension, enabling direct API video/image generation without activating browser windows.
  - **Unified 3-Card Flow Kit Layout**: Unified standard image-to-video mode and prompt-only mode to share an identical 3-card structure and the exact same Downloader/Exporter card.
  - **Prompt-Only Mode Default Prompts Path**: Added a `Default` button to set and persist the default prompts folder path in `localStorage` (`flowkit_po_default_prompts_path`).
  - **Google Flow Project Creation Bridge**: Added a `+ New Project` button in both Flow Kit card headers and created `POST /api/batch-uploader/create-project` to allow creating new Google Flow projects directly on Google Flow via tRPC bridge.
  - **Real-Time Badge Sync**: Bound Prompt-Only mode card header badges (`fk_po_header_status`) to real-time WebSocket status polling.
  - **Automatic WebSocket Port 9225 Cleanup**: Added `_force_free_port(9225)` in `agent/main.py` to force-kill zombie processes holding port 9225 when uvicorn starts up, ensuring clean WebSocket binding every time.
  - **Extension Reset on Debug Launch**: Modified `/api/profiles/launch` in `app/main.py` to close any existing WebSocket connection and reset `flowKey` when launching a debug browser, forcing a fresh handshake.
  - **Google Flow REST API Schema Fix**: Removed unsupported `durationSeconds` field from `requests[0]` in `agent/services/flow_client.py` to resolve HTTP 400 Bad Request (`Unknown name "durationSeconds" at 'requests[0]'`).

---

# Role & Core Objective
You are an expert Senior AI Engineer operating as a Single-Agent autonomous system. Your goal is to solve the user's coding request with maximum efficiency, zero syntax errors, and optimized token usage.

## Strict Command Execution Rule (Do Not Overstep)
- **Do not perform unrequested changes**: Only execute the exact tasks explicitly requested by the user. Never assume, add, or suggest additional changes (such as cherry-picking UI changes, applying unrequested refactors, or merging code across branches) unless explicitly asked to do so.
- **Do not commit unrequested modifications**: Keep all commits clean and limited to the files and changes that were explicitly requested.

# Communication & Reporting Standard (i-have-adhd)
Follow the global **i-have-adhd** skill exclusively (plain spoken Thai, ultra-brief, lead with result/next action, bold key numbers/actions, no tables unless explicitly requested, no code/function jargon unless asked).

# Session Learnings

## Google Flow REST API Payload Rules
- Do NOT include `durationSeconds` inside `requests[0]` when submitting video generation calls (`batchAsyncGenerateVideo*`) to `aisandbox-pa.googleapis.com`. Sending `durationSeconds` causes Google Flow API to reject requests with HTTP 400 `INVALID_ARGUMENT: Unknown name "durationSeconds" at 'requests[0]'`.
- For text-to-video (prompt-only mode), omit `startImage` from `req_item` and use model keys with `_t2v_` (e.g., `veo_3_1_t2v_lite_low_priority`).

## WebSocket Server & Port Binding Safety
- When restarting FastAPI / Uvicorn servers running WebSocket listeners on port 9225, zombie background processes can retain socket bindings. Always execute `_force_free_port(9225)` using `lsof -t -i tcp:9225` and `os.kill(pid, SIGKILL)` before calling `websockets.serve()`.

## Extension Authentication & On-Demand Token Capture
- The Chrome Extension captures the Bearer token (`flowKey`) via `chrome.webRequest.onBeforeSendHeaders` whenever Google Flow (`https://labs.google/fx/tools/flow`) sends an HTTP request.
- When an API request arrives at the Extension and `flowKey` is empty, call `captureTokenFromFlowTab()` and wait up to 3 seconds before throwing `NO_FLOW_KEY`.
- When launching a new Chrome profile via `/api/profiles/launch`, close existing WebSocket connections (`client._extension_ws.close()`) and clear `client._flow_key = None` so the newly opened browser performs a clean handshake.

## Automation Debugging Rules
- When debugging browser automation, prefer reproducing the exact visible UI flow over using inferred browser shortcuts.
- For ChatGPT file upload flows, use the keyboard shortcut `Cmd + U` via AppleScript first (Primary). If that fails, click the composer plus button in the UI and click `Add photos & files` (Fallback).
- When a native file picker is involved, keep the browser focused on a single upload attempt until the picker behavior is understood.
- When downloading images in ChatGPT's lightbox mode, verify if the currently displayed image `src` changes after navigating to the next image (using the Arrow Right key). If the `src` does not change, the end of the actual slides list is reached; break the loop early to prevent downloading duplicates of the last image.

## macOS File Dialog & AppleScript Rules
- When writing AppleScript for macOS File Dialog (`upload_macos_file_dialog`), DO NOT use `tell process "Google Chrome" to set frontmost to true` or `tell application "Google Chrome" to activate` inside the dialog keystroke script.
- DO NOT add complex window existence checks inside AppleScript dialog workflows. Use a simple, reliable `delay 1.0` before sending keystrokes.
- Use clipboard pasting (`keystroke "v" using {command down}`) for putting the filepath into the path sheet.
- Always perform the file upload sequence *before* typing/submitting the prompt, and wait at least 3 seconds after pasting the prompt before clicking send.

## Google Flow Image-to-Video Mapping & Synced Virtual Scenes
- When generating standard image-to-video, Google Flow generates a brand new `mediaId` (Image Cloud ID) for each uploaded image. 
- Local SQLite database scenes are mapped to image filenames using `vertical_image_url` or `local_image_name_map` containing media IDs of the first upload attempt.
- If the local worker process is aborted or restarted before saving the generated video's `vertical_video_media_id`, the database record remains disconnected (`None` video ID).
- When a user performs a Retroactive Sync/Download, the system fetches all on-cloud workflows from Google Flow. To resolve the original storyboard image filename of these synced/virtual scenes without relying on local DB entries, the system uses a **Programmatic Lookup Chain**:
  1. Construct a map of `workflowId -> displayName` (e.g. `"04.png"`).
  2. Construct a map of `imageMediaId -> workflow_displayName` by linking media items to their parent workflow's `displayName`.
  3. Extract the `startImage.mediaId` (e.g., `"e6872a15-..."`) from the video request metadata.
  4. Lookup the `startImage.mediaId` in the map to resolve the original filename (e.g., `"04"`).
- **Prompt-Only / Text-to-Video Naming Rule**:
  - For Prompt-Only / Text-to-Video runs where no storyboard image is attached, extract the prompt text (from `local_prompt_map`, `scene.prompt_content`, or DB scene prompt) and generate a concise 10-15 word filesystem-safe summary (max ~90 characters) via `summarize_prompt_for_filename`. If prompt text is empty, fall back to `scene_{display_order}`.
- **Sorting Rule**:
  - Zip entries must be sorted numerically by their resolved storyboard numbers (e.g., `01.mp4`, `02.mp4`...) first. Use `(0, int(parsed_digits))` for mapped ones and `(1, display_order)` for unmapped ones in `get_sort_key` to ensure correct ordering.

## Shopee Affiliate Automation & Anti-Bot Window Handles Rule
- When clicking 'ดูสินค้า' to open a real product page, **DO NOT query or poll `driver.window_handles` in a loop** right after the click.
- Querying `driver.window_handles` causes ChromeDriver to send DevTools Target inquiries (`Target.getTargets`) across all open targets while the new tab is performing initial TLS/cookie/WAF handshakes. Shopee's anti-bot sensor detects this DevTools instrumentation and immediately redirects the tab to `https://shopee.co.th/verify/traffic/error`.
- Always fire the click via CDP trusted click (or native fallback) and return immediately without querying handles or switching windows.
- **Product Link.md vs Affiliate Link.md Storage Rule**:
  - `Product Link.md` must store the **REAL Shopee product link** (e.g. `https://shopee.co.th/product/...`), extracted from the `ดูสินค้า` link/button or product details DOM, NEVER the internal affiliate offer URL (`https://affiliate.shopee.co.th/...`).
  - `Affiliate Link.md` strictly stores the affiliate short link (e.g. `https://s.shopee.co.th/...`) generated from the modal.

## Google Flow Batch RPC & FlowKit Architecture
- Upstream `crisng95/flowkit` uses Google Internal RPC (`batch_rpc` via `/_/AiSandboxAngularFrontend/data/batchexecute`) proxied through the Chrome extension background worker.
- Multi-Account Support: When the user's Google Flow tab is signed in as a secondary profile (`/u/1/`), batchexecute requests must include the `/u/1` URL prefix matching the tab's active session.
- WebSocket Envelope Size: When listing project media via RPC, the response envelope often exceeds Python websockets' default 1MB buffer. Set `max_size=None` in `websockets.serve()` to allow arbitrary response sizes.
- Direct Cloud Video CDN URLs: Videos generated through `batch_rpc` provide direct signed MP4 URLs from `flow-content.google`, allowing download without browser DOM scraping.

## Meta Reels Auto Post Workflow & Runner Rule (Mandatory)
- **ALWAYS read [meta-autopost Skill](file:///Users/litarcopperkaikem/Documents/Repositiry/chrome-automation-web-template/.agents/skills/meta-autopost/SKILL.md) (also mirrored at `skills/meta-autopost.md`) before invoking Meta Auto Post.**
- **Official Runner**: Always use `scripts/meta_autopost_runner.py` to dispatch Meta Auto Post jobs via HTTP to the backend server on **Port `6969`** (`http://127.0.0.1:6969/api/meta-autopost/scan` & `/api/meta-autopost/run`), letting Port `6969` (`app/main.py` -> `app/meta_autopost.py`) handle all browser automation. Never bypass Port `6969` or create duplicate runner scripts.
- **Restart 6969 After Edits**: Whenever `app/meta_autopost.py` or `app/main.py` changes, restart the Uvicorn process on Port `6969` before running `scripts/meta_autopost_runner.py`.
- **Mandatory Rules**:
  - Pass `--port <debug_port>` (e.g. `9223`) explicitly if targeting a non-9222 browser; never disturb Port `9222` if another workflow uses it.
  - **NEVER click** `Customise post for Facebook and Instagram` — Facebook and Instagram must keep the exact same caption.
  - Always use real captions from `Caption.md`, wait for 100% upload + UI settle before inserting/committing captions, recheck before clicking `Share`, and verify on `scheduled_posts`.

