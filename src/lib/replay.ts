import { html } from 'hono/html'
import type { AppEnv, User } from '../env'
import { analyticsTarget, clientIp, staffDistinctId } from './analytics'

/**
 * Session replay of the artifact list (/), which only signed-in PostHog staff see. No other page is
 * recorded: the viewer shows artifact content, comments and invite lists that can come from customers.
 *
 * posthog-js and everything it sends go through the same-origin /ingest proxy below, so the page CSP
 * stays 'self' only and ad blockers don't drop recordings.
 */

export const INGEST_PREFIX = '/ingest'

/** The only pages recorded. Signed out, / is the landing page, and nobody signed out is recorded. */
const RECORDED_PATHS = new Set(['/'])

/** us.i.posthog.com serves posthog-js from us-assets.i.posthog.com; any other host (local, self-hosted) from itself. */
function assetsOrigin(host: string): string {
    const url = new URL(host)
    const cloud = /^(us|eu)\.i\.posthog\.com$/.exec(url.hostname)
    return cloud ? `https://${cloud[1]}-assets.i.posthog.com` : url.origin
}

/** Only what posthog-js needs. Above all, never the Cookie header: it carries our session. */
const FORWARDED_HEADERS = ['accept', 'accept-encoding', 'accept-language', 'content-encoding', 'content-type', 'user-agent']

export function isIngestPath(pathname: string): boolean {
    return pathname === INGEST_PREFIX || pathname.startsWith(`${INGEST_PREFIX}/`)
}

/** Forwards /ingest/* to PostHog: /ingest/static/* to the assets host, the rest to the capture host. */
export async function proxyIngest(request: Request, env: AppEnv): Promise<Response> {
    const target = analyticsTarget(env)
    if (!target) return new Response('Not found', { status: 404 })
    if (!['GET', 'HEAD', 'POST'].includes(request.method)) return new Response('Method not allowed', { status: 405 })

    const url = new URL(request.url)
    const path = url.pathname.slice(INGEST_PREFIX.length) || '/'
    const origin = path.startsWith('/static/') ? assetsOrigin(target.host) : new URL(target.host).origin
    // Built as a string and checked: new URL('//evil.example/x', base) would resolve to another host.
    const upstream = new URL(`${origin}${path}${url.search}`)
    if (upstream.origin !== origin) return new Response('Not found', { status: 404 })

    const headers = new Headers()
    for (const name of FORWARDED_HEADERS) {
        const value = request.headers.get(name)
        if (value) headers.set(name, value)
    }
    // So PostHog geolocates the visitor, not the Worker.
    const ip = clientIp(request)
    if (ip) headers.set('X-Forwarded-For', ip)

    const response = await fetch(upstream, {
        method: request.method,
        headers,
        body: request.method === 'POST' ? request.body : undefined,
        redirect: 'manual',
    })
    const out = new Headers(response.headers)
    out.delete('set-cookie')
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers: out })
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
 * Adds /replay.js to the page's head. It gets the project token and the staffer's own distinct_id (the one
 * server-side events use), so a replay sits on the same person as their 'artifact viewed' events.
 */
export function withReplay(env: AppEnv, response: Response, user: User): Response {
    const target = analyticsTarget(env)
    if (!target) return response
    const tag = String(html`<script src="/replay.js" defer data-token="${target.token}" data-distinct-id="${staffDistinctId(user)}" data-ingest="${INGEST_PREFIX}"></script>`)
    const rewritten = new HTMLRewriter()
        .on('head', {
            element(head) {
                head.append(tag, { html: true })
            },
        })
        .transform(response)
    rewritten.headers.delete('content-length')
    return rewritten
}
