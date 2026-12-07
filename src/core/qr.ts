/**
 * Pure TypeScript ISO/IEC 18004 QR code generator (Byte mode, Error Correction Level M, Versions 1-15).
 * Runs 100% locally with zero dependencies or network calls so wallet transfer QR codes never leave the device.
 */

interface VersionSpec {
  ecPerBlock: number;
  blocks: [count: number, dataBytes: number][];
  align: number[];
}

// Level M (15% error recovery) specs for Versions 1..15 (up to 412 UTF-8 bytes).
const SPECS: VersionSpec[] = [
  { ecPerBlock: 10, blocks: [[1, 16]], align: [] }, // V1 (21x21)
  { ecPerBlock: 16, blocks: [[1, 28]], align: [6, 18] }, // V2
  { ecPerBlock: 26, blocks: [[1, 44]], align: [6, 22] }, // V3
  { ecPerBlock: 18, blocks: [[2, 32]], align: [6, 26] }, // V4
  { ecPerBlock: 24, blocks: [[2, 43]], align: [6, 30] }, // V5
  { ecPerBlock: 16, blocks: [[4, 27]], align: [6, 34] }, // V6
  { ecPerBlock: 18, blocks: [[4, 31]], align: [6, 22, 38] }, // V7
  { ecPerBlock: 22, blocks: [[2, 38], [2, 39]], align: [6, 24, 42] }, // V8
  { ecPerBlock: 22, blocks: [[3, 36], [2, 37]], align: [6, 26, 46] }, // V9
  { ecPerBlock: 26, blocks: [[4, 43], [1, 44]], align: [6, 28, 50] }, // V10
  { ecPerBlock: 30, blocks: [[1, 50], [4, 51]], align: [6, 30, 54] }, // V11
  { ecPerBlock: 22, blocks: [[6, 36], [2, 37]], align: [6, 32, 58] }, // V12
  { ecPerBlock: 22, blocks: [[8, 37], [1, 38]], align: [6, 34, 62] }, // V13
  { ecPerBlock: 24, blocks: [[4, 40], [5, 41]], align: [6, 26, 46, 66] }, // V14
  { ecPerBlock: 24, blocks: [[5, 41], [5, 42]], align: [6, 26, 48, 70] }, // V15
];

// GF(256) multiplication with primitive polynomial 0x11d (x^8 + x^4 + x^3 + x^2 + 1).
function gfMul(a: number, b: number): number {
  let out = 0;
  for (let i = 7; i >= 0; i--) {
    out = (out << 1) ^ ((out >>> 7) * 0x11d);
    if ((b >>> i) & 1) out ^= a;
  }
  return out;
}

function rsGenerator(degree: number): Uint8Array {
  const poly = new Uint8Array(degree);
  poly[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      poly[j] = gfMul(poly[j], root);
      if (j + 1 < degree) poly[j] ^= poly[j + 1];
    }
    root = gfMul(root, 0x02);
  }
  return poly;
}

function rsRemainder(data: Uint8Array, gen: Uint8Array): Uint8Array {
  const rem = new Uint8Array(gen.length);
  for (const byte of data) {
    const factor = byte ^ rem[0];
    rem.copyWithin(0, 1);
    rem[rem.length - 1] = 0;
    for (let i = 0; i < gen.length; i++) rem[i] ^= gfMul(gen[i], factor);
  }
  return rem;
}

function formatBits(mask: number): number {
  // Error correction Level M indicator is 00 (0).
  const data = (0 << 3) | mask;
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  return ((data << 10) | rem) ^ 0x5412;
}

function versionBits(version: number): number {
  let rem = version;
  for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
  return (version << 12) | rem;
}

