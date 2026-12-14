export default function Project6Content() {
    return (
        <>
            <h2 className="text-3xl lg:text-4xl font-bold mb-2 mt-8 text-center text-white">AI Site Assistant</h2>

            <div className="flex flex-col px-8 pb-10 pt-4 gap-8">
                <div>
                    <h3 className="text-sm font-semibold text-slate-300 mb-2">Purpose</h3>
                    <hr className="border-white/10 mb-4" />
                    <p className="text-sm text-slate-400 leading-relaxed">
                        The &quot;Ask AI&quot; chat on this site. A LangGraph agent that answers questions about my work in the
                        third person, using only content published here. Built to learn agent engineering properly: tool
                        calling, retrieval, guardrails, evals, and keeping a public LLM endpoint cheap and safe. It runs as a
                        separate Python service, so a problem with the agent or its billing can only ever affect the chat
                        widget, never the rest of the site.
                    </p>
                </div>

                <div>
                    <h3 className="text-sm font-semibold text-slate-300 mb-2">Architecture</h3>
                    <hr className="border-white/10 mb-4" />
                    <img
                        src="/agent_architecture.svg"
                        alt="Architecture: the browser calls the site's chat route, which calls a FastAPI agent service. The service checks a Postgres budget ledger and SQLite sessions, then runs a LangGraph turn that uses the Anthropic API and a local knowledge base."
                        className="rounded border border-white/10 w-full"
                    />
                    <p className="text-sm text-slate-400 leading-relaxed mt-4">
                        The browser never sees the service URL or key. The site&apos;s route forwards each message with a shared
                        secret, and the service streams the answer back as server-sent events. Each layer adds only what the
                        one before it cannot: the site has a small rate limit, and the service has the authoritative per-visitor
                        limit, signed conversation tokens, a concurrency cap and the budget.
                    </p>
                </div>

                <div>
                    <h3 className="text-sm font-semibold text-slate-300 mb-2">How a Turn Works</h3>
                    <hr className="border-white/10 mb-4" />
                    <img
                        src="/agent_graph.svg"
                        alt="LangGraph: START, then a guard node. Allowed questions go to the agent, which loops with a tools node, then through an output filter to END. Refused questions go to a refuse node, then END."
                        className="rounded border border-white/10 w-full"
                    />
                    <ol className="list-decimal text-sm text-slate-400 pl-5 space-y-1 mt-4">
                        <li>A small, cheap model screens the question (private details, prompt injection, off-topic) and returns a typed verdict.</li>
                        <li>The main model decides whether to call tools, then loops until it can answer. The loop is step-limited.</li>
                        <li>A regex output filter is the last line of defence against leaking contact details or personal data.</li>
                        <li>Conversation memory is a LangGraph checkpointer keyed by a signed session.</li>
                    </ol>
                </div>

                <div>
                    <h3 className="text-sm font-semibold text-slate-300 mb-2">Retrieval</h3>
                    <hr className="border-white/10 mb-4" />
                    <p className="text-sm text-slate-400 leading-relaxed">
                        The knowledge base is generated from this site&apos;s own source by an ingest script, scanned for personal
                        data, then split into chunks that carry their document title. Search is a tool the agent chooses to
                        call, next to whole-document tools for broad questions like &quot;what&apos;s his work history?&quot;. I
                        compared word-based (BM25), embedding and hybrid retrieval on a small hand-written set of 22 questions
                        (hit@3 of 0.86 for BM25 against 0.95 for hybrid) and shipped BM25, because the difference was about
                        one question and it fits a small container with no model download.
                    </p>
                </div>

                <div>
                    <h3 className="text-sm font-semibold text-slate-300 mb-2">Cost and Safety</h3>
                    <hr className="border-white/10 mb-4" />
                    <ol className="list-decimal text-sm text-slate-400 pl-5 space-y-1">
                        <li>A turn&apos;s worst-case cost is reserved in a Postgres ledger before any paid call, then settled to the real cost (about one cent per answer).</li>
                        <li>The daily cap survives restarts. If the database or provider fails, the chat degrades to a friendly message and points to the contact form.</li>
                        <li>A circuit breaker stops calling the provider after billing or auth errors.</li>
                        <li>Per-visitor rate limits, a concurrency cap, and size limits on messages, context and answers.</li>
                        <li>Logs never contain message text, answers or tokens, and tests enforce it.</li>
                    </ol>
                </div>

                <div>
                    <h3 className="text-sm font-semibold text-slate-300 mb-2">Testing</h3>
                    <hr className="border-white/10 mb-4" />
                    <p className="text-sm text-slate-400 leading-relaxed">
                        Over 250 tests run against fake models and never touch the network. Evals that call the real
                        model, such as prompt-injection attempts, are opt-in because they cost money, and retrieval quality
                        is scored on a hand-written question set. The Postgres ledger is also tested
                        against a real database, including concurrent requests that must never exceed the cap.
                    </p>
                </div>

                <div>
                    <h3 className="text-sm font-semibold text-slate-300 mb-2">Tooling</h3>
                    <hr className="border-white/10 mb-4" />
                    <ol className="list-decimal text-sm text-slate-400 pl-5 space-y-1">
                        <li>Python, uv, pytest, pyright, ruff</li>
                        <li>LangChain and LangGraph</li>
                        <li>Anthropic Claude (Haiku guard, Sonnet agent)</li>
                        <li>FastAPI with server-sent events</li>
                        <li>Heroku Postgres, SQLite</li>
                        <li>Docker, GitHub Actions</li>
                    </ol>
                </div>

                <a
                    href="https://github.com/dbo-keeganpatton/personal-website-2.0-agent-service"
                    target="_blank"
                    rel="noreferrer"
                    className="text-center text-sm border border-emerald-800 text-emerald-400 rounded py-2.5 hover:bg-emerald-950 transition-colors duration-200"
                >
                    Visit the Repository →
                </a>
            </div>
        </>
    )
}
