/**
 * Text edits made on the rendered page, turned back into changes to the HTML source.
 *
 * The owner edits text in the viewer, inside the sandboxed iframe (src/web/inline-edit.ts). What comes back is, for
 * each changed DOM text node, its text before and after, plus up to 32 characters of the page's text either side.
 * Here the source is scanned for its text nodes (decoding entities the way a browser does), each change is matched
 * to the one node whose text is exactly its "before" (the context breaks ties), and only the characters that changed
 * are replaced, escaped. Entities, markup and whitespace around them stay as the author wrote them.
 *
 * Text the browser didn't get from the source (made by the page's own script, say) has no node to match, a node whose
 * text and context both repeat is ambiguous, and a node whose context doesn't match at all is not the one on the page
 * (the parser merges text across an end tag it ignores, like a stray </span>): all are refused, and the owner can use
 * the source editor. The scanner errs that way on purpose: where it differs from a browser, the text doesn't match.
 */

export interface TextChange {
    /** The text node's text when the page loaded (decoded, as the DOM has it). */
    before: string
    after: string
    /** Up to 32 characters of the page's text just before and after the node, to tell repeated text apart. */
    prefix: string
    suffix: string
}

export class TextEditError extends Error {
    /** Which change, by its position in the list. */
    index: number
    constructor(index: number, message: string) {
        super(message)
        this.index = index
    }
}

interface TextNode {
    /** Raw source offsets of the node. */
    start: number
    end: number
    /** Decoded text, line breaks normalised to \n as the parser does. */
    text: string
}

/** Elements whose content is not markup: no text nodes for us (script, style), or not in the page's text (title, textarea). */
const RAW_TEXT = new Set(['script', 'style', 'xmp', 'iframe', 'noembed', 'noframes', 'noscript', 'textarea', 'title', 'plaintext'])
/** The parser drops a line break right after these start tags. */
const LEADING_NEWLINE = new Set(['pre', 'listing'])
const COMMENT_END = /--!?>/g

/** Scans HTML for its text nodes, the way a browser's tokenizer splits text from tags, comments and raw-text elements. */
export function htmlTextNodes(source: string): TextNode[] {
    const nodes: TextNode[] = []
    const n = source.length
    let i = 0
    let textStart = 0
    const flush = (end: number) => {
        if (end > textStart) nodes.push({ start: textStart, end, text: decodeRange(source, textStart, end, false).text })
    }
    while (i < n) {
        if (source.charCodeAt(i) !== 60 /* < */) {
            i++
            continue
        }
        const next = source[i + 1] ?? ''
        if (source.startsWith('<!--', i)) {
            flush(i)
            // "<!-->" and "<!--->" end at once; otherwise at the next "-->" (or "--!>").
            let end: number
            if (source.startsWith('<!-->', i)) end = i + 5
            else if (source.startsWith('<!--->', i)) end = i + 6
            else {
                COMMENT_END.lastIndex = i + 4
                const close = COMMENT_END.exec(source)
                end = close ? close.index + close[0].length : n
            }
            i = textStart = end
        } else if (next === '!' || next === '?' || (next === '/' && !/[a-zA-Z]/.test(source[i + 2] ?? ''))) {
            // Doctype, CDATA outside foreign content, processing instructions, "</>" and "</ ": bogus comments up to ">".
            flush(i)
            const close = source.indexOf('>', i + 2)
            i = textStart = close === -1 ? n : close + 1
        } else if (/[a-zA-Z]/.test(next) || (next === '/' && /[a-zA-Z]/.test(source[i + 2] ?? ''))) {
            flush(i)
            const end = tagEnd(source, i)
            const isEnd = next === '/'
            const name = /^<\/?([a-zA-Z][^\s/>]*)/.exec(source.slice(i, Math.min(end, i + 64)))?.[1]?.toLowerCase() ?? ''
            i = textStart = end
            if (isEnd) continue
            const selfClosing = source[end - 2] === '/'
            if (RAW_TEXT.has(name) && !selfClosing) {
                if (name === 'plaintext') {
                    i = textStart = n
                    continue
                }
                // Raw text runs to the matching end tag, whatever it contains.
                const closing = new RegExp(`</${name}[\\s/>]`, 'gi')
                closing.lastIndex = end
                const close = closing.exec(source)
                i = textStart = close ? tagEnd(source, close.index) : n
            } else if (LEADING_NEWLINE.has(name)) {
                if (source.startsWith('\r\n', i)) i = textStart = i + 2
                else if (source[i] === '\n' || source[i] === '\r') i = textStart = i + 1
            }
        } else {
            // A "<" that starts no tag ("a < b") is text.
            i++
        }
    }
    flush(n)
    return nodes
}

