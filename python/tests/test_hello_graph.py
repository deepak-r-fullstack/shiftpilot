"""Checks the given hello graph. These pass from the start."""

from shiftpilot_py.hello_graph import build_hello_graph


def test_sick_call_goes_through_both_nodes():
    result = build_hello_graph().invoke({"request": "Priya is sick tomorrow"})
    assert result["kind"] == "sick_call"
    assert "cover" in result["reply"]


def test_other_requests_get_a_polite_no():
    result = build_hello_graph().invoke({"request": "What's the weather in Denver?"})
    assert result["kind"] == "other"
    assert result["reply"] == "I only help with visit scheduling."
