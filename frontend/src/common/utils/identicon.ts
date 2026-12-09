// Deterministic GitHub-style identicon fallback for room avatars.
//
// GitHub identicons are a 5x5 grid mirrored on the vertical axis, with the
// foreground colour derived from the same hash as the pattern. The hash here
// is FNV-1a so rendering stays synchronous and identical on every device.

const GRID = 5;
const HALF_COLUMNS = Math.ceil(GRID / 2);
const CELL = 1.35;
const AVATAR_SIZE = 8;

function hashSeed(seed: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function nextState(state: number): number {
  // xorshift32 keeps the pattern cheap and stable for a given seed.
  state ^= state << 13;
  state ^= state >>> 17;
  state ^= state << 5;
  return state >>> 0;
}

function cell(column: number, row: number): string {
  return `<rect x="${column * CELL}" y="${row * CELL}" width="${CELL}" height="${CELL}"/>`;
}

// Square SVG data URL with the identicon centred, so the fallback fills the
// same round avatar frame as uploaded pictures.
export function identiconAvatarDataUrl(seed: string): string {
  let state = hashSeed(seed) || 0x811c9dc5;
  const hue = state % 360;
  const foreground = `hsl(${hue}, 55%, 55%)`;
  const background = `hsl(${hue}, 40%, 92%)`;
  const cells: string[] = [];
  for (let column = 0; column < HALF_COLUMNS; column += 1) {
    for (let row = 0; row < GRID; row += 1) {
      state = nextState(state);
      if ((state & 1) === 0) {
        continue;
      }
      cells.push(cell(column, row));
      const mirror = GRID - 1 - column;
      if (mirror !== column) {
        cells.push(cell(mirror, row));
      }
    }
  }
  // An all-zero pattern is possible; keep the centre column so the avatar is
  // never blank.
  if (cells.length === 0) {
    for (let row = 0; row < GRID; row += 1) {
      cells.push(cell(2, row));
    }
  }
  const patternSize = GRID * CELL;
  const offset = (AVATAR_SIZE - patternSize) / 2;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${AVATAR_SIZE} ${AVATAR_SIZE}">` +
    `<rect width="${AVATAR_SIZE}" height="${AVATAR_SIZE}" fill="${background}"/>` +
    `<g fill="${foreground}" transform="translate(${offset} ${offset})">${cells.join("")}</g>` +
    `</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
