export type SseEvent = { event: string; data: string }

/**
 * Incremental Server-Sent Events parser. Feed it decoded text chunks as they
 * arrive; it returns the events completed by that chunk. Handles events split
 * across chunks and \r\n / \r / \n line endings.
 */
export function createSseParser() {
    let buffer = ''

    function feed(chunk: string): SseEvent[] {
        buffer += chunk
        // A trailing \r may be the first half of \r\n; hold it back until more arrives.
        let held = ''
        if (buffer.endsWith('\r')) {
            held = '\r'
            buffer = buffer.slice(0, -1)
        }
        buffer = buffer.replace(/\r\n|\r/g, '\n')

        const events: SseEvent[] = []
        let idx: number
        while ((idx = buffer.indexOf('\n\n')) !== -1) {
            const block = buffer.slice(0, idx)
            buffer = buffer.slice(idx + 2)
            const parsed = parseBlock(block)
            if (parsed) events.push(parsed)
        }
        buffer += held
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
