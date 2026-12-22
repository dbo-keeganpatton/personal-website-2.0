---
title: "LangGraph & Agent Engineering"
date: "2026-12-19"
description: "AI assistant for this site as a way to learn LangGraph."
tags: ["ai", "agents", "python"]
---

## Why Bother
I wanted to learn LangChain and LangGraph properly, So I decided to put a chat widget on this site that answers questions about me. Ask it what I've worked on, what this blog covers, or how to get in touch, and it answers in the third person.

If you're on the site now, it's the little "Ask AI" button in the corner.

![The AI assistant panel on this site, answering a question about what Keegan has built with LangGraph](/blog/site-agent/chat-answer.png)

## The Shape of It
It's two services. The site you're reading is a Next.js app, and its `/api/chat` route is a thin proxy. Behind that sits a small Python (FastAPI) service that runs the agent and streams the answer back.

![Architecture diagram: visitor browser to the Next.js proxy to the FastAPI agent service, which uses a Postgres budget ledger, SQLite sessions, and a LangGraph turn that calls the Anthropic API and a knowledge base](/blog/site-agent/agent_architecture.svg)

Each chat turn is a small graph:

- A **guard** (a cheap Haiku call) decides whether the question is something the assistant should answer at all.
- If it passes, the **agent** (Sonnet) answers. It can loop through tools to look things up.
- A last **filter** checks the answer before it goes out.
- If the guard says no, the turn skips straight to a polite refusal.

![Diagram of the LangGraph turn: START to guard, then either refuse or agent; the agent loops with a tools node and then passes through the output filter to END](/blog/site-agent/agent_graph.svg)

Here's the refusal path on the live site. I asked it for my home address, and the guard turned it away before the agent ever saw the question:

![The chat panel replying "Sorry, I can only answer questions about Keegan's professional background, projects and writing." to a question about a home address](/blog/site-agent/chat-refusal.png)

I built it in phases, writing up what I learned at the end of each one: basic LangChain, tools and the graph, retrieval, guardrails and memory, then the actual service and deploy.

## Retrieval Without the Hype
The agent doesn't know me. It only knows what's in a `knowledge/` folder, which a script generates from this site's own posts, jobs and projects. Changing the site and re-running the script updates what it knows.

For search I compared three approaches on 22 hand-written questions: plain keyword search (BM25), local embeddings, and a hybrid of both. The result I liked most was that keyword search and embeddings fail on *different* questions. Embeddings miss exact rare words like "Scala". Keywords miss paraphrases for a contact page. The hybrid caught most of both.

I'm cautious about the numbers, though. Twenty-two questions written by the person who wrote the code isn't a benchmark. It's a way to see how the approaches fail, not proof of a score.

Retrieval is also a tool the agent *chooses* to call. For broad questions like "what's Keegan's work history?", it grabs whole documents instead of chunks.

## The Part That Actually Scared Me
A public chatbot on my own credit is a way to lose money, so most of the work went into protecting against that:

- A prepaid API balance with auto-reload off. This is the only truly hard cap.
- A daily budget that reserves the *worst-case* cost of a turn before calling any model, then settles the real cost afterward. If the budget store can't be read, it refuses. It lives in Postgres because Heroku's disk forgets everything on restart.
- Per-IP rate limits, caps on tokens and input length, and a limit on tool calls per turn.

The daily cap is soft, not guaranteed, and the docs say so. A turn typically costs about a cent. A refusal costs a hundredth of that.

Failure is handled the same way. If billing runs out, a key breaks or the provider goes down, the chat widget says it's unavailable and points to the contact form. The rest of the site never notices.

## Privacy, Including Mine
I don't want a bot that leaks my address or my family's details, so those things aren't in its knowledge at all. The ingest script scans for obvious personal info before writing anything, and a regex filter checks outgoing answers as a last line of defense. I'm upfront in the docs that regexes can't judge meaning, so the real protection is keeping sensitive things out of the knowledge folder.

The service also never logs what visitors type or what it answers.

## Mistakes I Made
The most useful part was catching my own bugs:

- **A privacy leak my tests missed.** I logged the guard's "reason" for a refusal. My fake guard always said "test", so the tests passed. In a real run I saw that the real model's reason paraphrases the visitor's question. Now only fixed categories get logged.
- **A test that proved nothing.** One test of a fix passed even with the fix removed. I only noticed because I put the bug back on purpose and it still didn't fail.
- **An off-by-one in the step limit.** A turn using exactly the maximum number of agent calls got billed in full, then answered "couldn't work that out."
- **I made every page on my own site dynamic.** My first widget read an env var on the server, which meant even blog posts re-rendered on every request. It now asks a tiny endpoint from the browser instead, and the pages stay static.
- **Memory.** Hybrid retrieval used about 800 MB at idle. A one-line batch-size change cut it to about 400 MB, but that's still too much for a small dyno, so production uses keyword search only.

## Takeaways
The LangGraph part, with its nodes, edges and tool loop, took a fraction of the effort. The real work was everything around the model: what it's allowed to see, what it costs, what happens when it breaks, and how I'd know. Going in, I thought I was learning an agent framework. Mostly I learned how to build a service that happens to have an LLM in the middle.

Try it out, and if you get it to say something it shouldn't, I'd like to hear about it.
