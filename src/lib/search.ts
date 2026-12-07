// Searching your own artifacts from the home page.

export const MAX_SEARCH_LENGTH = 200
const MAX_SEARCH_WORDS = 8
/** LIKE '%word%' costs about field length x word length per row, so long words are cut short. */
export const MAX_SEARCH_WORD_LENGTH = 50
/** A search only looks at this many of its owner's most recently updated artifacts, so its cost can't grow with how many they own. */
export const MAX_SEARCHED_ARTIFACTS = 1000

/** Control, zero-width and bidi-format characters: they can hide or reorder text shown back to people.
 * Folder names are cleaned with this exact set, so changing it would make existing folders unreachable. */
export const INVISIBLE = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g

/** A search query as typed or as given in a link: one plain line, with nothing that can reorder the page around it.
 * Also drops U+061C (Arabic Letter Mark), a bidi control that INVISIBLE leaves alone for folder names' sake. */
export function cleanSearch(raw: string): string {
    return raw.replace(INVISIBLE, ' ').replace(/\u061c/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_SEARCH_LENGTH)
}

/** One `LIKE ? ESCAPE '\'` pattern per word, with `%`, `_` and `\` matched literally. Every word must match. */
export function searchPatterns(search: string): string[] {
    return cleanSearch(search)
        .split(' ')
        .filter(Boolean)
        .slice(0, MAX_SEARCH_WORDS)
        .map((word) => word.slice(0, MAX_SEARCH_WORD_LENGTH))
        .map((word) => `%${word.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`)
}
