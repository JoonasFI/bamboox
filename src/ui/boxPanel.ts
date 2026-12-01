// The box tool's parameter panel. The controls are generated from BOX_SPEC (types,
// limits and steps); this file only decides how they are grouped and presented.

import { BOX_SPEC, type BoxKey, type BoxParams, type BoxSpec } from '../box/params';
import {
  checkboxControl,
  numberControl,
  segmentedControl,
  selectControl,
  switchControl,
  textControl,
  type Choice,
  type Control,
} from './controls';
import type { FieldMessage, Panel } from './panelCommon';
import { BOX, ENUM_LABELS, SEGMENT_LABELS } from './strings';

/** How one parameter is presented. */
interface FieldDef {
  key: BoxKey;
  unit?: string;
  /** Show an enum as a row of buttons instead of a drop-down list. */
  segmented?: boolean;
  /** Small explanation under the control. */
  help?: string;
  /** Shown in an empty text field. */
  placeholder?: string;
  /** The field is only shown when this returns true. */
  showIf?: (p: BoxParams) => boolean;
}

interface SectionDef {
  id: string;
  title: string;
  /**
   * A yes/no parameter that switches the whole section on and off. Its switch sits
   * in the section's title row, and everything below is hidden while it is off.
   */
  toggle?: BoxKey;
  /** A sentence under the title, shown while the section is open. */
  intro?: string;
  fields: FieldDef[];
  /** Fine-tuning that most boxes never need, behind a disclosure. */
  advanced?: { title: string; fields: FieldDef[]; showIf?: (p: BoxParams) => boolean };
}

const mm = 'mm';

const SECTIONS: readonly SectionDef[] = [
  {
    id: 'size',
    title: BOX.sections.size,
    fields: [
      { key: 'dimensionMode', segmented: true },
      { key: 'innerWidth', unit: mm },
      { key: 'innerDepth', unit: mm },
      { key: 'innerHeight', unit: mm },
      { key: 'cornerRadius', unit: mm },
      { key: 'gridSnap', help: BOX.help.gridSnap },
      { key: 'gridSize', unit: mm, showIf: (p) => p.gridSnap },
    ],
  },
  {
    id: 'structure',
    title: BOX.sections.structure,
    fields: [
      { key: 'wall', unit: mm },
      { key: 'floor', unit: mm },
      { key: 'edgeRadius', unit: mm },
      { key: 'stamp', help: BOX.help.stamp },
    ],
  },
  {
    id: 'lid',
    title: BOX.sections.lid,
    toggle: 'lid',
    fields: [
      { key: 'flushLid', help: BOX.help.flushLid },
      { key: 'lidText', help: BOX.help.lidText, placeholder: BOX.lidTextPlaceholder },
      { key: 'fingerHole', help: BOX.help.fingerHole },
      { key: 'fingerHoleDiameter', unit: mm, showIf: (p) => p.fingerHole },
      { key: 'lidHeight', unit: mm, help: BOX.help.lidHeight },
      { key: 'lidHeadroom', unit: mm, help: BOX.help.lidHeadroom },
    ],
    advanced: {
      title: BOX.sections.fit,
      fields: [
        { key: 'clearance', unit: mm, help: BOX.help.clearance },
        { key: 'snapDepth', unit: mm, help: BOX.help.snapDepth },
        { key: 'seamGap', unit: mm, showIf: (p) => p.flushLid },
      ],
    },
  },
  {
    id: 'dividers',
    title: BOX.sections.dividers,
    toggle: 'dividers',
    intro: BOX.help.dividers,
    fields: [
      { key: 'dividerFixed', help: BOX.help.dividerFixed },
      { key: 'dividerColumns' },
      { key: 'dividerRows' },
      { key: 'dividerGridSnap', help: BOX.help.dividerGridSnap },
      { key: 'dividerGridSize', unit: mm, showIf: (p) => p.dividerGridSnap },
    ],
    advanced: {
      title: BOX.sections.dividersAdvanced,
      fields: [
        { key: 'dividerWall', unit: mm },
        { key: 'dividerHeight', unit: mm, help: BOX.help.dividerHeight },
        { key: 'dividerClearance', unit: mm, help: BOX.help.dividerClearance, showIf: (p) => !p.dividerFixed },
      ],
    },
  },
  {
    id: 'print',
    title: BOX.sections.print,
    fields: [{ key: 'material' }, { key: 'quality', segmented: true }, { key: 'surface', segmented: true }],
    advanced: {
      title: BOX.sections.printAdvanced,
      fields: [
        { key: 'layerHeight', unit: mm },
        { key: 'filamentDensity', unit: 'g/cm³' },
        { key: 'filamentPrice', unit: '€/kg' },
      ],
    },
  },
];

