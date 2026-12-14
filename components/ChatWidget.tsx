'use client'
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createSseParser } from '@/utils/sse'

type Message = { id: number; role: 'user' | 'assistant'; text: string }

const MAX_LENGTH = 1000
const UNAVAILABLE_TEXT =
    'The assistant is unavailable right now. You can still reach Keegan through the contact form.'
const CUT_OFF_TEXT = 'The response was cut off. You can ask again.'
const RATE_LIMITED_TEXT = 'Too many messages, try again in a bit.'

const STATUS_LABELS: Record<string, string> = {
    checking: 'checking...',
    thinking: 'thinking...',
    searching: 'searching...',
    reviewing: 'reviewing...',
}

// Feature flag: render nothing until the server says the agent service is configured.
export default function ChatWidget() {
    const [enabled, setEnabled] = useState(false)

    useEffect(() => {
        const controller = new AbortController()
        fetch('/api/chat', { cache: 'no-store', signal: controller.signal })
            .then(res => (res.ok ? res.json() : null))
            .then((data: unknown) => {
                if ((data as { enabled?: unknown } | null)?.enabled === true) setEnabled(true)
            })
            .catch(() => {})
        return () => controller.abort()
    }, [])

    return enabled ? <ChatPanel /> : null
}

// iOS keeps the layout viewport the same size when the keyboard opens and shifts the *visual* viewport instead, so a
// fixed-position panel anchored to the bottom ends up under the keyboard. While the panel is open, track the visual
// viewport so it can sit above the keyboard and shrink to the space that is left.
function subscribeViewport(onChange: () => void) {
    const vv = window.visualViewport
    vv?.addEventListener('resize', onChange)
    vv?.addEventListener('scroll', onChange)
    return () => {
        vv?.removeEventListener('resize', onChange)
        vv?.removeEventListener('scroll', onChange)
    }
}

// A string snapshot ("height,inset") so React can compare it by value.
function viewportSnapshot() {
    const vv = window.visualViewport
    if (!vv) return ''
    const inset = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop))
    return `${Math.round(vv.height)},${inset}`
}

function useVisualViewport(active: boolean) {
    const snap = useSyncExternalStore(subscribeViewport, viewportSnapshot, () => '')
    if (!active || !snap) return null
    const [height, inset] = snap.split(',').map(Number)
    return { height, inset }
}

