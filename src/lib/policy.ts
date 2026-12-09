import type { AppEnv } from '../env'

/**
 * Where MCP OAuth clients may receive tokens. Loopback covers local clients (Claude Code, Cursor,
 * MCP Inspector); MCP_REDIRECT_HOSTS lists hosted clients (claude.ai connectors by default).
 *
 * Without this, anyone can register a client (DCR or CIMD) that sends tokens to their own server and
 * phish a staffer into clicking Allow: the consent page warns, but a policy beats a warning.
 */
function allowedRedirectHosts(env: AppEnv): string[] {
    return (env.MCP_REDIRECT_HOSTS || 'claude.ai,claude.com')
        .split(',')
        .map((h) => h.trim().toLowerCase())
        .filter(Boolean)
}

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]'])
const POSTHOG_MCP_OAUTH_CALLBACK = 'https://us.posthog.com/api/mcp_store/oauth_redirect/'

export function isAllowedRedirectUri(env: AppEnv, uri: string): boolean {
    let url: URL
    try {
        url = new URL(uri)
    } catch {
        return false
    }
    if (url.username || url.password || url.hash) return false
    if (LOOPBACK.has(url.hostname)) return url.protocol === 'http:' || url.protocol === 'https:'
    return uri === POSTHOG_MCP_OAUTH_CALLBACK || (url.protocol === 'https:' && allowedRedirectHosts(env).includes(url.hostname))
}

/**
 * A Client ID Metadata Document hosted on our own hosts would make the consent page say
 * "Published by artifacts.posthog.com" for a client an artifact author controls.
 */
export function isSelfHostedClientId(env: AppEnv, clientId: string): boolean {
    try {
        const host = new URL(clientId).host
        return [env.PUBLIC_URL, env.CONTENT_URL].filter(Boolean).some((origin) => new URL(origin).host === host)
    } catch {
        return false
    }
}

/** CSP for our own pages (not artifact content, which carries its own sandbox CSP). */
export function pageCsp(env: AppEnv, contentOrigin: string): string {
    // Browsers that check form-action after a redirect ignore the source path (CSP Level 3).
    // Only the server-side redirect policy enforces the exact PostHog callback.
    const formTargets = [
        "'self'",
        'http://localhost:*',
        'http://127.0.0.1:*',
        'http://[::1]:*',
        POSTHOG_MCP_OAUTH_CALLBACK,
        ...allowedRedirectHosts(env).map((h) => `https://${h}`),
    ]
    return [
        "default-src 'none'",
        "script-src 'self'",
        // RoundHog is linked from the brandbook (see ROUNDHOG_STYLESHEET, pinned with SRI).
        "style-src 'self' https://brand.posthog.com",
        "font-src https://brand.posthog.com",
        "img-src 'self' data:",
        "connect-src 'self'",
        `frame-src ${contentOrigin}`,
        `form-action ${formTargets.join(' ')}`,
        "base-uri 'none'",
        "frame-ancestors 'none'",
    ].join('; ')
}

/**
 * Whether a signed-in staff member may read someone else's artifact through MCP. It mirrors the viewer page:
 * team and public artifacts are open to every signed-in user, and an invited one only when the user's own
 * address or domain is on its list (being staff earns nothing there). Private ones stay owner-only.
 */
export function sharedWithViewer(visibility: string, onInviteList: boolean): boolean {
    if (visibility === 'team' || visibility === 'public') return true
    if (visibility === 'invited') return onInviteList
    return false
}
