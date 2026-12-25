"""The shapes of ShiftPilot's data, as Pydantic models.

GIVEN: read it, you don't need to change it.

These mirror version 1's records (server/src/services/scheduling/mappers.ts).
Pydantic checks the JSON for you: a missing field or a wrong type raises a
ValidationError with a clear message, instead of failing somewhere later.

The JSON uses camelCase ("homeLocation"); Python uses snake_case ("home_location").
`alias_generator=to_camel` maps one to the other, so you write
`caregiver.home_location` in Python while the file says "homeLocation".
"""

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel

Weekday = Literal["mon", "tue", "wed", "thu", "fri", "sat", "sun"]


class Record(BaseModel):
    """Base class: read camelCase JSON, allow snake_case in Python, refuse unknown fields."""

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="forbid")


class LatLng(Record):
    lat: float
    lng: float


class Service(Record):
    code: str  # "PC-15"
    name: str  # "Personal care"
    unit_minutes: int  # one unit = 15 minutes for PC-15
    required_skill: str  # "personal_care"


class WeeklyWindow(Record):
    day: Weekday
    start: str  # "07:00", Denver time
    end: str  # "17:00"


class TimeOff(Record):
    start: datetime  # aware datetime, e.g. 2026-11-15T00:00:00-07:00
    end: datetime  # the time off ends just BEFORE this moment
    reason: str | None = None


class Caregiver(Record):
    code: str  # "CG-01"
    name: str
    skills: list[str]
    home_location: LatLng
    weekly_availability: list[WeeklyWindow]
    time_off: list[TimeOff]
    max_hours_per_week: int


class Client(Record):
    code: str  # "CL-01"
    name: str
    town: str | None = None
    location: LatLng
    preferred_caregiver_codes: list[str]


class Authorization(Record):
    code: str  # "AU-01"
    client_code: str
    service_code: str
    start_date: date  # inclusive
    end_date: date  # inclusive
    total_units: int
    max_units_per_visit: int | None = None
    max_units_per_week: int | None = None


class Visit(Record):
    code: str  # "V-1001"
    client_code: str
    caregiver_code: str | None  # None = an open visit, nobody assigned
    authorization_code: str
    service_code: str
    start: datetime  # aware datetime with the Denver offset
    end: datetime
    units: int
    status: Literal["scheduled", "cancelled", "completed"]


class Agency(Record):
    """The whole demo agency: what python/data/demo_agency.json holds."""

    about: str
    today: date
    services: list[Service]
    caregivers: list[Caregiver]
    clients: list[Client]
    authorizations: list[Authorization]
    visits: list[Visit]
