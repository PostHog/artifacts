import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'

const root = new URL('../templates/', import.meta.url).pathname
const { templates } = JSON.parse(readFileSync(join(root, 'registry.json'), 'utf8'))
const FORMATS = new Set(['html', 'markdown', 'slides'])
const AUDIENCES = new Set(['internal', 'customer'])
const MAX_BYTES = 5 * 1024 * 1024
const placeholders = (text) => new Set([...text.matchAll(/\{\{\s*([a-z0-9_]+)\s*\}\}/g)].map((m) => m[1]))

test('registry lists at least one template with unique kebab-case names', () => {
    assert.ok(Array.isArray(templates) && templates.length > 0)
    const names = templates.map((t) => t.name)
    assert.equal(new Set(names).size, names.length, 'duplicate template name')
    for (const name of names) assert.match(name, /^[a-z0-9]+(-[a-z0-9]+)*$/, name)
})

for (const t of templates) {
    test(`template ${t.name} is complete and consistent`, () => {
        for (const field of ['title', 'description', 'owner']) {
            assert.ok(typeof t[field] === 'string' && t[field].trim(), `${field} missing`)
        }
        assert.ok(FORMATS.has(t.format), `format must be one of ${[...FORMATS]}`)
        assert.ok(AUDIENCES.has(t.audience), `audience must be one of ${[...AUDIENCES]}`)
        assert.ok(t.brand === undefined || typeof t.brand === 'boolean', 'brand must be a boolean')
        assert.ok(Array.isArray(t.tags), 'tags must be an array')

        for (const key of ['content', 'instructions']) {
            const path = t.files?.[key]
            assert.ok(path, `files.${key} missing`)
            assert.ok(path.startsWith(`${t.name}/`), `files.${key} must live in ${t.name}/`)
            assert.ok(existsSync(join(root, path)), `${path} does not exist`)
        }

        const content = readFileSync(join(root, t.files.content), 'utf8')
        const instructions = readFileSync(join(root, t.files.instructions), 'utf8')
        assert.ok(Buffer.byteLength(content) < MAX_BYTES, 'content is over the 5 MB artifact limit')
        if (t.format !== 'markdown') assert.match(content, /^<!doctype html>/i, 'HTML templates start with <!doctype html>')
        if (t.format === 'slides') assert.match(content, /<body[^>]*>\s*<section/i, 'slides need <section> elements directly in <body>')

        const used = placeholders(content)
        assert.ok(used.size > 0, 'a template needs at least one {{placeholder}}')
        const documented = placeholders(instructions)
        const undocumented = [...used].filter((p) => !documented.has(p))
        assert.deepEqual(undocumented, [], 'every placeholder must be explained in instructions.md')
    })
}
