import { type NextRequest, NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const MAX_MESSAGE = 1000
const UPSTREAM_TIMEOUT_MS = 60_000
const COOKIE_NAME = 'agent_session'
const COOKIE_MAX_AGE = 86400
const TOKEN_RE = /^[A-Za-z0-9._~+/=-]{1,2048}$/

const RATE_LIMIT = 20
const RATE_WINDOW_MS = 60 * 60 * 1000
const hits = new Map<string, number[]>()

const UNAVAILABLE = {
    error: 'unavailable',
    message: 'The assistant is unavailable right now. You can still reach Keegan through the contact form.',
}

function rateLimited(ip: string): number {
    const now = Date.now()
    const recent = (hits.get(ip) ?? []).filter(t => now - t < RATE_WINDOW_MS)
    if (recent.length >= RATE_LIMIT) {
        hits.set(ip, recent)
        return Math.max(1, Math.ceil((recent[0] + RATE_WINDOW_MS - now) / 1000))
    }
    recent.push(now)
    hits.set(ip, recent)
    if (hits.size > 10_000) {
        for (const [key, times] of hits) {
            if (times.every(t => now - t >= RATE_WINDOW_MS)) hits.delete(key)
        }
    }
    return 0
}

// Feature-flag probe for the widget. Never contacts the agent service or reveals its URL/key.
export async function GET() {
    const enabled = Boolean(process.env.AGENT_SERVICE_URL && process.env.AGENT_SERVICE_KEY)
    return NextResponse.json({ enabled }, { headers: { 'Cache-Control': 'no-store' } })
}

function unavailable(): NextResponse {
    return NextResponse.json(UNAVAILABLE, { status: 503, headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(request: NextRequest) {
    const started = Date.now()
    const log = (outcome: string, status: number) =>
        console.log(`chat: outcome=${outcome} status=${status} ms=${Date.now() - started}`)

    const baseUrl = process.env.AGENT_SERVICE_URL
    const key = process.env.AGENT_SERVICE_KEY
    if (!baseUrl || !key) {
        log('not_configured', 503)
        return unavailable()
    }

    // Heroku's router appends the real client address as the LAST entry; earlier ones are client-supplied.
    const ip = request.headers.get('x-forwarded-for')?.split(',').pop()?.trim() || 'unknown'
    const retryAfter = rateLimited(ip)
    if (retryAfter) {
        log('site_rate_limited', 429)
        return NextResponse.json(
            { error: 'rate_limited', message: 'Too many messages, please try again in a bit.' },
            { status: 429, headers: { 'Retry-After': String(retryAfter), 'Cache-Control': 'no-store' } }
        )
    }

    let body: unknown
    try {
        body = await request.json()
    } catch {
        log('invalid_request', 400)
        return NextResponse.json({ error: 'invalid_request', message: 'Invalid request.' }, { status: 400 })
    }
    const raw = (body ?? {}) as Record<string, unknown>
    const message = typeof raw.message === 'string' ? raw.message.trim() : ''
    if (!message || message.length > MAX_MESSAGE) {
        log('invalid_request', 400)
        return NextResponse.json({ error: 'invalid_request', message: 'Invalid request.' }, { status: 400 })
    }

    const session = request.cookies.get(COOKIE_NAME)?.value ?? null

    const timeout = new AbortController()
    const timer = setTimeout(() => timeout.abort(), UPSTREAM_TIMEOUT_MS)
    const signal = AbortSignal.any([timeout.signal, request.signal])

    let upstream: Response
    try {
        upstream = await fetch(`${baseUrl.replace(/\/+$/, '')}/v1/chat`, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${key}`,
                'X-Client-IP': ip,
                'Content-Type': 'application/json',
                Accept: 'text/event-stream',
            },
            body: JSON.stringify({ message, session }),
            signal,
            cache: 'no-store',
        })
    } catch {
        clearTimeout(timer)
        log('upstream_unreachable_or_timeout', 503)
        return unavailable()
    }

    if (upstream.status === 429) {
        clearTimeout(timer)
        void upstream.body?.cancel()
        const parsed = Number.parseInt(upstream.headers.get('retry-after') ?? '', 10)
        const wait = Number.isFinite(parsed) && parsed > 0 ? parsed : 60
        log('upstream_rate_limited', 429)
        return NextResponse.json(
            { error: 'rate_limited', message: 'Too many messages, please try again in a bit.' },
            { status: 429, headers: { 'Retry-After': String(wait), 'Cache-Control': 'no-store' } }
        )
    }

    const contentType = upstream.headers.get('content-type') ?? ''
    if (!upstream.ok || !upstream.body || !contentType.includes('text/event-stream')) {
        clearTimeout(timer)
        void upstream.body?.cancel()
        log('upstream_error', upstream.status)
        return unavailable()
    }

    // Keep the timeout armed until the stream finishes; clear it afterwards.
    const stream = upstream.body.pipeThrough(
        new TransformStream<Uint8Array, Uint8Array>({
            flush() {
                clearTimeout(timer)
                log('ok', 200)
            },
        })
    )

    const response = new NextResponse(stream, {
        status: 200,
        headers: {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-store, no-transform',
            'X-Accel-Buffering': 'no',
        },
    })
    const token = upstream.headers.get('x-agent-session')
    if (token && TOKEN_RE.test(token)) {
        response.cookies.set(COOKIE_NAME, token, {
            httpOnly: true,
            sameSite: 'lax',
            secure: process.env.NODE_ENV === 'production',
            path: '/api/chat',
            maxAge: COOKIE_MAX_AGE,
        })
    }
    return response
}
