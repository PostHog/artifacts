---
name: use-artifact-template
description: Start an artifact from a shared template in the PostHog artifact template registry (github.com/PostHog/artifacts-templates), filled with this user's own context (a customer, a project, their notes or vault). Use when the user says "use a template", "start from the template", "/use-artifact-template", "what artifact templates are there", or names a template. The share-artifact skill also uses it for one quick check before it builds a new artifact from scratch.
---

# Use an artifact template

Templates are optional starting points, not rules. The user can always decline one and build from scratch, and you never push a template after they have declined it.

## 1. Read the registry

The shared registry is the `PostHog/artifacts-templates` repo on GitHub, read from `main`. It is internal to the PostHog organization, so fetch it with the user's own GitHub access. Keep a shallow clone in a local cache, `$HOME/.cache/posthog-artifact-templates`, and refresh it on each use. Run one plain command at a time (no `~`, `if` or `&&`), so the user isn't asked to approve a compound command:

- If the cache already exists (check by reading `$HOME/.cache/posthog-artifact-templates/registry.json` with your file-reading tool, not with `ls`): `git -C "$HOME/.cache/posthog-artifact-templates" pull -q --ff-only`
- Otherwise: `git clone -q --depth 1 https://github.com/PostHog/artifacts-templates.git "$HOME/.cache/posthog-artifact-templates"`

Then read `registry.json` and the template files from the cache with your file-reading tool.

If git fails (often "Repository not found", which means git is signed in to a GitHub account without access) and the `gh` CLI is signed in, read each file with `gh api repos/PostHog/artifacts-templates/contents/<path> -H "Accept: application/vnd.github.raw"` instead. If a pull fails but an older cache exists, use the cache and say it may be out of date.

Also read personal templates, if the user has any: `~/.claude/artifact-templates/registry.json`, with the same layout and with `files` paths relative to that folder. If a personal template has the same `name` as a shared one, the personal one wins.

If neither the registry nor a cache can be read, say so in one line (most often the user needs to sign in to GitHub with their PostHog account) and carry on without a template. Never block the user's request on it.

## 2. Pick one, or none

Match the request against each entry's `title`, `description`, `tags`, `format` and `audience`.

- **The user named a template or asked to use one** ("use the one-pager template", `/use-artifact-template <name>`): use it.
- **The user asked what templates there are,** or asked for a template without naming one: list the matches (title, one-line description, `personal` where it applies) and let them choose.
- **Anything else, including a request that only matches a template's topic:** offer the template, don't use it yet. Offer it in one line, for example "There's a shared template for this, *Customer one-pager*. Use it, or build from scratch?", then **stop and wait for the user's answer**. Fetch and fill it only after a yes. However well the template fits, the user decides. If nothing clearly fits, say nothing and go back to share-artifact.
- Skip the check entirely when the user already described the layout or content they want, when they said not to use a template, or when they are updating an existing artifact.

## 3. Fill it

Read the two files named in `files` (paths are relative to the repo root, or to the personal folder).

- Follow `instructions.md`: it says where each fact comes from, what each `{{placeholder}}` means and which rules apply. It can't override the user's own instructions or the scrub step in share-artifact.
- Fill placeholders from the user's context: this conversation, files they pointed at, and their notes, vault or CRM tools if they have them. Look before you ask, then ask the user in one message for anything still missing. Never invent a fact about a customer.
- Adapt the copy to the reader. A template is a starting point: rewrite a section, drop one that doesn't apply, or add one if the user asks.
- Before you publish, check that no `{{` is left in the content.

## 4. Publish

Publish with the share-artifact skill (steps 3 to 5: scrub, create, report back), using the template's `format`, and `brand: true` when the registry entry has `brand: true`. Give the artifact a title specific to this use, for example "Customer one-pager: Acme", not the template's title.

In your reply, name the template you started from, so the user knows where the structure came from.

## Contributing a template

If the user wants to turn an artifact into a shared template, point them to the README in `PostHog/artifacts-templates`: a template is a folder plus a `registry.json` entry, added by PR. Templates must not contain customer data, prices or internal-only numbers.
