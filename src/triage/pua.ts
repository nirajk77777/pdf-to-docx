/**
 * Unicode Private-Use-Area codepoint ratio.
 *
 * Ranges (RESEARCH §3.12):
 *   BMP PUA               U+E000  .. U+F8FF
 *   Supplementary Plane A U+F0000 .. U+FFFFD
 *   Supplementary Plane B U+100000.. U+10FFFD
 *
 * Iterates by codepoint (`for (const ch of s)`), so surrogate pairs in the
 * supplementary planes correctly count as a single codepoint.
 *
 * Returns 0 when the input has zero codepoints.
 */

const PUA_BMP_LO = 0xe000;
const PUA_BMP_HI = 0xf8ff;
const PUA_A_LO = 0xf0000;
const PUA_A_HI = 0xffffd;
const PUA_B_LO = 0x100000;
const PUA_B_HI = 0x10fffd;

export function puaRatio(text: string): number {
  let total = 0;
  let pua = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0);
    if (cp == null) continue;
    total++;
    if (
      (cp >= PUA_BMP_LO && cp <= PUA_BMP_HI) ||
      (cp >= PUA_A_LO && cp <= PUA_A_HI) ||
      (cp >= PUA_B_LO && cp <= PUA_B_HI)
    ) {
      pua++;
    }
  }
  return total === 0 ? 0 : pua / total;
}
