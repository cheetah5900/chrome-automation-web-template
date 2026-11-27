#!/usr/bin/env python3
"""
Legacy wrapper for Meta Reels Auto Post.
Always delegates to the official Port 6969 runner: scripts/meta_autopost_runner.py.
Do NOT bypass Port 6969 or import app.meta_autopost directly from CLI.
"""
import sys
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE_DIR))

from scripts.meta_autopost_runner import main

if __name__ == "__main__":
    print("ℹ️ [Deprecated Wrapper] Redirecting to official runner: scripts/meta_autopost_runner.py -> Port 6969")
    main()
