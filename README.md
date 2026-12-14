# fastest-top-10-word-frequency-sprint

[![make.fun · u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![rank](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/wantakimax6/fastest-top-10-word-frequency-sprint/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![reward](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/wantakimax6/fastest-top-10-word-frequency-sprint/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)

Entry for the make.fun bounty
[Fastest Top-10 Word Frequency Sprint in Node](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636):
read lowercase ASCII words from `/input/<id>.in`, write the ten most
frequent to `/output/<id>.out` as `<word> <count>`, count descending,
ties by word ascending. Least CPU time wins, so the single `main.ts`
(Node.js standard library only) is built to allocate nothing per word:

- The input is read once as a `Buffer` and scanned byte by byte; no
  string is ever built for a word occurrence.
- Each letter updates a 32-bit polynomial hash and packs the word into
  a number at 5 bits per letter. Words of at most 10 letters are
  right-padded with zero digits to exactly 10 digits, making the packed
  number unique per word and ordered exactly like the word in byte
  order (`ab` < `aba` < `abb` < `b`), so tie-breaks are one numeric
  comparison.
- Counts live in a custom open-addressing hash table over typed arrays,
  sized from the input length and doubled if it fills past half. Short
  words probe by packed-key equality; longer words also compare length,
  hash and the raw bytes, so hash collisions never merge distinct words
  (including words thousands of letters long sharing a long prefix).
- The top ten are selected in one pass over the occupied slots; a word
  is decoded to a string only when it enters the top ten.

Benchmarked against a split-and-`Map` baseline, a numeric-key `Map`, a
byte-compare hash table and several table sizings on synthetic inputs
shaped like the hidden tests (prose-like frequencies, ~88k distinct
words, seven distinct words over 430k occurrences, 38k words all tied,
1–2 letter words, and long prefix-sharing words), plus the official
practice input. This design had the lowest total time in-process and
the lowest net-of-startup time in cold-process runs.

Verified against all four official examples, edge cases (empty input,
whitespace-only, `constructor`, prefix ties, 10- vs 11-letter words,
3,000-letter shared prefixes, CRLF/CR/tab mixes, counts past 131,072,
ties at 10th place, a 60k-distinct table-regrowth case) and 300 random
inputs compared against a naive reference implementation.

## Run it

```sh
node main.ts   # reads the only /input/<id>.in, writes /output/<id>.out
```

Outside the grader, `MAKEFUN_INPUT_DIR` / `MAKEFUN_OUTPUT_DIR` override
the input and output directories.
