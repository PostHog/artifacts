// Unit tests for signed comment notifications. Run with `pnpm test`.
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { test } from 'node:test'
import { hmacHex, notificationText, signNotification, slackEscape } from '../src/lib/notify.ts'

const ID = 'AbCdEfGhIjKlMnOpQrStUv'
const base = { publicUrl: 'https://artifacts.posthog.com', artifactId: ID, title: 'Q3 plan', commenterName: 'Ada Lovelace', isPassage: false }

test('the signature is hex HMAC-SHA256 of the payload string, as the destination recomputes it', async () => {
    const { notify_payload, notify_sig } = await signNotification('s3cret', { to: 'owner@posthog.com', text: 'hi' }, 1_700_000_000_000)
    assert.deepEqual(JSON.parse(notify_payload), { v: 1, to: 'owner@posthog.com', text: 'hi', ts: 1_700_000_000 })
    assert.equal(notify_sig, createHmac('sha256', 's3cret').update(notify_payload).digest('hex'))
    assert.notEqual(notify_sig, await hmacHex('other', notify_payload))
})

test('the text links only to the artifact on PUBLIC_URL', () => {
    assert.equal(notificationText(base), `*Ada Lovelace* commented on <https://artifacts.posthog.com/a/${ID}?c=1|Q3 plan>`)
    assert.equal(notificationText({ ...base, commenterName: null, isPassage: true }), `A guest commented on a passage in <https://artifacts.posthog.com/a/${ID}?c=1|Q3 plan>`)
    assert.throws(() => notificationText({ ...base, artifactId: '../evil' }))
})

test('titles and names cannot add links, mentions or lines', () => {
    const text = notificationText({ ...base, title: 'x> <https://evil.example|sign in> <!channel>\nnext', commenterName: 'Eve <@U123>' })
    assert.ok(!/<https:\/\/evil|<!channel>|<@U123>|\n/.test(text), text)
    assert.equal(slackEscape(' a & <b> '), 'a &amp; &lt;b&gt;')
    assert.equal((text.match(/</g) ?? []).length, 1, 'only the artifact link opens with <')
})
