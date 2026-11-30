"""Content of the Projects section: the slides, their Details pages and architecture diagrams.

The section shows the three projects on the resume. Every statement here comes from the project's own README or code notes. Numbers that a README reports are
quoted as reported (with the conditions they were measured under). Nothing is estimated.

To change a slide, edit it here and run:  python src/build/build.py
To add a project, copy one dict, give it a new id and a model id that exists in src/js/project-models.js
(or add a new generator there), then rebuild. Slides that were taken off the site are kept in
projects_removed.py (not built): copy one of them back into PROJECTS to show it again.

Every project also gets its own page, projects/<slug>.html, written by the build (slug defaults to id).
The Details button on the slide opens that page; DETAILS_NEW_TAB below says whether in a new tab or the same tab.

repo: GitHub URL, or None when the repository is not public yet. A slide without a repository links to the
GitHub profile and says so on the slide; build.py prints a warning for each one.
"""

from project_render import N, E, Gr, LEFT, CENTER, RIGHT

GITHUB = "https://github.com/AdhithyaVar"

# False: the Details button opens the project page in the same tab, like moving on to the next page of the site.
#        The page's "Back to projects" link or the browser's Back button returns to the portfolio.
# True:  it opens the page in a new browser tab instead, so the portfolio tab keeps its place and 3D scene.
DETAILS_NEW_TAB = False

INTRO = {
    "eyebrow": "03 / SELECTED WORK",
    "title": "Projects",
    "text": "{n} AI systems spanning hybrid dense-sparse retrieval, multi-agent collaborative workflows and edge neural architectures. "
            "Browse the slides, open Details for the architecture, or check the code on GitHub.",
    "profile_url": GITHUB,
}