interface Field {
  def: FieldDef;
  row: HTMLElement;
  control: Control;
  message: HTMLElement;
  /** The disclosure this field sits in, if it is an advanced one. */
  disclosure: HTMLDetailsElement | null;
}

function choicesFor(key: BoxKey, spec: BoxSpec, short: boolean): Choice<string>[] {
  if (spec.kind !== 'enum') return [];
  return spec.options.map((value) => {
    const full = ENUM_LABELS[`${key}.${value}`] ?? value;
    const brief = SEGMENT_LABELS[`${key}.${value}`];
    return short && brief ? { value, label: brief, title: full } : { value, label: full };
  });
}

/** Builds the panel. `params` is mutated in place; `onChange` fires after each edit. */
export function createBoxPanel(
  container: HTMLElement,
  params: BoxParams,
  onChange: (key: BoxKey) => void,
  /** The filaments to offer; read again on every refresh, since packs can be switched on and off. */
  materialChoices: () => Choice<string>[],
): Panel {
  const fields: Field[] = [];
  const notes = new Map<string, HTMLElement>();
  let colorHost: HTMLElement = container;
  const values = params as unknown as Record<string, unknown>;

  /** The on/off switches in section titles. */
  const toggles: Control[] = [];
  /** Parts of the panel that are only shown under a condition. */
  const conditional: { element: HTMLElement; showIf: (p: BoxParams) => boolean }[] = [];

  const updateVisibility = (): void => {
    for (const field of fields) {
      if (field.def.showIf) field.row.hidden = !field.def.showIf(params);
    }
    for (const item of conditional) item.element.hidden = !item.showIf(params);
  };

  const buildField = (def: FieldDef, disclosure: HTMLDetailsElement | null): HTMLElement => {
    const { key } = def;
    const spec: BoxSpec = BOX_SPEC[key];
    const id = `field-${key}`;
    const labelText = BOX.params[key];
    const change = (value: unknown): void => {
      values[key] = value;
      updateVisibility();
      onChange(key);
    };

    let control: Control;
    if (spec.kind === 'number') {
      control = numberControl(id, () => values[key] as number, change, {
        min: spec.min,
        max: spec.max,
        step: spec.step,
        unit: def.unit,
      });
    } else if (spec.kind === 'boolean') {
      // Switches are kept for turning a whole section on and off; an option is a tick box.
      control = checkboxControl(id, labelText, () => values[key] as boolean, change);
    } else if (spec.kind === 'text') {
      control = textControl(id, () => values[key] as string, change, {
        maxLength: spec.maxLength,
        placeholder: def.placeholder,
      });
    } else if (def.segmented) {
      control = segmentedControl(id, labelText, choicesFor(key, spec, true), () => values[key] as string, change);
    } else {
      const choices = key === 'material' ? materialChoices : choicesFor(key, spec, false);
      control = selectControl(id, choices, () => values[key] as string, change);
    }

    const row = document.createElement('div');
    row.className = `field field-${spec.kind}${def.segmented ? ' field-segmented' : ''}`;
    // Four short labels do not fit beside the field's own label.
    if (def.segmented && spec.kind === 'enum' && spec.options.length > 3) row.classList.add('field-wide');
    if (spec.kind === 'boolean') {
      // A tick box carries its own label.
      row.append(control.element);
    } else {
      const label = document.createElement(control.labelTarget ? 'label' : 'span');
      label.className = 'field-label';
      label.textContent = labelText;
      if (control.labelTarget && label instanceof HTMLLabelElement) label.htmlFor = id;
      row.append(label, control.element);
    }

    if (def.help) {
      const help = document.createElement('p');
      help.className = 'field-help';
      help.textContent = def.help;
      row.append(help);
    }
    const message = document.createElement('p');
    message.className = 'field-message';
    message.hidden = true;
    row.append(message);

    if (key === 'material') {
      colorHost = document.createElement('div');
      colorHost.className = 'color-host';
      row.append(colorHost);
    }

    fields.push({ def, row, control, message, disclosure });
    return row;
  };

  for (const section of SECTIONS) {
    const card = document.createElement('section');
    card.className = 'card';
    const title = document.createElement('h2');
    title.textContent = section.title;
    // Everything under the title; hidden as a whole while the section is switched off.
    const body = document.createElement('div');
    body.className = 'card-body';
    const { toggle } = section;
    if (toggle) {
      const head = document.createElement('div');
      head.className = 'card-head';
      const id = `field-${toggle}`;
      const control = switchControl(
        id,
        () => values[toggle] as boolean,
        (value) => {
          values[toggle] = value;
          updateVisibility();
          onChange(toggle);
        },
      );
      control.labelTarget?.setAttribute('aria-label', section.title);
      head.append(title, control.element);
      card.append(head);
      toggles.push(control);
      conditional.push({ element: body, showIf: (p) => (p as unknown as Record<string, unknown>)[toggle] === true });
    } else {
      card.append(title);
    }
    card.append(body);
    if (section.intro) {
      const intro = document.createElement('p');
      intro.className = 'field-help card-intro';
      intro.textContent = section.intro;
      body.append(intro);
    }
    for (const def of section.fields) body.append(buildField(def, null));

    if (section.advanced) {
      const disclosure = document.createElement('details');
      disclosure.className = 'advanced';
      const summary = document.createElement('summary');
      summary.textContent = section.advanced.title;
      disclosure.append(summary);
      for (const def of section.advanced.fields) disclosure.append(buildField(def, disclosure));
      const { showIf } = section.advanced;
      if (showIf) conditional.push({ element: disclosure, showIf });
      body.append(disclosure);
    }

    const note = document.createElement('p');
    note.className = 'section-note';
    note.hidden = true;
    body.append(note);
    notes.set(section.id, note);
    container.append(card);
  }

  const refresh = (): void => {
    for (const toggle of toggles) toggle.sync();
    for (const field of fields) field.control.sync();
    updateVisibility();
  };
  refresh();

  return {
    refresh,
    colorHost,
    setMessages: (messages) => {
      for (const field of fields) {
        const message: FieldMessage | undefined = messages[field.def.key];
        field.message.hidden = !message;
        field.row.classList.toggle('has-warning', message?.tone === 'warning');
        field.message.replaceChildren();
        if (!message) continue;
        field.message.className = `field-message ${message.tone}`;
        const text = document.createElement('span');
        text.textContent = message.text;
        field.message.append(text);
        if (message.action) {
          const { label, run } = message.action;
          const button = document.createElement('button');
          button.type = 'button';
          button.textContent = label;
          button.addEventListener('click', run);
          field.message.append(button);
        }
        // A problem must not stay hidden inside a closed disclosure.
        if (message.tone === 'warning' && field.disclosure) field.disclosure.open = true;
      }
    },
    setSectionNote: (sectionId, text) => {
      const note = notes.get(sectionId);
      if (!note) return;
      note.textContent = text;
      note.hidden = text === '';
    },
  };
}
