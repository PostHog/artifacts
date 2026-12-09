import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sharedWithViewer } from '../src/lib/policy.ts'

test('team and public artifacts are readable by any signed-in colleague', () => {
    assert.equal(sharedWithViewer('team', false), true)
    assert.equal(sharedWithViewer('public', false), true)
})

test('an invited artifact is readable only when the reader is on its list', () => {
    assert.equal(sharedWithViewer('invited', true), true)
    assert.equal(sharedWithViewer('invited', false), false)
})

test('private artifacts stay owner-only', () => {
    assert.equal(sharedWithViewer('private', true), false)
    assert.equal(sharedWithViewer('private', false), false)
})

test('an unknown visibility is refused', () => {
    assert.equal(sharedWithViewer('anyone', true), false)
})
