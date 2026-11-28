// The Filaments tab of the settings dialog: which packs are in use, the owner's
// purchase prices, and the owner's own filaments.

import {
  FINISHES,
  GENERIC_BASES,
  genericInfo,
  type Filament,
  type Finish,
  type GenericBase,
  type PackFilament,
} from '../printer/filaments';
import { MAX_PRICE, priceOf, withPrice, type PriceOverrides } from '../printer/prices';
import { FILAMENTS, LOCALE, SETTINGS } from './strings';

export interface PackChoice {
  id: string;
  vendor: string;
  filaments: { id: string; label: string; enabled: boolean }[];
}

export interface FilamentTabHandlers {
  getPacks: () => PackChoice[];
  /** Ticks or unticks the given filaments. */
  onEnableFilaments: (ids: string[], enabled: boolean) => void;
  /** The filaments on offer: the ticked ones and the owner's own. */
  getOffered: () => Filament[];
  getPrices: () => PriceOverrides;
  /** Receives the new set every time the user edits or resets a price. */
  onPrices: (prices: PriceOverrides) => void;
  getCustom: () => PackFilament[];
  /** Adds the filament, or replaces the one with the same id. */
  onSaveCustom: (filament: PackFilament) => void;
  onDeleteCustom: (id: string) => void;
  /** An unused id for a new own filament. */
  newCustomId: () => string;
}

