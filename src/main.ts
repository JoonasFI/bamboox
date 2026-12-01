// Entry point: wires the parameter panel, the generator and the 3D preview together.
//
// The app has one tool, the snap-fit box. Everything tool-specific is in the
// functions regenerate, buildExportJob, saveDesignFile, loadDesign, the library
// handlers and handleDimensionDrag;
// see "Uuden työkalun lisääminen" in docs/DESIGN.md before adding another tool.

import {
  boxOverhead,
  draggedSizeValue,
  generateBox,
  resolveInnerSize,
  type BoxLayout,
  type BoxPiece,
  type BoxResult,
} from './box/geometry';
import { PRESETS, presetParams, type Preset } from './box/presets';
import { recommendThickness } from './box/recommend';
import { BOX_SPEC, validateBoxParams, type BoxKey, type BoxParams } from './box/params';
import { missingGlyphs } from './box/text';
import { startAnalytics, track } from './app/analytics';
import { History } from './app/history';
import { boxFileBase, parseBoxDesign, serializeDesign } from './export/design';
import { packBlocks } from './export/plate';
import { decodeShare, encodeShare } from './export/share';
import { Library } from './library/library';
import { cleanName, libraryId, uniqueName } from './library/names';
import { encodeBinaryStl } from './export/stl';
import type { ModelPart, PrintJob, ProjectSettingsTemplates } from './export/threemf';
import { aabbOf, boundingBox, fitsBuildVolume } from './geometry/analysis';
import { FILAMENT_DIAMETER } from './geometry/filament';
import type { MeshData } from './geometry/mesh';
import { estimateSolidPrintTime } from './geometry/printTime';
import {
  CUSTOM_PACK_ID,
  VISIBLE_PACKS,
  filamentExport,
  getFilament,
  wallOpacity,
  type FilamentColor,
  maxFlow,
  offeredFilaments,
  setCustomFilaments,
  supportsNozzle,
} from './printer/filaments';
import {
  loadCustomFilaments,
  loadEnabledFilaments,
  newCustomId,
  saveCustomFilaments,
  saveEnabledFilaments,
} from './printer/filamentSettings';
import { NOZZLES, PRINTER, nozzleDiameter, setPrinter } from './printer/printers';
import type { Material } from './printer/types';
import { compartmentSizes, snapWall } from './box/divider';
import type { DimensionNote, WallHandle } from './preview/dimensions';
import { PreviewScene, type DimensionDrag } from './preview/scene';
import { renderThumbnail } from './preview/thumbnail';
import { version as APP_VERSION } from '../package.json';
import { createAboutDialog } from './ui/aboutDialog';
import { createBoxPanel } from './ui/boxPanel';
import { createLibraryView, type LibraryCard } from './ui/libraryView';
import { segmentedControl } from './ui/controls';
import { createMenuBar } from './ui/menuBar';
import type { FieldMessage } from './ui/panelCommon';
import { createSettingsDialog } from './ui/settingsDialog';
import {
  FINE_OUTER_WALL_SPEED,
  fineLayerHeight,
  fuzzySkin,
} from './printer/quality';
import { defaultsFrom, loadBoxDefaults, newBoxParams, saveBoxDefaults } from './box/defaults';
import { buildVolumeOf, loadMachine, saveMachine, type MachineSettings } from './printer/machine';
import { loadPrices, priceOf, savePrices, type PriceOverrides } from './printer/prices';
import { LANGUAGE, LANGUAGES, saveLanguage } from './ui/language';
import { addSmallScreenNotice, createWelcome } from './ui/welcome';
import { createWordmark } from './ui/wordmark';
import {
  ABOUT,
  APP_NAME,
  BOX,
  COLOR,
  DESIGN,
  ENUM_LABELS,
  EXPORT,
  INFO,
  LIBRARY,
  LOCALE,
  MENU,
  PRESET_NAMES,
  SETTINGS,
  WARNINGS,
} from './ui/strings';

function element<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el as T;
}

const fmt = (value: number, digits = 1): string =>
  value.toLocaleString(LOCALE, { minimumFractionDigits: digits, maximumFractionDigits: digits });

// The user's own filaments have to be known before any design is validated.
let customFilaments = loadCustomFilaments(localStorage);
setCustomFilaments(customFilaments);
/** The filaments ticked in the settings; they are offered in the panel. */
let enabledFilaments = loadEnabledFilaments(localStorage);

/** The owner's starting values for a new box, edited in the settings dialog. */
let boxDefaults = loadBoxDefaults(localStorage);
const boxParams: BoxParams = newBoxParams(boxDefaults);
/** The owner's printer: model, nozzle and build volume, edited in the settings dialog. */
let machine: MachineSettings = loadMachine(localStorage);
// Everything that depends on the printer follows this from the start.
setPrinter(machine.printer);
/** Preview options; not part of the design. */
const boxView = { showClosed: false, showDimensions: true, wireframe: false };

/** The open design's name and, once it has been saved to the library, its file there. */
const design = { name: '', libraryId: null as string | null };
/** Changes whenever another design takes the place of the open one. */
let designToken = 0;

/** What undo and redo restore. */
interface Snapshot {
  params: BoxParams;
  name: string;
}
const history = new History<Snapshot>({ params: { ...boxParams }, name: '' });

const scene = new PreviewScene(element('viewport'));
const infoEl = element('info');
const exportButton = element<HTMLButtonElement>('export-button');
const export3mfButton = element<HTMLButtonElement>('export-3mf-button');
const exportStatus = element('export-status');
const exportHint = element('export-hint');

const loadInput = element<HTMLInputElement>('load-input');
const appStatus = element('app-status');
const statsEl = element('stats');
const noticesEl = element('notices');
const nameInput = element<HTMLInputElement>('design-name');
nameInput.placeholder = LIBRARY.namePlaceholder;
nameInput.setAttribute('aria-label', LIBRARY.nameLabel);

startAnalytics();
document.title = APP_NAME;
document.documentElement.lang = LANGUAGE;
element('app-name').replaceChildren(createWordmark());
element('details').querySelector('summary')!.textContent = BOX.summary.details;
exportButton.textContent = EXPORT.button;
exportButton.title = EXPORT.buttonTitle;
export3mfButton.textContent = EXPORT.button3mf;
export3mfButton.title = EXPORT.button3mfTitle;

// The keys keep the app's former name as their prefix, so the design and colours
// saved before the rename are still found.
const BOX_AUTOSAVE_KEY = 'vase-generator:last-box';
const COLOR_KEY = 'vase-generator:colors';
const LIBRARY_ID_KEY = 'vase-generator:library-id';

function store(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage may be unavailable (private mode, quota); the app works without it.
  }
}

function stored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** The colour name chosen for each filament; remembered between visits. */
const chosenColors: Partial<Record<Material, string>> = (() => {
  try {
    const parsed: unknown = JSON.parse(stored(COLOR_KEY) ?? '{}');
    return typeof parsed === 'object' && parsed !== null ? (parsed as Partial<Record<Material, string>>) : {};
  } catch {
    return {};
  }
})();

let shownColorKey = '';
/** Wall thickness of the open box, for how see-through a translucent colour looks. */
let shownWall = 1.6;

/** The colour shown for a filament: the one the user picked, or a light neutral one. */
function colorOf(material: Material): FilamentColor | undefined {
  const { colors } = getFilament(material);
  // Until the user picks one, start from a light neutral colour: it shows the shape best.
  return (
    colors.find((c) => c.name === chosenColors[material]) ??
    colors.find((c) => /\bgr[ae]y$|silver|birch/i.test(c.name)) ??
    colors[0]
  );
}

