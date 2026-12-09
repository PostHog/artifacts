// Unit tests for MCP OAuth redirect URI policy and CSP form-action. Run with `pnpm test`.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isAllowedRedirectUri, pageCsp } from '../src/lib/policy.ts'

const env = { MCP_REDIRECT_HOSTS: 'claude.ai,claude.com' }
const callback = 'https://us.posthog.com/api/mcp_store/oauth_redirect/'

test('allows the exact PostHog MCP Store OAuth callback', () => {
    assert.equal(isAllowedRedirectUri(env, callback), true)
})

test('keeps other PostHog destinations out of the callback policy', () => {
    for (const uri of [
        'https://us.posthog.com/',
        `${callback}other`,
        `${callback}?extra=1`,
        callback.replace('https:', 'http:'),
        callback.replace('us.posthog.com', 'us.posthog.com:8443'),
    ]) {
        assert.equal(isAllowedRedirectUri(env, uri), false, uri)
    }
})

test('includes the PostHog callback source in the consent form CSP', () => {
    const formAction = pageCsp(env, 'https://artifacts.posthog.com')
        .split('; ')
        .find((directive) => directive.startsWith('form-action '))
        ?.split(' ')
        .slice(1)
    assert.deepEqual(formAction?.sort(), [
        "'self'",
        'http://localhost:*',
        'http://127.0.0.1:*',
        'http://[::1]:*',
        'https://claude.ai',
        'https://claude.com',
        callback,
    ].sort())
})

const uriEnv = {
    MCP_REDIRECT_HOSTS: 'claude.ai,claude.com',
    MCP_REDIRECT_URIS: 'https://antigravity.google/oauth-callback',
}

test('allows exact https callback URI in MCP_REDIRECT_URIS', () => {
    assert.equal(isAllowedRedirectUri(uriEnv, 'https://antigravity.google/oauth-callback'), true)
    assert.equal(isAllowedRedirectUri(uriEnv, 'https://ANTIGRAVITY.GOOGLE/oauth-callback'), true)
})

test('rejects other paths, queries, schemes, and host tricks on MCP_REDIRECT_URIS hosts', () => {
    assert.equal(isAllowedRedirectUri(uriEnv, 'https://antigravity.google/other'), false)
    assert.equal(isAllowedRedirectUri(uriEnv, 'https://antigravity.google/oauth-callback/extra'), false)
    assert.equal(isAllowedRedirectUri(uriEnv, 'https://antigravity.google/oauth-callback?foo=bar'), false)
    assert.equal(isAllowedRedirectUri(uriEnv, 'https://antigravity.google/oauth-callback#frag'), false)
    assert.equal(isAllowedRedirectUri(uriEnv, 'http://antigravity.google/oauth-callback'), false)
    assert.equal(isAllowedRedirectUri(uriEnv, 'https://antigravity.google./oauth-callback'), false)
    assert.equal(isAllowedRedirectUri(uriEnv, 'https://evil.antigravity.google/oauth-callback'), false)
    assert.equal(isAllowedRedirectUri(uriEnv, 'https://user@antigravity.google/oauth-callback'), false)
})

test('ignores malformed or non-https entries in MCP_REDIRECT_URIS', () => {
    const messy = {
        MCP_REDIRECT_HOSTS: 'claude.ai',
        MCP_REDIRECT_URIS: 'not-a-url, http://antigravity.google/oauth-callback, https://antigravity.google/oauth-callback?q=1',
    }
    assert.equal(isAllowedRedirectUri(messy, 'http://antigravity.google/oauth-callback'), false)
    assert.equal(isAllowedRedirectUri(messy, 'https://antigravity.google/oauth-callback?q=1'), false)
    assert.equal(isAllowedRedirectUri(messy, 'https://antigravity.google/oauth-callback'), false)
})

test('preserves loopback and MCP_REDIRECT_HOSTS behaviour', () => {
    assert.equal(isAllowedRedirectUri(uriEnv, 'http://localhost:8080/callback'), true)
    assert.equal(isAllowedRedirectUri(uriEnv, 'http://127.0.0.1:4321/cb'), true)
    assert.equal(isAllowedRedirectUri(uriEnv, 'https://claude.ai/api/mcp/auth_callback'), true)
    assert.equal(isAllowedRedirectUri(uriEnv, callback), true)
    assert.equal(isAllowedRedirectUri(uriEnv, 'https://evil.example/callback'), false)
})

test('includes exact redirect URIs in pageCsp form-action', () => {
    const sources = pageCsp(uriEnv, 'https://artifacts.posthog.com')
        .split('; ')
        .find((directive) => directive.startsWith('form-action '))
        ?.split(' ')
        .slice(1)
    assert.ok(sources, 'form-action directive present')
    for (const source of ['https://antigravity.google/oauth-callback', callback, 'https://claude.ai']) {
        assert.ok(sources.includes(source), `${source} missing from form-action`)
    }
})