const formatPrice = (value: number): string =>
  value.toLocaleString(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const heading = (text: string): HTMLElement => {
  const h = document.createElement('h3');
  h.textContent = text;
  return h;
};

const paragraph = (text: string, className = 'settings-intro'): HTMLElement => {
  const p = document.createElement('p');
  p.className = className;
  p.textContent = text;
  return p;
};

export function createFilamentTab(handlers: FilamentTabHandlers): { content: HTMLElement[]; sync: () => void } {
  // ---------- Packs ----------
  const packList = document.createElement('div');
  packList.className = 'pack-list';
  /** Which manufacturers are folded open; kept while the dialog is redrawn. */
  const openPacks = new Set<string>();

  const syncPacks = (): void => {
    packList.replaceChildren();
    for (const pack of handlers.getPacks()) {
      const group = document.createElement('details');
      group.className = 'pack';
      group.open = openPacks.has(pack.id);
      group.addEventListener('toggle', () => {
        if (group.open) openPacks.add(pack.id);
        else openPacks.delete(pack.id);
      });
      const summary = document.createElement('summary');
      const name = document.createElement('span');
      name.textContent = pack.vendor;
      const count = document.createElement('span');
      count.className = 'pack-count';
      const showCount = (): void => {
        const chosen = pack.filaments.filter((filament) => filament.enabled).length;
        count.textContent = FILAMENTS.packCount(chosen, pack.filaments.length);
      };
      showCount();
      summary.append(name, count);

      const tools = document.createElement('div');
      tools.className = 'pack-tools';
      for (const [text, enabled] of [[FILAMENTS.selectAll, true], [FILAMENTS.selectNone, false]] as const) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = text;
        button.addEventListener('click', () => {
          handlers.onEnableFilaments(pack.filaments.map((filament) => filament.id), enabled);
          syncPacks();
          syncPrices();
        });
        tools.append(button);
      }

      const list = document.createElement('ul');
      for (const filament of pack.filaments) {
        const item = document.createElement('li');
        const label = document.createElement('label');
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.checked = filament.enabled;
        box.addEventListener('change', () => {
          filament.enabled = box.checked;
          handlers.onEnableFilaments([filament.id], box.checked);
          showCount();
          syncPrices();
        });
        const text = document.createElement('span');
        text.textContent = filament.label;
        label.append(box, text);
        item.append(label);
        list.append(item);
      }
      group.append(summary, tools, list);
      packList.append(group);
    }
  };

  // ---------- Prices ----------
  const table = document.createElement('table');
  const head = table.createTHead().insertRow();
  for (const text of [SETTINGS.columnFilament, SETTINGS.columnPrice, SETTINGS.columnList, '']) {
    const th = document.createElement('th');
    th.textContent = text;
    head.append(th);
  }
  const body = table.createTBody();
  const noFilaments = paragraph(FILAMENTS.none, 'settings-note');

  const syncPrices = (): void => {
    body.replaceChildren();
    const offered = handlers.getOffered();
    table.hidden = offered.length === 0;
    noFilaments.hidden = offered.length > 0;
    offered.forEach((filament, k) => {
      const row = body.insertRow();
      const name = row.insertCell();
      const label = document.createElement('label');
      label.textContent = filament.label;
      label.htmlFor = `price-${k}`;
      name.append(label);

      const input = document.createElement('input');
      input.id = `price-${k}`;
      input.type = 'number';
      input.min = '0';
      input.max = String(MAX_PRICE);
      input.step = '0.01';
      input.inputMode = 'decimal';
      const reset = document.createElement('button');
      reset.type = 'button';
      reset.className = 'reset';
      reset.textContent = SETTINGS.reset;
      reset.setAttribute('aria-label', `${SETTINGS.reset}: ${filament.label}`);

      /** Shows the stored state: the value, and whether it differs from the list price. */
      const show = (): void => {
        const prices = handlers.getPrices();
        input.value = priceOf(filament.id, prices).toFixed(2);
        const overridden = prices[filament.id] !== undefined;
        input.classList.toggle('overridden', overridden);
        reset.disabled = !overridden;
      };
      input.addEventListener('change', () => {
        const value = input.value.trim() === '' ? null : Number(input.value);
        handlers.onPrices(withPrice(handlers.getPrices(), filament.id, value));
        show();
      });
      reset.addEventListener('click', () => {
        handlers.onPrices(withPrice(handlers.getPrices(), filament.id, null));
        show();
      });
      row.insertCell().append(input);
      const list = row.insertCell();
      list.className = 'list-price';
      list.textContent = formatPrice(filament.pricePerKg);
      row.insertCell().append(reset);
      show();
    });
  };

  // ---------- Own filaments ----------
  const customList = document.createElement('ul');
  customList.className = 'custom-list';
  const addButton = document.createElement('button');
  addButton.type = 'button';
  addButton.textContent = FILAMENTS.add;
  const form = document.createElement('form');
  form.className = 'filament-form';
  form.hidden = true;

  const syncCustom = (): void => {
    customList.replaceChildren();
    for (const filament of handlers.getCustom()) {
      const item = document.createElement('li');
      const dot = document.createElement('span');
      dot.className = 'custom-dot';
      dot.style.background = filament.colors[0]?.hex ?? '#888888';
      const name = document.createElement('span');
      name.className = 'custom-name';
      name.textContent = `${filament.name} · ${genericInfo(filament.base).label}`;
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.textContent = FILAMENTS.edit;
      edit.addEventListener('click', () => openForm(filament));
      item.append(dot, name, edit);
      customList.append(item);
    }
  };

  /** Shows the form for a new filament, or for editing `existing`. */
  function openForm(existing: PackFilament | null): void {
    form.replaceChildren();
    form.hidden = false;
    addButton.hidden = true;
    const start = genericInfo(existing?.base ?? 'pla');
    let colors = existing ? existing.colors.map((c) => c.hex) : ['#C4CAD3'];

    const row = (labelText: string, control: HTMLElement): void => {
      const label = document.createElement('label');
      const text = document.createElement('span');
      text.textContent = labelText;
      label.append(text, control);
      form.append(label);
    };
    const number = (value: number, min: number, max: number, step: number): HTMLInputElement => {
      const input = document.createElement('input');
      input.type = 'number';
      input.min = String(min);
      input.max = String(max);
      input.step = String(step);
      input.required = true;
      input.value = String(value);
      return input;
    };

    const name = document.createElement('input');
    name.type = 'text';
    name.required = true;
    name.maxLength = 60;
    name.value = existing?.name ?? '';
    name.placeholder = FILAMENTS.namePlaceholder;
    const base = document.createElement('select');
    for (const key of GENERIC_BASES) base.add(new Option(genericInfo(key).label, key));
    base.value = existing?.base ?? 'pla';
    const price = number(existing?.pricePerKg ?? 20, 0, MAX_PRICE, 0.01);
    const density = number(existing?.density ?? start.density, 0.8, 2, 0.01);
    const nozzleTemp = number(existing?.nozzleTempC ?? start.nozzleTempC, 150, 350, 1);
    const bedTemp = number(existing?.bedTempC ?? start.bedTempC, 0, 130, 1);
    const finish = document.createElement('select');
    for (const key of FINISHES) finish.add(new Option(FILAMENTS.finishes[key], key));
    finish.value = existing?.finish ?? 'normal';
    // Picking another material type brings that type's usual values.
    base.addEventListener('change', () => {
      const info = genericInfo(base.value as GenericBase);
      density.value = String(info.density);
      nozzleTemp.value = String(info.nozzleTempC);
      bedTemp.value = String(info.bedTempC);
    });

    row(FILAMENTS.name, name);
    row(FILAMENTS.base, base);
    row(FILAMENTS.price, price);
    row(FILAMENTS.density, density);
    row(FILAMENTS.nozzleTemp, nozzleTemp);
    row(FILAMENTS.bedTemp, bedTemp);
    row(FILAMENTS.finish, finish);

    // Colours: a swatch per colour (click removes it) and a picker that adds one.
    const colorRow = document.createElement('div');
    colorRow.className = 'filament-colors';
    const colorLabel = document.createElement('span');
    colorLabel.textContent = FILAMENTS.colors;
    const swatches = document.createElement('div');
    swatches.className = 'swatches';
    const picker = document.createElement('input');
    picker.type = 'color';
    picker.value = '#4F8CFF';
    picker.title = FILAMENTS.addColor;
    picker.setAttribute('aria-label', FILAMENTS.addColor);
    const drawColors = (): void => {
      swatches.replaceChildren();
      for (const hex of colors) {
        const swatch = document.createElement('button');
        swatch.type = 'button';
        swatch.className = 'swatch';
        swatch.style.background = hex;
        swatch.title = FILAMENTS.removeColor(hex);
        swatch.setAttribute('aria-label', FILAMENTS.removeColor(hex));
        // The last colour stays: a filament always has one.
        swatch.disabled = colors.length === 1;
        swatch.addEventListener('click', () => {
          colors = colors.filter((other) => other !== hex);
          drawColors();
        });
        swatches.append(swatch);
      }
      swatches.append(picker);
    };
    picker.addEventListener('change', () => {
      const hex = picker.value.toUpperCase();
      if (!colors.includes(hex)) colors.push(hex);
      drawColors();
    });
    drawColors();
    colorRow.append(colorLabel, swatches);
    form.append(colorRow, paragraph(FILAMENTS.colorHelp, 'settings-note'));

    const buttons = document.createElement('div');
    buttons.className = 'settings-actions';
    const save = document.createElement('button');
    save.type = 'submit';
    save.className = 'primary';
    save.textContent = FILAMENTS.save;
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.textContent = FILAMENTS.cancel;
    cancel.addEventListener('click', closeForm);
    buttons.append(save, cancel);
    if (existing) {
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'danger';
      remove.textContent = FILAMENTS.remove;
      remove.addEventListener('click', () => {
        if (!window.confirm(FILAMENTS.confirmRemove(existing.name))) return;
        handlers.onDeleteCustom(existing.id);
        closeForm();
      });
      buttons.append(remove);
    }
    form.append(buttons);

    form.onsubmit = (event) => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      handlers.onSaveCustom({
        id: existing?.id ?? handlers.newCustomId(),
        name: name.value.trim(),
        base: base.value as GenericBase,
        pricePerKg: Number(price.value),
        density: Number(density.value),
        nozzleTempC: Number(nozzleTemp.value),
        bedTempC: Number(bedTemp.value),
        finish: finish.value as Finish,
        // Own colours are known by their value; there is no catalogue name for them.
        colors: colors.map((hex) => ({ name: hex, hex })),
      });
      closeForm();
    };
    name.focus();
  }

  function closeForm(): void {
    form.hidden = true;
    form.replaceChildren();
    addButton.hidden = false;
    syncCustom();
    syncPrices();
  }
  addButton.addEventListener('click', () => openForm(null));

  return {
    content: [
      heading(FILAMENTS.packsHeading),
      paragraph(FILAMENTS.packsIntro),
      packList,
      heading(FILAMENTS.pricesHeading),
      paragraph(SETTINGS.pricesIntro),
      table,
      noFilaments,
      heading(FILAMENTS.customHeading),
      paragraph(FILAMENTS.customIntro),
      customList,
      addButton,
      form,
    ],
    sync: () => {
      form.hidden = true;
      form.replaceChildren();
      addButton.hidden = false;
      syncPacks();
      syncPrices();
      syncCustom();
    },
  };
}
