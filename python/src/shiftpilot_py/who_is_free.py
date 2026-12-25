"""Step 1e: a small script that prints who is free tomorrow.

Run it from the python folder:  python -m shiftpilot_py.who_is_free

Expected output (with the demo data):

    Free on Sunday 15 Nov 2026:
    - Daniel Brooks (CG-02)
    - Grace Okafor (CG-03)
    - Ravi Menon (CG-04)
"""

from datetime import timedelta

from shiftpilot_py.config import TODAY


def main() -> None:
    tomorrow = TODAY + timedelta(days=1)
    # TODO (step 1e): load the agency, find the free caregivers for `tomorrow`,
    # and print them like the example above. Hint: tomorrow.strftime("%A %d %b %Y").
    raise NotImplementedError(f"Step 1e: print who is free on {tomorrow}")


if __name__ == "__main__":
    main()
