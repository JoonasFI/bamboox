// Laying several boxes out on one build plate.

export interface Block {
  width: number;
  depth: number;
}

export interface PlateLayout {
  /** Centre of each block, in the order given, with the whole layout centred on the origin. */
  centres: { x: number; y: number }[];
  /** Size of everything together. */
  width: number;
  depth: number;
  /** Whether everything is within the plate. */
  fits: boolean;
}

/**
 * Places the blocks in rows, like words on a page: left to right until the plate's
 * width is used, then a new row behind. Blocks keep the order they are given in. If
 * they do not all fit, the rows simply run past the plate; nothing overlaps.
 */
export function packBlocks(blocks: readonly Block[], plate: Block, gap: number): PlateLayout {
  const corners: { x: number; y: number }[] = [];
  let x = 0;
  let y = 0;
  let rowDepth = 0;
  let width = 0;
  for (const block of blocks) {
    // A new row when this block would pass the plate's edge (unless the row is empty).
    if (x > 0 && x + block.width > plate.width) {
      x = 0;
      y += rowDepth + gap;
      rowDepth = 0;
    }
    corners.push({ x, y });
    x += block.width + gap;
    rowDepth = Math.max(rowDepth, block.depth);
    width = Math.max(width, x - gap);
  }
  const depth = blocks.length > 0 ? y + rowDepth : 0;
  return {
    centres: corners.map((corner, k) => ({
      x: corner.x + blocks[k].width / 2 - width / 2,
      y: corner.y + blocks[k].depth / 2 - depth / 2,
    })),
    width,
    depth,
    fits: width <= plate.width + 1e-6 && depth <= plate.depth + 1e-6,
  };
}