/** The offset just past a tag's ">", skipping quoted attribute values (which may contain ">"). */
function tagEnd(source: string, from: number): number {
    let quote = ''
    for (let i = from + 1; i < source.length; i++) {
        const ch = source[i]
        if (quote) {
            if (ch === quote) quote = ''
        } else if (ch === '>') return i + 1
        else if ((ch === '"' || ch === "'") && /[=\s]/.test(source[i - 1] ?? '')) {
            // Only a quote right after "=" (allowing spaces) opens a value; elsewhere it is part of a name.
            let j = i - 1
            while (j > from && /\s/.test(source[j]!)) j--
            if (source[j] === '=') quote = ch
        }
    }
    return source.length
}

/** A range of source text decoded, with the raw offset of each UTF-16 unit of the text (and `end` at text.length). */
function decodeRange(source: string, start: number, end: number, withMap = true): { text: string; map: number[] } {
    let text = ''
    const map: number[] = []
    const at = withMap ? (offset: number) => map.push(offset) : () => 0
    let i = start
    while (i < end) {
        const ch = source[i]!
        if (ch === '\r') {
            at(i)
            text += '\n'
            i += source[i + 1] === '\n' && i + 1 < end ? 2 : 1
        } else if (ch === '&') {
            const ref = decodeReference(source, i, end)
            if (ref) {
                for (let k = 0; k < ref.text.length; k++) at(i)
                text += ref.text
                i = ref.end
            } else {
                at(i)
                text += ch
                i++
            }
        } else {
            at(i)
            text += ch
            i++
        }
    }
    at(end)
    return { text, map }
}

/** Windows-1252 code points the HTML spec maps numeric references in 0x80–0x9F to. */
const C1_REMAP: Record<number, number> = {
    0x80: 0x20ac, 0x82: 0x201a, 0x83: 0x0192, 0x84: 0x201e, 0x85: 0x2026, 0x86: 0x2020, 0x87: 0x2021, 0x88: 0x02c6, 0x89: 0x2030,
    0x8a: 0x0160, 0x8b: 0x2039, 0x8c: 0x0152, 0x8e: 0x017d, 0x91: 0x2018, 0x92: 0x2019, 0x93: 0x201c, 0x94: 0x201d, 0x95: 0x2022,
    0x96: 0x2013, 0x97: 0x2014, 0x98: 0x02dc, 0x99: 0x2122, 0x9a: 0x0161, 0x9b: 0x203a, 0x9c: 0x0153, 0x9e: 0x017e, 0x9f: 0x0178,
}

/**
 * Named references LLM-written pages actually use. A reference not listed here is left undecoded, so text containing
 * it won't match the page's and the edit is refused rather than misplaced.
 */
