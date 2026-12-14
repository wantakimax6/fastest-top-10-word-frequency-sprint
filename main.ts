// Fastest Top-10 Word Frequency Sprint in Node.
//
// Reads the only file in the input directory (<id>.in: lowercase words a-z
// separated by whitespace) and writes the ten most frequent words to
// <id>.out, one per line as "<word> <count>", ordered by count descending
// and then by word ascending in byte order.
//
// Speed strategy (least CPU wins, so the hot path allocates nothing):
//  - The whole input is read once as a Buffer and scanned byte by byte.
//    No string is ever built for a word occurrence.
//  - While scanning a word we accumulate two things per letter: a 32-bit
//    polynomial hash, and the word packed into a number at 5 bits per
//    letter (a=1 .. z=26). A word of at most 10 letters is then padded
//    with zero digits on the right to exactly 10 digits, which makes the
//    packed number unique per word AND ordered exactly like the word in
//    byte order ("ab" < "aba" < "abb" < "b"), so tie-breaks between
//    short words are a single numeric comparison.
//  - Counts live in a custom open-addressing hash table over typed
//    arrays (packed key, start offset, length, count, hash), sized from
//    the input length and doubled if it ever fills past half. Short
//    words probe by packed-key equality alone; longer words (key = -1)
//    additionally compare length, hash and finally the raw bytes, so
//    hash collisions can never merge two different words.
//  - The top ten are selected in one pass over the occupied slots only.
//    A candidate is decoded to a string only when it actually enters
//    the top ten (or ties the 10th place against a long word), so the
//    common case decodes at most ten words.

const fs = require('node:fs');

const inputDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

let inName = '';
for (const name of fs.readdirSync(inputDir)) {
  if (name.endsWith('.in')) { inName = name; break; }
}
const buf = fs.readFileSync(inputDir + '/' + inName);
const n = buf.length;

// POW32[i] = 32^i, for right-padding packed keys and for decoding them.
const POW32 = [1, 32, 1024, 32768, 1048576, 33554432, 1073741824,
  34359738368, 1099511627776, 35184372088832, 1125899906842624];

let cap = 16384;
while (cap < 262144 && cap * 4 < n) cap *= 2;
let keys = new Float64Array(cap);    // padded packed key, -1 for long words
let starts = new Int32Array(cap);    // byte offset of first occurrence (long words)
let lens = new Int32Array(cap);      // word length in letters
let counts = new Int32Array(cap);    // occurrence count, 0 = empty slot
let hashes = new Int32Array(cap);    // word hash, for probing and regrowth
let occ = new Int32Array(cap);       // occupied slot indexes, in insert order
let mask = cap - 1;
let used = 0;

function grow() {
  const ok = keys, os = starts, ol = lens, oc = counts, oh = hashes;
  cap *= 2;
  mask = cap - 1;
  keys = new Float64Array(cap);
  starts = new Int32Array(cap);
  lens = new Int32Array(cap);
  counts = new Int32Array(cap);
  hashes = new Int32Array(cap);
  occ = new Int32Array(cap);
  let u = 0;
  for (let j = 0; j < ok.length; j++) {
    if (!oc[j]) continue;
    const h = oh[j];
    let idx = ((h ^ (h >>> 16)) >>> 0) & mask;
    while (counts[idx]) idx = (idx + 1) & mask;
    keys[idx] = ok[j];
    starts[idx] = os[j];
    lens[idx] = ol[j];
    counts[idx] = oc[j];
    hashes[idx] = h;
    occ[u++] = idx;
  }
}