function ChatPanel() {
    const [open, setOpen] = useState(false)
    const [messages, setMessages] = useState<Message[]>([])
    const [input, setInput] = useState('')
    const [busy, setBusy] = useState(false)
    const [status, setStatus] = useState<string | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [announcement, setAnnouncement] = useState('')

    const buttonRef = useRef<HTMLButtonElement>(null)
    const panelRef = useRef<HTMLDivElement>(null)
    const inputRef = useRef<HTMLTextAreaElement>(null)
    const listRef = useRef<HTMLDivElement>(null)
    const abortRef = useRef<AbortController | null>(null)
    const nextId = useRef(1)
    const wasOpen = useRef(false)
    const viewport = useVisualViewport(open)

    // Closing the panel does NOT abort an in-flight request: the component stays mounted, so the answer keeps
    // arriving into state and is there when the panel reopens. Only unmount aborts.
    const close = useCallback(() => setOpen(false), [])

    // Focus into the panel on open, back to the button on close.
    useEffect(() => {
        if (open) inputRef.current?.focus()
        else if (wasOpen.current) buttonRef.current?.focus()
        wasOpen.current = open
    }, [open])

    // Cancel any in-flight request on unmount.
    useEffect(() => () => abortRef.current?.abort(), [])

    // Keep the newest content in view.
    useEffect(() => {
        const el = listRef.current
        if (el) el.scrollTop = el.scrollHeight
    }, [messages, status, error])

    async function send() {
        const text = input.trim()
        if (!text || busy) return

        const userMsg: Message = { id: nextId.current++, role: 'user', text }
        const replyId = nextId.current++
        setMessages(m => [...m, userMsg])
        setInput('')
        setError(null)
        setStatus(null)
        setAnnouncement('')
        setBusy(true)

        const controller = new AbortController()
        abortRef.current = controller
        let started = false
        let reply = ''

        // Request failed before any answer text: drop the unanswered bubble and give the text back
        // (only if the visitor hasn't typed something new meanwhile).
        const failEarly = (message: string) => {
            setError(message)
            setMessages(m => m.filter(x => x.id !== userMsg.id))
            setInput(cur => (cur === '' ? text : cur))
        }

        const appendReply = (chunk: string) => {
            reply += chunk
            setMessages(m => {
                if (m.some(x => x.id === replyId)) {
                    return m.map(x => (x.id === replyId ? { ...x, text: x.text + chunk } : x))
                }
                return [...m, { id: replyId, role: 'assistant', text: chunk }]
            })
        }

        try {
            const res = await fetch('/api/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ message: text }),
                signal: controller.signal,
            })
            if (res.status === 429) {
                failEarly(RATE_LIMITED_TEXT)
                return
            }
            if (!res.ok || !res.body) {
                failEarly(UNAVAILABLE_TEXT)
                return
            }

            const reader = res.body.getReader()
            const decoder = new TextDecoder()
            const parser = createSseParser()
            let finished = false

            const handle = (event: string, data: string) => {
                let payload: unknown
                try {
                    payload = JSON.parse(data)
                } catch {
                    return
                }
                const obj = (payload ?? {}) as Record<string, unknown>
                if (event === 'status' && typeof obj.stage === 'string') {
                    setStatus(STATUS_LABELS[obj.stage] ?? 'thinking...')
                } else if (event === 'delta' && typeof obj.text === 'string') {
                    started = true
                    setStatus(null)
                    appendReply(obj.text)
                } else if (event === 'done') {
                    finished = true
                    setStatus(null)
                    // Announce the full answer to assistive tech exactly once.
                    setAnnouncement(reply)
                }
            }

            for (;;) {
                const { done, value } = await reader.read()
                if (done) break
                for (const ev of parser.feed(decoder.decode(value, { stream: true }))) {
                    handle(ev.event, ev.data)
                }
            }
            // Stream ended without `done`: keep any partial text and say it was cut off.
            // `finally` below always resets busy/status, so the UI never stays stuck.
            if (!finished) {
                if (started) setError(CUT_OFF_TEXT)
                else failEarly(UNAVAILABLE_TEXT)
            }
        } catch {
            if (controller.signal.aborted) return
            // Network error, or the parser rejected an oversized event.
            if (started) setError(CUT_OFF_TEXT)
            else failEarly(UNAVAILABLE_TEXT)
        } finally {
            if (abortRef.current === controller) abortRef.current = null
            setStatus(null)
            setBusy(false)
        }
    }

    return (
        <div
            style={
                viewport
                    ? ({ '--kb': `${viewport.inset}px`, '--vvh': `${viewport.height}px` } as React.CSSProperties)
                    : undefined
            }
            className="fixed right-4 bottom-[calc(1rem+var(--kb,0px))] z-40 flex flex-col items-end gap-3 sm:right-6 sm:bottom-[calc(1.5rem+var(--kb,0px))]"
        >
            {/* Outside the panel so the single final-answer announcement still happens if the panel is closed. */}
            <div aria-live="polite" className="sr-only">
                {announcement}
            </div>
            {open && (
                <div
                    ref={panelRef}
                    id="chat-panel"
                    role="dialog"
                    onKeyDown={e => {
                        // Only react when focus is inside the panel, and keep Esc away from the site's other modals.
                        if (e.key === 'Escape' && panelRef.current?.contains(document.activeElement)) {
                            e.preventDefault()
                            e.stopPropagation()
                            close()
                        }
                    }}
                    aria-label="Chat with Keegan's AI assistant"
                    className="flex max-h-[min(36rem,calc(var(--vvh,100dvh)-6rem))] w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-lg border border-slate-700 bg-slate-900 shadow-xl shadow-black/40 sm:w-[380px]"
                >
                    <div className="flex items-center justify-between border-b border-slate-700 py-1 pr-1 pl-4">
                        <h2 className="font-mono text-xs font-semibold tracking-widest text-emerald-300 uppercase">
                            Ask about Keegan
                        </h2>
                        <button
                            type="button"
                            onClick={close}
                            aria-label="Close chat"
                            className="flex min-h-11 min-w-11 items-center justify-center rounded text-xl text-slate-400 hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300"
                        >
                            <span aria-hidden="true">&times;</span>
                        </button>
                    </div>

                    <p className="border-b border-slate-800 px-4 py-2 text-xs leading-relaxed text-slate-400">
                        This is an AI assistant that answers questions about Keegan using the content of this site.
                        It can be wrong and won&apos;t share private information. For anything else, please use the
                        contact form.
                    </p>

                    <div
                        ref={listRef}
                        className="flex min-h-16 flex-1 flex-col gap-3 overflow-y-auto px-4 py-3 sm:min-h-40"
                    >
                        {messages.length === 0 && (
                            <p className="text-sm text-slate-400">
                                Ask about Keegan&apos;s experience, projects, or writing.
                            </p>
                        )}
                        {messages.map(m => (
                            <div
                                key={m.id}
                                className={
                                    m.role === 'user'
                                        ? 'max-w-[85%] self-end rounded-lg bg-emerald-900/40 px-3 py-2 text-sm whitespace-pre-wrap text-slate-100'
                                        : 'max-w-[90%] self-start rounded-lg bg-slate-800 px-3 py-2 text-sm whitespace-pre-wrap text-slate-200'
                                }
                            >
                                <span className="sr-only">{m.role === 'user' ? 'You: ' : 'Assistant: '}</span>
                                {m.text}
                            </div>
                        ))}
                        {error && (
                            <p role="alert" className="self-start text-sm text-amber-300">
                                {error}
                            </p>
                        )}
                    </div>

                    <div
                        role="status"
                        className="min-h-5 px-4 font-mono text-xs tracking-widest text-emerald-300 uppercase"
                    >
                        {status}
                    </div>

                    <form
                        onSubmit={e => {
                            e.preventDefault()
                            void send()
                        }}
                        className="flex items-end gap-2 border-t border-slate-700 p-3"
                    >
                        <label htmlFor="chat-input" className="sr-only">
                            Your question
                        </label>
                        <textarea
                            id="chat-input"
                            ref={inputRef}
                            value={input}
                            onChange={e => setInput(e.target.value)}
                            onKeyDown={e => {
                                if (
                                    e.key === 'Enter' &&
                                    !e.shiftKey &&
                                    !e.nativeEvent.isComposing &&
                                    e.nativeEvent.keyCode !== 229
                                ) {
                                    e.preventDefault()
                                    void send()
                                }
                            }}
                            maxLength={MAX_LENGTH}
                            rows={2}
                            placeholder="Ask a question..."
                            className="min-h-[2.75rem] flex-1 resize-none rounded border border-slate-700 bg-slate-950 px-3 py-2 text-base text-slate-100 placeholder:text-slate-400 sm:text-sm focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-300"
                        />
                        <button
                            type="submit"
                            disabled={busy || !input.trim()}
                            className="min-h-11 min-w-11 rounded border border-emerald-400/40 px-3 py-2 font-mono text-xs tracking-widest text-emerald-300 uppercase hover:bg-emerald-400/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                            Send
                        </button>
                    </form>
                </div>
            )}

            <button
                ref={buttonRef}
                type="button"
                onClick={() => (open ? close() : setOpen(true))}
                aria-expanded={open}
                aria-controls="chat-panel"
                className="rounded-full border border-emerald-400/50 bg-slate-900 px-4 py-3 font-mono text-xs tracking-widest text-emerald-300 uppercase shadow-lg shadow-black/40 transition-colors hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300 motion-reduce:transition-none"
            >
                {open ? 'Close chat' : 'Ask AI'}
            </button>
        </div>
    )
}
