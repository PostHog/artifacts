import { html } from 'hono/html'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import type { AppEnv, User } from '../env'
import { analyticsTarget, clientIp, staffDistinctId } from './analytics'

/**
 * Session replay of the artifact list (/), which only signed-in PostHog staff see. No other page is
 * recorded: the viewer shows artifact content, comments and invite lists that can come from customers.
 * On / itself every text node and every attribute that could carry a title, description or link is
 * masked (public/replay.js), so a replay shows layout and clicks, not what the staffer owns.
 *
 * posthog-js is served from public/vendor/posthog/, copied from the lockfile-pinned package at build time
 * (scripts/vendor-posthog.mjs), so no script on the page comes from a CDN. The only thing that goes
 * through /ingest is data: four fixed PostHog endpoints, for the signed-in staffer only.
 */

export const INGEST_PREFIX = '/ingest'

/** Sent by public/replay.js on every fetch upload, so the proxy can tell whose recorder sent it. */
export const REPLAY_ID_HEADER = 'x-artifacts-replay-id'

/** The only pages recorded. Signed out, / is the landing page, and nobody signed out is recorded. */
const RECORDED_PATHS = new Set(['/'])

/** Endpoints posthog-js (no-external build) uses for replay: remote config, flags, events and snapshots. */
const POST_PATHS = /^\/(?:e|i\/v0\/e|s|flags)\/?$/
const configPath = (token: string) => `/array/${token}/config`

/** A recording batch is well under this; anything larger isn't from our page. */
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024

/** Only what posthog-js needs. Above all, never the Cookie header: it carries our session. */
const FORWARDED_HEADERS = ['accept', 'accept-encoding', 'accept-language', 'content-encoding', 'content-type', 'user-agent']

export type IngestResult = { status: 'ok'; response: Response } | { status: ContentfulStatusCode; message: string }

/** Reads at most `max` bytes of a body, or null if it is longer. Content-Length can be absent or wrong. */
async function readCapped(body: ReadableStream<Uint8Array> | null, max: number): Promise<Uint8Array | null> {
    if (!body) return new Uint8Array()
    const reader = body.getReader()
    const chunks: Uint8Array[] = []
    let size = 0
    for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        size += value.byteLength
        if (size > max) {
            await reader.cancel()
            return null
        }
        chunks.push(value)
    }
    const out = new Uint8Array(size)
    let offset = 0
    for (const chunk of chunks) {
        out.set(chunk, offset)
        offset += chunk.byteLength
    }
    return out
}

/**
 * Forwards one replay request to PostHog for the signed-in staffer `user`. The caller has already checked
 * the session, the origin and the rate limit. Anything outside the four endpoints is refused, redirects
 * are never passed on, and the response carries only its JSON body: what comes back can't be a page.
 */
export async function proxyIngest(env: AppEnv, request: Request, user: User): Promise<IngestResult> {
    const target = analyticsTarget(env)
    if (!target) return { status: 404, message: 'Not found' }

    const url = new URL(request.url)
    const path = url.pathname.slice(INGEST_PREFIX.length)
    const allowed = request.method === 'POST' ? POST_PATHS.test(path) : request.method === 'GET' && path === configPath(target.token)
    if (!allowed) return { status: 404, message: 'Not found' }

    // A recorder started for someone else (another account signed in since, in another tab) stops here.
    // sendBeacon can't set headers, so an upload without it relies on the session check alone.
    const replayId = request.headers.get(REPLAY_ID_HEADER)
    if (replayId !== null && replayId !== staffDistinctId(user)) return { status: 403, message: 'Forbidden' }

    let body: Uint8Array | undefined
    if (request.method === 'POST') {
        if (Number(request.headers.get('content-length') ?? 0) > MAX_UPLOAD_BYTES) return { status: 413, message: 'Too large' }
        const read = await readCapped(request.body, MAX_UPLOAD_BYTES)
        if (!read) return { status: 413, message: 'Too large' }
        body = read
    }

    const headers = new Headers()
    for (const name of FORWARDED_HEADERS) {
        const value = request.headers.get(name)
        if (value) headers.set(name, value)
    }
    // So PostHog geolocates the visitor, not the Worker.
    const ip = clientIp(request)
    if (ip) headers.set('X-Forwarded-For', ip)

    // The path is one of the fixed ones above, so the upstream is always the configured capture host.
    const upstream = await fetch(`${target.host}${path}${url.search}`, { method: request.method, headers, body, redirect: 'manual' })
    if (upstream.status >= 300 && upstream.status < 400) return { status: 502, message: 'Bad gateway' }

    // Rebuilt from scratch: no upstream header survives except a JSON content type. The app middleware adds
    // nosniff, the page CSP and X-Frame-Options, so even opened directly this is inert JSON or text.
    const out = new Headers({ 'Cache-Control': 'no-store' })
    const type = upstream.headers.get('content-type') ?? ''
    out.set('Content-Type', type.startsWith('application/json') ? 'application/json' : 'text/plain; charset=utf-8')
    return { status: 'ok', response: new Response(upstream.body, { status: upstream.status, headers: out }) }
}

/** Whether to add replay to this page: a signed-in staff member, on the artifact list, with analytics on. */
export function shouldRecord(env: AppEnv, user: User | null, pathname: string, response: Response): boolean {
    return (
        !!user &&
        RECORDED_PATHS.has(pathname) &&
        !!response.headers.get('content-type')?.startsWith('text/html') &&
        !!analyticsTarget(env)
    )
}

/**
 * Adds posthog-js and /replay.js to the page's head. replay.js gets the project token and the staffer's own
 * distinct_id (the one server-side events use), so a replay sits on the same person as their other events.
 */
export function withReplay(env: AppEnv, response: Response, user: User): Response {
    const target = analyticsTarget(env)
    if (!target) return response
    const tags = String(html`<script src="/vendor/posthog/array.no-external.js" defer></script>
<script src="/vendor/posthog/posthog-recorder.js" defer></script>
<script src="/replay.js" defer data-token="${target.token}" data-distinct-id="${staffDistinctId(user)}" data-ingest="${INGEST_PREFIX}" data-id-header="${REPLAY_ID_HEADER}"></script>`)
    const rewritten = new HTMLRewriter()
        .on('head', {
            element(head) {
                head.append(tags, { html: true })
            },
        })
        .transform(response)
    rewritten.headers.delete('content-length')
    return rewritten
}