const NAMED: Record<string, string> = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", AMP: '&', LT: '<', GT: '>', QUOT: '"', COPY: '©', REG: '®', nbsp: ' ', ensp: ' ', emsp: ' ', thinsp: ' ', hairsp: ' ',
    zwnj: '‌', zwj: '‍', lrm: '‎', rlm: '‏', shy: '­', ndash: '–', mdash: '—', minus: '−', hellip: '…', bull: '•',
    middot: '·', lsquo: '‘', rsquo: '’', sbquo: '‚', ldquo: '“', rdquo: '”', bdquo: '„', laquo: '«', raquo: '»', lsaquo: '‹', rsaquo: '›',
    prime: '′', Prime: '″', dagger: '†', Dagger: '‡', permil: '‰', copy: '©', reg: '®', trade: '™', deg: '°', plusmn: '±', times: '×',
    divide: '÷', frac12: '½', frac14: '¼', frac34: '¾', sup1: '¹', sup2: '²', sup3: '³', micro: 'µ', para: '¶', sect: '§', cent: '¢',
    pound: '£', yen: '¥', euro: '€', curren: '¤', iexcl: '¡', iquest: '¿', ordf: 'ª', ordm: 'º', not: '¬', macr: '¯', acute: '´',
    cedil: '¸', uml: '¨', brvbar: '¦', larr: '←', rarr: '→', uarr: '↑', darr: '↓', harr: '↔', lArr: '⇐', rArr: '⇒', hArr: '⇔',
    le: '≤', ge: '≥', ne: '≠', asymp: '≈', equiv: '≡', infin: '∞', sum: '∑', prod: '∏', radic: '√', part: '∂', nabla: '∇', isin: '∈',
    cap: '∩', cup: '∪', and: '∧', or: '∨', there4: '∴', sim: '∼', loz: '◊', spades: '♠', clubs: '♣', hearts: '♥', diams: '♦', check: '✓',
    star: '☆', starf: '★', alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', theta: 'θ', lambda: 'λ', mu: 'μ', pi: 'π',
    sigma: 'σ', tau: 'τ', phi: 'φ', omega: 'ω', Delta: 'Δ', Sigma: 'Σ', Omega: 'Ω', Pi: 'Π',
    Agrave: 'À', Aacute: 'Á', Acirc: 'Â', Atilde: 'Ã', Auml: 'Ä', Aring: 'Å', AElig: 'Æ', Ccedil: 'Ç', Egrave: 'È', Eacute: 'É',
    Ecirc: 'Ê', Euml: 'Ë', Igrave: 'Ì', Iacute: 'Í', Icirc: 'Î', Iuml: 'Ï', Ntilde: 'Ñ', Ograve: 'Ò', Oacute: 'Ó', Ocirc: 'Ô',
    Otilde: 'Õ', Ouml: 'Ö', Oslash: 'Ø', Ugrave: 'Ù', Uacute: 'Ú', Ucirc: 'Û', Uuml: 'Ü', Yacute: 'Ý', szlig: 'ß',
    agrave: 'à', aacute: 'á', acirc: 'â', atilde: 'ã', auml: 'ä', aring: 'å', aelig: 'æ', ccedil: 'ç', egrave: 'è', eacute: 'é',
    ecirc: 'ê', euml: 'ë', igrave: 'ì', iacute: 'í', icirc: 'î', iuml: 'ï', ntilde: 'ñ', ograve: 'ò', oacute: 'ó', ocirc: 'ô',
    otilde: 'õ', ouml: 'ö', oslash: 'ø', ugrave: 'ù', uacute: 'ú', ucirc: 'û', uuml: 'ü', yacute: 'ý', yuml: 'ÿ', oelig: 'œ', OElig: 'Œ',
    scaron: 'š', Scaron: 'Š',
}
/** Legacy references a browser still decodes in text without the trailing semicolon. */
const NO_SEMICOLON = new Set(['amp', 'lt', 'gt', 'quot', 'AMP', 'LT', 'GT', 'QUOT', 'COPY', 'REG', 'nbsp', 'copy', 'reg', 'deg', 'times', 'divide', 'plusmn', 'micro', 'para', 'sect', 'cent', 'pound', 'yen', 'laquo', 'raquo', 'middot', 'not', 'shy', 'frac12', 'frac14', 'frac34'])

function decodeReference(source: string, at: number, limit: number): { text: string; end: number } | null {
    const rest = source.slice(at, Math.min(limit, at + 40))
    const numeric = /^&#(?:[xX]([0-9a-fA-F]+)|([0-9]+));?/.exec(rest)
    if (numeric) {
        let code = numeric[1] ? parseInt(numeric[1], 16) : parseInt(numeric[2]!, 10)
        if (C1_REMAP[code]) code = C1_REMAP[code]!
        else if (code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) code = 0xfffd
        return { text: String.fromCodePoint(code), end: at + numeric[0].length }
    }
    const named = /^&([a-zA-Z][a-zA-Z0-9]*)(;?)/.exec(rest)
    if (!named) return null
    const [, name, semi] = named
    if (semi && NAMED[name!] !== undefined) return { text: NAMED[name!]!, end: at + named[0].length }
    // Without a semicolon the tokenizer takes the longest legacy name that prefixes the run ("&copy2024" is "©2024").
    for (let len = Math.min(name!.length, 6); len >= 2; len--) {
        const prefix = name!.slice(0, len)
        if (NO_SEMICOLON.has(prefix) && !(semi && len === name!.length)) return { text: NAMED[prefix]!, end: at + 1 + len }
    }
    return null
}

