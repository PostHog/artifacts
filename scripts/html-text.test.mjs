// Unit tests for turning text edits on the rendered page into source changes. Run with `pnpm test`.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { TextEditError, applyTextChanges, escapeText, htmlTextNodes } from '../src/lib/html-text.ts'

const texts = (html) => htmlTextNodes(html).map((n) => n.text)
const change = (before, after, prefix = '', suffix = '') => ({ before, after, prefix, suffix })
const fails = (source, changes, index, message) =>
    assert.throws(() => applyTextChanges(source, changes), (e) => e instanceof TextEditError && e.index === index && message.test(e.message), String(message))

test('text nodes are split by tags and comments; raw-text elements and declarations have none', () => {
    assert.deepEqual(texts('<!doctype html><p>Hello <b>big</b> world</p>'), ['Hello ', 'big', ' world'])
    assert.deepEqual(texts('a<!-- x > y -->b<!---->c<!-->d'), ['a', 'b', 'c', 'd'])
    assert.deepEqual(texts('<script>if (a < b) "</p>"</script>x<style>p>a{}</style>y'), ['x', 'y'])
    assert.deepEqual(texts('<title>T</title><textarea>t</textarea><noscript>n</noscript>z'), ['z'])
    assert.deepEqual(texts('<script>"</scripts>"</script >after'), ['after'], 'only the real end tag closes raw text')
    assert.deepEqual(texts('<?xml x?>a<![CDATA[b]]>c</ x>d'), ['a', 'c', 'd'], 'CDATA outside SVG is a bogus comment')
})

test('attribute values may contain > and quotes of the other kind', () => {
    assert.deepEqual(texts(`<a title="a > b" data-x='"q" > r' href=x>link</a>`), ['link'])
    assert.deepEqual(texts('<p class=a>x</p>'), ['x'])
})

test('a < that starts no tag is text', () => {
    assert.deepEqual(texts('<p>1 < 2 and 3 <4</p>'), ['1 < 2 and 3 <4'])
})

test('references decode as a browser decodes them', () => {
    assert.deepEqual(texts('<p>a &amp; b &lt;c&gt; &quot;d&quot; &#39;e&#x27; &nbsp;&mdash;&hellip;</p>'), ['a & b <c> "d" \'e\'  —…'])
    assert.deepEqual(texts('<p>&copy2024 &amp &notreal; &AMP; &#128; &#x1F600; &#0;</p>'), ['©2024 & ¬real; & € 😀 �'], 'legacy names decode without a semicolon')
    assert.deepEqual(texts('<p>&unknown; &</p>'), ['&unknown; &'], 'unknown references stay as written')
})

test('line breaks are normalised, and pre drops its leading one', () => {
    assert.deepEqual(texts('<p>a\r\nb\rc</p>'), ['a\nb\nc'])
    assert.deepEqual(texts('<pre>\nx\n</pre><pre>\r\ny</pre>'), ['x\n', 'y'])
})

test('a change replaces only the characters that changed', () => {
    const src = '<p>Revenue &amp; costs grew 18% &mdash; nice</p>'
    assert.equal(applyTextChanges(src, [change('Revenue & costs grew 18% — nice', 'Revenue & costs grew 21% — nice')]), '<p>Revenue &amp; costs grew 21% &mdash; nice</p>')
})

test('new text is escaped', () => {
    assert.equal(applyTextChanges('<p>x</p>', [change('x', '<b>a & b</b> ')]), '<p>&lt;b&gt;a &amp; b&lt;/b&gt;&nbsp;</p>')
    assert.equal(escapeText('a<>& '), 'a&lt;&gt;&amp;&nbsp;')
})

test('changes inside entities replace the whole entity', () => {
    assert.equal(applyTextChanges('<p>a&mdash;b</p>', [change('a—b', 'a–b')]), '<p>a–b</p>')
    assert.equal(applyTextChanges('<p>&#x1F600;!</p>', [change('😀!', '😁!')]), '<p>😁!</p>', 'a surrogate pair is never split')
})

test('CRLF sources keep their line endings around a change', () => {
    assert.equal(applyTextChanges('<p>one\r\ntwo\r\nthree</p>', [change('one\ntwo\nthree', 'one\n2\nthree')]), '<p>one\r\n2\r\nthree</p>')
})

test('several changes apply together, each against the original', () => {
    const src = '<h1>Title</h1><p>Body <b>bold</b> end</p>'
    assert.equal(
        applyTextChanges(src, [change('Body ', 'Text '), change('Title', 'New title'), change('bold', 'strong')]),
        '<h1>New title</h1><p>Text <b>strong</b> end</p>'
    )
})

test('context picks between nodes with the same text', () => {
    const src = '<tr><td>Plan A</td><td>Yes</td></tr><tr><td>Plan B</td><td>Yes</td></tr>'
    assert.equal(applyTextChanges(src, [change('Yes', 'No', 'Plan B', '')]), '<tr><td>Plan A</td><td>Yes</td></tr><tr><td>Plan B</td><td>No</td></tr>')
    assert.equal(applyTextChanges(src, [change('Yes', 'No', 'Plan A', 'Plan B')]), '<tr><td>Plan A</td><td>No</td></tr><tr><td>Plan B</td><td>Yes</td></tr>')
})

test('text that is missing or ambiguous is refused, naming the change', () => {
    fails('<p>a</p>', [change('a', 'b'), change('zzz', 'y')], 1, /Couldn't find "zzz"/)
    fails('<p>Yes</p><p>Yes</p>', [change('Yes', 'No')], 0, /appears more than once/)
    fails('<p>x</p>', [change('', 'y')], 0, /Empty/)
    fails('<p>Yes</p><p>Yes</p>', [change('Yes', 'A', '', 'Yes'), change('Yes', 'B', '', 'Yes')], 1, /changed twice/)
    fails('<script>document.write("dynamic")</script>', [change('dynamic', 'x')], 0, /Couldn't find/)
})

test('a lone match whose surroundings differ entirely is refused', () => {
    // The page merged "ab" across a stray end tag; the source's only "ab" is elsewhere.
    fails('<p>a</span>b</p><p>ab</p>', [change('ab', 'x', 'unrelated text', 'more text')], 0, /where the page shows it/)
    assert.equal(applyTextChanges('<h1>Hi</h1>', [change('Hi', 'Hello', '', '')]), '<h1>Hello</h1>', 'no context sent, none needed')
})

test('text has to match a whole node, so a node is never matched by a fragment', () => {
    fails('<p>Revenue grew</p>', [change('Revenue', 'Income')], 0, /Couldn't find/)
})

test('unchanged changes are ignored', () => {
    assert.equal(applyTextChanges('<p>a</p>', [change('a', 'a')]), '<p>a</p>')
})

test('a large document is scanned in linear time', () => {
    const big = '<script>var x = 1</script>'.repeat(5000) + '<p>a &amp; b</p>'.repeat(100_000) + '<p>Last one</p>'
    const t = Date.now()
    assert.match(applyTextChanges(big, [change('Last one', 'Final')]), /<p>Final<\/p>$/)
    assert.ok(Date.now() - t < 3000, `took ${Date.now() - t}ms`)
})
