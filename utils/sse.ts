export type SseEvent = { event: string; data: string }

const MAX_BUFFER_CHARS = 1_000_000

/**
 * Incremental Server-Sent Events parser. Feed it decoded text chunks as they
 * arrive; it returns the events completed by that chunk. Handles events split
 * across chunks and \r\n / \r / \n line endings. Throws if a single event grows
 * beyond ~1 MB without completing (the buffer is discarded first).
 */
export function createSseParser() {
    // `buffer` only ever holds normalised text (\n endings); a trailing \r from the
    // previous chunk is kept separately because it may be the first half of \r\n.
    let buffer = ''
    let heldCr = false

    function feed(chunk: string): SseEvent[] {
        let incoming = chunk
        if (heldCr) {
            incoming = '\r' + incoming
            heldCr = false
        }
        if (incoming.endsWith('\r')) {
            heldCr = true
            incoming = incoming.slice(0, -1)
        }
        incoming = incoming.replace(/\r\n|\r/g, '\n')

        // Only look for the delimiter in the new text (plus one char of overlap).
        const scanFrom = Math.max(0, buffer.length - 1)
        buffer += incoming

        const events: SseEvent[] = []
        let start = 0
        let idx = buffer.indexOf('\n\n', scanFrom)
        while (idx !== -1) {
            const parsed = parseBlock(buffer.slice(start, idx))
            if (parsed) events.push(parsed)
            start = idx + 2
            idx = buffer.indexOf('\n\n', start)
        }
        if (start > 0) buffer = buffer.slice(start)

        if (buffer.length > MAX_BUFFER_CHARS) {
            buffer = ''
            heldCr = false
            throw new Error('SSE event exceeded the maximum size')
        }
        return events
    }

    return { feed }
}

function parseBlock(block: string): SseEvent | null {
    let event = 'message'
    const data: string[] = []
    for (const line of block.split('\n')) {
        if (!line || line.startsWith(':')) continue
        const colon = line.indexOf(':')
        const field = colon === -1 ? line : line.slice(0, colon)
        let value = colon === -1 ? '' : line.slice(colon + 1)
        if (value.startsWith(' ')) value = value.slice(1)
        if (field === 'event') event = value
        else if (field === 'data') data.push(value)
    }
    if (data.length === 0) return null
    return { event, data: data.join('\n') }
}