/** Escapes text for a text node: the characters that would start markup or a reference, and no-break spaces (kept visible). */
export function escapeText(text: string): string {
    return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/ /g, '&nbsp;')
}

/** Characters of context that must match, when the page sent any, for a change to be placed. */
const MIN_CONTEXT = 8

const isLow = (code: number) => code >= 0xdc00 && code <= 0xdfff

/** How many characters of the page's text around `node` match the change's context. */
function contextScore(stream: string, start: number, length: number, change: TextChange): number {
    let score = 0
    for (let k = 1; k <= change.prefix.length && stream[start - k] === change.prefix[change.prefix.length - k]; k++) score++
    for (let k = 0; k < change.suffix.length && stream[start + length + k] === change.suffix[k]; k++) score++
    return score
}

const shorten = (text: string) => {
    const flat = text.replace(/\s+/g, ' ').trim()
    return `"${flat.length > 40 ? flat.slice(0, 40) + '…' : flat}"`
}

/**
 * Applies text changes to an HTML source. Every change is placed against the original source before any is applied,
 * so they can't interfere, and if any can't be placed nothing changes: the error names it by index.
 */
export function applyTextChanges(source: string, changes: TextChange[]): string {
    const nodes = htmlTextNodes(source)
    let stream = ''
    const starts: number[] = []
    for (const node of nodes) {
        starts.push(stream.length)
        stream += node.text
    }
    const replacements: { start: number; end: number; text: string; node: number; index: number }[] = []
    changes.forEach((change, index) => {
        if (!change.before) throw new TextEditError(index, 'Empty text cannot be edited here.')
        if (change.after === change.before) return
        let best = -1
        let bestScore = -1
        let tied = false
        nodes.forEach((node, n) => {
            if (node.text !== change.before) return
            const score = contextScore(stream, starts[n]!, node.text.length, change)
            if (score > bestScore) [best, bestScore, tied] = [n, score, false]
            else if (score === bestScore) tied = true
        })
        if (best === -1) {
            throw new TextEditError(
                index,
                `Couldn't find ${shorten(change.before)} in the source. It may have changed since you started, or be text the page's own script writes. Use Edit source for this change.`
            )
        }
        if (tied) throw new TextEditError(index, `${shorten(change.before)} appears more than once with the same text around it. Use Edit source for this change.`)
        // A lone candidate still has to sit in the right place: if none of the text around it matches, the page's
        // node is not this one (the browser merged text across a stray end tag, or a script wrote it).
        if (bestScore < Math.min(MIN_CONTEXT, change.prefix.length + change.suffix.length)) {
            throw new TextEditError(index, `Couldn't find ${shorten(change.before)} in the source where the page shows it. Use Edit source for this change.`)
        }
        const node = nodes[best]!
        const { map } = decodeRange(source, node.start, node.end)
        // Replace only what changed, so entities and spacing either side stay as the author wrote them.
        const { before, after } = change
        let head = 0
        while (head < before.length && head < after.length && before[head] === after[head]) head++
        let tail = 0
        while (tail < before.length - head && tail < after.length - head && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++
        // Never cut a surrogate pair (an emoji written as one reference) in half.
        while (head > 0 && isLow(before.charCodeAt(head))) head--
        while (tail > 0 && isLow(before.charCodeAt(before.length - tail))) tail--
        replacements.push({
            start: map[head]!,
            end: map[before.length - tail]!,
            text: escapeText(after.slice(head, after.length - tail)),
            node: best,
            index,
        })
    })
    replacements.sort((a, b) => a.start - b.start)
    for (let k = 1; k < replacements.length; k++) {
        if (replacements[k]!.node === replacements[k - 1]!.node) {
            throw new TextEditError(replacements[k]!.index, `${shorten(changes[replacements[k]!.index]!.before)} was changed twice. Reload the page and edit it once.`)
        }
    }
    let result = source
    for (let k = replacements.length - 1; k >= 0; k--) {
        const r = replacements[k]!
        result = result.slice(0, r.start) + r.text + result.slice(r.end)
    }
    return result
}
