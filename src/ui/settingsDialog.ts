// Settings dialog: the owner's purchase price for each filament.

import { changedDefaults, type BoxDefaults } from '../box/defaults';
import {
  BUILD_SIZE_RANGE,
  NOZZLE_OPTIONS,
  PLATE_OPTIONS,
  validateMachine,
  type MachineSettings,
} from '../printer/machine';
import { createCloseButton } from './dialogClose';
import { createFilamentTab, type FilamentTabHandlers } from './filamentTab';
import type { LibraryInfo } from '../library/library';
import { PRINTER_OPTIONS, printerProfile } from '../printer/printers';
import { LIBRARY, SETTINGS } from './strings';

export interface SettingsDialog {
  /** Opens the dialog, on the given tab if one is named. */
  open(tabId?: SettingsTabId): void;
}

export type SettingsTabId = 'printer' | 'filaments' | 'defaults' | 'library';

export interface SettingsHandlers extends FilamentTabHandlers {
  getMachine: () => MachineSettings;
  /** Receives the validated printer settings every time one of them changes. */
  onMachine: (machine: MachineSettings) => void;
  getBoxDefaults: () => BoxDefaults;
  /** Describes one saved default as text, e.g. "Seinämä (mm): 1,7". */
  describeDefault: (key: keyof BoxDefaults, defaults: BoxDefaults) => string;
  /** Saves the open box's values as the defaults for new boxes. */
  onSaveDefaults: () => void;
  /** Forgets the saved defaults. */
  onResetDefaults: () => void;
  getLibrary: () => LibraryInfo;
  /** Lets the user pick the library's folder. */
  onChooseFolder: () => Promise<void>;
  /** Moves the library back to the browser's own storage. */
  onUseBrowser: () => Promise<void>;
}

