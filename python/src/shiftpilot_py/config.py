"""Settings every step shares. GIVEN: read it, you don't need to change it."""

from datetime import date
from pathlib import Path
from zoneinfo import ZoneInfo

# All days and times are Denver wall-clock time, the agency's time zone (same as version 1).
DENVER = ZoneInfo("America/Denver")

# The agency's "today" is pinned, so every run and every test meets the same situation.
# Version 1's evals pin the same day (SHIFTPILOT_TODAY=2026-11-14).
TODAY = date(2026, 11, 14)  # a Saturday, so "tomorrow" is Sunday 15 Nov

# python/data/demo_agency.json, found from this file's place in the repo.
DATA_FILE = Path(__file__).resolve().parents[2] / "data" / "demo_agency.json"
