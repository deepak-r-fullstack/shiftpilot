"""Step 1 (week 1, Python basics): load the demo agency and answer "who is free tomorrow?".

YOUR CODE GOES HERE. Each function below raises NotImplementedError until you
write it. The tests in tests/test_step1_agency.py say exactly what each one must
do; run `pytest tests/test_step1_agency.py -v` and make them pass one by one.

LEARN.md, step 1, has hints and links. Try each function yourself first.
"""

from datetime import date
from pathlib import Path

from shiftpilot_py.config import DATA_FILE, DENVER
from shiftpilot_py.models import Agency, Caregiver, Visit

# Python's date.weekday() gives 0 for Monday ... 6 for Sunday.
# The data uses "mon" ... "sun". This list turns one into the other: WEEKDAYS[0] == "mon".
WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]


def load_agency(path: Path = DATA_FILE) -> Agency:
    """Read the JSON file at `path` and return it as an Agency.

    TODO (step 1a): read the file's text and let Pydantic turn it into an Agency.
    If the file does not exist, Python raises FileNotFoundError: let it go up,
    don't hide it.
    """
    raise NotImplementedError("Step 1a: write load_agency")


def visits_on(agency: Agency, day: date, caregiver_code: str | None = None) -> list[Visit]:
    """Visits that happen on `day` (Denver date), sorted by start time.

    - Leave out cancelled visits.
    - If `caregiver_code` is given, keep only that caregiver's visits.

    TODO (step 1b). Careful: a visit's `start` is a datetime with a time zone.
    Turn it into a Denver date before you compare it with `day`.
    """
    raise NotImplementedError("Step 1b: write visits_on")


def is_working(caregiver: Caregiver, day: date) -> bool:
    """True if the caregiver normally works on that weekday AND has no time off that day.

    Time off covers a day if any part of the day (00:00 up to the next 00:00,
    Denver time) falls between its start and its end.

    TODO (step 1c).
    """
    raise NotImplementedError("Step 1c: write is_working")


def free_caregivers(agency: Agency, day: date) -> list[Caregiver]:
    """Caregivers who are working on `day` and have no visit that day, sorted by name.

    TODO (step 1d): use is_working() and visits_on() that you wrote above.
    """
    raise NotImplementedError("Step 1d: write free_caregivers")