/** Shows the colour swatches of a filament and applies the chosen colour to the preview. */
function showColors(material: Material, wall: number): void {
  const profile = getFilament(material);
  const chosen = colorOf(material);
  if (!chosen) return;
  // A see-through colour looks more solid the thicker the wall, so this follows the wall.
  scene.setFilament(chosen.hex, profile.roughness, wallOpacity(profile, chosen, wall));
  const key = `${material}/${chosen.name}`;
  if (key === shownColorKey) return;
  shownColorKey = key;

  const title = document.createElement('p');
  title.className = 'color-name';
  title.textContent = `${COLOR.label}: ${chosen.name}`;
  const swatches = document.createElement('div');
  swatches.className = 'swatches';
  for (const color of profile.colors) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'swatch';
    button.style.background = color.hex;
    button.title = color.name;
    button.setAttribute('aria-label', color.name);
    button.setAttribute('aria-pressed', String(color.name === chosen.name));
    button.addEventListener('click', () => {
      chosenColors[material] = color.name;
      store(COLOR_KEY, JSON.stringify(chosenColors));
      showColors(material, shownWall);
    });
    swatches.append(button);
  }
  title.title = COLOR.note;
  panel.colorHost.replaceChildren(title, swatches);
}

/** One line of the details list: label, value and an optional small note under the value. */
type InfoRow = [label: string, value: string, note?: string];

interface InfoSection {
  title: string;
  rows: InfoRow[];
}

/** Fills the "details" disclosure with titled groups of rows. */
function fillInfo(sections: InfoSection[]): void {
  infoEl.replaceChildren();
  for (const section of sections) {
    const title = document.createElement('h3');
    title.textContent = section.title;
    const list = document.createElement('dl');
    for (const [label, value, note] of section.rows) {
      const dt = document.createElement('dt');
      dt.textContent = label;
      const dd = document.createElement('dd');
      dd.textContent = value;
      list.append(dt, dd);
      if (note) {
        const small = document.createElement('dd');
        small.className = 'note';
        small.textContent = note;
        list.append(small);
      }
    }
    infoEl.append(title, list);
  }
}

/** The always-visible summary: the closed size and the three print estimates. */
function fillStats(sizeLabelText: string, sizeText: string, stats: [label: string, value: string][]): void {
  const size = document.createElement('div');
  size.className = 'stat-size';
  const sizeLabel = document.createElement('span');
  sizeLabel.textContent = sizeLabelText;
  const sizeValue = document.createElement('strong');
  sizeValue.textContent = sizeText;
  size.append(sizeLabel, sizeValue);

  const row = document.createElement('dl');
  row.className = 'stat-row';
  for (const [label, value] of stats) {
    const item = document.createElement('div');
    const dt = document.createElement('dt');
    dt.textContent = label;
    const dd = document.createElement('dd');
    dd.textContent = value;
    item.append(dt, dd);
    row.append(item);
  }
  statsEl.replaceChildren(size, row);
}

