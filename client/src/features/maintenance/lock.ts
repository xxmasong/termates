const LOCKED_SELECTOR =
  'button, a, select, input[type="submit"], input[type="button"], input[type="reset"], input[type="checkbox"], input[type="radio"], input[type="file"], [role="button"], [role="link"], [role="menuitem"], [role="tab"], summary';
const ROLE_SELECTOR = '[role="button"], [role="link"], [role="menuitem"], [role="tab"]';
const DISABLED_SELECTOR =
  'button, select, input[type="submit"], input[type="button"], input[type="reset"], input[type="checkbox"], input[type="radio"], input[type="file"]';
const TAB_INDEX_SELECTOR = `a, ${ROLE_SELECTOR}`;
const ENTER_SELECTOR = `input, textarea, button, a, ${ROLE_SELECTOR}`;
const SPACE_SELECTOR = `button, a, ${ROLE_SELECTOR}`;
const TOAST_SELECTOR = '[data-maintenance-toast]';

interface ElementSnapshot {
  ariaDisabled: string | null;
  disabled: boolean | null;
  tabIndex: string | null;
}

type DisableableElement = HTMLButtonElement | HTMLInputElement | HTMLSelectElement;
type LockedElement = HTMLElement;

const isDisableable = (element: Element): element is DisableableElement =>
  element instanceof HTMLButtonElement ||
  element instanceof HTMLInputElement ||
  element instanceof HTMLSelectElement;

const isInsideToast = (element: Element): boolean => element.closest(TOAST_SELECTOR) !== null;

const eventElement = (event: Event): Element | null =>
  event.target instanceof Element ? event.target : null;

export const lockPage = (root: Document | HTMLElement = document): (() => void) => {
  const doc = root instanceof Document ? root : root.ownerDocument;
  const view = doc.defaultView;
  if (!view) {
    return () => undefined;
  }

  const touched = new Map<LockedElement, ElementSnapshot>();
  const ownWrites = new Map<Element, Map<string, number>>();
  const htmlHadAttribute = doc.documentElement.hasAttribute('data-maintenance');
  const htmlAttribute = doc.documentElement.getAttribute('data-maintenance');

  const markOwnWrite = (element: Element, attribute: string) => {
    const attributes = ownWrites.get(element) ?? new Map<string, number>();
    attributes.set(attribute, (attributes.get(attribute) ?? 0) + 1);
    ownWrites.set(element, attributes);
  };

  const setAttribute = (element: Element, name: string, value: string) => {
    if (element.getAttribute(name) !== value) {
      markOwnWrite(element, name);
      element.setAttribute(name, value);
    }
  };

  const setDisabled = (element: DisableableElement) => {
    if (!element.disabled) {
      markOwnWrite(element, 'disabled');
      element.disabled = true;
    }
  };

  const lockElement = (element: Element) => {
    if (!(element instanceof HTMLElement) || isInsideToast(element)) {
      return;
    }

    const lockedElement = element as LockedElement;
    if (!touched.has(lockedElement)) {
      touched.set(lockedElement, {
        ariaDisabled: element.getAttribute('aria-disabled'),
        disabled:
          element.matches(DISABLED_SELECTOR) && isDisableable(element) ? element.disabled : null,
        tabIndex: element.getAttribute('tabindex'),
      });
    }

    setAttribute(element, 'aria-disabled', 'true');
    if (element.matches(DISABLED_SELECTOR) && isDisableable(element)) {
      setDisabled(element);
    }
    if (element.matches(TAB_INDEX_SELECTOR)) {
      setAttribute(element, 'tabindex', '-1');
    }
  };

  const lockTree = (node: Node) => {
    if (!(node instanceof Element)) {
      return;
    }
    if (node.matches(LOCKED_SELECTOR)) {
      lockElement(node);
    }
    node.querySelectorAll(LOCKED_SELECTOR).forEach(lockElement);
  };

  if (root instanceof Element) {
    lockTree(root);
  } else {
    root.querySelectorAll(LOCKED_SELECTOR).forEach(lockElement);
  }
  doc.documentElement.setAttribute('data-maintenance', '');
  ownWrites.clear();

  const observer = new view.MutationObserver((records) => {
    for (const record of records) {
      if (record.type === 'childList') {
        record.addedNodes.forEach(lockTree);
        continue;
      }

      const attribute = record.attributeName;
      if (!attribute || !(record.target instanceof Element)) {
        continue;
      }

      const attributes = ownWrites.get(record.target);
      const writeCount = attributes?.get(attribute) ?? 0;
      if (writeCount > 0) {
        if (writeCount === 1) {
          attributes?.delete(attribute);
        } else {
          attributes?.set(attribute, writeCount - 1);
        }
        continue;
      }

      if (attribute === 'disabled') {
        const snapshot = touched.get(record.target as LockedElement);
        if (snapshot && isDisableable(record.target)) {
          snapshot.disabled = record.target.disabled;
        }
      }
      if (record.target.matches(LOCKED_SELECTOR)) {
        lockElement(record.target);
      }
    }
  });

  observer.observe(root, {
    attributeFilter: ['disabled', 'aria-disabled', 'tabindex'],
    attributes: true,
    childList: true,
    subtree: true,
  });

  const stopEvent = (event: Event) => {
    const target = eventElement(event);
    if (target && !isInsideToast(target)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  };
  const stopKeyEvent = (event: KeyboardEvent) => {
    const target = eventElement(event);
    if (!target || isInsideToast(target)) {
      return;
    }

    const blocksEnter = event.key === 'Enter' && target.closest(ENTER_SELECTOR) !== null;
    const blocksSpace = event.key === ' ' && target.closest(SPACE_SELECTOR) !== null;
    if (blocksEnter || blocksSpace) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  };

  const blockedEvents = ['click', 'auxclick', 'dblclick', 'submit'] as const;
  blockedEvents.forEach((name) => view.addEventListener(name, stopEvent, true));
  view.addEventListener('keydown', stopKeyEvent, true);

  return () => {
    observer.disconnect();
    blockedEvents.forEach((name) => view.removeEventListener(name, stopEvent, true));
    view.removeEventListener('keydown', stopKeyEvent, true);

    for (const [element, snapshot] of touched) {
      if (snapshot.ariaDisabled === null) {
        element.removeAttribute('aria-disabled');
      } else {
        element.setAttribute('aria-disabled', snapshot.ariaDisabled);
      }

      if (snapshot.tabIndex === null) {
        element.removeAttribute('tabindex');
      } else {
        element.setAttribute('tabindex', snapshot.tabIndex);
      }

      if (snapshot.disabled !== null && isDisableable(element)) {
        element.disabled = snapshot.disabled;
      }
    }

    if (htmlHadAttribute) {
      doc.documentElement.setAttribute('data-maintenance', htmlAttribute ?? '');
    } else {
      doc.documentElement.removeAttribute('data-maintenance');
    }
  };
};