PROJECTS = [
    # ------------------------------------------------------------------ 1
    dict(
        id="kg", model="kg", slug="research-assistant-knowledge-graph",
        repo=GITHUB + "/Domain-Specific-AI-Research-Assistant-with-Knowledge-Graph",
        category="Hybrid RAG · Runs locally",
        title="Domain-Specific AI Research Assistant with Knowledge Graph",
        tagline="Ask questions across academic PDFs, then see which claims the papers actually support.",
        points=[
            "Dense search (ChromaDB) and sparse search (BM25), merged with Reciprocal Rank Fusion.",
            "Each generated claim is checked by an NLI model and marked grounded, inferred or hallucinated.",
            "Builds an interactive cross-paper knowledge graph; the whole stack runs locally through Ollama.",
        ],
        tags=["Ollama", "Hybrid RAG", "ChromaDB", "BM25", "NLI", "Streamlit"],
        lead="A research assistant for people who read many papers. It answers from your own PDFs, checks its "
             "own claims against the source text and draws how the papers connect, all on your machine.",
        steps=[
            "PDFs are parsed section by section with PyMuPDF.",
            "The text is split into overlapping semantic chunks and embedded with all-MiniLM-L6-v2.",
            "A question runs through ChromaDB (dense) and BM25 (sparse) search; Reciprocal Rank Fusion merges the two rankings.",
            "A local Ollama model writes the answer from the retrieved passages (llama3 in the example; mistral, gemma2 and phi3 are alternatives).",
            "facebook/bart-large-mnli checks each claim against the sources and colours it: green grounded, yellow inferred, red hallucinated.",
            "NetworkX and PyVis draw an interactive knowledge graph across papers; Streamlit ties it into one interface.",
        ],
        features=[
            "Section-aware PDF parsing instead of fixed page splits.",
            "Hybrid retrieval: dense vectors plus BM25, fused with Reciprocal Rank Fusion.",
            "Claim-level verification with a natural-language-inference model.",
            "Interactive multi-paper knowledge graph.",
            "Fully local: embeddings, vector store, LLM and verifier all run on the user's machine.",
        ],
        stack=["Python", "PyMuPDF", "all-MiniLM-L6-v2", "ChromaDB", "rank-bm25", "Ollama", "bart-large-mnli", "NetworkX", "PyVis", "Streamlit"],
        evidence=["No benchmark numbers are reported in the repository, so this slide makes no accuracy claim."],
        limits=["The first run downloads the NLI model (about 1.6 GB)."],
        diagram=dict(
            caption="From uploaded papers to a checked answer. The dashed line feeds the same parsed papers into the knowledge graph.",
            nodes=[
                N("pdf", "PDF papers", "uploaded by the user", "io", row=0),
                N("parse", "Section-aware parsing", "PyMuPDF", row=1),
                N("chunk", "Chunk + embed", "overlapping chunks · all-MiniLM-L6-v2", row=2),
                N("dense", "Dense search", "ChromaDB", x=LEFT, row=3),
                N("sparse", "Sparse search", "BM25", x=RIGHT, row=3),
                N("rrf", "Reciprocal Rank Fusion", "one merged ranking", row=4),
                N("llm", "Local LLM answer", "Ollama · from retrieved text", "model", row=5),
                N("nli", "NLI claim check", "bart-large-mnli", "model", row=6),
                N("ans", "Checked answer", "grounded · inferred · flagged", "io", x=LEFT, row=7),
                N("graph", "Knowledge graph", "NetworkX + PyVis", x=RIGHT, row=7),
            ],
            edges=[
                E("pdf", "parse"), E("parse", "chunk"),
                E("chunk", "dense", bend=17), E("chunk", "sparse", bend=17),
                E("dense", "rrf"), E("sparse", "rrf"),
                E("rrf", "llm"), E("llm", "nli"),
                E("nli", "ans"),
                E("parse", "graph", "r", "r", via=428, dash=True),
            ],
        ),
    ),

    # ------------------------------------------------------------------ 2
    dict(
        id="agents", model="agents", slug="multi-agent-research-assistant",
        repo=GITHUB + "/Multi-Agent-AI-Research-Assistant",
        category="Multi-agent · Literature review",
        title="Multi-Agent AI Research Assistant",
        tagline="Five specialised agents turn a topic into a structured literature review with checked citations.",
        points=[
            "Manager plans three search queries; Searcher pulls papers from Semantic Scholar and ranks them by similarity, citation impact and recency.",
            "Summarizer, Critic and Writer extract findings, flag contradictions and gaps, then write the review and validate its citations.",
            "LLaMA 3.3-70B and 3.1-8B on Groq, ChromaDB memory, FastAPI service and Streamlit UI.",
        ],
        tags=["LLaMA 3.3-70B", "Groq", "ChromaDB", "Semantic Scholar", "FastAPI", "Streamlit"],
        lead="A pipeline of five agents, each with one job, that reads the literature on a topic and writes a review "
             "with gaps and contradictions called out. Every stage hands structured output to the next.",
        steps=[
            "Manager (LLaMA-3.3-70B) turns the topic into three search queries.",
            "Searcher (no LLM) runs three parallel Semantic Scholar searches, removes duplicates, re-ranks the results and stores them in ChromaDB with allenai-specter embeddings.",
            "Summarizer (LLaMA-3.1-8B) extracts contribution, method, results and limits for each paper, three at a time.",
            "Critic (LLaMA-3.3-70B) looks across the summaries for contradictions, gaps and trends.",
            "Writer (LLaMA-3.3-70B) drafts the review and validates its citations.",
            "Results appear in a Streamlit app with a PyVis graph and through a FastAPI service (POST /research, GET /memory/search, DELETE /memory/clear, GET /health).",
        ],
        features=[
            "Ranking by semantic similarity, citation impact and recency.",
            "Parallel search and concurrent summarising to keep a run short.",
            "A 24-hour query cache and a ChromaDB memory that can be searched and cleared.",
            "Gap, contradiction and trend analysis across papers, not just a list of summaries.",
            "Citation validation before the review is returned.",
        ],
        stack=["Python", "LLaMA 3.3-70B", "LLaMA 3.1-8B", "Groq", "Semantic Scholar", "ChromaDB", "allenai-specter", "FastAPI", "Streamlit", "PyVis"],
        evidence=[
            "The README reports roughly 60 to 120 seconds for a new topic and under a second for a cached one.",
            "Up to 90 papers are fetched per topic and 10 to 20 are analysed in depth, as described in the README.",
        ],
        limits=["No accuracy evaluation of the generated reviews is reported."],
        diagram=dict(
            caption="Five agents in sequence; the Searcher also writes to ChromaDB.",
            nodes=[
                N("topic", "Research topic", None, "io", x=170, w=240, row=0),
                N("mgr", "Manager", "LLaMA-3.3-70B · plans 3 queries", "model", x=170, w=240, row=1),
                N("search", "Searcher", "Semantic Scholar × 3 · rerank", x=170, w=240, row=2),
                N("db", "ChromaDB", "SPECTER 768-d", "store", x=360, w=112, row=2),
                N("sum", "Summarizer", "LLaMA-3.1-8B · 3 at a time", "model", x=170, w=240, row=3),
                N("crit", "Critic", "LLaMA-3.3-70B · gaps, trends", "model", x=170, w=240, row=4),
                N("write", "Writer", "LLaMA-3.3-70B · review + citations", "model", x=170, w=240, row=5),
                N("out", "Streamlit + FastAPI", "report · graph · API", "io", x=170, w=240, row=6),
            ],
            edges=[
                E("topic", "mgr"), E("mgr", "search"), E("search", "db", "r", "l"),
                E("search", "sum"), E("sum", "crit"), E("crit", "write"), E("write", "out"),
            ],
        ),
    ),

    # ------------------------------------------------------------------ 3
    dict(
        id="hand", model="hand", slug="signbridge-isl-translator",
        repo=GITHUB + "/SignBridge-Real-Time-ISL-Translator-with-Edge-Deployment",
        category="Computer vision · Edge inference",
        title="SignBridge — Real-Time ISL Translator with Edge Deployment",
        tagline="Indian Sign Language alphabet recognition from a webcam, built to run on a CPU.",
        points=[
            "MediaPipe hand landmarks feed a 30-frame window into a Conv1d, BiLSTM and attention classifier (4.06M parameters, 26 letters).",
            "Exported to ONNX (FP32 and INT8); a post-processor smooths, gates and debounces predictions before the text is spoken.",
            "Reports 99.74% validation accuracy (389 of 390); the test set comes from the same signer who recorded the training data.",
        ],
        tags=["MediaPipe", "CNN–LSTM", "ONNX", "OpenCV", "pyttsx3"],
        lead="A real-time translator for the 26 letters of the Indian Sign Language alphabet. It reads hand landmarks "
             "instead of raw pixels, so the model stays small enough for CPU inference.",
        steps=[
            "OpenCV captures webcam frames; MediaPipe Tasks detects one or two hands and returns 21 landmarks per hand.",
            "Landmarks are normalised to the wrist and hand scale, z-scored, and stacked into a 30-frame by 126-feature window.",
            "The classifier: LayerNorm, Conv1d (126 to 64 to 128 to 256), a two-layer BiLSTM (256 to 512), 4-head self-attention, additive attention pooling and a linear head (512 to 256 to 128 to 26). 4.06M parameters.",
            "Weights are exported to ONNX in FP32 and INT8 for CPU inference.",
            "A post-processor (smoother, confidence gate, cooldown, sentence builder) turns frame predictions into letters and text.",
            "Text-to-speech reads the sentence aloud.",
        ],
        features=[
            "Landmark-based input: small model, fast CPU inference.",
            "Sliding 30-frame window so letters that involve motion are not judged from a single frame.",
            "ONNX export with FP32 and INT8 variants for edge deployment.",
            "Post-processing against flicker: smoothing, confidence gate and cooldown.",
            "Four automated test suites, as listed in the README.",
        ],
        stack=["Python", "PyTorch", "MediaPipe", "OpenCV", "ONNX Runtime", "pyttsx3"],
        evidence=[
            "Test accuracy 100% (260 of 260) and validation accuracy 99.74% (389 of 390), as reported in the README.",
            "Training took about 22 minutes on a CPU; the best epoch was 3 of 150. The dataset is 2,600 raw sequences (100 per letter), expanded to 9,750 training samples.",
        ],
        limits=[
            "The README says the 100% test accuracy is on data from the same signer who recorded the training data. Leave-one-signer-out accuracy is not reported yet; the README sets a target of at least 85% before any public deployment.",
            "Covers the 26 alphabet letters only, not words or sentences.",
            "Speed: the README's CPU table lists about 12 FPS for PyTorch, 28 for ONNX FP32 and 42 for ONNX INT8 on a single sequence, so no FPS figure is claimed on this slide.",
        ],
        diagram=dict(
            caption="Frames to speech: landmarks, a 30-frame window, the classifier, ONNX and a post-processor.",
            nodes=[
                N("cam", "Webcam", "OpenCV frames", "io", row=0),
                N("lm", "Hand landmarks", "MediaPipe Tasks · 21 points × 2 hands", row=1),
                N("win", "Normalise + window", "wrist-relative · z-score · 30 frames", row=2),
                N("net", "Sequence classifier", "Conv1d › BiLSTM › attention › 26", "model", row=3),
                N("onnx", "ONNX Runtime", "FP32 and INT8 · CPU", row=4),
                N("post", "Post-processor", "smooth · gate · cooldown · sentence", row=5),
                N("out", "Text + speech", "text-to-speech", "io", row=6),
            ],
            edges=[E("cam", "lm"), E("lm", "win"), E("win", "net"), E("net", "onnx"), E("onnx", "post"), E("post", "out")],
        ),
    ),
]

# The intro sentence counts the slides, so adding or removing a project keeps it correct.
_WORDS = {1: "One", 2: "Two", 3: "Three", 4: "Four", 5: "Five", 6: "Six", 7: "Seven", 8: "Eight", 9: "Nine", 10: "Ten"}
INTRO["text"] = INTRO["text"].format(n=_WORDS.get(len(PROJECTS), str(len(PROJECTS))))
