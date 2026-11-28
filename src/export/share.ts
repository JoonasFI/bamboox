// A design as a link: the parameters that differ from the defaults, packed into the
// address after the "#". That part of an address never leaves the browser, so
// opening a shared link sends nothing about the design to the server.

import { BOX_KEYS, DEFAULT_BOX_PARAMS, type BoxKey } from '../box/params';
import { cleanName } from '../library/names';
import { parseBoxDesign, serializeDesign, type BoxDesign } from './design';

/** What the link's fragment starts with. */
const PREFIX = 'box=';
/** Longest fragment that is still read; a real design is a few hundred characters. */
const MAX_LENGTH = 4000;

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): string {
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/** The fragment (without "#") that carries this design. */
export function encodeShare(params: Readonly<Record<BoxKey, unknown>>, name = ''): string {
  // Only what differs from the defaults: links stay short and survive new parameters.
  const changed: Record<string, unknown> = {};
  for (const key of BOX_KEYS) {
    if (JSON.stringify(params[key]) !== JSON.stringify(DEFAULT_BOX_PARAMS[key])) changed[key] = params[key];
  }
  const payload: { n?: string; p: Record<string, unknown> } = { p: changed };
  const tidy = cleanName(name);
  if (tidy) payload.n = tidy;
  return PREFIX + toBase64Url(JSON.stringify(payload));
}

/**
 * Reads a design from an address fragment (with or without "#"). Null for anything
 * that is not a shared design. The parameters go through the usual validation, so a
 * link can never put the app in a state a saved file could not.
 */
export function decodeShare(fragment: string): BoxDesign | null {
  const text = fragment.replace(/^#/, '');
  if (!text.startsWith(PREFIX) || text.length > MAX_LENGTH) return null;
  try {
    const payload: unknown = JSON.parse(fromBase64Url(text.slice(PREFIX.length)));
    if (typeof payload !== 'object' || payload === null) return null;
    const { n, p } = payload as { n?: unknown; p?: unknown };
    if (typeof p !== 'object' || p === null || Array.isArray(p)) return null;
    // Through the same door as a saved file.
    return parseBoxDesign(serializeDesignEnvelope(p as Record<string, unknown>, typeof n === 'string' ? n : ''));
  } catch {
    return null;
  }
}

/** The text of a design file with these (unvalidated) parameters. */
function serializeDesignEnvelope(params: Record<string, unknown>, name: string): string {
  const template = JSON.parse(serializeDesign({ ...DEFAULT_BOX_PARAMS }, name)) as Record<string, unknown>;
  return JSON.stringify({ ...template, params });
}
