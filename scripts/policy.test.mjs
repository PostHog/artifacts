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

test('permits the callback in the consent form policy without allowing the whole host', () => {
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
