# ShiftPilot version 2 (Python)

ShiftPilot rebuilt in Python, step by step: Python basics, calling models, RAG, LangChain,
then a LangGraph agent with tools, rule checks in code and a pause for human approval.
Version 1 (TypeScript) in `../server` and `../client` stays as it is.

Work in progress. **Start with [LEARN.md](LEARN.md):** it has the setup, the 8 steps and
what to write in each.

```bash
cd python
python3 -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"
python -m shiftpilot_py.hello_graph   # a first LangGraph graph, no AI model
pytest                                # step 1's tests fail until step 1 is written
```
