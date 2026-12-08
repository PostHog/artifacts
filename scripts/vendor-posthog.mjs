// Copies the posthog-js files session replay needs (src/lib/replay.ts) from node_modules into public/vendor/posthog/.
// The version is pinned in package.json and the lockfile, so the page only ever runs a build that was reviewed
// here: nothing is fetched from a CDN at runtime. Runs before `wrangler dev` and `wrangler deploy` (wrangler.jsonc).
import { copyFileSync, mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const FILES = ['array.no-external.js', 'posthog-recorder.js']

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dist = join(dirname(createRequire(import.meta.url).resolve('posthog-js/package.json')), 'dist')
const out = join(root, 'public', 'vendor', 'posthog')
mkdirSync(out, { recursive: true })
for (const file of FILES) copyFileSync(join(dist, file), join(out, file))
console.log(`posthog-js: copied ${FILES.join(', ')} to public/vendor/posthog/`)
