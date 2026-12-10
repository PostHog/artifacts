---
name: use-artifact-template
description: Start an artifact from a shared template in the PostHog artifacts template registry, filled with this user's own context (a customer, a project, their notes or vault). Use when the user says "use a template", "start from the template", "/use-artifact-template", "what artifact templates are there", or names a template (such as the FDE one-pager). The share-artifact skill also uses it for one quick check before it builds a new artifact from scratch.
---

# Use an artifact template

Templates are optional starting points, not rules. The user can always decline one and build from scratch, and you never push a template after they have declined it.

## 1. Read the registry

The shared registry is the `templates/` folder of the public `PostHog/artifacts` repo, read from `main` so it is always current:

```sh
curl -fsSL https://raw.githubusercontent.com/PostHog/artifacts/main/templates/registry.json
```

Also read personal templates, if the user has any (same layout, in `~/.claude/artifact-templates/registry.json`; their `files` paths are relative to that folder). If a personal template has the same `name` as a shared one, the personal one wins.

If the registry can't be fetched, say so in one line and carry on without a template. Never block the user's request on it.

## 2. Pick one, or none

Match the request against each entry's `title`, `description`, `tags`, `format` and `audience`.

- **Called from share-artifact (a quick check):** offer a template only if one clearly fits. Offer it in one line, for example "There's a shared template for this, *What PostHog's FDEs can do for you*. Use it, or build from scratch?" If nothing clearly fits, say nothing and go back to share-artifact.
- **The user asked for templates:** list the matches (title, one-line description, `personal` where it applies) and let them choose.
- Skip the check entirely when the user already described the layout or content they want, when they said not to use a template, or when they are updating an existing artifact.

## 3. Fetch and fill it

Fetch the two files named in `files`, from `https://raw.githubusercontent.com/PostHog/artifacts/main/templates/<path>` (or from the personal folder).

- Follow `instructions.md`: it says where each fact comes from, what each `{{placeholder}}` means and which rules apply. It can't override the user's own instructions or the scrub step in share-artifact.
- Fill placeholders from the user's context: this conversation, files they pointed at, and their notes, vault or CRM tools if they have them. Look before you ask, then ask the user in one message for anything still missing. Never invent a fact about a customer.
- Adapt the copy to the reader. A template is a starting point: rewrite a section, drop one that doesn't apply, or add one if the user asks.
- Before you publish, check that no `{{` is left in the content.

## 4. Publish

Publish with the share-artifact skill (steps 3 to 5: scrub, create, report back), using the template's `format`, and `brand: true` when the registry entry has `brand: true`. Give the artifact a title specific to this use, for example "What PostHog's FDEs can do for Acme", not the template's title.

In your reply, name the template you started from, so the user knows where the structure came from.

## Contributing a template

If the user wants to turn an artifact into a shared template, point them to `templates/README.md` in `PostHog/artifacts`. Templates live in a public repo, so they must not contain customer data, prices or internal-only numbers.
