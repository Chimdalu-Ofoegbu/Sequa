// chain/useFocusTrap.ts
// A small, dependency-free focus trap for modal dialogs (WCAG 2.1 AA — 2.4.3 Focus Order, 2.1.2 No
// Keyboard Trap is satisfied because Escape/close always exits). On activate it:
//   • remembers the element that had focus (the trigger button) so we can restore it on close,
//   • moves focus into the dialog (first focusable, else the dialog container),
//   • keeps Tab / Shift+Tab cycling WITHIN the dialog,
//   • on unmount/deactivate, returns focus to the trigger.
// `onEscape` (optional) lets a caller close on Escape from anywhere inside the trap.

import { useEffect, type RefObject } from 'react';

const FOCUSABLE =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function useFocusTrap(
  ref: RefObject<HTMLElement | null>,
  active: boolean,
  onEscape?: (() => void) | null,
) {
  useEffect(() => {
    if (!active) return;
    const node = ref.current;
    if (!node) return;

    // Remember who had focus so we can restore it when the dialog closes.
    const previouslyFocused = document.activeElement as HTMLElement | null;

    const focusables = () =>
      Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (el) => el.offsetParent !== null || el === document.activeElement,
      );

    // Move focus into the dialog on open (first focusable, else the container itself).
    const first = focusables()[0];
    if (first) {
      first.focus();
    } else {
      node.setAttribute('tabindex', '-1');
      node.focus();
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && onEscape) {
        e.stopPropagation();
        onEscape();
        return;
      }
      if (e.key !== 'Tab') return;
      const items = focusables();
      if (items.length === 0) {
        e.preventDefault();
        return;
      }
      const firstEl = items[0];
      const lastEl = items[items.length - 1];
      const activeEl = document.activeElement as HTMLElement | null;
      if (e.shiftKey) {
        if (activeEl === firstEl || !node.contains(activeEl)) {
          e.preventDefault();
          lastEl.focus();
        }
      } else if (activeEl === lastEl || !node.contains(activeEl)) {
        e.preventDefault();
        firstEl.focus();
      }
    };

    node.addEventListener('keydown', onKeyDown);
    return () => {
      node.removeEventListener('keydown', onKeyDown);
      // Restore focus to the trigger so keyboard users aren't dumped at the top of the page.
      if (previouslyFocused && typeof previouslyFocused.focus === 'function') {
        previouslyFocused.focus();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, ref, onEscape]);
}
