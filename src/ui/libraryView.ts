// The library: a grid of the saved designs, each with a picture of the closed box,
// its name and its outer size. Opened from File → Open.

import { createCloseButton } from './dialogClose';
import { LIBRARY } from './strings';

/** One design in the grid. */
export interface LibraryCard {
  id: string;
  name: string;
  /** Outer size of the closed box, e.g. "60 × 40 × 30 mm". */
  size: string;
  /** Renders the picture; called once, when the card is about to be shown. */
  picture: () => string;
  /** Whether this is the design that is open right now. */
  current: boolean;
}

export interface LibraryHandlers {
  /** Reads the library. May ask the user for access to the folder. */
  load: () => Promise<LibraryCard[]>;
  /** Where the library is kept, as a sentence. */
  location: () => string;
  open: (id: string) => void;
  remove: (id: string) => Promise<void>;
  /** Opens a design from a file outside the library. */
  openFile: () => void;
  /** The ready-made boxes, shown in a section of their own. */
  presets: () => LibraryCard[];
  /** Opens a ready-made box as a new, unsaved one. */
  openPreset: (id: string) => void;
  /** Exports the ticked boxes together as one project for the build plate. */
  exportSelected: (ids: string[]) => Promise<void>;
}

export interface LibraryView {
  open(): void;
}

