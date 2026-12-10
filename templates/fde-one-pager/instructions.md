# Filling the FDE one-pager

The reader is a customer: often a head of product, data or engineering who has not worked with an FDE before. The page has to answer three questions in under a minute: what FDEs do, why that matters for this customer, and how to start.

## Where the facts come from

- `{{customer_name}}`, `{{customer_goal}}`, `{{customer_stack}}`: the user's notes, CRM or vault records, or the conversation. If a fact is missing, ask the user. Don't guess a goal or a tool the customer uses.
- `{{fit_heading}}` and `{{fit_points}}`: pick the one or two engagement types below that fit this customer best and explain them in the customer's own terms. Name their tools and goals. Keep the rest in the generic section.
- `{{contact_name}}`, `{{contact_role}}`, `{{contact_email}}`: the person sharing the page (usually the CSM, TAM or AE), not the FDE, unless the user says otherwise.

## Placeholders

| Placeholder | What goes in it |
|---|---|
| `{{customer_name}}` | Company name as the customer writes it. |
| `{{customer_goal}}` | What they want to achieve with PostHog in the next quarter, phrased to finish "{{customer_name}} wants to …", for example "replace Amplitude before the renewal in March". |
| `{{customer_stack}}` | The two to four tools or platforms that matter for the work (for example "Segment, Snowflake and a React Native app"). |
| `{{fit_heading}}` | Short heading for the tailored section, for example "Moving off Amplitude without losing history". |
| `{{fit_points}}` | Two to four `<li>` items: what an FDE would do for them, concretely. |
| `{{contact_name}}` | Name of the person the customer should reply to. |
| `{{contact_role}}` | Their role, for example "Technical Account Manager". |
| `{{contact_email}}` | Their @posthog.com address. |

## Engagement types to draw from

- **Investigation first:** the data is hard to trust and nobody can say why. An FDE audits the setup, finds the root causes and leaves a prioritised fix list.
- **Implementation or reset:** start clean with a tracking plan, naming rules and checks that keep data consistent across platforms.
- **Migration:** move from another analytics tool or CDP, including downstream destinations and historical data where it is needed.
- **Expansion and dashboards:** the customer already uses PostHog and wants the dashboards, insights and metrics that a named team will actually use.
- **Launch support:** a fixed launch date is close. An FDE gets the instrumentation that matters for launch right first.

## Rules

- Never put hours, prices, rates or discounts on the page. Commercial terms go through the AE.
- Don't promise timelines or outcomes. "Typically" and "usually" are fine; "guaranteed" is not.
- Remove a section rather than leave it vague. The page should still fit on one screen at 1280×800 with little scrolling.
- Replace every `{{placeholder}}`. None may be left in the published page.
- Publish with `brand: true`. Share as `invited` with the customer's addresses, not `public`, unless the user asks otherwise.