let i = 0;
while (i < n) {
  let c = buf[i];
  if (c < 97 || c > 122) { i++; continue; }   // whitespace between words
  const st = i;
  let k = 0;                                   // packed letters, 5 bits each
  let h = 0;                                   // polynomial hash of the word
  while (i < n) {
    c = buf[i];
    if (c < 97 || c > 122) break;
    const v = c - 96;
    k = k * 32 + v;
    h = (Math.imul(h, 33) + v) | 0;
    i++;
  }
  const len = i - st;
  let idx = ((h ^ (h >>> 16)) >>> 0) & mask;
  if (len <= 10) {
    const key = k * POW32[10 - len];           // right-pad to 10 digits
    for (;;) {
      const cnt = counts[idx];
      if (cnt === 0) {
        keys[idx] = key;
        lens[idx] = len;
        counts[idx] = 1;
        hashes[idx] = h;
        occ[used++] = idx;
        if (used * 2 > cap) grow();
        break;
      }
      if (keys[idx] === key) { counts[idx] = cnt + 1; break; }
      idx = (idx + 1) & mask;
    }
  } else {
    for (;;) {
      const cnt = counts[idx];
      if (cnt === 0) {
        keys[idx] = -1;
        starts[idx] = st;
        lens[idx] = len;
        counts[idx] = 1;
        hashes[idx] = h;
        occ[used++] = idx;
        if (used * 2 > cap) grow();
        break;
      }
      if (keys[idx] === -1 && lens[idx] === len && hashes[idx] === h) {
        let p = starts[idx], q = st, eq = true;
        while (q < i) {
          if (buf[p++] !== buf[q++]) { eq = false; break; }
        }
        if (eq) { counts[idx] = cnt + 1; break; }
      }
      idx = (idx + 1) & mask;
    }
  }
}

// Decode a word only when it is needed for output or a long-word tie.
function wordOf(key, st, len) {
  if (len > 10) return buf.toString('latin1', st, st + len);
  let s = '';
  for (let p = 9; p >= 0; p--) {
    const d = Math.floor(key / POW32[p]) % 32;
    if (d === 0) break;
    s += String.fromCharCode(96 + d);
  }
  return s;
}

// One pass over the occupied slots, keeping the best ten sorted by
// count descending, then word ascending. Short-vs-short ties compare
// packed keys numerically, which is byte order by construction.
const bc = new Int32Array(10);       // best counts
const bk = new Float64Array(10);     // best packed keys (-1 if long)
const bs = new Int32Array(10);       // best start offsets (long words)
const bl = new Int32Array(10);       // best lengths
let bn = 0;

for (let o = 0; o < used; o++) {
  const j = occ[o];
  const c = counts[j];
  if (bn === 10) {
    const tc = bc[9];
    if (c < tc) continue;
    if (c === tc) {
      // Tied with 10th place: only a lexicographically smaller word enters.
      if (lens[j] <= 10 && bl[9] <= 10) {
        if (keys[j] >= bk[9]) continue;
      } else if (wordOf(keys[j], starts[j], lens[j]) >=
                 wordOf(bk[9], bs[9], bl[9])) {
        continue;
      }
    }
  }
  let pos = bn < 10 ? bn : 9;
  while (pos > 0) {
    const pc = bc[pos - 1];
    let candFirst;
    if (pc !== c) candFirst = c > pc;
    else if (lens[j] <= 10 && bl[pos - 1] <= 10) candFirst = keys[j] < bk[pos - 1];
    else candFirst = wordOf(keys[j], starts[j], lens[j]) <
                     wordOf(bk[pos - 1], bs[pos - 1], bl[pos - 1]);
    if (!candFirst) break;
    bc[pos] = bc[pos - 1];
    bk[pos] = bk[pos - 1];
    bs[pos] = bs[pos - 1];
    bl[pos] = bl[pos - 1];
    pos--;
  }
  bc[pos] = c;
  bk[pos] = keys[j];
  bs[pos] = starts[j];
  bl[pos] = lens[j];
  if (bn < 10) bn++;
}

let out = '';
for (let j = 0; j < bn; j++) out += wordOf(bk[j], bs[j], bl[j]) + ' ' + bc[j] + '\n';
fs.writeFileSync(outputDir + '/' + inName.slice(0, -3) + '.out', out);