/** Problems that do not belong to a single control, plus a pointer to those that do. */
function fillNotices(general: string[], fieldWarnings: number): void {
  noticesEl.replaceChildren();
  for (const text of general) {
    const item = document.createElement('p');
    item.className = 'notice';
    item.textContent = text;
    noticesEl.append(item);
  }
  if (fieldWarnings > 0) {
    const link = document.createElement('button');
    link.type = 'button';
    link.className = 'notice notice-link';
    link.textContent = BOX.summary.fieldNotices(fieldWarnings);
    // Jump to the first control that has a warning.
    link.addEventListener('click', () => {
      document.querySelector('#panel .field.has-warning')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    noticesEl.append(link);
  }
}

/** A volume in mm³ as millilitres, or litres from one litre up. */
function formatCapacity(mm3: number): string {
  const ml = mm3 / 1000;
  if (ml >= 1000) return `${fmt(ml / 1000, 2)} l`;
  return `${fmt(ml, ml < 10 ? 1 : 0)} ml`;
}

const duration = (seconds: number): string =>
  INFO.duration(Math.floor(seconds / 3600), Math.round((seconds % 3600) / 60));

function regenerate(): void {
  const { params: valid, adjusted } = validateBoxParams(boxParams);
  shownWall = valid.wall;
  showColors(valid.material, valid.wall);
  const fuzzy = fuzzySkin(valid.surface);
  scene.setGrain(fuzzy?.previewStrength ?? 0);
  const result = generateBox(valid);
  const bounds = boundingBox(result.mesh);
  const volume = { width: machine.buildWidth, depth: machine.buildDepth, height: machine.buildHeight };
  const fits = fitsBuildVolume(bounds, volume);
  // The closed view is for looking only; sizes, fit and exports use the print layout.
  // The scene poses the pieces itself, so it always gets the print layout.
  const piece = (id: BoxPiece['id']): BoxPiece | undefined => result.pieces.find((item) => item.id === id);
  const body = piece('body') as BoxPiece;
  const lid = piece('lid');
  const insert = piece('divider');
  shownPieces = boxView.showClosed ? [] : result.pieces.map((item) => item.id);
  const shownHeight = boxView.showClosed ? result.assembly.closedHeight : bounds.sizeZ;
  const { divider: insertPlace } = result.assembly;
  scene.setModel(
    {
      body: body.mesh,
      lid: lid?.mesh ?? null,
      ...result.assembly,
      divider: insert && insertPlace ? { mesh: insert.mesh, ...insertPlace } : null,
    },
    shownHeight,
  );
  scene.setClosed(boxView.showClosed);
  const shownParts = boxView.showClosed ? generateBox(valid, 'closed').parts : result.parts;
  lastLayout = result.layout;
  scene.setDimensions(
    boxView.showDimensions ? shownParts : null,
    boxView.showClosed ? [] : wallHandles(result),
    boxView.showClosed ? [] : compartmentNotes(result, valid.dividerWall),
  );
  scene.setBuildVolume(volume, fits);

  const nozzle = NOZZLES[machine.nozzle];
  const material = getFilament(valid.material);
  // Walls and floors this thin print solid, so the plastic volume is the body volume.
  const massG = (result.volumeMm3 / 1000) * valid.filamentDensity;
  const lengthM = result.volumeMm3 / (Math.PI * (FILAMENT_DIAMETER / 2) ** 2) / 1000;
  const seconds = estimateSolidPrintTime(result.volumeMm3, bounds.sizeZ, {
    lineWidth: nozzle.lineWidth,
    layerHeight: valid.layerHeight,
    maxFlow: maxFlow(valid.material, machine.nozzle),
    wallSpeed: nozzle.wallSpeed,
    outerWallSpeed: valid.quality === 'fine' ? FINE_OUTER_WALL_SPEED : undefined,
    minLayerTime: material.minLayerTimeS,
    prepareTime: PRINTER.prepareTimeS,
  });

  const { layout } = result;
  const size = (s: { width: number; depth: number; height: number }): string =>
    `${fmt(s.width)} × ${fmt(s.depth)} × ${fmt(s.height)} mm`;
  // The requested size is shown next to the row it applies to whenever the built
  // size differs from it (grid snapping, or a cavity clamped to its minimum).
  const requested = `${fmt(valid.innerWidth)} × ${fmt(valid.innerDepth)} × ${fmt(valid.innerHeight)}`;
  const outerMode = valid.dimensionMode === 'outer';
  const built = outerMode ? layout.closed : layout.inner;
  const differs =
    Math.abs(built.width - valid.innerWidth) > 1e-6 ||
    Math.abs(built.depth - valid.innerDepth) > 1e-6 ||
    Math.abs(built.height - valid.innerHeight) > 1e-6;
  const recommendation = recommendThickness(layout.closed, nozzle.lineWidth, valid.layerHeight, valid.flushLid);
  const requestedNote = differs ? BOX.info.requested(requested) : undefined;
  const sections: InfoSection[] = [
    {
      title: BOX.info.sizes,
      rows: [
        [BOX.info.inner, size(layout.inner), outerMode ? undefined : requestedNote],
        [BOX.info.capacity, formatCapacity(layout.capacityMm3)],
        [layout.hasLid ? BOX.info.closed : BOX.info.outer, size(layout.closed), outerMode ? requestedNote : undefined],
        ...(layout.hasLid
          ? ([
              [BOX.info.body, size(layout.body)],
              [BOX.info.lid, size(layout.lid)],
            ] as InfoRow[])
          : []),
        [BOX.info.plate, `${fmt(bounds.sizeX)} × ${fmt(bounds.sizeY)} mm`],
      ],
    },
    {
      title: BOX.info.structure,
      rows: [
        [BOX.info.bodyWall, `${fmt(layout.bodyWall, 2)} mm`],
        ...(layout.hasLid
          ? ([
              [BOX.info.snap, `${fmt(layout.interference, 2)} mm`, BOX.info.sides(layout.ridgeSides)],
              [BOX.info.groove, `${fmt(layout.grooveDepth, 2)} mm`],
              [BOX.info.strain, `${fmt(layout.strain * 100)} %`],
            ] as InfoRow[])
          : []),
      ],
    },
    ...(layout.divider
      ? [
          {
            title: BOX.info.dividers,
            rows: [
              [BOX.info.compartments, BOX.info.compartmentCount(layout.divider.columns, layout.divider.rows)],
              [
                BOX.info.compartmentSize,
                `${fmt(layout.divider.compartment.width)} × ${fmt(layout.divider.compartment.depth)} × ${fmt(layout.divider.size.height)} mm`,
              ],
              ...(layout.divider.fixed ? [] : ([[BOX.info.divider, size(layout.divider.size)]] as InfoRow[])),
            ] as InfoRow[],
          },
        ]
      : []),
    {
      title: BOX.info.printing,
      rows: [
        [INFO.filament, INFO.filamentValue(fmt(massG, 0), fmt(lengthM))],
        [INFO.cost, `${fmt((massG / 1000) * valid.filamentPrice, 2)} €`],
        [INFO.printTime, duration(seconds)],
      ],
    },
  ];

  // Problems go where they can be fixed: under the control they concern. Only
  // those without a single cause are listed in the summary.
  const notices: string[] = [];
  const messages: Record<string, FieldMessage> = {};
  const warn = (key: BoxKey, text: string): void => {
    // The first warning on a control wins; one line under a control is enough.
    messages[key] ??= { text, tone: 'warning' };
  };
  if (!fits) {
    notices.push(
      WARNINGS.buildVolume(
        `${fmt(bounds.sizeX, 0)} × ${fmt(bounds.sizeY, 0)} × ${fmt(bounds.sizeZ, 0)}`,
        `${fmt(machine.buildWidth, 0)} × ${fmt(machine.buildDepth, 0)} × ${fmt(machine.buildHeight, 0)}`,
      ),
    );
  }
  // The snap is the lid's business; a tray has none to warn about.
  if (layout.hasLid) {
    if (valid.snapDepth <= valid.clearance) warn('snapDepth', BOX.warnings.looseSnap);
    else if (layout.ridgeSides === 0) notices.push(BOX.warnings.noSnap);
    else if (layout.ridgeSides === 2) notices.push(BOX.warnings.snapOnTwo);
  }
  if (valid.wall < 2 * nozzle.lineWidth - 1e-9) {
    warn('wall', BOX.warnings.thinWall(fmt(valid.wall), fmt(2 * nozzle.lineWidth, 2)));
  }
  if (layout.ridgeSides > 0 && layout.catchDepth < valid.snapDepth - 1e-9) {
    warn('wall', BOX.warnings.catchReduced(fmt(layout.catchDepth, 2)));
  }
  // PETG bends further than PLA before it cracks or fatigues.
  const strainLimit = material.type === 'PETG' ? 0.045 : 0.03;
  if (layout.hasLid && layout.strain > strainLimit) {
    warn('snapDepth', BOX.warnings.highStrain(fmt(layout.strain * 100), fmt(strainLimit * 100), material.type));
  }
  const diameter = nozzleDiameter(machine.nozzle);
  if (valid.layerHeight > diameter * 0.8 + 1e-9) {
    warn('layerHeight', WARNINGS.layerHeight(fmt(valid.layerHeight, 2), fmt(diameter)));
  }
  if (!supportsNozzle(valid.material, machine.nozzle)) {
    warn('material', WARNINGS.nozzleUnsupported(material.label, fmt(diameter)));
  }
  // Text that does not fit is left out, and so is a character the typeface lacks.
  if (layout.hasLid && valid.lidText.trim() !== '') {
    const missing = missingGlyphs(valid.lidText.trim());
    if (!layout.lidText) warn('lidText', BOX.warnings.textOmitted);
    else if (missing.length > 0) warn('lidText', BOX.warnings.textMissing(missing.join(' ')));
  }
  // A small lid gets a smaller hole than asked for, or none.
  if (layout.hasLid && valid.fingerHole) {
    if (layout.fingerHole === 0) warn('fingerHole', BOX.warnings.holeOmitted);
    else if (layout.fingerHole < valid.fingerHoleDiameter - 1e-6) {
      warn('fingerHoleDiameter', BOX.warnings.holeReduced(fmt(layout.fingerHole)));
    }
  }
  // Compartments narrower than a finger are a sign of too many dividers.
  if (layout.divider) {
    const { compartment, columns, rows } = layout.divider;
    if (columns > 1 && compartment.width < MIN_COMPARTMENT) {
      warn('dividerColumns', BOX.warnings.smallCompartment(fmt(Math.max(0, compartment.width))));
    }
    if (rows > 1 && compartment.depth < MIN_COMPARTMENT) {
      warn('dividerRows', BOX.warnings.smallCompartment(fmt(Math.max(0, compartment.depth))));
    }
  }
  if (adjusted.length > 0) notices.push(WARNINGS.paramsAdjusted);
  const fieldWarnings = Object.keys(messages).length;

  // Where nothing is wrong, the thickness controls suggest the recommended value.
  const suggest = (key: 'wall' | 'floor', value: number, detail: string): void => {
    if (messages[key] || Math.abs(valid[key] - value) < 1e-6) return;
    messages[key] = {
      text: BOX.summary.recommended(fmt(value), detail),
      tone: 'hint',
      action: { label: BOX.summary.apply, run: () => applyRecommendation(key, value) },
    };
  };
  // Walls moved by hand can be put back at equal distances.
  if (layout.divider?.custom) {
    const key = layout.divider.columns > 1 ? 'dividerColumns' : 'dividerRows';
    messages[key] ??= {
      text: BOX.help.unevenCompartments,
      tone: 'hint',
      action: { label: BOX.help.evenOut, run: evenOutCompartments },
    };
  }
  suggest('wall', recommendation.wall, BOX.info.lines(recommendation.lines));
  suggest('floor', recommendation.floor, BOX.info.layers(recommendation.layers));

  panel.setMessages(messages);
  panel.setSectionNote(
    'dividers',
    layout.divider
      ? (layout.divider.custom ? BOX.dividerNoteUneven : BOX.dividerNote)(
          layout.divider.columns,
          layout.divider.rows,
          `${fmt(layout.divider.compartment.width)} × ${fmt(layout.divider.compartment.depth)}`,
        )
      : '',
  );
  panel.setSectionNote('size', differs ? BOX.summary.sizeNote(size(layout.inner).replace(' mm', ''), size(layout.closed).replace(' mm', '')) : '');
  fillInfo(sections);
  fillStats(layout.hasLid ? BOX.summary.closed : BOX.summary.open, size(layout.closed), [
    [BOX.summary.capacity, formatCapacity(layout.capacityMm3)],
    [BOX.summary.filament, `${fmt(massG, 0)} g`],
    [BOX.summary.cost, `${fmt((massG / 1000) * valid.filamentPrice, 2)} €`],
    [BOX.summary.time, duration(seconds)],
  ]);
  fillNotices(notices, fieldWarnings);

  const hints = [BOX.hint3mf, BOX.exportHint];
  if (fuzzy) hints.push(BOX.fuzzyHint(fmt(fuzzy.thickness)));
  if (fuzzy || valid.quality === 'fine') hints.push(BOX.fuzzyStl);
  exportHint.textContent = hints.join(' ');
  designChanged(valid);
}

/**
 * Called whenever the open design may have changed: remembers it for the next
 * visit, notes it for undo and, if it is in the library, saves it there shortly.
 */
function designChanged(valid: BoxParams): void {
  store(BOX_AUTOSAVE_KEY, serializeDesign(valid, design.name));
  store(LIBRARY_ID_KEY, design.libraryId ?? '');
  history.record({ params: valid, name: design.name }, performance.now());
  if (design.libraryId) scheduleLibrarySave();
}

// Coalesce slider events: at most one regeneration per animation frame.
let pending = false;
function scheduleRegenerate(): void {
  if (pending) return;
  pending = true;
  requestAnimationFrame(() => {
    pending = false;
    regenerate();
  });
}

function download(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Everything an export needs from the tool. */
interface ExportJob {
  /** Everything in one mesh, for the STL. */
  mesh: MeshData;
  /** Body and lid as separate objects, for the 3MF project. */
  parts: ModelPart[];
  /** File name without extension. */
  baseName: string;
  print: PrintJob;
}

function buildExportJob(): ExportJob {
  const { params: valid } = validateBoxParams(boxParams);
  const result = generateBox(valid);
  const baseName = boxFileBase(valid, design.name);
  return {
    mesh: result.mesh,
    parts: result.pieces.map((piece) => ({ name: `${baseName}_${BOX.partNames[piece.id]}`, mesh: piece.mesh })),
    baseName,
    print: printJobFor(valid),
  };
}

/** The print settings of a box on the owner's printer. */
function printJobFor(valid: BoxParams): PrintJob {
  return {
    nozzle: machine.nozzle,
    filament: filamentExport(valid.material, machine.nozzle, colorOf(valid.material)?.hex ?? null),
    layerHeight: valid.layerHeight,
    outerWallSpeed: valid.quality === 'fine' ? FINE_OUTER_WALL_SPEED : null,
    fuzzySkin: fuzzySkin(valid.surface),
    buildWidth: machine.buildWidth,
    buildDepth: machine.buildDepth,
    plate: machine.plate,
  };
}

function exportStl(): void {
  exportButton.disabled = true;
  exportStatus.textContent = EXPORT.working;
  // Yield once so the status text paints before the file is built.
  setTimeout(() => {
    try {
      const { mesh, baseName } = buildExportJob();
      const buffer = encodeBinaryStl(mesh);
      const name = `${baseName}.stl`;
      download(new Blob([buffer], { type: 'model/stl' }), name);
      track('export_stl');
      exportStatus.textContent = EXPORT.done(
        name,
        (mesh.indices.length / 3).toLocaleString(LOCALE),
        fmt(buffer.byteLength / 1e6),
      );
    } catch (error) {
      console.error(error);
      exportStatus.textContent = EXPORT.failed;
    } finally {
      exportButton.disabled = false;
    }
  }, 30);
}

/** The settings templates, one file per printer; only the chosen printer's is downloaded. */
const TEMPLATE_FILES = import.meta.glob<{ default: unknown }>('./printer/templates/*.json');

async function export3mf(): Promise<void> {
  export3mfButton.disabled = true;
  exportStatus.textContent = EXPORT.working3mf;
  try {
    // The settings templates and the exporter are only needed here, so load them lazily.
    const loadTemplates = TEMPLATE_FILES[`./printer/templates/${machine.printer}.json`];
    if (!loadTemplates) throw new Error(`No settings templates for printer ${machine.printer}`);
    const [{ encodeBambu3mf }, templates] = await Promise.all([import('./export/threemf'), loadTemplates()]);
    const { mesh, parts, baseName, print } = buildExportJob();
    const name = `${baseName}.3mf`;
    const bytes = await encodeBambu3mf(parts, print, templates.default as unknown as ProjectSettingsTemplates, baseName);
    download(new Blob([bytes as BlobPart], { type: 'model/3mf' }), name);
    track('export_3mf');
    exportStatus.textContent = EXPORT.done(
      name,
      (mesh.indices.length / 3).toLocaleString(LOCALE),
      fmt(bytes.byteLength / 1e6),
    );
  } catch (error) {
    console.error(error);
    const unsupported = error instanceof Error && error.name === 'UnsupportedCombinationError';
    exportStatus.textContent = unsupported ? EXPORT.unsupported3mf : EXPORT.failed;
  } finally {
    export3mfButton.disabled = false;
  }
}

/** Downloads the design as a file, for keeping or sending outside the library. */
function saveDesignFile(): void {
  const { params: valid } = validateBoxParams(boxParams);
  const name = `${boxFileBase(valid, design.name)}.json`;
  download(new Blob([serializeDesign(valid, design.name)], { type: 'application/json' }), name);
  track('save_file');
  appStatus.textContent = DESIGN.saved(name);
}

/**
 * Puts another design in place of the open one: a new box, or one opened from the
 * library (`id` is its file there) or from a file. Undo starts over.
 */
function replaceDesign(params: BoxParams, name: string, id: string | null): void {
  flushLibrarySave();
  designToken++;
  Object.assign(boxParams, params);
  design.name = name;
  design.libraryId = id;
  nameInput.value = name;
  const { params: valid } = validateBoxParams(boxParams);
  // What was just read from the library needs no saving until it changes.
  if (id) lastSaved = { id, text: serializeDesign(valid, name) };
  history.reset({ params: valid, name });
  panel.refresh();
  regenerate();
  // Another box may be much larger or smaller than the one it replaces.
  scene.fit();
}

/** Copies a link that opens this design to the clipboard. */
async function copyShareLink(): Promise<void> {
  const { params: valid } = validateBoxParams(boxParams);
  const link = `${location.origin}${location.pathname}#${encodeShare(valid, design.name)}`;
  try {
    await navigator.clipboard.writeText(link);
    appStatus.textContent = DESIGN.linkCopied;
    track('share_link');
  } catch {
    // No clipboard access (an insecure page, or permission refused): show it for copying by hand.
    window.prompt(DESIGN.linkPrompt, link);
  }
}

/**
 * Opens the design carried by the page's address, if there is one, and takes it out
 * of the address so a reload does not open it again over later changes.
 */
function openSharedDesign(): boolean {
  const shared = decodeShare(location.hash);
  if (!shared) return false;
  window.history.replaceState(null, '', location.pathname + location.search);
  // A box from a link is not in the library until it is saved there.
  replaceDesign(shared.params, shared.name, null);
  appStatus.textContent = DESIGN.linkOpened;
  return true;
}

// ---------- Library ----------

const library = new Library();
/** Saves run one after another, in the order they were asked for. */
let libraryQueue: Promise<void> = Promise.resolve();
let librarySaveTimer = 0;
/** The last document written to or read from the library, to skip writes that change nothing. */
let lastSaved = { id: '', text: '' };
const LIBRARY_SAVE_DELAY_MS = 800;

/** Outer size of the closed box as text, e.g. "60 × 40 × 30". */
function closedSizeText(valid: BoxParams): string {
  const inner = resolveInnerSize(valid);
  const extra = boxOverhead(valid);
  const n = (value: number): string => value.toLocaleString(LOCALE, { maximumFractionDigits: 1 });
  return `${n(inner.width + extra.width)} × ${n(inner.depth + extra.depth)} × ${n(inner.height + extra.height)}`;
}

/**
 * Saves the open design to the library. `interactive` saves (from the menu) may ask
 * for access to the folder and report what happened; the automatic ones stay quiet.
 * A box without a name gets one from its size, and a name that is already taken by
 * another box gets a number after it. Changing the name renames the file.
 */
function queueLibrarySave(interactive: boolean): void {
  clearTimeout(librarySaveTimer);
  librarySaveTimer = 0;
  // Everything is captured now: the design may be replaced before the save runs.
  const { params: valid } = validateBoxParams(boxParams);
  const typedName = design.name;
  const wantedName = cleanName(typedName) || LIBRARY.defaultName(closedSizeText(valid));
  const token = designToken;
  const idAtStart = design.libraryId;
  // Asked for right away, while the click or key press still counts as the user's.
  const access = interactive ? library.access() : library.ready();
  libraryQueue = libraryQueue
    .then(async () => {
      const target = await access;
      if (!target) {
        appStatus.textContent = interactive ? LIBRARY.noAccess : LIBRARY.waitingAccess;
        return;
      }
      const previousId = token === designToken ? design.libraryId : idAtStart;
      let name = wantedName;
      let id = libraryId(name);
      if (id !== previousId) {
        const taken = (await target.list()).map((file) => file.id).filter((other) => other !== previousId);
        name = uniqueName(name, taken);
        id = libraryId(name);
      }
      const text = serializeDesign(valid, name);
      if (id !== previousId || id !== lastSaved.id || text !== lastSaved.text) {
        const renamed = previousId !== null && previousId !== id;
        // Where file names ignore case, the old and the new name can be the same
        // file: then the old one has to go first.
        const sameFile = renamed && previousId.toLowerCase() === id.toLowerCase();
        if (sameFile) await target.remove(previousId);
        await target.write(id, text);
        if (renamed && !sameFile) await target.remove(previousId).catch(() => undefined);
        lastSaved = { id, text };
      }
      if (token === designToken) {
        design.libraryId = id;
        store(LIBRARY_ID_KEY, id);
        // Show the name the box was given, unless the user has typed another meanwhile.
        if (design.name === typedName && design.name !== name) {
          design.name = name;
          nameInput.value = name;
          store(BOX_AUTOSAVE_KEY, serializeDesign(valid, name));
        }
      }
      if (interactive) {
        appStatus.textContent = LIBRARY.saved(name);
        track('save_library');
      }
    })
    .catch((error: unknown) => {
      console.error(error);
      appStatus.textContent = LIBRARY.saveFailed;
    });
}

function scheduleLibrarySave(): void {
  clearTimeout(librarySaveTimer);
  librarySaveTimer = window.setTimeout(() => queueLibrarySave(false), LIBRARY_SAVE_DELAY_MS);
}

/** Saves right away if an automatic save is waiting, e.g. before another design opens. */
function flushLibrarySave(): void {
  if (librarySaveTimer) queueLibrarySave(false);
}

/** The designs found by the last look at the library, by file name. */
const libraryDesigns = new Map<string, { name: string; params: BoxParams }>();

async function loadLibrary(): Promise<LibraryCard[]> {
  const access = library.access();
  flushLibrarySave();
  await libraryQueue;
  const source = await access;
  if (!source) throw new Error('No access to the library folder');
  const files = (await source.list()).sort((a, b) => b.modified - a.modified);
  libraryDesigns.clear();
  const cards: LibraryCard[] = [];
  for (const file of files) {
    // Other JSON files in the folder are simply not shown.
    const parsed = parseBoxDesign(file.text);
    if (!parsed) continue;
    const { params } = parsed;
    const name = parsed.name || file.id.replace(/\.json$/i, '');
    libraryDesigns.set(file.id, { name, params });
    cards.push({
      id: file.id,
      name,
      size: `${closedSizeText(params)} mm`,
      current: file.id === design.libraryId,
      picture: () => boxPicture(params),
    });
  }
  return cards;
}

/** A picture of a box, closed, in its filament's colour. */
function boxPicture(params: BoxParams): string {
  return renderThumbnail(generateBox(params, 'closed').mesh, {
    color: colorOf(params.material)?.hex ?? '#c4cad3',
    roughness: getFilament(params.material).roughness,
    opacity: wallOpacity(getFilament(params.material), colorOf(params.material), params.wall),
    width: 220,
    height: 165,
  });
}

/** A ready-made box with the user's own filament and print settings. */
function presetBox(preset: Preset): BoxParams {
  const base = newBoxParams(boxDefaults);
  base.filamentPrice = priceOf(base.material, filamentPrices);
  return validateBoxParams(presetParams(preset, base)).params;
}

function presetCards(): LibraryCard[] {
  return PRESETS.map((preset) => {
    const params = presetBox(preset);
    return {
      id: preset.id,
      name: PRESET_NAMES[preset.id],
      size: `${closedSizeText(params)} mm`,
      current: false,
      picture: () => boxPicture(params),
    };
  });
}

/** Gap between boxes laid out together on the plate, mm. */
const PLATE_GAP = 8;

/**
 * Exports the chosen boxes of the library as one project: each box's print layout
 * is a block, and the blocks are set in rows on the plate. The print settings are
 * those of the first box; a project has one set.
 */
async function exportPlate(ids: string[]): Promise<void> {
  const chosen = ids.flatMap((id) => {
    const found = libraryDesigns.get(id);
    return found ? [found] : [];
  });
  if (chosen.length === 0) return;
  const results = chosen.map((item) => ({ ...item, result: generateBox(item.params) }));
  const boxes = results.map(({ result }) => aabbOf(result.mesh.positions));
  const layout = packBlocks(
    boxes.map((box) => ({ width: box.max[0] - box.min[0], depth: box.max[1] - box.min[1] })),
    { width: machine.buildWidth, depth: machine.buildDepth },
    PLATE_GAP,
  );
  const parts: ModelPart[] = [];
  results.forEach(({ name, params, result }, k) => {
    // Move the box's own layout so its middle lands on its place on the plate.
    const dx = layout.centres[k].x - (boxes[k].min[0] + boxes[k].max[0]) / 2;
    const dy = layout.centres[k].y - (boxes[k].min[1] + boxes[k].max[1]) / 2;
    const base = boxFileBase(params, name);
    for (const piece of result.pieces) {
      const positions = new Float32Array(piece.mesh.positions);
      for (let v = 0; v < positions.length; v += 3) {
        positions[v] += dx;
        positions[v + 1] += dy;
      }
      parts.push({ name: `${base}_${BOX.partNames[piece.id]}`, mesh: { positions, indices: piece.mesh.indices } });
    }
  });
  const first = chosen[0];
  const loadTemplates = TEMPLATE_FILES[`./printer/templates/${machine.printer}.json`];
  if (!loadTemplates) throw new Error(`No settings templates for printer ${machine.printer}`);
  const [{ encodeBambu3mf }, templates] = await Promise.all([import('./export/threemf'), loadTemplates()]);
  const title = `bamboox_${chosen.length}`;
  const bytes = await encodeBambu3mf(
    parts,
    printJobFor(first.params),
    templates.default as unknown as ProjectSettingsTemplates,
    title,
  );
  const fileName = `${title}.3mf`;
  download(new Blob([bytes as BlobPart], { type: 'model/3mf' }), fileName);
  track('export_plate');
  const done = layout.fits ? LIBRARY.plateDone : LIBRARY.plateOverflow;
  appStatus.textContent = `${done(chosen.length, fileName)} ${LIBRARY.plateSettings(first.name)}`;
}

function libraryLocation(): string {
  const { kind, label } = library.info;
  return kind === 'folder' ? LIBRARY.inFolder(label) : LIBRARY.inBrowser;
}

const libraryView = createLibraryView(element<HTMLDialogElement>('library'), {
  load: loadLibrary,
  location: libraryLocation,
  open: (id) => {
    const found = libraryDesigns.get(id);
    if (!found) return;
    replaceDesign(found.params, found.name, id);
    appStatus.textContent = LIBRARY.opened(found.name);
  },
  remove: async (id) => {
    const target = await library.access();
    if (!target) throw new Error('No access to the library folder');
    await target.remove(id);
    // The open box stays open; it is just no longer in the library.
    if (id === design.libraryId) {
      clearTimeout(librarySaveTimer);
      librarySaveTimer = 0;
      design.libraryId = null;
      store(LIBRARY_ID_KEY, '');
    }
  },
  openFile: () => loadInput.click(),
  presets: presetCards,
  openPreset: (id) => {
    const preset = PRESETS.find((item) => item.id === id);
    if (!preset) return;
    const name = PRESET_NAMES[preset.id];
    replaceDesign(presetBox(preset), name, null);
    appStatus.textContent = LIBRARY.opened(name);
    track('open_preset');
  },
  exportSelected: exportPlate,
});

// ---------- Undo ----------

function showSnapshot(snapshot: Snapshot | null, nothing: string): void {
  if (!snapshot) {
    appStatus.textContent = nothing;
    return;
  }
  Object.assign(boxParams, snapshot.params);
  design.name = snapshot.name;
  nameInput.value = snapshot.name;
  panel.refresh();
  regenerate();
  appStatus.textContent = '';
}

nameInput.addEventListener('change', () => {
  design.name = cleanName(nameInput.value);
  nameInput.value = design.name;
  designChanged(validateBoxParams(boxParams).params);
});
nameInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') nameInput.blur();
});

async function loadDesign(file: File): Promise<void> {
  // Null for anything that is not a box design, including files of other tools.
  const box = parseBoxDesign(await file.text());
  if (!box) {
    appStatus.textContent = DESIGN.invalid(file.name);
    return;
  }
  // A file from outside is not in the library until it is saved there.
  replaceDesign(box.params, box.name, null);
  appStatus.textContent = box.adjusted.length > 0 ? DESIGN.loadedAdjusted(file.name) : DESIGN.loaded(file.name);
}

/** Puts the dividing walls back at equal distances. */
function evenOutCompartments(): void {
  boxParams.dividerColumnSplits = [];
  boxParams.dividerRowSplits = [];
  regenerate();
}

/** Sets the wall or the floor to its recommended thickness. */
function applyRecommendation(key: 'wall' | 'floor', value: number): void {
  boxParams[key] = snapToSpec(value, BOX_SPEC[key]);
  panel.refresh();
  regenerate();
}

/** Below this a compartment is too narrow to be of use, mm. A slot for a screwdriver bit is under 8. */
const MIN_COMPARTMENT = 5;

const SIZE_KEYS = ['innerWidth', 'innerDepth', 'innerHeight'] as const;

/**
 * Switching between inner and outer dimensions keeps the box as it is: the three
 * size values are converted to the same box measured the other way.
 */
function convertDimensions(): void {
  const { params: valid } = validateBoxParams(boxParams);
  // The cavity as it was built before the switch.
  const previous = resolveInnerSize({ ...valid, dimensionMode: valid.dimensionMode === 'outer' ? 'inner' : 'outer' });
  const extra = boxOverhead(valid);
  const cavity = [previous.width, previous.depth, previous.height];
  const over = [extra.width, extra.depth, extra.height];
  SIZE_KEYS.forEach((key, k) => {
    const value = valid.dimensionMode === 'outer' ? cavity[k] + over[k] : cavity[k];
    boxParams[key] = snapToSpec(value, BOX_SPEC[key]);
  });
}

function applyProfileDefaults(key: BoxKey): void {
  if (key === 'dividerColumns' || key === 'dividerRows') {
    // Another number of compartments starts from an equal split again.
    if (key === 'dividerColumns') boxParams.dividerColumnSplits = [];
    else boxParams.dividerRowSplits = [];
    return;
  }
  if (key === 'dimensionMode') {
    convertDimensions();
  } else if (key === 'quality') {
    boxParams.layerHeight = defaultLayerHeight();
  } else if (key === 'material') {
    boxParams.filamentDensity = getFilament(boxParams.material).density;
    boxParams.filamentPrice = priceOf(boxParams.material, filamentPrices);
  } else {
    return;
  }
  panel.refresh();
}

/** Clamps to a numeric spec's range and rounds to its step. */
function snapToSpec(value: number, spec: { min: number; max: number; step: number }): number {
  const stepped = Math.round(value / spec.step) * spec.step;
  return Number(Math.min(spec.max, Math.max(spec.min, stepped)).toFixed(6));
}

/** Compartments narrower than this get no size label of their own in the preview, mm. */
const MIN_LABELLED_COMPARTMENT = 12;

/** Step of a dragged wall when the dividers do not snap to their grid, mm. */
const WALL_STEP = 0.5;

/** The layout of the box as last generated; the wall handles are dragged against it. */
let lastLayout: BoxLayout | null = null;
/** Where the dragged wall's neighbours stood when the drag started. */
let dragStartWalls: number[] = [];

/**
 * Where the dividing walls are in the print layout: their centre, the height of
 * their top, and which piece they belong to (the body, when they are built in).
 */
function dividerPlace(result: BoxResult): { x: number; y: number; top: number; part: number } | null {
  const { divider } = result.layout;
  if (!divider) return null;
  if (divider.fixed) {
    const part = result.pieces.findIndex((item) => item.id === 'body');
    return { x: result.assembly.bodyX, y: result.assembly.rowY, top: divider.top, part };
  }
  const loose = result.assembly.divider;
  const part = result.pieces.findIndex((item) => item.id === 'divider');
  return loose && part !== -1 ? { x: loose.x, y: loose.y, top: divider.top, part } : null;
}

/** A handle on top of every dividing wall, at the wall's near end. */
function wallHandles(result: BoxResult): WallHandle[] {
  const { divider } = result.layout;
  const place = dividerPlace(result);
  if (!divider || !place) return [];
  const { top, part } = place;
  const handles: WallHandle[] = [];
  divider.columnWalls.forEach((x, index) => {
    // At the front end of the wall, where the camera usually looks from.
    handles.push({ part, axis: 'x', index, value: x, position: [place.x + x, place.y - divider.size.depth / 2, top] });
  });
  divider.rowWalls.forEach((y, index) => {
    // At the left end: the right end is where the insert's depth is measured.
    handles.push({ part, axis: 'y', index, value: y, position: [place.x - divider.size.width / 2, place.y + y, top] });
  });
  return handles;
}

/**
 * The inside size of every compartment, as a label on top of the insert: widths
 * along its front edge, depths along its left edge, between the wall handles.
 */
function compartmentNotes(result: BoxResult, wall: number): DimensionNote[] {
  const { divider, inner } = result.layout;
  const place = dividerPlace(result);
  if (!divider || !place) return [];
  const { top } = place;
  const notes: DimensionNote[] = [];
  const along = (half: number, walls: readonly number[], at: (centre: number) => [number, number, number]): void => {
    if (walls.length === 0) return;
    const sizes = compartmentSizes(half, walls, wall);
    // Narrow compartments leave no room for a label each: the labels would pile up
    // on the handles. Their size is in the section's note in the panel instead.
    if (Math.min(...sizes) < MIN_LABELLED_COMPARTMENT) return;
    sizes.forEach((size, k) => {
      // The first compartment starts at the box's wall, the others at a dividing wall.
      const from = k === 0 ? -half : walls[k - 1] + wall / 2;
      notes.push({ position: at(from + size / 2), value: size });
    });
  };
  along(inner.width / 2, divider.columnWalls, (x) => [place.x + x, place.y - divider.size.depth / 2, top]);
  along(inner.depth / 2, divider.rowWalls, (y) => [place.x - divider.size.width / 2, place.y + y, top]);
  return notes;
}

/** Dragging a wall's handle moves that wall; the others stay where they are. */
function dragWall(drag: DimensionDrag, index: number): void {
  const divider = lastLayout?.divider;
  if (!lastLayout || !divider) return;
  const across = drag.axis === 'x';
  if (drag.phase === 'start') dragStartWalls = [...(across ? divider.columnWalls : divider.rowWalls)];
  if (index >= dragStartWalls.length) return;
  const length = across ? lastLayout.inner.width : lastLayout.inner.depth;
  const walls = [...dragStartWalls];
  // The compartment beside the wall gets a round size: whole steps of the dividers'
  // own grid when that is on, otherwise half millimetres.
  const { params: valid } = validateBoxParams(boxParams);
  const step = valid.dividerGridSnap ? valid.dividerGridSize : WALL_STEP;
  walls[index] = snapWall(length / 2, walls, index, drag.startValue + drag.deltaMm, valid.dividerWall, step);
  // As shares of the inside, so the split follows when the box is resized. The
  // generator keeps every compartment open, whatever is asked for here.
  const shares = walls.map((centre) => Math.min(0.99, Math.max(0.01, (centre + length / 2) / length)));
  if (across) boxParams.dividerColumnSplits = shares;
  else boxParams.dividerRowSplits = shares;
  scheduleRegenerate();
}

/** The pieces the dimension labels belong to, in order; empty while the box is shown closed. */
let shownPieces: BoxPiece['id'][] = [];

/** Outside size along the dragged axis when a dimension drag started. */
let dragStartOuter = 0;

const DRAG_AXES = {
  x: { key: 'innerWidth', size: 'width' },
  y: { key: 'innerDepth', size: 'depth' },
  z: { key: 'innerHeight', size: 'height' },
} as const;

/**
 * Dragging a dimension label in the preview resizes the box along that axis. The
 * drag moves the outside of the box, so it works the same for inner and outer
 * dimensions and follows the grid when grid snapping is on.
 */
function handleDimensionDrag(drag: DimensionDrag): void {
  if (drag.wall !== undefined) {
    dragWall(drag, drag.wall);
    return;
  }
  const draggedPiece = shownPieces[drag.part];
  // The divider insert's height label sets the divider height.
  if (drag.axis === 'z' && draggedPiece === 'divider') {
    const spec = BOX_SPEC.dividerHeight;
    boxParams.dividerHeight = snapToSpec(drag.startValue + drag.deltaMm, spec);
    panel.refresh();
    scheduleRegenerate();
    return;
  }
  // In the print layout the second part is the lid: its height label sets the lid height.
  if (drag.axis === 'z' && draggedPiece === 'lid') {
    const lidSpec = BOX_SPEC.lidHeight;
    const wanted = Math.round((drag.startValue + drag.deltaMm) / lidSpec.step) * lidSpec.step;
    boxParams.lidHeight = Number(Math.min(lidSpec.max, Math.max(lidSpec.min, wanted)).toFixed(6));
    panel.refresh();
    scheduleRegenerate();
    return;
  }
  const { key, size } = DRAG_AXES[drag.axis];
  const { params: valid } = validateBoxParams(boxParams);
  if (drag.phase === 'start') dragStartOuter = resolveInnerSize(valid)[size] + boxOverhead(valid)[size];
  const spec = BOX_SPEC[key];
  const value = draggedSizeValue(valid, size, dragStartOuter, drag.deltaMm, spec.step);
  boxParams[key] = Number(Math.min(spec.max, Math.max(spec.min, value)).toFixed(6));
  panel.refresh();
  scheduleRegenerate();
}
scene.onDimensionDrag = handleDimensionDrag;

const restored = parseBoxDesign(stored(BOX_AUTOSAVE_KEY) ?? '');
if (restored) {
  Object.assign(boxParams, restored.params);
  design.name = restored.name;
  design.libraryId = stored(LIBRARY_ID_KEY) || null;
  nameInput.value = design.name;
}

/** The filaments in the panel's list: the offered ones, plus the open design's own if it is not among them. */
function materialChoices(): { value: string; label: string }[] {
  const offered = offeredFilaments(enabledFilaments);
  const current = getFilament(boxParams.material);
  if (!offered.some((filament) => filament.id === current.id)) offered.unshift(current);
  return offered.map((filament) => ({ value: filament.id, label: filament.label }));
}

const panel = createBoxPanel(
  element('panel'),
  boxParams,
  (key) => {
    applyProfileDefaults(key);
    scheduleRegenerate();
  },
  materialChoices,
);

// On wide screens the sidebar floats over the right edge of the preview as frosted
// glass. Tell the scene how much it covers, so the model stays centred in the rest.
const sidebar = element('sidebar');
const syncSidebarInset = (): void => {
  const overlays = getComputedStyle(sidebar).position === 'absolute';
  scene.setRightInset(overlays ? sidebar.offsetWidth : 0);
};
new ResizeObserver(syncSidebarInset).observe(sidebar);
window.addEventListener('resize', syncSidebarInset);
syncSidebarInset();

// Print layout or closed box: a two-way switch over the preview.
const viewSwitch = segmentedControl<'print' | 'closed'>(
  'view-mode',
  BOX.view.label,
  [
    { value: 'print', label: BOX.view.print },
    { value: 'closed', label: BOX.view.closed },
  ],
  () => (boxView.showClosed ? 'closed' : 'print'),
  (value) => {
    boxView.showClosed = value === 'closed';
    scheduleRegenerate();
  },
);
element('view-switch').append(viewSwitch.element);
viewSwitch.sync();

// Zoom buttons, in the same style, at the other end of the preview.
const zoomControls = element('zoom-controls');
const zoomButton = (label: string, title: string, run: () => void): void => {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.title = title;
  button.setAttribute('aria-label', title);
  button.addEventListener('click', run);
  zoomControls.append(button);
};
zoomButton('−', MENU.zoomOut, () => scene.zoom(-1));
zoomButton('+', MENU.zoomIn, () => scene.zoom(1));
zoomButton(MENU.fit, MENU.fitTitle, () => scene.fit());

exportButton.addEventListener('click', exportStl);
export3mfButton.addEventListener('click', () => void export3mf());
/** The owner's purchase prices; they override the profile's list prices. */
let filamentPrices: PriceOverrides = loadPrices(localStorage);

/** Layer height that goes with the fitted nozzle and the chosen quality. */
function defaultLayerHeight(): number {
  return boxParams.quality === 'fine' ? fineLayerHeight(machine.nozzle) : NOZZLES[machine.nozzle].layerHeight;
}

const settingsDialog = createSettingsDialog(element<HTMLDialogElement>('settings'), {
  getMachine: () => machine,
  onMachine: (next) => {
    const printerChanged = next.printer !== machine.printer;
    const nozzleChanged = next.nozzle !== machine.nozzle;
    // Another printer brings its own build volume.
    machine = printerChanged ? { ...next, ...buildVolumeOf(next.printer) } : next;
    saveMachine(localStorage, machine);
    if (printerChanged) setPrinter(machine.printer);
    // A different nozzle or printer brings its own usual layer height.
    if (nozzleChanged || printerChanged) boxParams.layerHeight = defaultLayerHeight();
    // The filaments on offer depend on the printer too.
    panel.refresh();
    regenerate();
  },
  getBoxDefaults: () => boxDefaults,
  describeDefault: (key, defaults) => {
    const value = defaults[key];
    const spec = BOX_SPEC[key];
    let text: string;
    if (typeof value === 'number') text = value.toLocaleString(LOCALE, { maximumFractionDigits: 2 });
    else if (typeof value === 'boolean') text = value ? SETTINGS.yes : SETTINGS.no;
    else if (key === 'material') text = getFilament(String(value)).label;
    else text = spec.kind === 'enum' ? (ENUM_LABELS[`${key}.${value}`] ?? String(value)) : String(value);
    return `${BOX.params[key]}: ${text}`;
  },
  onSaveDefaults: () => {
    boxDefaults = defaultsFrom(validateBoxParams(boxParams).params);
    saveBoxDefaults(localStorage, boxDefaults);
  },
  onResetDefaults: () => {
    boxDefaults = {};
    saveBoxDefaults(localStorage, boxDefaults);
  },
  getPrices: () => filamentPrices,
  onPrices: (prices) => {
    filamentPrices = prices;
    savePrices(localStorage, prices);
    // The open design follows the price of its filament right away.
    boxParams.filamentPrice = priceOf(boxParams.material, filamentPrices);
    panel.refresh();
    regenerate();
  },
  getPacks: () =>
    VISIBLE_PACKS.map((pack) => ({
      id: pack.id,
      vendor: pack.vendor,
      filaments: pack.filaments.map((filament) => ({
        id: filament.id,
        // The vendor is the group's heading; no need to repeat it on every row.
        label: filament.label.replace(/^(Bambu|Polymaker) /, ''),
        enabled: enabledFilaments.includes(filament.id),
      })),
    })),
  onEnableFilaments: (ids, enabled) => {
    const next = new Set(enabledFilaments);
    for (const id of ids) {
      if (enabled) next.add(id);
      else next.delete(id);
    }
    enabledFilaments = [...next];
    saveEnabledFilaments(localStorage, enabledFilaments);
    panel.refresh();
  },
  getOffered: () => offeredFilaments(enabledFilaments),
  getCustom: () => customFilaments,
  onSaveCustom: (filament) => {
    const exists = customFilaments.some((other) => other.id === filament.id);
    customFilaments = exists
      ? customFilaments.map((other) => (other.id === filament.id ? filament : other))
      : [...customFilaments, filament];
    customFilamentsChanged(`${CUSTOM_PACK_ID}/${filament.id}`);
  },
  onDeleteCustom: (id) => {
    customFilaments = customFilaments.filter((other) => other.id !== id);
    customFilamentsChanged(`${CUSTOM_PACK_ID}/${id}`);
  },
  newCustomId: () => newCustomId(customFilaments),
  getLibrary: () => library.info,
  onChooseFolder: async () => {
    flushLibrarySave();
    await libraryQueue;
    const copied = await library.chooseFolder();
    if (copied === null) return;
    libraryMoved(copied);
  },
  onUseBrowser: async () => {
    flushLibrarySave();
    await libraryQueue;
    libraryMoved(await library.useBrowser());
  },
});

/** Stores the user's own filaments and brings the open design up to date with them. */
function customFilamentsChanged(changedId: string): void {
  saveCustomFilaments(localStorage, customFilaments);
  setCustomFilaments(customFilaments);
  // The open box follows the edited filament; if the filament is gone, validation
  // puts the default one in its place.
  if (boxParams.material === changedId) {
    const { params: valid } = validateBoxParams(boxParams);
    boxParams.material = valid.material;
    boxParams.filamentDensity = getFilament(valid.material).density;
    boxParams.filamentPrice = priceOf(valid.material, filamentPrices);
    shownColorKey = '';
  }
  panel.refresh();
  regenerate();
}

/**
 * After the library moved its boxes were copied along, so the open box keeps its
 * file name; it is written again on the next change in case the copy was skipped.
 */
function libraryMoved(copied: number): void {
  lastSaved = { id: '', text: '' };
  appStatus.textContent = LIBRARY.moved(copied);
}

/** Starts over from the owner's defaults; the price follows the settings as usual. */
function newBox(): void {
  const params = newBoxParams(boxDefaults);
  params.filamentPrice = priceOf(params.material, filamentPrices);
  replaceDesign(params, '', null);
  appStatus.textContent = DESIGN.newBoxDone;
}

// Tips for a first visit, over the 3D view; the menu brings them back.
const welcome = createWelcome(element('viewport'), () => libraryView.open());
addSmallScreenNotice(document.body);

const aboutDialog = createAboutDialog(element<HTMLDialogElement>('about'), APP_VERSION);

createMenuBar(element('menubar'), [
  {
    label: MENU.file,
    items: [
      { label: MENU.newBox, run: newBox },
      { label: MENU.open, shortcut: 'o', run: () => libraryView.open() },
      { label: MENU.openFile, run: () => loadInput.click() },
      { label: MENU.save, shortcut: 's', run: () => queueLibrarySave(true), separatorBefore: true },
      { label: MENU.saveFile, run: saveDesignFile },
      { label: MENU.shareLink, run: () => void copyShareLink() },
      { label: MENU.export3mf, shortcut: 'e', run: () => void export3mf(), separatorBefore: true },
      { label: MENU.exportStl, run: exportStl },
    ],
  },
  {
    label: MENU.edit,
    items: [
      { label: MENU.undo, shortcut: 'z', run: () => showSnapshot(history.undo(), LIBRARY.nothingToUndo) },
      { label: MENU.redo, shortcut: 'shift+z', run: () => showSnapshot(history.redo(), LIBRARY.nothingToRedo) },
    ],
  },
  {
    label: MENU.view,
    items: [
      {
        label: MENU.dimensions,
        checked: () => boxView.showDimensions,
        run: () => {
          boxView.showDimensions = !boxView.showDimensions;
          scheduleRegenerate();
        },
      },
      {
        label: MENU.closed,
        checked: () => boxView.showClosed,
        run: () => {
          boxView.showClosed = !boxView.showClosed;
          viewSwitch.sync();
          scheduleRegenerate();
        },
      },
      {
        label: MENU.wireframe,
        checked: () => boxView.wireframe,
        run: () => {
          boxView.wireframe = !boxView.wireframe;
          scene.setWireframe(boxView.wireframe);
        },
      },
      // Camera angles; each also fits the whole model in view.
      { label: MENU.viewIso, run: () => scene.setView('iso'), separatorBefore: true },
      { label: MENU.viewFront, run: () => scene.setView('front') },
      { label: MENU.viewSide, run: () => scene.setView('side') },
      { label: MENU.viewTop, run: () => scene.setView('top') },
    ],
  },
  {
    label: MENU.settings,
    items: [
      { label: MENU.printer, run: () => settingsDialog.open('printer') },
      { label: MENU.filaments, run: () => settingsDialog.open('filaments') },
      { label: MENU.defaults, run: () => settingsDialog.open('defaults') },
      { label: MENU.library, run: () => settingsDialog.open('library') },
      // The interface language; the page reloads to apply it. The open box is kept.
      ...LANGUAGES.map(({ id, name }, k) => ({
        label: name,
        checked: () => id === LANGUAGE,
        separatorBefore: k === 0,
        run: () => {
          if (id === LANGUAGE) return;
          saveLanguage(id);
          location.reload();
        },
      })),
    ],
  },
  {
    label: ABOUT.menu,
    items: [
      { label: ABOUT.menuItem, run: () => aboutDialog.open() },
      { label: ABOUT.tipsItem, run: () => welcome.show() },
    ],
  },
]);

// A saved purchase price wins over the price stored with the autosaved design.
if (filamentPrices[boxParams.material] !== undefined) {
  boxParams.filamentPrice = priceOf(boxParams.material, filamentPrices);
  panel.refresh();
}

loadInput.addEventListener('change', () => {
  const file = loadInput.files?.[0];
  // Reset so choosing the same file again still fires a change event.
  loadInput.value = '';
  if (file) void loadDesign(file);
});
// Undo starts from the design as it is when the page opens.
history.reset({ params: validateBoxParams(boxParams).params, name: design.name });
regenerate();
// The entrance: everything is hidden until the first box is on screen, then comes
// in step by step (see "Entrance" in style.css). Two frames, so the scene has drawn.
requestAnimationFrame(() =>
  requestAnimationFrame(() => {
    const root = document.documentElement;
    // The box restored from the last visit may be any size: fit it in view while
    // the scene is still hidden, so it does not open cut off or far away.
    scene.fit(0);
    root.classList.replace('booting', 'entering');
    window.setTimeout(() => root.classList.remove('entering'), 2000);
    // The tips come last, when the page has settled.
    window.setTimeout(() => welcome.showOnFirstVisit(), 1500);
  }),
);
// A shared link opens its design over whatever was restored.
openSharedDesign();
window.addEventListener('hashchange', openSharedDesign);
