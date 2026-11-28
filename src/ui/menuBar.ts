// The menu bar across the top of the app, laid out like a desktop application's:
// a few named menus, each a list of grouped commands with their keyboard shortcuts.

export interface MenuItem {
  label: string;
  run: () => void;
  /**
   * Keyboard shortcut: a single letter, pressed with Cmd (macOS) or Ctrl. Prefix it
   * with "shift+" to also require Shift, e.g. "shift+z".
   */
  shortcut?: string;
  /** For toggles: returns whether the item is currently on. Shown as a check mark. */
  checked?: () => boolean;
  /** Draws a separator line above this item, starting a new group. */
  separatorBefore?: boolean;
}

export interface MenuDef {
  label: string;
  items: MenuItem[];
}

const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

/** How a shortcut is written on this platform, e.g. "⌘S" or "Ctrl+S". */
export function shortcutLabel(shortcut: string, mac = IS_MAC): string {
  const shift = shortcut.startsWith('shift+');
  const letter = shortcut.slice(shift ? 6 : 0).toUpperCase();
  if (mac) return `${shift ? '⇧' : ''}⌘${letter}`;
  return `Ctrl+${shift ? 'Shift+' : ''}${letter}`;
}

/**
 * Builds the menus into `container` and registers their shortcuts. Menus open on
 * click; once one is open, moving the pointer over another opens that one instead.
 * Arrow keys move within and between menus, Escape closes.
 */
export function createMenuBar(container: HTMLElement, menus: readonly MenuDef[]): void {
  container.setAttribute('role', 'menubar');
  const triggers: HTMLButtonElement[] = [];
  const lists: HTMLElement[] = [];
  const itemButtons: HTMLButtonElement[][] = [];
  let open = -1;

  const close = (returnFocus = false): void => {
    if (open === -1) return;
    const trigger = triggers[open];
    trigger.setAttribute('aria-expanded', 'false');
    lists[open].hidden = true;
    open = -1;
    if (returnFocus) trigger.focus();
  };

  const show = (index: number, focusItem: 'first' | 'last' | 'none' = 'none'): void => {
    if (open !== index) close();
    open = index;
    triggers[index].setAttribute('aria-expanded', 'true');
    // Check marks reflect the state at the moment the menu opens.
    menus[index].items.forEach((item, k) => {
      if (item.checked) itemButtons[index][k].setAttribute('aria-checked', String(item.checked()));
    });
    lists[index].hidden = false;
    const buttons = itemButtons[index];
    if (focusItem === 'first') buttons[0]?.focus();
    else if (focusItem === 'last') buttons[buttons.length - 1]?.focus();
  };

  menus.forEach((menu, index) => {
    const wrapper = document.createElement('div');
    wrapper.className = 'menu';

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'menu-trigger';
    trigger.textContent = menu.label;
    trigger.setAttribute('role', 'menuitem');
    trigger.setAttribute('aria-haspopup', 'true');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.addEventListener('click', () => (open === index ? close() : show(index)));
    trigger.addEventListener('pointerenter', () => {
      if (open !== -1 && open !== index) show(index);
    });
    trigger.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        show(index, 'first');
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        show(index, 'last');
      } else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
        event.preventDefault();
        const step = event.key === 'ArrowRight' ? 1 : -1;
        const next = (index + step + menus.length) % menus.length;
        if (open !== -1) show(next);
        triggers[next].focus();
      }
    });

    const list = document.createElement('div');
    list.className = 'menu-list';
    list.setAttribute('role', 'menu');
    list.setAttribute('aria-label', menu.label);
    list.hidden = true;

    const buttons: HTMLButtonElement[] = [];
    menu.items.forEach((item, k) => {
      if (item.separatorBefore) {
        const separator = document.createElement('div');
        separator.className = 'menu-separator';
        separator.setAttribute('role', 'separator');
        list.append(separator);
      }
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'menu-item';
      button.setAttribute('role', item.checked ? 'menuitemcheckbox' : 'menuitem');
      button.tabIndex = -1;
      const check = document.createElement('span');
      check.className = 'menu-check';
      check.setAttribute('aria-hidden', 'true');
      const label = document.createElement('span');
      label.className = 'menu-label';
      label.textContent = item.label;
      button.append(check, label);
      if (item.shortcut) {
        const keys = document.createElement('span');
        keys.className = 'menu-shortcut';
        keys.textContent = shortcutLabel(item.shortcut);
        button.append(keys);
      }
      button.addEventListener('click', () => {
        close();
        item.run();
      });
      button.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          const step = event.key === 'ArrowDown' ? 1 : -1;
          buttons[(k + step + buttons.length) % buttons.length].focus();
        } else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
          event.preventDefault();
          const step = event.key === 'ArrowRight' ? 1 : -1;
          show((index + step + menus.length) % menus.length, 'first');
        } else if (event.key === 'Home') {
          event.preventDefault();
          buttons[0].focus();
        } else if (event.key === 'End') {
          event.preventDefault();
          buttons[buttons.length - 1].focus();
        }
      });
      buttons.push(button);
      list.append(button);
    });

    wrapper.append(trigger, list);
    container.append(wrapper);
    triggers.push(trigger);
    lists.push(list);
    itemButtons.push(buttons);
  });

  document.addEventListener('pointerdown', (event) => {
    if (open !== -1 && !container.contains(event.target as Node)) close();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && open !== -1) {
      event.preventDefault();
      close(true);
      return;
    }
    // Shortcuts: the platform's command key plus a letter, nothing else held.
    const command = IS_MAC ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
    if (!command || event.altKey) return;
    // A dialog on top has the keyboard to itself.
    if (document.querySelector('dialog[open]')) return;
    const pressed = `${event.shiftKey ? 'shift+' : ''}${event.key.toLowerCase()}`;
    for (const menu of menus) {
      const item = menu.items.find((candidate) => candidate.shortcut === pressed);
      if (!item) continue;
      event.preventDefault();
      close();
      item.run();
      return;
    }
  });
  // A menu left open would hide what the window regains focus on.
  window.addEventListener('blur', () => close());
}