const MASKS: ((r: number, c: number) => boolean)[] = [
  (r, c) => (r + c) % 2 === 0,
  (r) => r % 2 === 0,
  (_, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

function penalty(m: boolean[][]): number {
  const n = m.length;
  let score = 0;
  // Rule 1: adjacent modules in row/col with same color
  for (let r = 0; r < n; r++) {
    let runR = 1;
    let runC = 1;
    for (let c = 1; c < n; c++) {
      if (m[r][c] === m[r][c - 1]) {
        runR++;
        if (runR === 5) score += 3;
        else if (runR > 5) score += 1;
      } else runR = 1;
      if (m[c][r] === m[c - 1][r]) {
        runC++;
        if (runC === 5) score += 3;
        else if (runC > 5) score += 1;
      } else runC = 1;
    }
  }
  // Rule 2: 2x2 blocks of same color
  for (let r = 0; r < n - 1; r++) {
    for (let c = 0; c < n - 1; c++) {
      const v = m[r][c];
      if (v === m[r][c + 1] && v === m[r + 1][c] && v === m[r + 1][c + 1]) score += 3;
    }
  }
  // Rule 3: finder-like 1:1:3:1:1 patterns
  const patA = [true, false, true, true, true, false, true, false, false, false, false];
  const patB = [false, false, false, false, true, false, true, true, true, false, true];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c <= n - 11; c++) {
      let aR = true, bR = true, aC = true, bC = true;
      for (let k = 0; k < 11; k++) {
        if (m[r][c + k] !== patA[k]) aR = false;
        if (m[r][c + k] !== patB[k]) bR = false;
        if (m[c + k][r] !== patA[k]) aC = false;
        if (m[c + k][r] !== patB[k]) bC = false;
      }
      if (aR || bR) score += 40;
      if (aC || bC) score += 40;
    }
  }
  // Rule 4: dark module balance
  let dark = 0;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (m[r][c]) dark++;
  const pct = (dark * 100) / (n * n);
  score += Math.floor(Math.abs(pct - 50) / 5) * 10;
  return score;
}

