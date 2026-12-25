# Build ShiftPilot version 2, step by step

This folder is ShiftPilot rebuilt in Python, with RAG, LangChain and LangGraph.
Version 1 (TypeScript, in `../server` and `../client`) does not change.

**The rule for this folder: you write the agent code yourself.** The frame, the data
and the tests are given. Each step has tests that fail until you finish it. That way
you can explain every line in an interview, because you wrote it.

There are 8 steps, one for each build week of your plan ("Move into agentic AI
roles: plan to 28 Feb 2027"). If you fall behind, your plan says: keep the
applications and English going and push the build back one week.

| Step | Plan week | What you build | Status |
| --- | --- | --- | --- |
| 1 | Week 1 (14 to 20 Dec) | Load the demo agency, print who is free tomorrow | **Start here.** Tests are ready |
| 2 | Week 2 (21 to 27 Dec) | Turn a coordinator's message into checked JSON with an AI model, behind a FastAPI endpoint | Next |
| 3 | Week 3 (28 Dec to 3 Jan) | RAG over agency policy documents, with a vector database and citations | Later |
| 4 | Week 4 (4 to 10 Jan) | Keyword vs vector vs vectorless search, with a score table | Later |
| 5 | Week 5 (11 to 17 Jan) | Rebuild the RAG pipeline with LangChain | Later |
| 6 | Week 6 (18 to 24 Jan) | LangGraph agent, part 1: the "Priya is sick" story with tools, rule checks and an approval pause | Later |
| 7 | Week 7 (25 to 31 Jan) | LangGraph agent, part 2: policy tool, two more stories, served with FastAPI | Later |
| 8 | Week 8 (1 to 7 Feb) | The same 30 scenarios scored on version 1 and version 2 | Later |

When you finish a step, push it and ask me to review it. I check it, explain anything
that could be better, and add the next step's tests.

---

## Before you start: set up on your Mac (10 minutes)

You need Python 3.11 or newer.

```bash
python3 --version          # if it says 3.9 or 3.10: brew install python@3.12, then use python3.12 below
cd ~/path/to/shiftpilot    # your clone of the repo
git fetch origin
git checkout feat/python-v2-frame
cd python
python3 -m venv .venv      # makes a private Python just for this project, in the .venv folder
source .venv/bin/activate  # use that private Python in this terminal (your prompt shows "(.venv)")
pip install -e ".[dev]"    # installs Pydantic, LangGraph and pytest from pyproject.toml
python -m shiftpilot_py.hello_graph
pytest
```

What you should see:

- `hello_graph` prints two requests, each with a kind and a reply.
- `pytest` says **2 passed, 9 failed**. The 2 are the hello graph. The 9 are step 1: they
  fail on purpose until you write the code.

Each new terminal needs `source .venv/bin/activate` again before `pytest` or `python`.

**Words used here**

- **venv (virtual environment):** a private copy of Python for one project, so its packages
  don't mix with other projects. Like `node_modules`, but for the Python itself too.
- **`pip install -e .`:** "editable" install. Python uses your files in `src/` directly,
  so a change you save is used at once. No reinstall.
- **`[dev]`:** extra packages only needed while developing (here: pytest).

## How the folder is laid out

```
python/
  pyproject.toml           the project's settings and packages (like package.json)
  data/demo_agency.json    a small copy of the demo agency (made-up people)
  src/shiftpilot_py/
    config.py              GIVEN: pinned "today" (14 Nov 2026), Denver time zone, data path
    models.py              GIVEN: the data shapes, as Pydantic models
    hello_graph.py         GIVEN: a working 2-node LangGraph graph, no AI model
    agency.py              STEP 1: yours
    who_is_free.py         STEP 1: yours
    llm/  rag/  agent/  api/  evals/    empty until their step
  tests/
    conftest.py            GIVEN: shared test data (the "agency" fixture)
    test_hello_graph.py    passes from the start
    test_step1_agency.py   step 1: fails until you finish it
```

**About the data.** `data/demo_agency.json` is a small, hand-made copy of version 1's demo
agency: the same codes and the same story people (Priya Nair CG-01, Maria Lopez CG-07,
Maria Chen CG-08, Asha Patel CL-01 with authorization AU-01, Mohan Rao CL-02, Ruth Bennett
with only 4 units left). It is small on purpose: 8 caregivers, 6 clients, 8 visits, so you
can read all of it. Open it and read it before you write any code.

---

## Step 1 · Week 1 · Python basics: who is free tomorrow?

**Goal:** load the agency from JSON and print which caregivers are free tomorrow
(Sunday 15 Nov 2026 in the demo data).

**You write:** the 4 functions in `src/shiftpilot_py/agency.py` and the `main()` in
`src/shiftpilot_py/who_is_free.py`. Each one now says `raise NotImplementedError`.
Replace that line with your code.

**Done when:** `pytest` shows 11 passed, `python -m shiftpilot_py.who_is_free` prints the
list below, and you wrote the code yourself first.

```
Free on Sunday 15 Nov 2026:
- Daniel Brooks (CG-02)
- Grace Okafor (CG-03)
- Ravi Menon (CG-04)
```

Work in this order. Run just the tests for one part with `-k`, for example
`pytest tests/test_step1_agency.py -v -k load_agency`.

### 1a. `load_agency(path)`

Read the file and turn it into an `Agency`.

- Hint: a `Path` can read its own text: `path.read_text()`.
- Hint: every Pydantic model has `Model.model_validate_json(text)`. It checks every field.
- 2 lines are enough. Don't catch `FileNotFoundError`: a test checks that it goes up to the caller.

### 1b. `visits_on(agency, day, caregiver_code=None)`

The visits on one day, without cancelled ones, sorted by start time. If `caregiver_code`
is given, only that caregiver's visits.

- Hint: a list comprehension keeps the items that pass a test:
  `[v for v in agency.visits if v.status != "cancelled"]`
- Hint: `visit.start` is an **aware datetime** (it carries its time zone, -07:00).
  `visit.start.astimezone(DENVER).date()` gives its date in Denver. One test checks a visit
  at 05:30 UTC, which is still the day before in Denver.
- Hint: `sorted(items, key=lambda v: v.start)` sorts by start time.
- JavaScript comparison: a comprehension is like `.filter()` and `.map()` in one line;
  `lambda v: v.start` is like `(v) => v.start`.

### 1c. `is_working(caregiver, day)`

True if the caregiver works on that weekday and has no time off on that day.

- Hint: `day.weekday()` is 0 for Monday. `WEEKDAYS[day.weekday()]` gives `"mon"`, the
  word the data uses. Compare it with each `window.day` in `caregiver.weekly_availability`.
- Hint: make the day's start and end as aware datetimes:
  `datetime.combine(day, time(0), tzinfo=DENVER)`, and the same for `day + timedelta(days=1)`.
- Hint: two time ranges overlap when `a_start < b_end and a_end > b_start`. Ben Carter's
  vacation ends at 00:00 on 18 Nov, so he works on 18 Nov.
- You will need `from datetime import datetime, time, timedelta`.

### 1d. `free_caregivers(agency, day)`

Working that day, and no visits that day, sorted by name. Use your two functions above.
Grace Okafor's only visit tomorrow is cancelled, so she counts as free.

### 1e. `who_is_free.py`

Print the header and one line per caregiver, as in the example above.

- Hint: f-strings work like JavaScript template strings: `f"- {c.name} ({c.code})"`.
- Hint: `tomorrow.strftime("%A %d %b %Y")` gives `Sunday 15 Nov 2026`.

### Read these (official docs)

- venv: https://docs.python.org/3/library/venv.html
- pytest, getting started: https://docs.pytest.org/en/stable/getting-started.html
- Pydantic models: https://docs.pydantic.dev/latest/concepts/models/
- datetime and zoneinfo: https://docs.python.org/3/library/datetime.html and https://docs.python.org/3/library/zoneinfo.html

### Say it out loud (your English practice this week)

- What does a venv do, and why not install packages for the whole computer?
- What does Pydantic give you that `json.load` alone doesn't?
- Why convert the visit's time to Denver time before taking its date?
- List vs tuple vs dict: when do you use each?

**Also look at `hello_graph.py`.** It already runs. Read it once: State, Nodes and Edges
are the three ideas every LangGraph agent is built from. You will use them for real in step 6.

---

## Step 2 · Week 2 · Calling a model: message in, checked JSON out

**Goal:** a FastAPI endpoint `POST /parse` that turns "Priya is sick tomorrow" into checked
JSON, for example `{"kind": "sick_call", "caregiver": "Priya", "date": "2026-11-15"}`.

**You write:** in `src/shiftpilot_py/llm/`, a Pydantic model for the parsed request, a
function that asks a model for it, and a fake model for tests. In `src/shiftpilot_py/api/`,
the FastAPI app. Make it work with a cloud model and with an Ollama model.

**Done when:** 10 sample messages all give valid JSON, and a timeout gives a clear error, not a crash.

**Packages to add to `pyproject.toml` then:** `fastapi`, `uvicorn`, `langchain-ollama`, and
one cloud model package such as `langchain-anthropic`. API keys go in `python/.env`
(already ignored by git), never in code.

**Read:** FastAPI tutorial https://fastapi.tiangolo.com/tutorial/ · LangChain models
https://docs.langchain.com/oss/python/langchain/models · structured output
https://docs.langchain.com/oss/python/langchain/structured-output · Ollama https://ollama.com

**Say it out loud:** What is a token? How do you get reliable JSON from a model? What happens
when the model is slow or down? Local vs cloud models?

---

## Step 3 · Week 3 · RAG with a vector database

**Goal:** answer questions about agency policy, with the document the answer came from.

**You write:** 10 to 15 short, made-up agency policy documents in `python/data/policies/`
(sick calls, units, travel time between clients). Then, in `src/shiftpilot_py/rag/`: split
them into chunks, embed them, store them in Chroma, and add a `POST /ask` endpoint that
answers with a citation, or says "I can't find this in the policies".

**Done when:** 10 test questions get the right answer and citation, and a question with no
answer gets the refusal.

**Read:** Chroma https://docs.trychroma.com · RAG with LangGraph (for later)
https://docs.langchain.com/oss/python/langgraph/agentic-rag

**Say it out loud:** What is RAG and why use it? What are embeddings? How do you pick a
chunk size? How do you stop made-up answers?

---

## Step 4 · Week 4 · Better retrieval, including vectorless RAG

**Goal:** know which search works best on your documents, with numbers.

**You write:** 20 labelled questions (question + the right document), then three searches:
keyword (BM25), vector (step 3), and vectorless (the model reads each document's table of
contents and picks the section). A small script prints a score table.

**Done when:** you have the table and can say which method won and why.

**Say it out loud:** What is hybrid search? What does reranking fix? When does vectorless
RAG beat vectors? How do you measure retrieval?

---

## Step 5 · Week 5 · LangChain

**Goal:** the same RAG pipeline, rebuilt with LangChain's loaders, splitters and retrievers.

**Done when:** it scores the same or better on the 20 questions, and you can say what
LangChain saved you and what it hid from you.

**Say it out loud:** What does LangChain give you, and when would you skip it? What is the
difference between a chain and an agent?

---

## Step 6 · Week 6 · LangGraph agent, part 1: "Priya is sick tomorrow"

**Goal:** version 2 of the first story, end to end, with a pause for the coordinator.

**You write**, in `src/shiftpilot_py/agent/`:

1. **State:** a TypedDict with the conversation messages and the proposal (like `HelloState`).
2. **Tools:** `find_visits` and `find_candidates`, built on your step 1 functions, plus
   `submit_proposal`. Same names and jobs as version 1's tools in
   `server/src/services/agent/tools.ts`. The tools only read and propose. None changes a visit.
3. **Rule checks in plain Python code**, not in the prompt: no double booking, the caregiver
   works then, the caregiver has the skill. `submit_proposal` refuses a plan that breaks a
   rule and sends the reasons back to the model. (Version 1 has the full rule set in
   `server/src/services/scheduling/ruleChecker.ts`; you port the three this story needs.)
4. **The tool-calling loop:** a model node and a tool node, with an edge that loops back
   until the model stops calling tools. At most 15 steps, like version 1.
5. **The approval pause:** an `interrupt` before anything is applied, and a checkpointer
   so the graph can wait and then resume with the coordinator's answer.

**Done when:** "Priya is sick tomorrow, cover her visits" runs end to end: it finds her 3
visits, proposes cover from Daniel, Grace or Ravi, pauses, and applies only after you approve.

**Read:** LangGraph overview https://docs.langchain.com/oss/python/langgraph/overview ·
Graph API https://docs.langchain.com/oss/python/langgraph/use-graph-api · workflows and
agents https://docs.langchain.com/oss/python/langgraph/workflows-agents · interrupts
https://docs.langchain.com/oss/python/langgraph/interrupts · checkpointers
https://docs.langchain.com/oss/python/langgraph/checkpointers

**Say it out loud:** How does tool calling work, step by step? Why a graph instead of a
simple loop? How do you add a human approval step? Why should code, not the AI, check the rules?

---

## Step 7 · Week 7 · LangGraph agent, part 2

**Goal:** three of version 1's four stories working in version 2.

**You write:** the policy search from steps 3 to 5 as a tool; the stories "Mohan Rao
cancelled Thursday, move it to Friday same time if possible" and "Add a 2-hour personal care
visit for Asha next Tuesday afternoon"; tool errors returned to the model as text it can act
on; and a FastAPI endpoint that runs the agent.

**Optional extra:** version 1 already has an MCP server (`/api/mcp`). The
`langchain-mcp-adapters` package (https://github.com/langchain-ai/langchain-mcp-adapters)
lets a LangGraph agent use MCP tools: a good interview talking point.

**Say it out loud:** How does an agent choose a tool? What happens when a tool fails? How do
you control cost and speed?

---

## Step 8 · Week 8 · The same 30 scenarios on both versions

**Goal:** a fair score table: version 1 vs version 2.

**You write:** in `src/shiftpilot_py/evals/`, a runner for version 1's 30 scenarios
(`server/evals/scenarios.ts`) with the same checks (`server/evals/checks.ts`): proposal or
no proposal, every one of Priya's visits covered, no rule broken, units within the
authorization, asked "which Maria?". Then a section 2 in the main README with both scores.

**Done when:** the README has both sections and the score table.

**Say it out loud:** Walk me through your project in 10 minutes. How did you test it? What
failed, and why? TypeScript vs Python: what changed?
