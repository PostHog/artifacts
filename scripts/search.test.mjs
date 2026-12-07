// Unit tests for the home page search. Run with `pnpm test`.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { INVISIBLE, MAX_SEARCH_LENGTH, MAX_SEARCH_WORD_LENGTH, cleanSearch, searchPatterns } from '../src/lib/search.ts'

test('a query becomes one plain line', () => {
    assert.equal(cleanSearch('  q3\n  revenue\treport  '), 'q3 revenue report')
    assert.equal(cleanSearch(''), '')
    assert.equal(cleanSearch('x'.repeat(500)).length, MAX_SEARCH_LENGTH)
})

test('bidi, zero-width and control characters are removed', () => {
    // A right-to-left override would reverse the page text that follows the query.
    assert.equal(cleanSearch('zz\u202e flagged'), 'zz flagged')
    for (const ch of ['\u0000', '\u001b', '\u0085', '\u061c', '\u200b', '\u200e', '\u2028', '\u2066', '\u2069', '\ufeff']) {
        assert.equal(cleanSearch(`road${ch}map`), 'road map', `U+${ch.codePointAt(0).toString(16).padStart(4, '0')}`)
    }
})

test('every word is its own literal LIKE pattern', () => {
    assert.deepEqual(searchPatterns('flags  feature'), ['%flags%', '%feature%'])
    assert.deepEqual(searchPatterns('100%_done'), ['%100\\%\\_done%'])
    assert.deepEqual(searchPatterns('a\\b'), ['%a\\\\b%'])
    assert.deepEqual(searchPatterns('   '), [])
})

test('only the first 8 words are searched', () => {
    assert.equal(searchPatterns('a b c d e f g h i j').length, 8)
})

test('long words are cut short, so one search stays cheap', () => {
    assert.deepEqual(searchPatterns('a'.repeat(199) + 'b'), [`%${'a'.repeat(MAX_SEARCH_WORD_LENGTH)}%`])
})

test('folder names keep the character set they were stored with', () => {
    // cleanFolder strips INVISIBLE; U+061C was never in it, so existing folder names that contain it must stay reachable.
    assert.equal('a\u061cb'.replace(INVISIBLE, ''), 'a\u061cb')
})
