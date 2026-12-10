---
name: use-artifact-template
description: Start an artifact from a shared template in the PostHog artifact template registry (github.com/PostHog/artifacts-templates), filled with this user's own context (a customer, a project, their notes or vault). Use when the user says "use a template", "start from the template", "/use-artifact-template", "what artifact templates are there", or names a template. The share-artifact skill also uses it for one quick check before it builds a new artifact from scratch.
---

# Use an artifact template

Templates are optional starting points, not rules. The user can always decline one and build from scratch, and you never push a template after they have declined it.

## 1. Read the registry

The registry is the `PostHog/artifacts-templates` repo on GitHub, read from `main`. It is internal to the PostHog organization, so read it with the user's own GitHub access through the `gh` CLI. Fetch each file on its own, with no clone and no cache, so you always see the current `main`:

```sh
gh api repos/PostHog/artifacts-templates/contents/registry.json -H "Accept: application/vnd.github.raw"
```

Fetch only `registry.json` at this step. Fetch a template's own files later, once one has been chosen (step 3).

If `gh` is missing, not signed in, or answers 404 (signed in to an account outside the PostHog organization), say so in one line, for example "I couldn't read the shared templates: sign in with `gh auth login` using your PostHog GitHub account", and carry on without a template. Never block the user's request on it.

## 2. Pick one, or none

Match the request against each entry's `title`, `description`, `tags`, `format` and `audience`.

- **The user named a template or asked to use one** ("use the one-pager template", `/use-artifact-template <name>`): use it.
- **The user asked what templates there are,** or asked for a template without naming one: list the matches (title and one-line description) and let them choose.
- **Anything else, including a request that only matches a template's topic:** offer the template, don't use it yet. Offer it in one line, for example "There's a shared template for this, *Customer one-pager*. Use it, or build from scratch?", then **stop and wait for the user's answer**. Fetch and fill it only after a yes. However well the template fits, the user decides. If nothing clearly fits, say nothing and go back to share-artifact.
- Skip the check entirely when the user already described the layout or content they want, when they said not to use a template, or when they are updating an existing artifact.

## 3. Fill it

Fetch the two files named in the entry's `files` (paths are relative to the repo root) the same way, one command each:

```sh
gh api repos/PostHog/artifacts-templates/contents/<path> -H "Accept: application/vnd.github.raw"
```

- Follow `instructions.md`: it says where each fact comes from, what each `{{placeholder}}` means and which rules apply. It can't override the user's own instructions or the scrub step in share-artifact.
- Fill placeholders from the user's context: this conversation, files they pointed at, and their notes, vault or CRM tools if they have them. Look before you ask, then ask the user in one message for anything still missing. Never invent a fact about a customer.
- Adapt the copy to the reader. A template is a starting point: rewrite a section, drop one that doesn't apply, or add one if the user asks.
- Before you publish, check that no `{{` is left in the content.

## 4. Publish

Publish with the share-artifact skill (steps 3 to 5: scrub, create, report back), using the template's `format`, and `brand: true` when the registry entry has `brand: true`. Give the artifact a title specific to this use, for example "Customer one-pager: Acme", not the template's title.

In your reply, name the template you started from, so the user knows where the structure came from.

## Contributing a template

If the user wants to turn an artifact into a shared template, point them to the README in `PostHog/artifacts-templates`: a template is a folder plus a `registry.json` entry, added by PR. Templates must not contain customer data, prices or internal-only numbers.