export function createLibraryView(dialog: HTMLDialogElement, handlers: LibraryHandlers): LibraryView {
  const header = document.createElement('header');
  const heading = document.createElement('div');
  const title = document.createElement('h2');
  title.textContent = LIBRARY.title;
  const location = document.createElement('p');
  location.className = 'library-location';
  heading.append(title, location);

  const fromFile = document.createElement('button');
  fromFile.type = 'button';
  fromFile.textContent = LIBRARY.openFile;
  fromFile.addEventListener('click', () => {
    dialog.close();
    handlers.openFile();
  });
  // Boxes ticked for exporting together.
  const selected = new Set<string>();
  const exportButton = document.createElement('button');
  exportButton.type = 'button';
  exportButton.className = 'primary';
  const syncExport = (): void => {
    exportButton.textContent = LIBRARY.exportSelected(selected.size);
    exportButton.hidden = selected.size === 0;
  };
  exportButton.addEventListener('click', () => {
    exportButton.disabled = true;
    void handlers
      .exportSelected([...selected])
      .catch(() => {
        status.textContent = LIBRARY.exportFailed;
      })
      .finally(() => {
        exportButton.disabled = false;
      });
  });
  syncExport();
  // Free-text search over the names of both sections.
  const search = document.createElement('input');
  search.type = 'search';
  search.className = 'library-search';
  search.placeholder = LIBRARY.search;
  search.setAttribute('aria-label', LIBRARY.search);
  search.autocomplete = 'off';
  search.spellcheck = false;
  const actions = document.createElement('div');
  actions.className = 'library-actions';
  actions.append(search, exportButton, fromFile);
  header.append(heading, actions);

  const status = document.createElement('p');
  status.className = 'library-status';
  status.setAttribute('role', 'status');
  const grid = document.createElement('ul');
  grid.className = 'library-grid';
  const ownHeading = document.createElement('h3');
  ownHeading.textContent = LIBRARY.ownHeading;
  const presetHeading = document.createElement('h3');
  presetHeading.textContent = LIBRARY.presetsHeading;
  const presetIntro = document.createElement('p');
  presetIntro.className = 'library-intro';
  presetIntro.textContent = LIBRARY.presetsIntro;
  const presetGrid = document.createElement('ul');
  presetGrid.className = 'library-grid';
  // One scrolling area for both sections.
  const body = document.createElement('div');
  body.className = 'library-body';
  const noMatches = document.createElement('p');
  noMatches.className = 'library-status';
  noMatches.hidden = true;
  body.append(noMatches, ownHeading, status, grid, presetHeading, presetIntro, presetGrid);

  /**
   * Shows only the cards whose name contains every word typed, in any order and
   * without regard to case. A section with nothing to show is hidden as a whole.
   */
  const applySearch = (): void => {
    const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
    const filter = (list: HTMLElement): number => {
      let shown = 0;
      for (const item of Array.from(list.children) as HTMLElement[]) {
        const name = item.dataset.name ?? '';
        item.hidden = !words.every((word) => name.includes(word));
        if (!item.hidden) shown++;
      }
      return shown;
    };
    const own = filter(grid);
    const ready = filter(presetGrid);
    const searching = words.length > 0;
    // Without a search the headings always show, also over an empty library.
    ownHeading.hidden = searching && own === 0;
    status.hidden = searching;
    presetHeading.hidden = presetIntro.hidden = searching && ready === 0;
    noMatches.hidden = !(searching && own + ready === 0);
    noMatches.textContent = noMatches.hidden ? '' : LIBRARY.noMatches(search.value.trim());
  };
  search.addEventListener('input', applySearch);

  dialog.replaceChildren(createCloseButton(dialog, LIBRARY.close), header, body);
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });

  /** Counts loads, so a slow one that was overtaken does not draw over a newer one. */
  let generation = 0;

  /** Pictures waiting to be drawn, one per frame, so the dialog stays responsive. */
  let pending: { image: HTMLImageElement; picture: () => string }[] = [];
  const drawPictures = (mine: number): void => {
    const next = (): void => {
      if (mine !== generation || !dialog.open) return;
      const job = pending.shift();
      if (!job) return;
      try {
        job.image.src = job.picture();
      } catch (error) {
        console.error(error);
      }
      requestAnimationFrame(next);
    };
    requestAnimationFrame(next);
  };

  /** A card: the picture, the name and the size, opening the box when clicked. */
  const makeCard = (card: LibraryCard, open: () => void): { item: HTMLLIElement; button: HTMLButtonElement } => {
    const item = document.createElement('li');
    item.className = 'library-card';
    item.dataset.name = card.name.toLowerCase();
    if (card.current) item.classList.add('current');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'library-open';
    const image = document.createElement('img');
    image.alt = '';
    image.width = 220;
    image.height = 165;
    const name = document.createElement('span');
    name.className = 'library-name';
    name.textContent = card.name;
    const size = document.createElement('span');
    size.className = 'library-size';
    size.textContent = card.size;
    button.append(image, name, size);
    button.addEventListener('click', () => {
      dialog.close();
      open();
    });
    item.append(button);
    pending.push({ image, picture: card.picture });
    return { item, button };
  };

  const showPresets = (): void => {
    presetGrid.replaceChildren();
    for (const card of handlers.presets()) {
      presetGrid.append(makeCard(card, () => handlers.openPreset(card.id)).item);
    }
  };

  const show = (cards: LibraryCard[], mine: number): void => {
    grid.replaceChildren();
    pending = [];
    status.textContent = cards.length === 0 ? LIBRARY.empty : '';
    // Ticks for boxes that are no longer there are dropped.
    for (const id of [...selected]) if (!cards.some((card) => card.id === id)) selected.delete(id);
    for (const card of cards) {
      const { item } = makeCard(card, () => handlers.open(card.id));

      const tick = document.createElement('label');
      tick.className = 'library-tick';
      tick.title = LIBRARY.select;
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = selected.has(card.id);
      box.setAttribute('aria-label', `${LIBRARY.select}: ${card.name}`);
      box.addEventListener('change', () => {
        if (box.checked) selected.add(card.id);
        else selected.delete(card.id);
        item.classList.toggle('selected', box.checked);
        syncExport();
      });
      item.classList.toggle('selected', box.checked);
      tick.append(box);

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'library-remove cross';
      remove.title = LIBRARY.remove;
      remove.setAttribute('aria-label', `${LIBRARY.remove}: ${card.name}`);
      remove.addEventListener('click', () => {
        if (!window.confirm(LIBRARY.confirmRemove(card.name))) return;
        void handlers
          .remove(card.id)
          .then(refresh)
          .catch(() => {
            status.textContent = LIBRARY.failed;
          });
      });

      item.append(tick, remove);
      grid.append(item);
    }
    syncExport();
    showPresets();
    applySearch();
    drawPictures(mine);
  };

  const refresh = async (): Promise<void> => {
    const mine = ++generation;
    location.textContent = handlers.location();
    try {
      const cards = await handlers.load();
      if (mine !== generation) return;
      location.textContent = handlers.location();
      show(cards, mine);
    } catch (error) {
      console.error(error);
      if (mine !== generation) return;
      grid.replaceChildren();
      status.textContent = LIBRARY.failed;
      // The ready-made boxes need no library.
      pending = [];
      showPresets();
      applySearch();
      drawPictures(mine);
    }
  };

  return {
    open: () => {
      grid.replaceChildren();
      presetGrid.replaceChildren();
      status.textContent = LIBRARY.loading;
      // Every visit starts with everything in view.
      search.value = '';
      if (!dialog.open) dialog.showModal();
      void refresh();
    },
  };
}
