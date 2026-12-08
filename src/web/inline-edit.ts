import { injectScript } from './annotate'

/**
 * Lets the owner edit the text of an HTML or slides artifact where it is shown. Like the annotator, a small script is
 * added to the artifact's own response for the owner's view of the latest version, so it runs inside the same
 * sandboxed iframe (opaque origin, no cookies) and talks to the viewer only through postMessage.
 *
 * It does nothing until the viewer turns edit mode on. Then a click makes the nearest block of text (a paragraph,
 * a heading, a cell) editable as plain text, and when it loses focus the script compares its text nodes with what
 * they held when the page loaded. It never sends markup: for each changed text node, its original text, its text
 * now, and up to 32 characters of the page's original text either side, which the server matches against the
 * source (src/lib/html-text.ts). An edit that changes the structure (deleting across a bold word, say) is undone
 * and reported, because it can't be expressed as text changes.
 *
 * The viewer treats everything it receives as untrusted: the artifact's own code shares this realm and can send the
 * same messages. The viewer shows every change for review and only saves when the owner presses Save outside the
 * iframe, so a hostile artifact can at most propose text the owner then sees.
 */
const SCRIPT = String.raw`(function () {
  if (window.__paEditInstalled) return;
  window.__paEditInstalled = true;
  var PARENT = __PARENT_ORIGIN__;
  var CONTEXT = 32, MAX_CHANGES = 200;
  var on = false, active = null, snapshot = null, hovered = null, timer = 0;
  // One record per text node we have seen in an edited block: the node, its text when the page loaded, and context.
  var records = [], byNode = new Map();
  var plain = (function () { var d = document.createElement('div'); try { d.contentEditable = 'plaintext-only'; } catch (e) { return false; } return d.contentEditable === 'plaintext-only'; })();

  function post(msg) { msg.pa = 1; try { window.parent.postMessage(msg, PARENT); } catch (e) {} }

  // The same text the annotator anchors against: the body, minus scripts, styles, our own UI and the deck's chrome.
  function skipped(node) {
    for (var p = node.parentNode; p && p !== document.documentElement; p = p.parentNode) {
      var n = p.nodeName;
      if (n === 'SCRIPT' || n === 'STYLE' || n === 'NOSCRIPT' || n === 'TEMPLATE' || n === 'TEXTAREA') return true;
      if (p.id === '__pa_host') return true;
      if (p.classList && (p.classList.contains('ph-deck-rail') || p.classList.contains('ph-deck-bar'))) return true;
    }
    return false;
  }
  function textNodes(root) {
    var out = [], walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), node;
    while ((node = walker.nextNode())) if (!skipped(node)) out.push(node);
    return out;
  }
  function original(node) { var r = byNode.get(node); return r ? r.original : node.nodeValue; }

  // The element's shape without its text: tag names in document order, and where text nodes are.
  function shape(el) {
    var parts = [], walker = document.createTreeWalker(el, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT), node;
    while ((node = walker.nextNode())) parts.push(node.nodeType === 3 ? (skipped(node) ? '' : '#') : node.nodeName);
    return parts.join(',');
  }

  function track(nodes) {
    var missing = nodes.filter(function (n) { return !byNode.has(n); });
    if (!missing.length || !document.body) return;
    var want = new Set(missing), at = new Map(), text = '';
    textNodes(document.body).forEach(function (n) { if (want.has(n)) at.set(n, text.length); text += original(n); });
    missing.forEach(function (n) {
      var s = at.has(n) ? at.get(n) : -1, v = n.nodeValue;
      var r = { node: n, original: v, prefix: s < 0 ? '' : text.slice(Math.max(0, s - CONTEXT), s), suffix: s < 0 ? '' : text.slice(s + v.length, s + v.length + CONTEXT) };
      records.push(r);
      byNode.set(n, r);
    });
  }
  // Editing can replace a text node with a new one in the same place: carry its record across.
  function rebind(before, after) {
    for (var i = 0; i < before.length; i++) {
      var r = byNode.get(before[i]);
      if (!r || before[i] === after[i]) continue;
      byNode.delete(before[i]);
      r.node = after[i];
      byNode.set(after[i], r);
    }
  }

  function changes() {
    var out = [];
    for (var i = 0; i < records.length && out.length < MAX_CHANGES; i++) {
      var r = records[i];
      if (!r.node.isConnected) continue;
      var now = r.node.nodeValue;
      // Editing turns typed spaces at the edges into no-break spaces; the author's text had ordinary ones.
      if (r.original.indexOf(' ') === -1) now = now.replace(/ /g, ' ');
      if (now !== r.original) out.push({ before: r.original, after: now, prefix: r.prefix, suffix: r.suffix });
    }
    return out;
  }
  function report() { post({ type: 'changes', items: changes() }); }

  // The block a click edits: the nearest ancestor that isn't laid out inline, so a bold word edits with its sentence.
  var NEVER = /^(BUTTON|SELECT|OPTION|INPUT|TEXTAREA|SCRIPT|STYLE|IFRAME|VIDEO|AUDIO|CANVAS|IMG|svg|math)$/;
  function blockFor(el) {
    while (el && el !== document.body && el !== document.documentElement) {
      if (NEVER.test(el.nodeName) || (el.closest && el.closest('svg, math, button, select, #__pa_host, .ph-deck-rail, .ph-deck-bar'))) return null;
      var display = getComputedStyle(el).display;
      if (display !== 'inline' && display !== 'contents') break;
      el = el.parentElement;
    }
    if (!el || el === document.body || el === document.documentElement) return null;
    if (el.isContentEditable && el !== active) return null;
    return textNodes(el).some(function (n) { return /\S/.test(n.nodeValue); }) ? el : null;
  }

  function begin(el) {
    var nodes = textNodes(el);
    track(nodes);
    snapshot = { el: el, clone: el.cloneNode(true), shape: shape(el), nodes: nodes, attr: el.getAttribute('contenteditable'), spell: el.getAttribute('spellcheck') };
    active = el;
    el.setAttribute('contenteditable', plain ? 'plaintext-only' : 'true');
    el.classList.add('__pa-edit-active');
    el.classList.remove('__pa-edit-hover');
  }
  function finish() {
    var el = active, snap = snapshot;
    if (!el || !snap) return;
    active = snapshot = null;
    if (snap.attr === null) el.removeAttribute('contenteditable'); else el.setAttribute('contenteditable', snap.attr);
    el.classList.remove('__pa-edit-active');
    var nodes = textNodes(el);
    if (shape(el) === snap.shape && nodes.length === snap.nodes.length) {
      rebind(snap.nodes, nodes);
    } else {
      // Put back the children as they were when this edit began (earlier edits included), and say why.
      while (el.firstChild) el.removeChild(el.firstChild);
      while (snap.clone.firstChild) el.appendChild(snap.clone.firstChild);
      rebind(snap.nodes, textNodes(el));
      post({ type: 'edit-error', reason: 'structure' });
    }
    report();
  }

  var style = document.createElement('style');
  style.textContent = '.__pa-edit-hover{outline:1.5px dashed rgba(245,78,0,.6)!important;outline-offset:2px!important;cursor:text!important}' +
    '.__pa-edit-active{outline:2px solid #f54e00!important;outline-offset:2px!important;cursor:text!important}';
  document.documentElement.appendChild(style);

  function hover(el) {
    if (hovered === el) return;
    if (hovered) hovered.classList.remove('__pa-edit-hover');
    hovered = el && el !== active ? el : null;
    if (hovered) hovered.classList.add('__pa-edit-hover');
  }
  document.addEventListener('mouseover', function (e) {
    if (!on) return;
    var t = e.target.nodeType === 1 ? e.target : e.target.parentElement;
    hover(t ? blockFor(t) : null);
  }, true);

  // Make the block editable before the browser handles the press, so the caret lands where they clicked.
  document.addEventListener('mousedown', function (e) {
    if (!on || e.button !== 0) return;
    var t = e.target.nodeType === 1 ? e.target : e.target.parentElement;
    if (active && active.contains(t)) return;
    var block = t ? blockFor(t) : null;
    if (active) finish();
    if (block) begin(block);
  }, true);
  // Links and forms don't go anywhere while editing.
  document.addEventListener('click', function (e) {
    if (on && e.target.closest && e.target.closest('a[href], area[href]')) e.preventDefault();
  }, true);
  document.addEventListener('submit', function (e) { if (on) e.preventDefault(); }, true);
  document.addEventListener('dragstart', function (e) { if (on) e.preventDefault(); }, true);
  document.addEventListener('drop', function (e) { if (on) e.preventDefault(); }, true);
  document.addEventListener('paste', function (e) {
    if (!on || !active || plain) return;
    e.preventDefault();
    var text = (e.clipboardData && e.clipboardData.getData('text/plain')) || '';
    document.execCommand('insertText', false, text.replace(/\s*\n\s*/g, ' '));
  }, true);
  document.addEventListener('focusout', function (e) {
    if (!active || e.target !== active) return;
    if (e.relatedTarget && active.contains(e.relatedTarget)) return;
    finish();
  }, true);
  document.addEventListener('input', function () {
    if (!active) return;
    clearTimeout(timer);
    timer = setTimeout(report, 250);
  }, true);
  // While typing, keys belong to the text: the artifact's own shortcuts (and the deck's arrows) don't see them.
  window.addEventListener('keydown', function (e) {
    if (!on || !active || !active.contains(e.target)) return;
    e.stopPropagation();
    if (e.key === 'Enter') e.preventDefault();
    else if (e.key === 'Escape') { e.preventDefault(); active.blur(); finish(); }
  }, true);

  window.addEventListener('message', function (e) {
    if (e.source !== window.parent) return;
    var m = e.data;
    if (!m || m.pa !== 1) return;
    if (m.type === 'edit') {
      on = !!m.on;
      if (!on) { if (active) finish(); hover(null); }
    } else if (m.type === 'edit-flush') {
      if (active) finish(); else report();
    } else if (m.type === 'edit-revert' && typeof m.before === 'string') {
      // Puts one change back: the text node that had this text (and context) when the page loaded.
      for (var i = 0; i < records.length; i++) {
        var r = records[i];
        if (r.original !== m.before || r.prefix !== m.prefix || r.suffix !== m.suffix || !r.node.isConnected) continue;
        if (active && active.contains(r.node)) finish();
        r.node.nodeValue = r.original;
      }
      report();
    }
  });
  post({ type: 'edit-ready' });
})();`

/** Adds the inline editor just before </body> (or at the end, if the artifact has no closing tag). */
export function injectEditor(html: string, parentOrigin: string): string {
    return injectScript(html, SCRIPT.replace('__PARENT_ORIGIN__', JSON.stringify(parentOrigin)))
}
