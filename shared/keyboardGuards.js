// Pure keyboard shortcut scoping guard shared across Draft, Reveal, and Showdown views.

const INTERACTIVE_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A']);
const INTERACTIVE_SELECTOR =
  'input, textarea, select, button, a, [role="button"], [contenteditable=""], [contenteditable="true"], dialog[open], [role="dialog"]';

export function shouldIgnoreGlobalShortcut(e, opts = {}) {
  if (!e) return true;
  if (e.defaultPrevented) return true;
  if (e.repeat) return true;
  if (e.isComposing || e.keyCode === 229) return true;
  if (e.ctrlKey || e.metaKey || e.altKey) return true;
  if (!opts.allowShift && e.shiftKey) return true;

  if (typeof document !== 'undefined' && typeof document.querySelector === 'function') {
    if (document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) {
      return true;
    }
  }

  const target = e.target;
  if (target) {
    const tag = String(target.tagName || '').toUpperCase();
    if (INTERACTIVE_TAGS.has(tag)) return true;
    if (target.isContentEditable) return true;
    if (typeof target.closest === 'function' && target.closest(INTERACTIVE_SELECTOR)) {
      return true;
    }
  }

  return false;
}
