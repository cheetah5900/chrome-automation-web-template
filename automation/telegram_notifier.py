"""Telegram Bot API client and multi-channel config resolver."""

from __future__ import annotations

import html
import json
import os
from pathlib import Path
from typing import Any, Optional

import requests

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_CONFIG_PATH = REPO_ROOT / "runtime" / "telegram_config.local.json"
TELEGRAM_API_BASE = "https://api.telegram.org"


def load_config(config_path: Optional[str | Path] = None) -> dict[str, Any]:
    """Loads Telegram + Meta Auto Post config from gitignored local JSON and env overrides."""
    path = Path(config_path) if config_path else DEFAULT_CONFIG_PATH
    cfg: dict[str, Any] = {}
    if path.is_file():
        cfg = json.loads(path.read_text(encoding="utf-8"))

    env_token = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
    env_chat_id = os.environ.get("TELEGRAM_CHAT_ID", "").strip()
    if env_token:
        cfg["bot_token"] = env_token
    if env_chat_id:
        cfg["chat_id"] = env_chat_id

    if not cfg.get("bot_token") or not cfg.get("chat_id"):
        raise ValueError(
            f"Missing Telegram bot_token or chat_id. Checked config file {path} and env vars."
        )
    cfg["chat_id"] = str(cfg["chat_id"]).strip()
    cfg["bot_token"] = str(cfg["bot_token"]).strip()
    return cfg


def list_channels(config: dict[str, Any]) -> list[str]:
    """Returns configured channel keys in priority order, defaulting to ['finance']."""
    channels = config.get("channels")
    if isinstance(channels, dict) and channels:
        return [str(k).strip() for k in channels.keys() if str(k).strip()]
    return [str(config.get("default_channel") or "finance").strip()]


def resolve_channel_config(
    config: dict[str, Any],
    channel: Optional[str] = None,
) -> dict[str, Any]:
    """Merges shared top-level config with channel-specific overrides cleanly."""
    channels = config.get("channels")
    merged = {k: v for k, v in config.items() if k != "channels"}
    if not isinstance(channels, dict) or not channels:
        if channel:
            merged["channel_name"] = str(channel).strip()
        return merged

    selected = (channel or config.get("default_channel") or next(iter(channels.keys()))).strip()
    if selected not in channels:
        raise ValueError(f"Unknown channel '{selected}'. Available: {', '.join(channels.keys())}")

    merged.update(channels[selected])
    merged["channel_name"] = selected
    return merged


def _api_url(token: str, method: str) -> str:
    return f"{TELEGRAM_API_BASE}/bot{token}/{method}"


def get_me(config: Optional[dict[str, Any]] = None, timeout: float = 15.0) -> dict[str, Any]:
    """Calls Telegram getMe to verify bot token validity."""
    cfg = config or load_config()
    resp = requests.get(_api_url(cfg["bot_token"], "getMe"), timeout=timeout)
    resp.raise_for_status()
    data = resp.json()
    if not data.get("ok"):
        raise RuntimeError(f"Telegram getMe failed: {data}")
    return data.get("result", {})


def _split_chunks(text: str, max_len: int = 3800) -> list[str]:
    """Splits long Telegram text along line boundaries without exceeding API limits."""
    raw = str(text or "")
    if len(raw) <= max_len:
        return [raw]
    chunks: list[str] = []
    cur = ""
    for line in raw.splitlines(keepends=True):
        if len(cur) + len(line) > max_len and cur:
            chunks.append(cur.rstrip("\n"))
            cur = line
        elif len(line) > max_len:
            if cur:
                chunks.append(cur.rstrip("\n"))
                cur = ""
            for idx in range(0, len(line), max_len):
                chunks.append(line[idx : idx + max_len])
        else:
            cur += line
    if cur:
        chunks.append(cur.rstrip("\n"))
    return chunks or [raw[:max_len]]


def send_message(
    text: str,
    config: Optional[dict[str, Any]] = None,
    parse_mode: Optional[str] = "HTML",
    reply_markup: Optional[dict[str, Any]] = None,
    timeout: float = 15.0,
) -> dict[str, Any]:
    """Sends a text message to configured Telegram chat_id, auto-prepending project_prefix and splitting if long."""
    cfg = config or load_config()
    raw_text = str(text or "")
    prefix = str(cfg.get("project_prefix") or "").strip()
    if prefix and prefix not in raw_text[: len(prefix) + 20]:
        if parse_mode == "HTML":
            raw_text = f"<b><u>{html.escape(prefix)}</u></b>\n{raw_text}"
        else:
            raw_text = f"{prefix}\n{raw_text}"

    url = _api_url(cfg["bot_token"], "sendMessage")
    chunks = _split_chunks(raw_text)
    last_data: dict[str, Any] = {}

    for idx, chunk in enumerate(chunks):
        payload: dict[str, Any] = {
            "chat_id": cfg["chat_id"],
            "text": chunk,
            "disable_web_page_preview": True,
        }
        if parse_mode:
            payload["parse_mode"] = parse_mode
        if reply_markup and idx == len(chunks) - 1:
            payload["reply_markup"] = reply_markup

        resp = requests.post(url, json=payload, timeout=timeout)
        if not resp.ok and parse_mode:
            payload.pop("parse_mode", None)
            resp = requests.post(url, json=payload, timeout=timeout)
        resp.raise_for_status()
        data = resp.json()
        if not data.get("ok"):
            raise RuntimeError(f"Telegram sendMessage failed: {data}")
        last_data = data

    return last_data


def send_photo(
    photo_path: str | Path,
    caption: str = "",
    config: Optional[dict[str, Any]] = None,
    timeout: float = 30.0,
) -> dict[str, Any]:
    """Uploads and sends a local image file to Telegram chat_id."""
    cfg = config or load_config()
    path = Path(photo_path)
    if not path.is_file():
        raise FileNotFoundError(f"Photo not found: {path}")

    url = _api_url(cfg["bot_token"], "sendPhoto")
    data_fields: dict[str, Any] = {"chat_id": cfg["chat_id"]}
    if caption:
        data_fields["caption"] = caption[:1000]

    with path.open("rb") as f:
        resp = requests.post(
            url,
            data=data_fields,
            files={"photo": (path.name, f)},
            timeout=timeout,
        )
    resp.raise_for_status()
    data = resp.json()
    if not data.get("ok"):
        raise RuntimeError(f"Telegram sendPhoto failed: {data}")
    return data


def get_updates(
    offset: Optional[int] = None,
    timeout: int = 20,
    config: Optional[dict[str, Any]] = None,
) -> list[dict[str, Any]]:
    """Long-polls Telegram getUpdates and returns update dicts."""
    cfg = config or load_config()
    params: dict[str, Any] = {"timeout": int(timeout)}
    if offset is not None:
        params["offset"] = int(offset)

    resp = requests.get(
        _api_url(cfg["bot_token"], "getUpdates"),
        params=params,
        timeout=float(timeout) + 10.0,
    )
    resp.raise_for_status()
    data = resp.json()
    if not data.get("ok"):
        raise RuntimeError(f"Telegram getUpdates failed: {data}")
    return list(data.get("result") or [])
