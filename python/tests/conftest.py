"""Shared test helpers (pytest finds this file by itself)."""

import pytest

from shiftpilot_py.config import DATA_FILE
from shiftpilot_py.models import Agency


@pytest.fixture
def agency() -> Agency:
    """The demo agency, loaded directly with Pydantic.

    The tests use this instead of your load_agency(), so you can work on the
    step 1 functions in any order.
    """
    return Agency.model_validate_json(DATA_FILE.read_text())
