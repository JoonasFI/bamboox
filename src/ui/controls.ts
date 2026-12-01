// Form controls for the parameter panel: number with slider, segmented choice,
// switch and select. Each is built from native form elements, so keyboard use and
// screen readers work without extra code.

import { DECIMAL_SEPARATOR } from './strings';

export interface Control {
  /** The control itself, without its label. */
  element: HTMLElement;
  /** The element the row's <label> should point at, if the control has a single one. */
  labelTarget: HTMLElement | null;
  /** Re-reads the value after it was changed from outside. */
  sync(): void;
}

export interface NumberOptions {
  min: number;
  max: number;
  step: number;
  unit?: string;
}

/** Number of decimals needed to show values on this step. */
export function decimalsOf(step: number): number {
  const text = String(step);
  const dot = text.indexOf('.');
  return dot === -1 ? 0 : text.length - dot - 1;
}

/** Formats a number with the language's decimal separator: a comma in Finnish. */
export function formatNumber(value: number, decimals: number): string {
  return value.toFixed(decimals).replace('.', DECIMAL_SEPARATOR);
}

/** Parses what a user may type: a comma or a point as the decimal separator. */
export function parseNumber(text: string): number | null {
  const cleaned = text.trim().replace(/\s/g, '').replace(',', '.');
  if (cleaned === '') return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

/** Clamps to the range and rounds to the step. */
export function snapNumber(value: number, options: NumberOptions): number {
  const stepped = Math.round(value / options.step) * options.step;
  return Number(Math.min(options.max, Math.max(options.min, stepped)).toFixed(6));
}

/**
 * A slider and a number field for the same value. The slider gives quick, coarse
 * control; the field takes an exact value, and the arrow keys nudge it by one step
 * (ten with Shift).
 */
export function numberControl(
  id: string,
  get: () => number,
  set: (value: number) => void,
  options: NumberOptions,
): Control {
  const decimals = decimalsOf(options.step);
  const element = document.createElement('div');
  element.className = 'number';

  const slider = document.createElement('input');
  slider.type = 'range';
  slider.min = String(options.min);
  slider.max = String(options.max);
  slider.step = String(options.step);
  slider.tabIndex = -1;
  slider.setAttribute('aria-hidden', 'true');

  const box = document.createElement('div');
  box.className = 'number-box';
  const input = document.createElement('input');
  input.id = id;
  input.type = 'text';
  input.inputMode = 'decimal';
  input.autocomplete = 'off';
  input.spellcheck = false;
  box.append(input);
  if (options.unit) {
    const unit = document.createElement('span');
    unit.className = 'unit';
    unit.textContent = options.unit;
    box.append(unit);
  }
  element.append(slider, box);

  const show = (value: number): void => {
    input.value = formatNumber(value, decimals);
    slider.value = String(value);
    // Lets CSS paint the filled part of the track.
    const share = (value - options.min) / (options.max - options.min);
    slider.style.setProperty('--fill', `${Math.min(1, Math.max(0, share)) * 100}%`);
  };
  const commit = (value: number): void => {
    const next = snapNumber(value, options);
    if (next !== get()) set(next);
    show(next);
  };

  slider.addEventListener('input', () => commit(Number(slider.value)));
  input.addEventListener('change', () => {
    const typed = parseNumber(input.value);
    // Something unusable snaps back to the current value.
    commit(typed ?? get());
  });
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    const direction = event.key === 'ArrowUp' ? 1 : -1;
    const base = parseNumber(input.value) ?? get();
    commit(base + direction * options.step * (event.shiftKey ? 10 : 1));
  });
  input.addEventListener('focus', () => input.select());

  return { element, labelTarget: input, sync: () => show(get()) };
}

export interface Choice<T extends string> {
  value: T;
  label: string;
  /** Longer explanation, shown as a tooltip. */
  title?: string;
}

/** A row of mutually exclusive buttons, for a handful of short options. */
export function segmentedControl<T extends string>(
  id: string,
  ariaLabel: string,
  choices: readonly Choice<T>[],
  get: () => T,
  set: (value: T) => void,
): Control {
  const element = document.createElement('div');
  element.className = 'segmented';
  element.setAttribute('role', 'radiogroup');
  element.setAttribute('aria-label', ariaLabel);
  const inputs: HTMLInputElement[] = [];
  for (const choice of choices) {
    const label = document.createElement('label');
    if (choice.title) label.title = choice.title;
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = id;
    input.value = choice.value;
    input.addEventListener('change', () => {
      if (input.checked) set(choice.value);
    });
    const text = document.createElement('span');
    text.textContent = choice.label;
    label.append(input, text);
    element.append(label);
    inputs.push(input);
  }
  return {
    element,
    labelTarget: null,
    sync: () => {
      const current = get();
      for (const input of inputs) input.checked = input.value === current;
    },
  };
}

/** An on/off switch. */
export function switchControl(id: string, get: () => boolean, set: (value: boolean) => void): Control {
  const element = document.createElement('span');
  element.className = 'switch';
  const input = document.createElement('input');
  input.id = id;
  input.type = 'checkbox';
  input.setAttribute('role', 'switch');
  input.addEventListener('change', () => set(input.checked));
  const track = document.createElement('span');
  track.className = 'switch-track';
  track.setAttribute('aria-hidden', 'true');
  element.append(input, track);
  return {
    element,
    labelTarget: input,
    sync: () => {
      input.checked = get();
    },
  };
}

/** A tick box with its own label beside it: for an option of the thing above it. */
export function checkboxControl(
  id: string,
  labelText: string,
  get: () => boolean,
  set: (value: boolean) => void,
): Control {
  const element = document.createElement('label');
  element.className = 'check';
  const input = document.createElement('input');
  input.id = id;
  input.type = 'checkbox';
  input.addEventListener('change', () => set(input.checked));
  const text = document.createElement('span');
  text.textContent = labelText;
  element.append(input, text);
  return {
    element,
    // The label is part of the control itself.
    labelTarget: null,
    sync: () => {
      input.checked = get();
    },
  };
}

/** One line of free text. */
export function textControl(
  id: string,
  get: () => string,
  set: (value: string) => void,
  options: { maxLength: number; placeholder?: string },
): Control {
  const input = document.createElement('input');
  input.id = id;
  input.type = 'text';
  input.className = 'text-input';
  input.maxLength = options.maxLength;
  input.autocomplete = 'off';
  input.spellcheck = false;
  if (options.placeholder) input.placeholder = options.placeholder;
  input.addEventListener('input', () => set(input.value));
  return {
    element: input,
    labelTarget: input,
    sync: () => {
      // Leave the field alone while it is being typed in: the caret would jump.
      if (input.value !== get()) input.value = get();
    },
  };
}

/** A drop-down list, for options that are too many or too long for buttons. */
export function selectControl<T extends string>(
  id: string,
  choices: readonly Choice<T>[] | (() => readonly Choice<T>[]),
  get: () => T,
  set: (value: T) => void,
): Control {
  const select = document.createElement('select');
  select.id = id;
  select.className = 'select';
  const fill = (list: readonly Choice<T>[]): void => {
    select.replaceChildren();
    for (const choice of list) select.add(new Option(choice.label, choice.value));
  };
  if (typeof choices !== 'function') fill(choices);
  select.addEventListener('change', () => set(select.value as T));
  return {
    element: select,
    labelTarget: select,
    sync: () => {
      // A list given as a function may have changed since the last look.
      if (typeof choices === 'function') fill(choices());
      select.value = get();
    },
  };
}
