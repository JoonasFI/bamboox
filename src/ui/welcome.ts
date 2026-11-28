// Two things shown before the tool itself is used: a few tips on the first visit,
// and a notice on a phone that the tool wants a larger screen.

import { SMALL_SCREEN, WELCOME } from './strings';
import { createWordmark } from './wordmark';

const SEEN_KEY = 'vase-generator:welcome-seen';

export interface Welcome {
  /** Shows the tips, whether or not they have been seen. */
  show(): void;
  /** Shows the tips if this browser has not seen them yet. */
  showOnFirstVisit(): void;
}

function seen(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) !== null;
  } catch {
    // Without storage the tips would come back on every visit; better never.
    return true;
  }
}

function markSeen(): void {
  try {
    localStorage.setItem(SEEN_KEY, '1');
  } catch {
    // Nothing to do: the tips are only a convenience.
  }
}

/**
 * Builds the tips card inside `container` (the 3D view). It does not block anything:
 * the box can be changed while it is open. `openPresets` opens the library, where
 * the ready-made boxes are.
 */
export function createWelcome(container: HTMLElement, openPresets: () => void): Welcome {
  const card = document.createElement('section');
  card.id = 'welcome';
  card.className = 'card';
  card.hidden = true;
  card.setAttribute('aria-label', WELCOME.title);

  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'welcome-close cross';
  close.title = WELCOME.close;
  close.setAttribute('aria-label', WELCOME.close);

  const title = document.createElement('h2');
  title.textContent = WELCOME.title;

  const list = document.createElement('ul');
  for (const tip of WELCOME.tips) {
    const item = document.createElement('li');
    const lead = document.createElement('strong');
    lead.textContent = tip.lead;
    item.append(lead, ` ${tip.text}`);
    list.append(item);
  }

  const actions = document.createElement('div');
  actions.className = 'welcome-actions';
  const done = document.createElement('button');
  done.type = 'button';
  done.className = 'primary';
  done.textContent = WELCOME.done;
  const presets = document.createElement('button');
  presets.type = 'button';
  presets.textContent = WELCOME.presets;
  actions.append(done, presets);

  card.append(close, title, list, actions);
  container.append(card);

  const hide = (): void => {
    card.hidden = true;
    markSeen();
  };
  close.addEventListener('click', hide);
  done.addEventListener('click', hide);
  presets.addEventListener('click', () => {
    hide();
    openPresets();
  });
  card.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') hide();
  });

  const show = (): void => {
    card.hidden = false;
  };
  return {
    show,
    showOnFirstVisit: () => {
      if (!seen()) show();
    },
  };
}

/**
 * Adds the notice for a screen too small for the tool. A style rule decides when it
 * shows (see "Small screen notice" in style.css), so it follows the window as it is
 * resized or turned; the button lets the visitor carry on anyway, for this visit.
 */
export function addSmallScreenNotice(parent: HTMLElement): void {
  const notice = document.createElement('div');
  notice.id = 'small-screen';
  notice.setAttribute('role', 'alertdialog');
  notice.setAttribute('aria-label', SMALL_SCREEN.title);

  const title = document.createElement('h2');
  title.textContent = SMALL_SCREEN.title;
  const text = document.createElement('p');
  text.textContent = SMALL_SCREEN.text;
  const carryOn = document.createElement('button');
  carryOn.type = 'button';
  carryOn.textContent = SMALL_SCREEN.carryOn;
  carryOn.addEventListener('click', () => notice.remove());

  notice.append(createWordmark(), title, text, carryOn);
  parent.append(notice);
}
