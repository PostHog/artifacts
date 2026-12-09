// Session replay of the artifact list, for signed-in PostHog staff. The server adds this script only there
// (src/lib/replay.ts), after posthog-js itself, which is served from /vendor/posthog/ (a lockfile-pinned
// copy, never a CDN). Data goes to the same-origin /ingest proxy, which only accepts it for the signed-in staffer.
;(() => {
    const script = document.currentScript
    const { token, distinctId, ingest, idHeader } = script?.dataset ?? {}
    const posthog = window.posthog
    if (!token || !distinctId || !ingest || !idHeader || !posthog || posthog.__loaded) return

    // Our own storage key, so nothing is shared with posthog.com or the PostHog app, which use the same project.
    const persistenceName = 'artifacts'
    const storageKey = `ph_${persistenceName}`
    // Someone else signed in on this browser: start clean rather than carry on the last person's ID and session.
    try {
        const stored = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
        if (stored && stored.distinct_id !== distinctId) localStorage.removeItem(storageKey)
    } catch {
        localStorage.removeItem(storageKey)
    }

    // Attributes a replay needs to look like the page. Every other one (href, title, value, data-*, aria-label…)
    // is masked: on this page they carry artifact IDs, titles and folder names.
    const KEPT_ATTRIBUTES = new Set([
        'class', 'id', 'style', 'type', 'rel', 'role', 'src', 'hidden', 'disabled', 'checked', 'open', 'colspan',
        'width', 'height', 'viewbox', 'd', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin',
        'xmlns', 'aria-hidden', 'media', 'crossorigin', 'integrity',
    ])
    const keepAttribute = (name, element) =>
        KEPT_ATTRIBUTES.has(name.toLowerCase()) || (name === 'href' && element.tagName === 'LINK')

    posthog.init(token, {
        api_host: ingest,
        ui_host: 'https://us.posthog.com',
        // Sent on every fetch upload; /ingest refuses a recorder started for someone other than the signed-in staffer.
        request_headers: { [idHeader]: distinctId },
        persistence: 'localStorage',
        persistence_name: persistenceName,
        // The same distinct_id server-side events use, so replays sit on the staffer's existing person.
        bootstrap: { distinctID: distinctId },
        // Like server-side events: attach to the person, never create or update one.
        person_profiles: 'identified_only',
        // Replay only. Product events are sent by the server (src/lib/analytics.ts).
        autocapture: false,
        capture_pageview: false,
        capture_pageleave: false,
        disable_surveys: true,
        opt_in_site_apps: false,
        // The URL names the folder being viewed (/?folder=…): masked wherever posthog-js records the URL.
        mask_personal_data_properties: true,
        custom_personal_data_properties: ['folder'],
        // The list shows titles, descriptions and folders of artifacts that may be private: record layout and
        // clicks, not what the staffer owns.
        session_recording: {
            maskAllInputs: true,
            maskTextSelector: '*',
            maskAttributeFn: (name, value, element) => (keepAttribute(name, element) ? value : '*'.repeat(value.length)),
        },
    })
})()
