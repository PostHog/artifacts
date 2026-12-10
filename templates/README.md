# Artifact templates

Starting points for artifacts that people make again and again, such as a customer one-pager. The model is [shadcn/ui](https://ui.shadcn.com/docs/registry): the registry is this folder in git. The `/use-artifact-template` skill reads it from `main` on GitHub when it runs, copies a template into the session and fills it from the user's own context. There is no server side and no access control. Merging a PR publishes a template.

Templates are optional. An agent offers one only when it clearly fits, and the user can always say no and build from scratch.

## Layout

```
templates/
  registry.json            the index the skill reads
  <name>/
    content.html | .md     the template itself, with {{placeholders}}
    instructions.md        how to fill it: where facts come from, what each placeholder means, rules
```

## Add a template

1. Make a folder named after the template, in kebab-case.
2. Add the content file. Use `{{snake_case}}` placeholders for everything that changes per use. Keep the rest as finished copy, not lorem ipsum.
3. Add `instructions.md`. Document every placeholder in it, say where the facts should come from, and list the rules (for example "no pricing on the page").
4. Add an entry to `registry.json`:

   | Field | Meaning |
   |---|---|
   | `name` | Folder name, kebab-case, unique. |
   | `title` | Human title. |
   | `description` | One or two sentences. The agent matches requests against this, so say who it is for and when to use it. |
   | `format` | `html`, `markdown` or `slides` (same as `publish_artifact`). |
   | `brand` | `true` to publish with the PostHog brand layer. |
   | `audience` | `internal` or `customer`. |
   | `tags` | Keywords that help matching. |
   | `owner` | Team that maintains it. |
   | `files` | Paths to `content` and `instructions`, relative to `templates/`. |

5. Run `pnpm test`. It checks the registry against the files.

This repo is public. Templates must not contain customer data, internal-only numbers, prices or anything else you wouldn't post on the website.

## Personal templates

To try a template before you open a PR, put it under `~/.claude/artifact-templates/` with the same layout (a `registry.json` and one folder per template). The skill lists those next to the shared ones and marks them as personal.
