// Viewer chrome: popovers, share toggle and copy-link. The artifact itself runs in a sandboxed iframe.
;(() => {
    const toast = document.querySelector('.toast')
    const notify = (message) => {
        if (!toast) return
        toast.textContent = message
        toast.classList.add('show')
        clearTimeout(notify.timer)
        notify.timer = setTimeout(() => toast.classList.remove('show'), 1800)
    }

    // Close popovers on outside click / Escape, and keep only one open.
    const pops = [...document.querySelectorAll('details[data-close-outside]')]
    document.addEventListener('click', (event) => {
        for (const pop of pops) if (!pop.contains(event.target)) pop.open = false
    })
    // Clicks inside the artifact iframe never reach this document; the window blurs instead.
    window.addEventListener('blur', () => {
        for (const pop of pops) pop.open = false
    })
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') for (const pop of pops) pop.open = false
    })

    const form = document.querySelector('[data-share-form]')
    const link = document.querySelector('[data-share-link]')
    const copy = document.querySelector('[data-copy]')
    let pill = document.querySelector('[data-visibility-pill]')

    const copyLink = async () => {
        try {
            await navigator.clipboard.writeText(link.value)
            notify('Link copied')
        } catch {
            link.select()
            notify('Press ⌘C to copy')
        }
    }

    let current = form?.querySelector('input:checked')?.value
    const inviteBox = form?.querySelector('[data-invite-box]')
    const inviteList = form?.querySelector('[data-invite-list]')

    // Applies a visibility change. `invited` (an array) only accompanies "Specific people".
    const apply = async (visibility, invited) => {
        const inputs = [...form.querySelectorAll('input, textarea, button')]
        inputs.forEach((input) => (input.disabled = true))
        try {
            const response = await fetch(`/a/${form.dataset.artifact}/visibility`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(invited ? { visibility, invited } : { visibility }),
            })
            if (!response.ok) throw new Error(await response.text())
            const saved = await response.json()
            if (inviteList && saved.invited) inviteList.value = saved.invited.join('\n')
            const shared = visibility !== 'private'
            link.disabled = !shared
            copy.disabled = !shared
            // The server renders every pill variant into <template>s; swap in the matching one.
            const template = document.querySelector(`template[data-pill="${visibility}"]`)
            if (pill && template) {
                const next = template.content.firstElementChild.cloneNode(true)
                pill.replaceWith(next)
                pill = next
            }
            current = visibility
            if (inviteBox) inviteBox.hidden = visibility !== 'invited'
            if (shared) await copyLink()
            else notify('Only you can view this now')
        } catch (error) {
            form.querySelector(`input[value="${current}"]`).checked = true
            if (inviteBox) inviteBox.hidden = current !== 'invited'
            notify(String(error?.message || '').length < 120 && error?.message ? error.message : "Couldn't update sharing. Try again.")
        } finally {
            inputs.forEach((input) => (input.disabled = false))
        }
    }

    form?.addEventListener('change', (event) => {
        if (event.target.name !== 'visibility') return
        // "Specific people" needs a list first: reveal the box and wait for Save.
        if (event.target.value === 'invited') {
            inviteBox.hidden = false
            inviteList.focus()
            return
        }
        apply(event.target.value)
    })
    form?.querySelector('[data-invite-save]')?.addEventListener('click', () => {
        const invited = inviteList.value.split(/[\s,;]+/).filter(Boolean)
        if (!invited.length) return notify('Add at least one email or domain')
        apply('invited', invited)
    })
    copy?.addEventListener('click', copyLink)

    // Decks navigate with the arrow keys, which only reach the iframe once it has focus.
    const deck = document.querySelector('iframe[data-autofocus]')
    deck?.addEventListener('load', () => deck.focus())

    // --- Comments on a passage -------------------------------------------------------------------
    // The artifact runs in a sandboxed iframe we can't read, so a small script served with it (src/web/annotate.ts)
    // reports selections and highlights comments, over postMessage. Everything it sends is untrusted text: it only
    // ever fills a form the person still has to submit, or toggles a class.
    const frame = document.querySelector('.viewer iframe')
    const panel = document.querySelector('[data-comments]')
    const thread = { highlight: () => {}, clearAnchor: () => {} }
    if (frame && panel) {
        const canComment = panel.dataset.canComment === '1'
        const commentForm = panel.querySelector('[data-comment-form]')
        const send = (message) => frame.contentWindow?.postMessage({ pa: 1, ...message }, '*')
        const items = () =>
            [...panel.querySelectorAll('[data-comment-id][data-exact]')].map((li) => ({
                id: li.dataset.commentId,
                exact: li.dataset.exact,
                prefix: li.dataset.prefix || '',
                suffix: li.dataset.suffix || '',
            }))
        const sync = () => {
            send({ type: 'config', canComment })
            send({ type: 'highlights', items: items() })
        }
        frame.addEventListener('load', sync)
        sync()

        const text = (value, max) => (typeof value === 'string' ? value.slice(0, max) : '')
        const composing = commentForm?.querySelector('[data-composing]')
        const setAnchor = (anchor) => {
            for (const [name, max] of [['anchor_exact', 500], ['anchor_prefix', 64], ['anchor_suffix', 64]]) {
                commentForm.elements[name].value = anchor ? text(anchor[name.slice(7)], max) : ''
            }
            const exact = commentForm.elements.anchor_exact.value
            composing.hidden = !exact
            composing.querySelector('[data-composing-text]').textContent = exact.length > 80 ? exact.slice(0, 80) + '…' : exact
        }
        commentForm?.querySelector('[data-composing-clear]')?.addEventListener('click', () => setAnchor(null))
        thread.highlight = () => send({ type: 'highlights', items: items() })
        if (commentForm) thread.clearAnchor = () => setAnchor(null)

        const flash = (id) => {
            const li = panel.querySelector(`[data-comment-id="${CSS.escape(id)}"]`)
            if (!li) return
            panel.open = true
            li.scrollIntoView({ block: 'nearest' })
            li.classList.add('flash')
            setTimeout(() => li.classList.remove('flash'), 1600)
        }

        window.addEventListener('message', (event) => {
            if (event.source !== frame.contentWindow) return
            const message = event.data
            if (!message || message.pa !== 1) return
            if (message.type === 'ready') sync()
            else if (message.type === 'resolved' && Array.isArray(message.ids)) {
                const found = new Set(message.ids.map(String))
                for (const li of panel.querySelectorAll('[data-exact]')) li.classList.toggle('lost', !found.has(li.dataset.commentId))
            } else if (message.type === 'compose' && canComment && commentForm && message.anchor && typeof message.anchor.exact === 'string') {
                setAnchor(message.anchor)
                panel.open = true
                commentForm.elements.body.focus()
            } else if (message.type === 'focus' && typeof message.id === 'string') flash(message.id)
        })

        panel.addEventListener('click', (event) => {
            const quote = event.target.closest?.('[data-quote]')
            if (quote) send({ type: 'scroll', id: quote.dataset.quote })
        })
    }

    const commentList = panel?.querySelector('[data-comment-list]')
    if (commentList) {
        const commentForm = panel.querySelector('[data-comment-form]')
        const count = panel.querySelector('[data-comment-count]')
        const errorBox = panel.querySelector('[data-comment-error]')
        const showError = (message) => {
            errorBox.textContent = message || ''
            errorBox.hidden = !message
        }

        const save = async (form) => {
            const buttons = [...form.querySelectorAll('button')]
            buttons.forEach((button) => (button.disabled = true))
            showError('')
            try {
                const response = await fetch(form.action, {
                    method: 'POST',
                    headers: { Accept: 'application/json' },
                    body: new URLSearchParams(new FormData(form)),
                })
                const data = await response.json().catch(() => null)
                if (!response.ok || typeof data?.html !== 'string') {
                    showError(typeof data?.error === 'string' ? data.error : "Couldn't save that. Reload the page and try again.")
                    return false
                }
                commentList.innerHTML = data.html
                count.textContent = `Comments (${data.count})`
                thread.highlight()
                return true
            } catch {
                showError("Couldn't reach the server. Try again.")
                return false
            } finally {
                buttons.forEach((button) => (button.disabled = false))
            }
        }

        panel.addEventListener('submit', async (event) => {
            const form = event.target
            const posting = form === commentForm
            if (!posting && !commentList.contains(form)) return
            event.preventDefault()
            if (form.dataset.busy) return
            form.dataset.busy = '1'
            try {
                if (!(await save(form)) || !posting) return
                form.elements.body.value = ''
                thread.clearAnchor()
                const added = commentList.lastElementChild
                added?.scrollIntoView({ block: 'nearest' })
                added?.classList.add('flash')
                setTimeout(() => added?.classList.remove('flash'), 1600)
            } finally {
                delete form.dataset.busy
            }
        })

        const body = commentForm?.elements.body
        body?.addEventListener('keydown', (event) => {
            if (event.key !== 'Enter' || !(event.metaKey || event.ctrlKey) || event.isComposing) return
            event.preventDefault()
            commentForm.requestSubmit()
        })
        const hint = commentForm?.querySelector('[data-submit-hint]')
        if (hint) {
            const mac = /mac|iphone|ipad/i.test(navigator.userAgentData?.platform || navigator.platform || '')
            hint.textContent = mac ? '⌘ Enter to post' : 'Ctrl+Enter to post'
            hint.hidden = false
        }
    }

    // Agent handover: fetch fresh links each time the popover opens, so a page left open for hours still works.
    // The links are plain <a href>s, so the click itself opens the app (browsers require a click for that).
    const handover = document.querySelector('[data-handover]')
    if (handover) {
        const links = [...handover.querySelectorAll('[data-handover-link]')]
        const copyPrompt = handover.querySelector('[data-handover-copy]')
        const error = handover.querySelector('[data-handover-error]')
        let prompt = ''
        const setReady = (ready) => {
            for (const a of links) a.setAttribute('aria-disabled', ready ? 'false' : 'true')
            copyPrompt.disabled = !ready
        }
        handover.addEventListener('toggle', async () => {
            if (!handover.open) return
            setReady(false)
            error.hidden = true
            try {
                const response = await fetch(`/a/${handover.dataset.handover}/handover`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ v: Number(handover.dataset.version) }),
                })
                if (!response.ok) throw new Error(String(response.status))
                const data = await response.json()
                for (const a of links) a.href = data[a.dataset.handoverLink]
                prompt = data.prompt
                setReady(true)
            } catch {
                error.hidden = false
            }
        })
        for (const a of links) a.addEventListener('click', () => setTimeout(() => (handover.open = false), 0))
        copyPrompt.addEventListener('click', async () => {
            try {
                await navigator.clipboard.writeText(prompt)
                notify('Prompt copied')
            } catch {
                notify("Couldn't copy the prompt")
            }
            handover.open = false
        })
    }

    // --- Editing text on the page ------------------------------------------------------------------------
    // The iframe's editor script (src/web/inline-edit.ts) reports changed text. The artifact's own code shares that
    // window and could send the same messages, so changes are only ever shown here as text, for review, and saved
    // when the owner presses Save in this page.
    const editBar = document.querySelector('[data-editbar]')
    const editButton = document.querySelector('[data-edit-inline]')
    const editFrame = document.querySelector('.viewer iframe')
    if (editBar && editButton && editFrame) {
        const viewer = document.querySelector('.viewer')
        const count = editBar.querySelector('[data-edit-count]')
        const review = count.closest('details')
        const list = editBar.querySelector('[data-edit-list]')
        const errorBox = editBar.querySelector('[data-edit-error]')
        const saveButton = editBar.querySelector('[data-edit-save]')
        const doneButton = editBar.querySelector('[data-edit-discard]')
        const canComment = document.querySelector('[data-comments]')?.dataset.canComment === '1'
        const send = (message) => editFrame.contentWindow?.postMessage({ pa: 1, ...message }, '*')
        let editing = false
        let saving = false
        let leaving = false
        let changes = []
        const waiting = []

        const showError = (message) => {
            errorBox.textContent = message || ''
            errorBox.title = message || ''
            errorBox.hidden = !message
        }
        const str = (value, max) => (typeof value === 'string' ? value.slice(0, max) : '')
        const clip = (text, max, fromEnd) => (text.length <= max ? text : fromEnd ? '…' + text.slice(-max) : text.slice(0, max) + '…')
        // One line per change: a little of the unchanged text, then what was removed and what was added.
        const item = (change, failed) => {
            const { before, after } = change
            let head = 0
            while (head < before.length && head < after.length && before[head] === after[head]) head++
            let tail = 0
            while (tail < before.length - head && tail < after.length - head && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++
            const li = document.createElement('li')
            const part = (tag, text, className) => {
                if (!text) return
                const el = document.createElement(tag)
                el.textContent = text
                if (className) el.className = className
                li.append(el)
            }
            part('span', clip(before.slice(0, head).replace(/\s+/g, ' ').trimStart(), 40, true), 'ctx')
            part('del', clip(before.slice(head, before.length - tail), 200))
            part('ins', clip(after.slice(head, after.length - tail), 200))
            part('span', clip(before.slice(before.length - tail).replace(/\s+/g, ' ').trimEnd(), 40), 'ctx')
            const undo = document.createElement('button')
            undo.type = 'button'
            undo.className = 'ghost'
            undo.textContent = 'Undo'
            undo.addEventListener('click', () => send({ type: 'edit-revert', ...change }))
            li.append(' ', undo)
            if (failed) li.classList.add('failed')
            return li
        }
        const render = (failed) => {
            list.replaceChildren(...changes.map((change, n) => item(change, n === failed)))
            count.textContent = changes.length ? `${changes.length} change${changes.length === 1 ? '' : 's'} ▾` : 'No changes'
            saveButton.disabled = saving || !changes.length
            doneButton.textContent = changes.length ? 'Discard' : 'Done'
        }
        const setEditing = (on) => {
            editing = on
            editBar.hidden = !on
            editButton.hidden = on
            viewer.classList.toggle('editing', on)
            send({ type: 'edit', on })
            // The comment button would fight the editor over selections.
            send({ type: 'config', canComment: on ? false : canComment })
            if (on) editFrame.focus()
        }
        // Asks the iframe to finish the block being edited and report, then waits for the report (or not for long).
        const flush = () =>
            new Promise((resolve) => {
                waiting.push(resolve)
                send({ type: 'edit-flush' })
                setTimeout(resolve, 800)
            })

        editButton.addEventListener('click', (event) => {
            event.preventDefault()
            showError('')
            setEditing(true)
        })
        window.addEventListener('message', (event) => {
            if (event.source !== editFrame.contentWindow) return
            const message = event.data
            if (!message || message.pa !== 1) return
            if (message.type === 'edit-ready' && editing) setEditing(true)
            else if (message.type === 'changes' && editing && Array.isArray(message.items)) {
                changes = message.items
                    .slice(0, 200)
                    .filter((c) => c && typeof c.before === 'string' && c.before && typeof c.after === 'string')
                    .map((c) => ({ before: str(c.before, 20000), after: str(c.after, 20000), prefix: str(c.prefix, 64), suffix: str(c.suffix, 64) }))
                render()
                waiting.splice(0).forEach((resolve) => resolve())
            } else if (message.type === 'edit-error' && editing) {
                showError('That edit changed the formatting, so it was undone. Use Edit source for that.')
            }
        })

        saveButton.addEventListener('click', async () => {
            if (saving) return
            saving = true
            render()
            showError('')
            await flush()
            if (!changes.length) {
                saving = false
                return render()
            }
            try {
                const response = await fetch(`/a/${editBar.dataset.artifact}/edit/text`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ base_version: Number(editBar.dataset.version), changes }),
                })
                const data = await response.json().catch(() => null)
                if (!response.ok) {
                    saving = false
                    showError(typeof data?.error === 'string' ? data.error : "Couldn't save. Try again.")
                    const failed = Number.isInteger(data?.index) ? data.index : undefined
                    render(failed)
                    if (failed !== undefined) review.open = true
                    return
                }
                leaving = true
                location.href = `/a/${editBar.dataset.artifact}`
            } catch {
                saving = false
                showError("Couldn't reach the server. Try again.")
                render()
            }
        })
        doneButton.addEventListener('click', () => {
            if (!changes.length) return setEditing(false)
            leaving = true
            location.reload()
        })
        window.addEventListener('beforeunload', (event) => {
            if (editing && changes.length && !leaving) event.preventDefault()
        })
    }

    // --- Source editor ---------------------------------------------------------------------------------
    // A plain form (it works without this): ⌘S / Ctrl+S saves, Tab indents (Escape first to Tab out of the box),
    // and leaving with unsaved changes asks first.
    const editor = document.querySelector('[data-source-editor]')
    if (editor) {
        const source = editor.querySelector('[data-source]')
        // After a failed save the box holds text that was never published, so it starts out unsaved.
        const saved = editor.dataset.unsaved ? null : source.value
        let leaving = false
        let escaped = false
        const indent = /^\t/m.test(source.value) ? '\t' : /^ {2}\S/m.test(source.value) ? '  ' : '    '
        window.addEventListener('beforeunload', (event) => {
            if (!leaving && source.value !== saved) event.preventDefault()
        })
        editor.addEventListener('submit', () => (leaving = true))
        source.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') return void (escaped = true)
            if (event.key === 'Tab' && !escaped && !event.shiftKey && !event.metaKey && !event.ctrlKey && !event.altKey) {
                event.preventDefault()
                // execCommand keeps the edit on the undo stack; setRangeText is the fallback.
                if (!document.execCommand('insertText', false, indent)) source.setRangeText(indent, source.selectionStart, source.selectionEnd, 'end')
            }
            escaped = false
        })
        document.addEventListener('keydown', (event) => {
            if (event.key.toLowerCase() !== 's' || !(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return
            event.preventDefault()
            editor.requestSubmit()
        })
    }

    document.querySelector('[data-fullscreen]')?.addEventListener('click', () => {
        document.querySelector('.viewer iframe')?.requestFullscreen?.().catch(() => {})
    })
})()
