// Saving and loading a design as a small JSON document.

import { resolveInnerSize } from '../box/geometry';
import { validateBoxParams, type BoxKey, type BoxParams, type BoxValidation } from '../box/params';
import { cleanName, fileSlug } from '../library/names';

/**
 * Identifies this app's design files. The id dates from when the app was a vase
 * generator; it is kept so designs saved before the rename still load.
 */
export const DESIGN_APP_ID = 'vase-generator';
export const DESIGN_VERSION = 1;

/** The tools a design can belong to. Add an id here when adding a tool. */
export type ToolId = 'box';

const TOOL_IDS: readonly ToolId[] = ['box'];

/** A design as the text of its file. An empty name is left out. */
export function serializeDesign(params: BoxParams, name = ''): string {
  const doc = { app: DESIGN_APP_ID, version: DESIGN_VERSION, tool: 'box' satisfies ToolId, name: cleanName(name) || undefined, params };
  return JSON.stringify(doc, null, 2);
}

/** A parsed box design: its validated parameters and its name ('' if it has none). */
export interface BoxDesign extends BoxValidation {
  name: string;
}

/**
 * Parses a saved box design; null when the text is not one. Unknown keys are
 * ignored and missing ones get defaults, so files from older or newer versions
 * still load.
 */
export function parseBoxDesign(text: string): BoxDesign | null {
  const doc = readDesign(text);
  if (!doc || doc.tool !== 'box') return null;
  return { ...validateBoxParams(doc.params as Partial<Record<BoxKey, unknown>>), name: doc.name };
}

/**
 * Reads the envelope of a design file without validating the parameters. Returns
 * null for anything that is not a design of one of this app's tools.
 */
export function readDesign(text: string): { tool: ToolId; name: string; params: object } | null {
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof doc !== 'object' || doc === null) return null;
  const { app, tool, name, params } = doc as { app?: unknown; tool?: unknown; name?: unknown; params?: unknown };
  if (app !== DESIGN_APP_ID || typeof params !== 'object' || params === null) return null;
  const known = TOOL_IDS.find((id) => id === tool);
  return known ? { tool: known, name: typeof name === 'string' ? cleanName(name) : '', params } : null;
}

/**
 * File name without extension for a box's exports and saved design: its name, or
 * its inner size when it has none.
 */
export function boxFileBase(p: BoxParams, name = ''): string {
  const slug = fileSlug(name);
  if (slug) return slug;
  const n = (v: number): string => String(Math.round(v));
  const inner = resolveInnerSize(p);
  return `box_${n(inner.width)}x${n(inner.depth)}x${n(inner.height)}`;
}
