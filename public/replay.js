// Session replay of the artifact list, for signed-in PostHog staff. The server adds this script only there
// (src/lib/replay.ts), with the project token and their distinct_id. posthog-js loads from, and sends to, the
// same-origin /ingest proxy, so the page CSP stays 'self'.
;(() => {
    const script = document.currentScript
    const { token, distinctId, ingest } = script?.dataset ?? {}
    if (!token || !distinctId || !ingest || window.posthog) return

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

    const config = {
        api_host: ingest,
        ui_host: 'https://us.posthog.com',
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
        // config.js can carry project 2's site apps; none of them belong on this page.
        opt_in_site_apps: false,
        session_recording: { maskAllInputs: true },
    }

    // The posthog-js snippet's init queue, without the stubs: array.js picks up _i and initialises from it.
    window.posthog = Object.assign([], { __SV: 1, _i: [[token, config]], people: [] })
    const loader = document.createElement('script')
    loader.src = `${ingest}/static/array.js`
    loader.async = true
    document.head.appendChild(loader)
})()
