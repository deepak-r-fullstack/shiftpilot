"""Step 1 tests. They FAIL until you write the functions in src/shiftpilot_py/agency.py.

Run only these:      pytest tests/test_step1_agency.py -v
Run only one test:   pytest tests/test_step1_agency.py -v -k free_caregivers

Tomorrow in the demo data is Sunday 15 Nov 2026 (the agency's "today" is pinned).
"""

from datetime import date, datetime, timezone

import pytest

from shiftpilot_py.agency import free_caregivers, is_working, load_agency, visits_on
from shiftpilot_py.config import DATA_FILE
from shiftpilot_py.models import Agency, Visit
from shiftpilot_py.who_is_free import main as who_is_free

TOMORROW = date(2026, 11, 15)


def caregiver(agency: Agency, code: str):
    return next(c for c in agency.caregivers if c.code == code)


# ---- 1a: load_agency ---------------------------------------------------------


def test_load_agency_reads_every_list():
    agency = load_agency(DATA_FILE)
    assert agency.today == date(2026, 11, 14)
    assert len(agency.caregivers) == 8
    assert len(agency.clients) == 6
    assert len(agency.visits) == 8
    assert agency.caregivers[0].name == "Priya Nair"


def test_load_agency_with_a_missing_file_raises(tmp_path):
    with pytest.raises(FileNotFoundError):
        load_agency(tmp_path / "no_such_file.json")


# ---- 1b: visits_on -----------------------------------------------------------


def test_visits_on_tomorrow_skips_cancelled_and_sorts_by_start(agency):
    codes = [v.code for v in visits_on(agency, TOMORROW)]
    # V-1005 is cancelled, so it is not listed. 08:00, 09:00, 10:30, 13:00.
    assert codes == ["V-1001", "V-1004", "V-1002", "V-1003"]


def test_visits_on_for_one_caregiver(agency):
    assert [v.code for v in visits_on(agency, TOMORROW, "CG-01")] == ["V-1001", "V-1002", "V-1003"]
    # V-1008 on 18 Nov is an open visit (nobody assigned).
    assert [v.code for v in visits_on(agency, date(2026, 11, 18))] == ["V-1008"]
    assert visits_on(agency, date(2026, 11, 18), "CG-01") == []


def test_visits_on_uses_the_denver_date_not_the_utc_date(agency):
    # 05:30 UTC on 16 Nov is 22:30 in Denver on 15 Nov.
    late = Visit(
        code="V-LATE", client_code="CL-02", caregiver_code="CG-02", authorization_code="AU-02",
        service_code="PC-15", start=datetime(2026, 11, 16, 5, 30, tzinfo=timezone.utc),
        end=datetime(2026, 11, 16, 6, 0, tzinfo=timezone.utc), units=2, status="scheduled",
    )
    agency.visits.append(late)
    assert "V-LATE" in [v.code for v in visits_on(agency, TOMORROW)]
    assert "V-LATE" not in [v.code for v in visits_on(agency, date(2026, 11, 16))]


# ---- 1c: is_working ----------------------------------------------------------


def test_is_working_checks_the_weekday(agency):
    assert is_working(caregiver(agency, "CG-01"), TOMORROW) is True  # Priya works every day
    assert is_working(caregiver(agency, "CG-07"), TOMORROW) is False  # Maria Lopez: weekdays only


def test_is_working_checks_time_off(agency):
    ben = caregiver(agency, "CG-10")  # works Mon, Wed, Fri, Sun; off from 15 Nov 00:00 to 18 Nov 00:00
    assert is_working(ben, TOMORROW) is False  # Sunday, but on vacation
    assert is_working(ben, date(2026, 11, 18)) is True  # vacation ended at 00:00 that day
    assert is_working(ben, date(2026, 11, 22)) is True  # the next Sunday


# ---- 1d: free_caregivers -----------------------------------------------------


def test_free_caregivers_tomorrow(agency):
    names = [c.name for c in free_caregivers(agency, TOMORROW)]
    # Priya and Maria Chen have visits; Ben is on vacation; Helen and Maria Lopez don't work Sundays.
    # Grace's only visit tomorrow was cancelled, so she is free.
    assert names == ["Daniel Brooks", "Grace Okafor", "Ravi Menon"]


# ---- 1e: the script ----------------------------------------------------------


def test_who_is_free_prints_the_list(capsys):
    who_is_free()
    out = capsys.readouterr().out
    assert "Free on Sunday 15 Nov 2026:" in out
    assert "- Daniel Brooks (CG-02)" in out
    assert "- Ravi Menon (CG-04)" in out
    assert "Priya" not in out
