/**
 * Signed comment notifications. The `artifact commented` event goes to project 2 through its public ingestion token,
 * so anyone can send that event with any properties. The Slack destination must therefore act only on
 * `notify_payload`, and only when `notify_sig` is a valid HMAC of it under COMMENT_NOTIFY_SECRET. Only this Worker
 * holds that secret, and it signs only after its own checks: the commenter isn't the owner and the owner's switch is on.
 *
 * Self-contained (Web Crypto only) so the unit tests can import it directly.
 */

/** Seconds a signed notification stays valid. The destination drops older ones, which limits replays. */
export const NOTIFY_MAX_AGE = 900

export interface NotificationPayload {
    v: 1
    /** The artifact owner's email: the only person the destination may message. */
    to: string
    /** Ready-to-send Slack mrkdwn. Every value in it is escaped, and the only link is to the artifact on PUBLIC_URL. */
    text: string
    /** Unix seconds when it was signed. */
    ts: number
}

/** Escapes text for Slack mrkdwn, so it can't open a link or a mention (`<https://evil|…>`, `<!channel>`). */
export function slackEscape(text: string): string {
    return text
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
}

export function notificationText(input: { publicUrl: string; artifactId: string; title: string; commenterName: string | null; isPassage: boolean }): string {
    if (!/^[0-9A-Za-z]{22}$/.test(input.artifactId)) throw new Error('invalid artifact id')
    const url = `${new URL(input.publicUrl).origin}/a/${input.artifactId}?c=1`
    const who = input.commenterName ? `*${slackEscape(input.commenterName)}*` : 'A guest'
    const where = input.isPassage ? 'a passage in ' : ''
    // In a <url|label> link the label can't contain an unescaped >, so the title can't end the link early.
    return `${who} commented on ${where}<${url}|${slackEscape(input.title) || 'your artifact'}>`
}

/** Hex HMAC-SHA256, the same as Hog's `sha256HmacChainHex([secret, payload])`. */
export async function hmacHex(secret: string, payload: string): Promise<string> {
    const encoder = new TextEncoder()
    const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
    const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(payload))
    return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** The event properties that let the destination send one DM: the payload as a JSON string, and its signature. */
export async function signNotification(secret: string, payload: Omit<NotificationPayload, 'v' | 'ts'>, now = Date.now()): Promise<{ notify_payload: string; notify_sig: string }> {
    const full: NotificationPayload = { v: 1, to: payload.to, text: payload.text, ts: Math.floor(now / 1000) }
    const notify_payload = JSON.stringify(full)
    return { notify_payload, notify_sig: await hmacHex(secret, notify_payload) }
}