/** Encodes a UTF-8 string into a QR code boolean matrix (true = dark module). Returns null if payload exceeds V15 capacity (~412 bytes). */
export function makeQrMatrix(text: string): boolean[][] | null {
  const bytes = new TextEncoder().encode(text);
  let version = -1;
  for (let i = 0; i < SPECS.length; i++) {
    const v = i + 1;
    const dataCap = SPECS[i].blocks.reduce((sum, [cnt, d]) => sum + cnt * d, 0);
    const headerBits = 4 + (v < 10 ? 8 : 16);
    const maxBytes = Math.floor((dataCap * 8 - headerBits) / 8);
    if (bytes.length <= maxBytes) {
      version = v;
      break;
    }
  }
  if (version < 0) return null;

  const spec = SPECS[version - 1];
  const totalData = spec.blocks.reduce((sum, [cnt, d]) => sum + cnt * d, 0);
  const bits: number[] = [];
  const push = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };
  // Mode 0100 (Byte), length, payload, terminator, byte-align, pad bytes 0xEC / 0x11.
  push(0b0100, 4);
  push(bytes.length, version < 10 ? 8 : 16);
  for (const b of bytes) push(b, 8);
  push(0, Math.min(4, totalData * 8 - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);
  const data = new Uint8Array(totalData);
  for (let i = 0; i < bits.length / 8; i++) {
    let b = 0;
    for (let k = 0; k < 8; k++) b = (b << 1) | bits[i * 8 + k];
    data[i] = b;
  }
  for (let i = bits.length / 8, pad = 0; i < totalData; i++, pad++) data[i] = pad % 2 === 0 ? 0xec : 0x11;

  // Split into RS blocks & interleave data + ECC codewords.
  const gen = rsGenerator(spec.ecPerBlock);
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  let offset = 0;
  for (const [count, len] of spec.blocks) {
    for (let b = 0; b < count; b++) {
      const slice = data.subarray(offset, offset + len);
      offset += len;
      dataBlocks.push(slice);
      ecBlocks.push(rsRemainder(slice, gen));
    }
  }
  const codewords: number[] = [];
  const maxBlockLen = Math.max(...dataBlocks.map((b) => b.length));
  for (let i = 0; i < maxBlockLen; i++) for (const b of dataBlocks) if (i < b.length) codewords.push(b[i]);
  for (let i = 0; i < spec.ecPerBlock; i++) for (const b of ecBlocks) codewords.push(b[i]);

  // Build function-pattern matrix.
  const size = version * 4 + 17;
  const grid: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const fn: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const setFn = (r: number, c: number, dark: boolean) => {
    grid[r][c] = dark;
    fn[r][c] = true;
  };

  // Timing patterns
  for (let i = 0; i < size; i++) {
    setFn(6, i, i % 2 === 0);
    setFn(i, 6, i % 2 === 0);
  }
  // Finder patterns + separators
  const drawFinder = (r0: number, c0: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = r0 + dr;
        const c = c0 + dc;
        if (r < 0 || r >= size || c < 0 || c >= size) continue;
        const dist = Math.max(Math.abs(dr - 3), Math.abs(dc - 3));
        setFn(r, c, dist !== 2 && dist !== 4);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Alignment patterns
  const pos = spec.align;
  for (let i = 0; i < pos.length; i++) {
    for (let j = 0; j < pos.length; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === pos.length - 1) || (i === pos.length - 1 && j === 0)) continue;
      const cr = pos[i];
      const cc = pos[j];
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          setFn(cr + dr, cc + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
        }
      }
    }
  }

  // Reserve format info + dark module
  const drawFormat = (bitsVal: number) => {
    // setFn takes (row, col). ISO 18004 numbers format bits from the LSB: bits 0-5 run down column 8 (rows 0-5).
    for (let i = 0; i <= 5; i++) setFn(i, 8, ((bitsVal >>> i) & 1) !== 0);
    setFn(7, 8, ((bitsVal >>> 6) & 1) !== 0);
    setFn(8, 8, ((bitsVal >>> 7) & 1) !== 0);
    setFn(8, 7, ((bitsVal >>> 8) & 1) !== 0);
    for (let i = 9; i < 15; i++) setFn(8, 14 - i, ((bitsVal >>> i) & 1) !== 0);
    for (let i = 0; i < 8; i++) setFn(8, size - 1 - i, ((bitsVal >>> i) & 1) !== 0);
    for (let i = 8; i < 15; i++) setFn(size - 15 + i, 8, ((bitsVal >>> i) & 1) !== 0);
    setFn(size - 8, 8, true);
  };
  drawFormat(0);

  // Version info (V7+)
  if (version >= 7) {
    const vb = versionBits(version);
    for (let i = 0; i < 18; i++) {
      const bit = ((vb >>> i) & 1) !== 0;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFn(b, a, bit);
      setFn(a, b, bit);
    }
  }

  // Place data bits in upward/downward 2-column zig-zag
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      const upward = ((right + 1) & 2) === 0;
      const r = upward ? size - 1 - vert : vert;
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        if (fn[r][c]) continue;
        let bit = false;
        if (bitIdx < totalBits) {
          bit = ((codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1) !== 0;
          bitIdx++;
        }
        grid[r][c] = bit;
      }
    }
  }

  // Pick the mask pattern with the lowest ISO penalty score
  let bestMask = 0;
  let bestScore = Infinity;
  let bestGrid: boolean[][] = grid;
  for (let mask = 0; mask < 8; mask++) {
    const cand = grid.map((row, r) => row.map((v, c) => (fn[r][c] ? v : v !== MASKS[mask](r, c))));
    const fb = formatBits(mask);
    for (let i = 0; i <= 5; i++) cand[i][8] = ((fb >>> i) & 1) !== 0;
    cand[7][8] = ((fb >>> 6) & 1) !== 0;
    cand[8][8] = ((fb >>> 7) & 1) !== 0;
    cand[8][7] = ((fb >>> 8) & 1) !== 0;
    for (let i = 9; i < 15; i++) cand[8][14 - i] = ((fb >>> i) & 1) !== 0;
    for (let i = 0; i < 8; i++) cand[8][size - 1 - i] = ((fb >>> i) & 1) !== 0;
    for (let i = 8; i < 15; i++) cand[size - 15 + i][8] = ((fb >>> i) & 1) !== 0;
    cand[size - 8][8] = true;

    const s = penalty(cand);
    if (s < bestScore) {
      bestScore = s;
      bestMask = mask;
      bestGrid = cand;
    }
  }
  void bestMask;
  return bestGrid;
}

/** Converts a QR matrix to a compact single-path SVG `d` string with a 4-module quiet zone offset. */
export function qrSvgPath(matrix: boolean[][], quiet = 4): string {
  const parts: string[] = [];
  for (let r = 0; r < matrix.length; r++) {
    const row = matrix[r];
    let c = 0;
    while (c < row.length) {
      if (!row[c]) {
        c++;
        continue;
      }
      let end = c + 1;
      while (end < row.length && row[end]) end++;
      parts.push(`M${c + quiet},${r + quiet}h${end - c}v1h-${end - c}z`);
      c = end;
    }
  }
  return parts.join('');
}
