"""A first LangGraph graph, with no AI model. GIVEN and already working.

Run it from the python folder:  python -m shiftpilot_py.hello_graph

It shows the three ideas every LangGraph agent is built from:
  1. State: a dict that travels through the graph (here: request and reply).
  2. Nodes: plain functions. Each one gets the state and returns the keys it changes.
  3. Edges: which node runs next. START is the entry, END stops the graph.

Version 2's real agent (step 6) uses the same three ideas, plus an AI model
that chooses tools and a pause for the coordinator's approval.
"""

from typing import TypedDict

from langgraph.graph import END, START, StateGraph


class HelloState(TypedDict):
    request: str  # what the coordinator typed
    kind: str  # what kind of request we think it is
    reply: str  # what we answer


def classify(state: HelloState) -> dict:
    """Node 1: guess the kind of request with a keyword. (Step 2 lets an AI model do this.)"""
    text = state["request"].lower()
    kind = "sick_call" if "sick" in text else "other"
    return {"kind": kind}  # only the keys this node changes


def answer(state: HelloState) -> dict:
    """Node 2: build a reply from what node 1 found."""
    if state["kind"] == "sick_call":
        return {"reply": "Sick call: I would find their visits and look for cover."}
    return {"reply": "I only help with visit scheduling."}


def build_hello_graph():
    """Wire the nodes together and compile the graph."""
    graph = StateGraph(HelloState)
    graph.add_node("classify", classify)
    graph.add_node("answer", answer)
    graph.add_edge(START, "classify")
    graph.add_edge("classify", "answer")
    graph.add_edge("answer", END)
    return graph.compile()


if __name__ == "__main__":
    app = build_hello_graph()
    for request in ["Priya is sick tomorrow, cover her visits", "What's the weather in Denver?"]:
        result = app.invoke({"request": request})
        print(f"{request!r}\n  kind:  {result['kind']}\n  reply: {result['reply']}\n")
