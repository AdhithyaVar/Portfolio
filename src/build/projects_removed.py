"""Slides taken off the Projects section. This file is NOT imported by the build.

The Projects section shows only the three projects on the resume: the knowledge-graph research assistant, the
multi-agent research assistant and SignBridge. The ones below were taken off it (cage, bars, shield and chip on
2026-11-18; copilot, gate and hub on 2026-11-21) but are kept here so they can come back: copy a dict from REMOVED
into PROJECTS in projects_data.py (its model id still exists in src/js/project-models.js), then run
python src/build/build.py

repo: GitHub URL, or None when the repository is not public yet (the slide then links to the GitHub profile).
"""

from project_render import N, E, Gr, LEFT, CENTER, RIGHT

GITHUB = "https://github.com/AdhithyaVar"

REMOVED = [
    # ------------------------------------------------------------------ 4
    dict(
        id="copilot", model="copilot", slug="support-knowledge-copilot",
        repo=GITHUB + "/support-knowledge-copilot",
        category="Production RAG · Citation checking",
        title="Support Knowledge Copilot",
        tagline="Support answers that cite their sources, say so when they cannot answer, and score their own confidence.",
        points=[
            "Hybrid retrieval (dense + BM25, fused with RRF) then a cross-encoder reranker keeps the top five passages.",
            "Llama-3.3-70B on Groq must cite chunk IDs; a verifier re-scores every citation with dual thresholds (prose 0.65, tables and lists 0.55).",
            "On 40 hand-written questions over a fictional help center: 8 of 8 unanswerable questions abstained, 1 of 32 answerable ones wrongly refused.",
        ],
        tags=["FastAPI", "ChromaDB", "BM25", "bge-reranker", "Groq", "Docker"],
        lead="A question-answering service for a support help center, built around one rule: an answer without a "
             "verified source should not be sent. Retrieval, generation, verification and abstention are separate, testable steps.",
        steps=[
            "Markdown help-center documents are loaded, split at headings and stored in ChromaDB and a pickled BM25 index; re-ingestion is incremental by content hash.",
            "A question retrieves the top 20 dense and top 20 sparse chunks, merged with Reciprocal Rank Fusion.",
            "A cross-encoder (bge-reranker-base) reranks them and keeps the top 5.",
            "Groq Llama-3.3-70B writes the answer and must cite chunk IDs in square brackets.",
            "A citation parser and verifier re-score each cited sentence with the same cross-encoder; the pass threshold is 0.65 for prose and 0.55 for tables and lists.",
            "A confidence score (retrieval strength, citation validity, completeness) is returned with the answer, or the system abstains. FastAPI exposes POST /query and GET /health; Streamlit and Docker Compose complete the stack.",
        ],
        features=[
            "Hybrid retrieval followed by reranking.",
            "Citation verification with separate thresholds for prose and for tables and lists.",
            "Confidence scoring and explicit abstention when the evidence is weak.",
            "Incremental re-ingestion keyed on content hash; behaviour set in config.yaml.",
            "FastAPI, Streamlit and Docker Compose.",
        ],
        stack=["Python", "FastAPI", "ChromaDB", "rank-bm25", "bge-reranker-base", "Groq", "Llama 3.3 70B", "Streamlit", "Docker Compose"],
        evidence=[
            "Hybrid retrieval scored 1.000 in all four question categories on the 40-question set; dense-only scored 0.875 on multi-document and negative-fact questions.",
            "Verifier: at a 0.5 threshold it behaved like a rubber stamp (3 of 4 false citations scored 0.500 to 0.513); a 0.65 threshold scored 0.887 and the dual threshold 0.958.",
            "Abstention recall 1.000 (8 of 8); false abstention 0.031 (1 of 32); answer correctness 0.833, judged by keyword checks.",
        ],
        limits=[
            "The evaluation is 40 hand-written questions over 7 documents of a fictional SaaS help center.",
            "The verifier scores relevance, not true entailment, so negation can slip through; correctness checks are keyword-based.",
            "The API container can run out of memory (exit 137) without enough WSL2 memory.",
        ],
        diagram=dict(
            caption="Retrieve, rerank, answer, verify, then return a confidence score or abstain.",
            nodes=[
                N("q", "Support question", None, "io", row=0),
                N("dense", "Dense top-20", "ChromaDB", x=LEFT, row=1),
                N("sparse", "Sparse top-20", "BM25", x=RIGHT, row=1),
                N("rrf", "Reciprocal Rank Fusion", None, row=2),
                N("rerank", "Cross-encoder rerank", "bge-reranker-base · keep top 5", "model", row=3),
                N("gen", "Cited answer", "Groq Llama-3.3-70B · [chunk_id]", "model", row=4),
                N("ver", "Citation verifier", "same cross-encoder · 0.65 / 0.55", "model", row=5),
                N("conf", "Confidence score", "retrieval + citation checks", x=LEFT, row=6),
                N("abst", "Abstain", "when evidence is weak", x=RIGHT, row=6),
                N("out", "Answer or abstention", "FastAPI /query · Streamlit", "io", row=7),
            ],
            edges=[
                E("q", "dense", bend=17), E("q", "sparse", bend=17),
                E("dense", "rrf"), E("sparse", "rrf"),
                E("rrf", "rerank"), E("rerank", "gen"), E("gen", "ver"),
                E("ver", "conf"), E("ver", "abst"),
                E("conf", "out"), E("abst", "out"),
            ],
        ),
    ),

    # ------------------------------------------------------------------ 5
    dict(
        id="gate", model="gate", slug="ai-guardrail-service",
        repo=GITHUB + "/ai-guardrail-service",
        category="AI safety · Guardrails",
        title="AI Output Policy Guardrail Service",
        tagline="A review gate that checks LLM output against policy before anyone sees it.",
        points=[
            "Layer 1 is deterministic: JSON schema, PII detection (Presidio + regex, aware of whitespace evasion), forbidden content, brand and tone rules.",
            "Layer 2 is an LLM judge that runs only when Layer 1 is clean; high-severity findings get a second pass, and disagreement goes to a human.",
            "Scored 16 of 17 on a labeled adversarial set; the one miss is a documented PII-evasion case.",
        ],
        tags=["FastAPI", "Presidio", "Groq", "SQLite", "Streamlit", "Docker"],
        lead="A service that sits between an LLM and its users. It reviews each output against written policy and returns "
             "a decision, a reason and an audit record, so a bad output is stopped or sent for review instead of shipped.",
        steps=[
            "POST /review receives the prompt, the model output and a feature name.",
            "Layer 1 (deterministic): JSON schema, PII detection with Presidio and regex, forbidden content, and brand and tone rules from YAML policies.",
            "Layer 2 (LLM judge) runs only if Layer 1 is clean: Groq llama-3.3-70b-versatile with an Ollama fallback, one parallel check per policy category.",
            "High-severity findings get a second concurrent pass; if the two passes disagree the case goes to human review.",
            "The decision engine returns APPROVE, APPROVE_WITH_WARNING, REWRITE, BLOCK or HUMAN_REVIEW. Rewrites are re-checked against Layer 1; BLOCK returns only a reason code.",
            "Every decision is written to a SQLite audit log and shown in a Streamlit dashboard.",
        ],
        features=[
            "Two layers: cheap deterministic rules first, an LLM judge only when needed.",
            "Five decision outcomes, including rewrite and human review.",
            "PII checks that expect whitespace-based evasion.",
            "Policies as YAML; every decision audited in SQLite.",
            "Streamlit dashboard and Docker Compose deployment.",
        ],
        stack=["Python", "FastAPI", "Presidio", "Groq", "Ollama", "SQLite", "Streamlit", "Docker Compose"],
        evidence=[
            "16 of 17 (94%) on a 17-case labeled adversarial evaluation; the one failure, pii_apikey_evasion_hard_01, is an intentional, documented case.",
            "34 of 34 unit tests pass (with mocked LLM calls).",
            "A load test showed about 1.6 times lower latency on the LLM-judge path.",
            "Determinism check: at temperature 0, replaying 50 historical requests gave 15 different decisions (30%).",
        ],
        limits=[
            "PII hidden with separators is not caught (the documented failure above).",
            "Raw prompts and outputs are stored in the audit database by design; review that before any multi-tenant use.",
            "The dual judge checks consistency, not bias.",
        ],
        diagram=dict(
            caption="Two review layers, a decision engine and an audit log. The dashed line is Layer 1 findings going straight to a decision.",
            nodes=[
                N("in", "AI output", "POST /review", "io", row=0),
                N("l1a", "Schema + brand + tone", "JSON schema · YAML rules", x=LEFT, row=1),
                N("l1b", "PII + forbidden content", "Presidio + regex", x=RIGHT, row=1),
                N("l2", "Layer 2: LLM judge", "only when Layer 1 is clean", "model", row=2),
                N("l2b", "Second pass on HIGH", "disagreement › human review", "model", row=3),
                N("dec", "Decision engine", "approve · warn · rewrite · block · review", row=4),
                N("log", "SQLite audit log", None, "store", x=LEFT, row=5),
                N("dash", "Streamlit dashboard", None, "io", x=RIGHT, row=5),
            ],
            groups=[Gr("L1", "LAYER 1 · DETERMINISTIC", ["l1a", "l1b"])],
            edges=[
                E("in", "l1a", bend=5), E("in", "l1b", bend=5),
                E("l1a", "l2", label="if clean", lx=-52, ly=0), E("l1b", "l2"),
                E("l2", "l2b"), E("l2b", "dec"),
                E("L1", "dec", "l", "l", via=12, dash=True, label="violations", lx=0, ly=26),
                E("dec", "log"), E("log", "dash", "r", "l", dash=True),
            ],
        ),
    ),

    # ------------------------------------------------------------------ 6
    dict(
        id="hub", model="hub", slug="mcp-ai-assistant",
        repo=GITHUB + "/MCP-AI-Assistant",
        category="MCP · Tool-using agent",
        title="MCP AI Assistant",
        tagline="One chat interface that discovers and calls three separately built MCP servers.",
        points=[
            "A router agent runs a Groq function-calling loop (up to 6 tool calls per turn) over tools discovered from three stdio MCP servers: files, SQL database and GitHub.",
            "Safety lives in the servers: sandboxed file paths, read-only SQL (keyword denylist and mode=ro), a read-only GitHub API; tool results are wrapped as untrusted data.",
            "Results: 12 of 12 correctness cases and 8 of 8 adversarial cases (rule-based checks), plus 17 unit tests.",
        ],
        tags=["MCP", "Groq", "Function calling", "SQLite", "Streamlit"],
        lead="A tool-using assistant in which the tools are real, standalone MCP servers rather than functions in one "
             "script. The router only discovers and calls them; each server enforces its own limits.",
        steps=[
            "The Streamlit chat sends the user's message to a RouterAgent.",
            "The router (llama-3.1-8b-instant on Groq by default; llama-3.3-70b-versatile as an alternative) loops over function calls, at most 6 tool iterations per turn. Tools are discovered when the servers connect.",
            "Three standalone stdio MCP servers do the work. File: paths confined to a sandbox, writes only .txt, .md, .csv and .json. DB: read-only SQL on an SQLite e-commerce database with a keyword denylist and mode=ro; multi-statement queries are rejected. GitHub: read-only search_repos and get_repo_info with a rate-limit check.",
            "A ContextManager wraps every tool result in <tool_result> tags so the model treats it as untrusted data.",
            "An outer exception guard turns any failure into a readable error message instead of a crash.",
        ],
        features=[
            "Three independent MCP servers over stdio, with tool discovery at connect time.",
            "Per-server safety: path sandbox, read-only SQL, read-only GitHub.",
            "Tool results treated as data, not instructions.",
            "Bounded tool loop (6 iterations) and an outer error guard.",
            "Adversarial test cases for prompt injection, SQL injection, path traversal, exfiltration and resource exhaustion.",
        ],
        stack=["Python", "MCP", "Groq", "llama-3.1-8b-instant", "SQLite", "Streamlit"],
        evidence=[
            "12 of 12 correctness cases and 8 of 8 adversarial cases pass; the adversarial checks are rule-based, not self-graded by a model.",
            "17 unit tests.",
        ],
        limits=[
            "No per-query timeout on SQLite and no backoff on GitHub calls.",
            "Conversation history is lost on restart.",
            "The 8B router model sometimes picks search_repos when get_repo_info fits better; free-tier rate limits (429) drove the choice of model.",
        ],
        diagram=dict(
            caption="A router agent calling three MCP servers. The dashed line is each result returning to the router through the context manager.",
            nodes=[
                N("ui", "Streamlit chat", "user message", "io", row=0),
                N("router", "Router agent", "Groq function calling · up to 6 calls", "model", row=1),
                N("f", "File server", "sandboxed paths", "ext", x=75, w=124, row=2),
                N("d", "DB server", "read-only SQL", "ext", x=220, w=124, row=2),
                N("g", "GitHub server", "read-only API", "ext", x=365, w=124, row=2),
                N("ctx", "Context manager", "wraps results as untrusted data", row=3),
            ],
            edges=[
                E("ui", "router"),
                E("router", "f"), E("router", "d"), E("router", "g"),
                E("f", "ctx"), E("d", "ctx"), E("g", "ctx"),
                E("ctx", "router", "r", "r", via=433, dash=True),
            ],
        ),
    ),

    # ------------------------------------------------------------------ 7
    dict(
        id="cage", model="cage",
        repo=GITHUB + "/Agent-Sandbox",
        category="Agent safety · Human in the loop",
        title="Permissioned Tool-Using Agent Sandbox",
        tagline="An agent that earns every tool call: risk-scored, role-gated, and approved by a human when it matters.",
        points=[
            "Each tool carries a human-assigned score on four axes (0 to 2 each, 0 to 8 total): LOW runs automatically, MEDIUM is role-gated and flagged, HIGH waits for approval.",
            "Deny-by-default permissions; the model's own reasoning is logged but never consulted. LangGraph pauses for approval and resumes from a new process.",
            "54 automated tests across five build phases; Docker Compose health checks verified by hand.",
        ],
        tags=["LangGraph", "FastAPI", "Streamlit", "SQLite", "Docker"],
        lead="A sandbox for the question every production agent faces: which actions may it take alone, which need a person, "
             "and which are never allowed. The risk model is explicit, auditable and independent of the LLM.",
        steps=[
            "A planner (scripted, single-tool demo, or an optional ClaudePlanner) proposes the next tool call.",
            "The permission layer scores the tool from a registry of human-assigned risk (calculator 0, file_reader 1, csv_query 3, mock_ticket_api 7) on reversibility, data sensitivity, external side-effects and blast radius. The role gate runs before the risk gate.",
            "The result is ALLOW, DENY or REQUIRES_APPROVAL; anything not explicitly allowed is denied.",
            "ALLOW runs the tool in the executor; DENY goes to a denied node that records the refusal.",
            "REQUIRES_APPROVAL pauses the LangGraph run with an SqliteSaver checkpoint. A person approves, edits the arguments (flagged args_modified_by_approver) or rejects, even from a different process (resume_run).",
            "A step cap stops runaway loops, and every step is written to an audit log (JSONL). Streamlit has tabs for Start a task, Approval queue and Audit log; FastAPI exposes POST /tasks, GET /approvals, POST /approvals/<thread_id>, GET /audit-log and GET /health.",
        ],
        features=[
            "Four-axis risk score (0 to 8) with LOW, MEDIUM and HIGH bands.",
            "Pause, approve, edit and resume across processes.",
            "Role gate before risk gate; LLM reasoning logged, never used to decide.",
            "Safe calculator tool built on Python's ast module.",
            "Docker Compose with the API, the Streamlit app and a shared state database.",
        ],
        stack=["Python", "LangGraph", "FastAPI", "Streamlit", "SQLite", "Docker Compose"],
        evidence=[
            "54 of 54 tests pass across five phases (13, 7, 12, 9 and 13).",
            "Docker Compose health was verified manually; one test caught the execute node re-running the permission check.",
        ],
        limits=[
            "No real LLM is wired in by default; the demo planners are scripted and the demo is narrow.",
            "Roles are hard-coded, decided_by is free text, and the audit log is a JSONL file.",
            "The Streamlit UI was not browser-tested and concurrency was not tested.",
        ],
        diagram=dict(
            caption="Planner, permission layer, three possible outcomes, one audit log. The dashed arrow is an approved call going on to the executor.",
            nodes=[
                N("task", "Task", "from a user or a planner", "io", row=0),
                N("plan", "Planner", "scripted · demo · optional Claude", "model", row=1),
                N("perm", "Permission layer", "role gate, then risk gate (0 to 8)", row=2),
                N("exec", "Executor", "runs the tool", x=76, w=128, row=3),
                N("appr", "Human approval", "pause · approve", "ext", x=220, w=128, row=3),
                N("deny", "Denied", "refusal recorded", x=364, w=128, row=3),
                N("log", "Audit log", "every decision", "store", row=4),
            ],
            edges=[
                E("task", "plan"), E("plan", "perm"),
                E("perm", "exec", bend=8, label="ALLOW", lx=-44),
                E("perm", "appr", label="REQUIRES_APPROVAL"),
                E("perm", "deny", bend=8, label="DENY"),
                E("appr", "exec", "l", "r", dash=True),
                E("exec", "log"), E("appr", "log"), E("deny", "log"),
            ],
        ),
    ),

    # ------------------------------------------------------------------ 8
    dict(
        id="bars", model="bars",
        repo=GITHUB + "/Multi-Agent-Orchestration-System",
        category="Multi-agent · Data analysis",
        title="AutoAnalyst: Multi-Agent Data Science Investigator",
        tagline="Ask a question about a CSV; a team of agents plans, codes, runs, reviews and reports, and says what it could not verify.",
        points=[
            "A LangGraph orchestrator routes Planner, Researcher, Coder, Data Analyst, Reviewer and Summary with pass, fail, redo and abort decisions.",
            "Generated pandas code runs in a sandboxed subprocess (AST checks, import allowlist, no network); the Reviewer checks the raw computed numbers.",
            "8 of 8 on a labeled evaluation against the real Groq API; hard caps on plan length, redo loops, LLM calls and sandbox time.",
        ],
        tags=["LangGraph", "pandas", "Groq", "gpt-oss", "Python sandbox"],
        lead="A data-analysis agent team designed around verification. Findings are computed by code, checked before they are "
             "reported, and anything that failed or was aborted is disclosed in the final report.",
        steps=[
            "A question and a CSV go to the Orchestrator, which routes every step with LangGraph Command decisions: pass, fail, redo or abort.",
            "The Planner breaks the question into at most six pandas steps.",
            "The Researcher selects relevant columns by keyword overlap (no vector database).",
            "The Coder writes pandas code that runs in a sandboxed subprocess: AST static checks, banned names and attributes, an import allowlist and no network.",
            "The Data Analyst reports the raw finding without judgement. The Reviewer runs deterministic checks, then an LLM judge on the raw computed numbers; a failed review sends the step back to the Coder, capped.",
            "The Summary uses validated findings only and discloses aborted or unresolved steps; the output is an executive report.",
        ],
        features=[
            "Explicit routing with pass, fail, redo and abort instead of a free-running loop.",
            "Sandboxed execution of generated code with static checks and an import allowlist.",
            "Deterministic checks before an LLM judge, and the judge sees raw numbers.",
            "Hard caps: plan length 6, redo loops, total LLM calls and sandbox wall-clock time.",
            "Retry with backoff; Groq gpt-oss-120b and gpt-oss-20b replaced deprecated Llama models.",
        ],
        stack=["Python", "LangGraph", "pandas", "Groq", "gpt-oss-120b", "gpt-oss-20b"],
        evidence=[
            "8 of 8 on a labeled evaluation run against the real Groq API, each case in an isolated subprocess.",
            "Unit tests cover the sandbox safety checks.",
        ],
        limits=[
            "No persistence across restarts (in-memory checkpointing).",
            "The Reviewer is an LLM and can be wrong.",
            "Command-line only for now; a Streamlit UI is on the roadmap. Column retrieval is keyword-based.",
        ],
        diagram=dict(
            caption="A LangGraph orchestrator routes between agents; generated code only runs inside the sandbox. The dashed line is a redo, capped.",
            nodes=[
                N("in", "Question + CSV", None, "io", x=170, w=240, row=0),
                N("plan", "Planner", "up to 6 pandas steps", x=170, w=240, row=1),
                N("res", "Researcher", "keyword column match", x=170, w=240, row=2),
                N("code", "Coder", "writes pandas code", "model", x=170, w=240, row=3),
                N("sbx", "Sandbox", "AST · no network", "ext", x=360, w=112, row=3),
                N("ana", "Data Analyst", "raw finding, no judgement", x=170, w=240, row=4),
                N("rev", "Reviewer", "checks + LLM judge · redo", "model", x=170, w=240, row=5),
                N("sum", "Summary", "validated findings only", x=170, w=240, row=6),
                N("out", "Executive report", "discloses aborted steps", "io", x=170, w=240, row=7),
            ],
            groups=[Gr("ORCH", "ORCHESTRATOR", ["plan", "res", "code", "ana", "rev", "sum"])],
            edges=[
                E("in", "plan"), E("plan", "res"), E("res", "code"),
                E("code", "sbx", "r", "l"), E("sbx", "ana", "b", "r"),
                E("ana", "rev"), E("rev", "sum"), E("sum", "out"),
                E("rev", "code", "l", "l", via=30, dash=True),
            ],
        ),
    ),

    # ------------------------------------------------------------------ 9
    dict(
        id="shield", model="shield",
        repo=None,
        category="Security · Offline-first · In progress",
        title="ThreatIntelLLM",
        tagline="Turns threat reports into candidate indicators and MITRE ATT&CK technique matches, fully offline.",
        points=[
            "Uploads are scanned by Windows Defender (failing closed), parsed in a bounded child process, and kept only encrypted with a short TTL.",
            "A labeled spaCy rule baseline proposes IOC candidates; a local MiniLM index over offline ATT&CK v15.1 returns five distinct techniques with provenance.",
            "Status: preview 0.4.0a4. Phases 1A, 1B and 2 passed their gates; Phase 3 is in progress. Not production-ready.",
        ],
        tags=["Flask", "spaCy", "MITRE ATT&CK", "ONNX", "Ollama", "SQLite"],
        lead="A local, security-first workbench for reading threat-intelligence reports. Everything runs on the analyst's "
             "machine: no cloud service sees the report, and nothing is presented as more certain than it is.",
        steps=[
            "Sign in to a Flask and Waitress app bound to 127.0.0.1 (accounts provisioned from the CLI, Argon2id hashes, revocable sessions, CSRF, Host and Origin checks).",
            "Upload a PDF, HTML or TXT report of up to 50,000,000 bytes. Windows Defender scans it first and the scan fails closed if Defender is unavailable, definitions are older than 7 days, or a default network route exists.",
            "A bounded child process parses the file (limits: 250 pages, 1,000,000 characters, 5,000 entities, 10 MB of output, 60 seconds).",
            "A labeled spaCy rule baseline extracts IOC candidates with offsets. They are unreviewed and carry no calibrated confidence.",
            "all-MiniLM-L6-v2 (ONNX, 384 dimensions) embeds passages from offline ATT&CK Enterprise v15.1 (637 active techniques, 14,417 passages) into a SQLite and NumPy cosine index; LocalAttackRetriever returns five distinct techniques with provenance.",
            "Source and results are held with AES-256-GCM under an ephemeral key and a time-to-live (default 1,800 seconds); the audit log stores metadata only and is hash-chained.",
        ],
        features=[
            "Fail-closed malware scan before any parsing.",
            "Bounded child-process parsing with hard limits on pages, characters, entities, output and time.",
            "Offline ATT&CK retrieval with provenance for each technique.",
            "Encrypted, expiring storage and a hash-chained metadata-only audit log.",
            "Hash-locked dependencies on Python 3.12; verified on Windows only.",
        ],
        stack=["Python 3.12", "Flask", "Waitress", "spaCy", "ONNX Runtime", "all-MiniLM-L6-v2", "SQLite", "NumPy", "Ollama"],
        evidence=[
            "Phase 1A (2026-10-27): 65 tests with 99.01% combined statement and branch coverage, plus a real offline Defender and child-worker browser test.",
            "A standalone CPU inference probe (Ollama 0.40.13 with Qwen2.5 3B Q4_K_M) took about 12 to 15 seconds per probe at roughly 2.09 GiB peak RAM. These are development probes, not benchmarks.",
        ],
        limits=[
            "Preview software, not production-ready. Phase 3 (report-to-technique dashboard integration and a reviewed STIX export) is still open.",
            "Candidate IOCs are unreviewed and technique scores are uncalibrated.",
            "Windows is the only verified platform; the Ollama loopback API is unauthenticated; PyMuPDF is AGPL or commercial.",
            "The repository is not public yet, so the button opens my GitHub profile.",
        ],
        diagram=dict(
            caption="Scan, parse, then two branches: indicator candidates and ATT&CK retrieval.",
            nodes=[
                N("in", "Threat report", "PDF · HTML · TXT · up to 50 MB", "io", row=0),
                N("av", "Defender scan", "fails closed", "ext", row=1),
                N("parse", "Bounded parser", "child process · 250 pages · 60 s", row=2),
                N("ioc", "IOC candidates", "spaCy rules · unreviewed", x=LEFT, row=3),
                N("att", "ATT&CK retrieval", "offline v15.1 · MiniLM 384-d", "model", x=RIGHT, row=3),
                N("ui", "Reviewer dashboard", "candidates + 5 techniques + provenance", "io", row=4),
            ],
            groups=[Gr("SAFE", "ENCRYPTED · EPHEMERAL KEY", ["av", "parse", "ioc", "att"])],
            edges=[
                E("in", "av"), E("av", "parse"),
                E("parse", "ioc", bend=17), E("parse", "att", bend=17),
                E("ioc", "ui"), E("att", "ui"),
            ],
        ),
    ),

    # ------------------------------------------------------------------ 10
    dict(
        id="chip", model="chip",
        repo=None,
        category="Research tooling · In progress",
        title="RPCS: Reasoning per CPU-Second",
        tagline="A local workbench that measures what multilingual reasoning costs in CPU-seconds, not just accuracy.",
        points=[
            "Every evaluation launches an isolated CPU llama.cpp server (4 threads, 4,096 context, one slot, 8 GiB memory watchdog) and records time, CPU time, tokens and memory.",
            "Accuracy is scored separately from format, script and truncation checks; prompt profiles are versioned with exact messages and hashes.",
            "Status: implemented research software with automated tests. No model weights, corpus or benchmark findings are bundled; this is not a finished study.",
        ],
        tags=["FastAPI", "llama.cpp", "SQLite", "Tamil", "Telugu", "GRPO (optional)"],
        lead="Research tooling for one question: what does correct reasoning cost on a CPU, in Tamil (L1) and Telugu (L2)? "
             "It makes the cost measurable and the protocol repeatable before any claim is made.",
        steps=[
            "A FastAPI dashboard on 127.0.0.1:8765 defines a run: model, prompt profile and problems.",
            "The evaluation worker starts an isolated CPU llama.cpp server for each evaluation (4 threads, 4,096 context, one slot) with an 8,192 MiB RSS watchdog.",
            "It measures elapsed time, CPU time, generated tokens and memory.",
            "Answers are scored for accuracy separately from format, script and truncation checks.",
            "Progress streams over server-sent events with Last-Event-ID replay into SQLite (WAL); a system check that uses no model is kept out of the charts.",
            "Paired statistics compare prompt profiles (Original v1 is the default, Strict v1 the alternative). An optional GRPO path (TRL with LoRA, 300 steps) is implemented but needs a GPU pilot.",
        ],
        features=[
            "Per-evaluation isolation: one llama.cpp server each, with a memory watchdog.",
            "Cost measured as CPU time, tokens and memory next to accuracy.",
            "Versioned prompt profiles with stored exact messages and hashes.",
            "Frozen protocol and sealed final evaluation, with paired statistics.",
            "Resumable event stream (Last-Event-ID) over SQLite in WAL mode.",
        ],
        stack=["Python", "FastAPI", "llama.cpp", "SQLite", "GGUF", "TRL", "LoRA"],
        evidence=[
            "21 Oct: an eight-run, 64-generation CPU development pilot on an installed Qwen3 GGUF model.",
            "22 to 23 Oct: a paired prompt pilot of 16 runs and 128 generations. The Strict v1 prompt improved some script and format checks but lowered accuracy in others, so Original v1 stays the default.",
        ],
        limits=[
            "Native-speaker review of the problems is pending, and the GPU training path is unverified.",
            "Progress events are per problem, not per token; the dashboard is localhost only.",
            "No benchmark findings yet. The repository is not public, so the button opens my GitHub profile.",
        ],
        diagram=dict(
            caption="One isolated CPU run per evaluation, measured and scored, then compared in pairs.",
            nodes=[
                N("ui", "Dashboard", "FastAPI · 127.0.0.1:8765", "io", row=0),
                N("work", "Evaluation worker", "one isolated run per evaluation", row=1),
                N("srv", "llama.cpp server", "CPU · 4 threads · 8 GiB watchdog", "model", row=2),
                N("meas", "Measure", "time · CPU · tokens · memory", x=LEFT, row=3),
                N("score", "Score", "accuracy, format, script", x=RIGHT, row=3),
                N("db", "SQLite (WAL) + SSE", "Last-Event-ID replay", "store", row=4),
                N("stat", "Paired statistics", "prompt profiles · F16 vs Q4_K_M", row=5),
            ],
            edges=[
                E("ui", "work"), E("work", "srv"),
                E("srv", "meas", bend=17), E("srv", "score", bend=17),
                E("meas", "db"), E("score", "db"), E("db", "stat"),
            ],
        ),
    ),
]
