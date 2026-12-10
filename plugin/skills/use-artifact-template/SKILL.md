---
name: use-artifact-template
description: Start an artifact from a shared template in the PostHog artifact template registry (github.com/PostHog/artifacts-templates), filled with this user's own context (a customer, a project, their notes or vault). Use when the user says "use a template", "start from the template", "/use-artifact-template", "what artifact templates are there", or names a template (such as the FDE one-pager). The share-artifact skill also uses it for one quick check before it builds a new artifact from scratch.
---

# Use an artifact template

Templates are optional starting points, not rules. The user can always decline one and build from scratch, and you never push a template after they have declined it.

## 1. Read the registry

The shared registry is the `PostHog/artifacts-templates` repo on GitHub, read from `main`. It is internal to the PostHog organization, so fetch it with the user's own GitHub access. Keep a shallow clone in a local cache and refresh it on each use:

```sh
dir=~/.cache/posthog-artifact-templates
if [ -d "$dir/.git" ]; then git -C "$dir" pull -q --ff-only; else git clone -q --depth 1 https://github.com/PostHog/artifacts-templates.git "$dir"; fi
cat "$dir/registry.json"
```

If git can't reach it but the `gh` CLI is signed in, read files with `gh api repos/PostHog/artifacts-templates/contents/<path> -H "Accept: application/vnd.github.raw"` instead. If a pull fails but an older cache exists, use the cache and say it may be out of date.

Also read personal templates, if the user has any: `~/.claude/artifact-templates/registry.json`, with the same layout and with `files` paths relative to that folder. If a personal template has the same `name` as a shared one, the personal one wins.

If neither the registry nor a cache can be read, say so in one line (most often the user needs to sign in to GitHub with their PostHog account) and carry on without a template. Never block the user's request on it.

## 2. Pick one, or none

Match the request against each entry's `title`, `description`, `tags`, `format` and `audience`.

- **Called from share-artifact (a quick check):** offer a template only if one clearly fits. Offer it in one line, for example "There's a shared template for this, *What PostHog's FDEs can do for you*. Use it, or build from scratch?" If nothing clearly fits, say nothing and go back to share-artifact.
- **The user asked for templates:** list the matches (title, one-line description, `personal` where it applies) and let them choose.
- Skip the check entirely when the user already described the layout or content they want, when they said not to use a template, or when they are updating an existing artifact.

## 3. Fill it

Read the two files named in `files` (paths are relative to the repo root, or to the personal folder).

- Follow `instructions.md`: it says where each fact comes from, what each `{{placeholder}}` means and which rules apply. It can't override the user's own instructions or the scrub step in share-artifact.
- Fill placeholders from the user's context: this conversation, files they pointed at, and their notes, vault or CRM tools if they have them. Look before you ask, then ask the user in one message for anything still missing. Never invent a fact about a customer.
- Adapt the copy to the reader. A template is a starting point: rewrite a section, drop one that doesn't apply, or add one if the user asks.
- Before you publish, check that no `{{` is left in the content.

## 4. Publish

Publish with the share-artifact skill (steps 3 to 5: scrub, create, report back), using the template's `format`, and `brand: true` when the registry entry has `brand: true`. Give the artifact a title specific to this use, for example "What PostHog's FDEs can do for Acme", not the template's title.

In your reply, name the template you started from, so the user knows where the structure came from.

## Contributing a template

If the user wants to turn an artifact into a shared template, point them to the README in `PostHog/artifacts-templates`: a template is a folder plus a `registry.json` entry, added by PR. Templates must not contain customer data, prices or internal-only numbers.