/** Builds the dialog inside `dialog`, with one tab per group of settings. */
export function createSettingsDialog(dialog: HTMLDialogElement, handlers: SettingsHandlers): SettingsDialog {
  const { getMachine, onMachine, getBoxDefaults } = handlers;
  const title = document.createElement('h2');
  title.textContent = SETTINGS.title;

  const filamentTab = createFilamentTab(handlers);

  // Printer: nozzle and build volume.
  const printer = document.createElement('div');
  printer.className = 'settings-grid';

  const field = (labelText: string, control: HTMLElement, id: string): void => {
    const label = document.createElement('label');
    label.textContent = labelText;
    label.htmlFor = id;
    control.id = id;
    printer.append(label, control);
  };

  const printerSelect = document.createElement('select');
  printerSelect.className = 'wide';
  for (const id of PRINTER_OPTIONS) printerSelect.add(new Option(printerProfile(id).name, id));
  printerSelect.addEventListener('change', () => {
    // The build volume of the new printer replaces the old one's.
    const { nozzle, plate } = getMachine();
    onMachine(validateMachine({ printer: printerSelect.value, nozzle, plate }));
    syncMachine();
  });
  field(SETTINGS.printer, printerSelect, 'machine-printer');

  const nozzleSelect = document.createElement('select');
  for (const option of NOZZLE_OPTIONS) nozzleSelect.add(new Option(option, option));
  nozzleSelect.addEventListener('change', () => {
    onMachine(validateMachine({ ...getMachine(), nozzle: nozzleSelect.value }));
  });
  field(SETTINGS.nozzle, nozzleSelect, 'machine-nozzle');

  const plateSelect = document.createElement('select');
  plateSelect.className = 'wide';
  for (const option of PLATE_OPTIONS) plateSelect.add(new Option(SETTINGS.plates[option], option));
  plateSelect.addEventListener('change', () => {
    onMachine(validateMachine({ ...getMachine(), plate: plateSelect.value }));
  });
  field(SETTINGS.plate, plateSelect, 'machine-plate');

  const sizeKeys = ['buildWidth', 'buildDepth', 'buildHeight'] as const;
  const sizeInputs = sizeKeys.map((key, k) => {
    const input = document.createElement('input');
    input.type = 'number';
    input.min = String(BUILD_SIZE_RANGE.min);
    input.max = String(BUILD_SIZE_RANGE.max);
    input.step = '1';
    input.addEventListener('change', () => {
      onMachine(validateMachine({ ...getMachine(), [key]: Number(input.value) }));
      syncMachine();
    });
    field(`${SETTINGS.buildVolume}: ${SETTINGS.buildAxes[k]}`, input, `machine-${key}`);
    return input;
  });

  /** Shows the stored printer settings in the controls (after clamping, too). */
  function syncMachine(): void {
    const machine = getMachine();
    printerSelect.value = machine.printer;
    nozzleSelect.value = machine.nozzle;
    plateSelect.value = machine.plate;
    sizeKeys.forEach((key, k) => {
      sizeInputs[k].value = String(machine[key]);
    });
  }

  const note = document.createElement('p');
  note.className = 'settings-note';
  note.textContent = SETTINGS.storageNoteAll;

  const close = createCloseButton(dialog, SETTINGS.close);

  // Defaults for a new box.
  const defaultsIntro = document.createElement('p');
  defaultsIntro.className = 'settings-intro';
  defaultsIntro.textContent = SETTINGS.defaultsIntro;
  const defaultsList = document.createElement('ul');
  defaultsList.className = 'settings-defaults';
  const defaultsButtons = document.createElement('div');
  defaultsButtons.className = 'settings-actions';
  const saveDefaults = document.createElement('button');
  saveDefaults.type = 'button';
  saveDefaults.textContent = SETTINGS.defaultsSave;
  const resetDefaults = document.createElement('button');
  resetDefaults.type = 'button';
  resetDefaults.textContent = SETTINGS.defaultsReset;
  defaultsButtons.append(saveDefaults, resetDefaults);

  /** Lists the saved defaults that differ from the built-in ones. */
  function syncDefaults(): void {
    const defaults = getBoxDefaults();
    const changed = changedDefaults(defaults);
    defaultsList.replaceChildren();
    if (changed.length === 0) {
      const item = document.createElement('li');
      item.className = 'empty';
      item.textContent = SETTINGS.defaultsNone;
      defaultsList.append(item);
    }
    for (const key of changed) {
      const item = document.createElement('li');
      item.textContent = handlers.describeDefault(key, defaults);
      defaultsList.append(item);
    }
    resetDefaults.disabled = Object.keys(defaults).length === 0;
  }
  saveDefaults.addEventListener('click', () => {
    handlers.onSaveDefaults();
    syncDefaults();
  });
  resetDefaults.addEventListener('click', () => {
    handlers.onResetDefaults();
    syncDefaults();
  });

  // Library: where saved boxes are kept.
  const libraryIntro = document.createElement('p');
  libraryIntro.className = 'settings-intro';
  libraryIntro.textContent = LIBRARY.settingsIntro;
  // The chosen folder, set apart so it is easy to see where the boxes go. A browser
  // only tells a page the folder's name, never its full path.
  const libraryFolder = document.createElement('p');
  libraryFolder.className = 'library-folder';
  const libraryWhere = document.createElement('p');
  libraryWhere.className = 'settings-intro library-where';
  const libraryButtons = document.createElement('div');
  libraryButtons.className = 'settings-actions';
  const chooseFolder = document.createElement('button');
  chooseFolder.type = 'button';
  const useBrowser = document.createElement('button');
  useBrowser.type = 'button';
  useBrowser.textContent = LIBRARY.useBrowser;
  libraryButtons.append(chooseFolder, useBrowser);
  const libraryNote = document.createElement('p');
  libraryNote.className = 'settings-note';

  function syncLibrary(): void {
    const info = handlers.getLibrary();
    const inFolder = info.kind === 'folder';
    libraryFolder.hidden = !inFolder;
    libraryFolder.textContent = info.label;
    libraryFolder.title = LIBRARY.folderPathNote;
    libraryWhere.textContent = inFolder ? `${LIBRARY.settingsFolder} ${LIBRARY.folderPathNote}` : LIBRARY.settingsBrowser;
    chooseFolder.textContent = inFolder ? LIBRARY.changeFolder : LIBRARY.chooseFolder;
    chooseFolder.hidden = !info.folderSupported;
    useBrowser.hidden = !inFolder;
    libraryButtons.hidden = chooseFolder.hidden && useBrowser.hidden;
    libraryNote.textContent = info.folderSupported ? LIBRARY.moveNote : LIBRARY.settingsUnsupported;
  }
  chooseFolder.addEventListener('click', () => void handlers.onChooseFolder().then(syncLibrary));
  useBrowser.addEventListener('click', () => void handlers.onUseBrowser().then(syncLibrary));

  // Tabs: one panel per group of settings. Add a new group by adding an entry here.
  const tabs: { id: SettingsTabId; label: string; content: HTMLElement[] }[] = [
    { id: 'printer', label: SETTINGS.printerHeading, content: [printer] },
    { id: 'filaments', label: SETTINGS.pricesHeading, content: filamentTab.content },
    { id: 'defaults', label: SETTINGS.defaultsHeading, content: [defaultsIntro, defaultsList, defaultsButtons] },
    { id: 'library', label: LIBRARY.settingsHeading, content: [libraryIntro, libraryFolder, libraryWhere, libraryButtons, libraryNote] },
  ];
  const tabList = document.createElement('div');
  tabList.className = 'settings-tabs';
  tabList.setAttribute('role', 'tablist');
  const buttons: HTMLButtonElement[] = [];
  const panels: HTMLElement[] = [];

  const selectTab = (index: number, focus = false): void => {
    buttons.forEach((button, k) => {
      const selected = k === index;
      button.setAttribute('aria-selected', String(selected));
      button.tabIndex = selected ? 0 : -1;
      panels[k].hidden = !selected;
    });
    if (focus) buttons[index].focus();
  };

  tabs.forEach((tab, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'settings-tab';
    button.id = `settings-tab-${tab.id}`;
    button.textContent = tab.label;
    button.setAttribute('role', 'tab');
    button.setAttribute('aria-controls', `settings-panel-${tab.id}`);
    button.addEventListener('click', () => selectTab(index));
    // Arrow keys move between tabs, as in any tab list.
    button.addEventListener('keydown', (event) => {
      const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
      if (step === 0) return;
      event.preventDefault();
      selectTab((index + step + tabs.length) % tabs.length, true);
    });
    buttons.push(button);
    tabList.append(button);

    const panel = document.createElement('div');
    panel.className = 'settings-panel';
    panel.id = `settings-panel-${tab.id}`;
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', button.id);
    panel.append(...tab.content);
    panels.push(panel);
  });
  selectTab(0);

  dialog.replaceChildren(close, title, tabList, ...panels, note);
  // A click on the backdrop (the dialog element itself, outside its content) closes it.
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });

  return {
    open: (tabId) => {
      selectTab(Math.max(0, tabs.findIndex((tab) => tab.id === tabId)));
      syncMachine();
      syncDefaults();
      syncLibrary();
      filamentTab.sync();
      dialog.showModal();
    },
  };
}
