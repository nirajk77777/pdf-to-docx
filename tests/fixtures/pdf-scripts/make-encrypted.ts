/**
 * make-encrypted.ts
 *
 * Generates a tiny PDF encrypted with PDF 1.4 Standard Security (40-bit RC4).
 * The password is the literal constant "p2d-test-password" (V=1, R=2, Length=40).
 *
 * Why hand-roll? pdf-lib@^1.17 does not ship an encryption API (only an
 * EncryptedPDFError class for parsing). qpdf is not assumed installed in CI.
 * To keep the fixture reproducible without a system binary, we construct a
 * minimal valid PDF and apply the PDF 1.7 §7.6 Standard Security Handler V=1, R=2
 * algorithm with the standard MD5 + RC4 primitives that ship with Node.js.
 *
 * pdfjs-dist detects encryption via the trailer's /Encrypt dict and throws
 * PasswordException because we deliberately do NOT supply a password via
 * onPassword(). The encrypted stream/content does not need to be readable
 * for the EXT-07 test — only the /Encrypt presence matters.
 *
 * Output is COMMITTED at tests/fixtures/pdf/encrypted-known-password.pdf (small,
 * deterministic). Regenerate by re-running this script.
 *
 * Password used to encrypt: "p2d-test-password" (recorded verbatim here).
 *
 * Run: pnpm tsx tests/fixtures/pdf-scripts/make-encrypted.ts
 */
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import path from "node:path";

const PASSWORD = "p2d-test-password";

/** PDF 1.7 Annex D: 32-byte padding string for the password algorithm. */
const PAD = Buffer.from([
  0x28, 0xbf, 0x4e, 0x5e, 0x4e, 0x75, 0x8a, 0x41, 0x64, 0x00, 0x4e, 0x56, 0xff,
  0xfa, 0x01, 0x08, 0x2e, 0x2e, 0x00, 0xb6, 0xd0, 0x68, 0x3e, 0x80, 0x2f, 0x0c,
  0xa9, 0xfe, 0x64, 0x53, 0x69, 0x7a,
]);

function padPassword(pw: string): Buffer {
  const pwBuf = Buffer.from(pw, "latin1");
  const out = Buffer.alloc(32);
  pwBuf.copy(out, 0, 0, Math.min(pwBuf.length, 32));
  if (pwBuf.length < 32) {
    PAD.copy(out, pwBuf.length, 0, 32 - pwBuf.length);
  }
  return out;
}

/** PDF 1.7 §7.6.3.3 Algorithm 2 (V=1, R=2): compute encryption key (5 bytes). */
function computeKey(password: string, oEntry: Buffer, permissions: number, fileId: Buffer): Buffer {
  const padded = padPassword(password);
  const md5 = createHash("md5");
  md5.update(padded);
  md5.update(oEntry);
  const permsBuf = Buffer.alloc(4);
  permsBuf.writeInt32LE(permissions, 0);
  md5.update(permsBuf);
  md5.update(fileId);
  const digest = md5.digest();
  return digest.subarray(0, 5); // 40-bit key
}

/** PDF 1.7 §7.6.3.4 Algorithm 3 (V=1, R=2): compute O (owner) entry. */
function computeOEntry(ownerPw: string, userPw: string): Buffer {
  const padded = padPassword(ownerPw || userPw);
  const md5 = createHash("md5").update(padded).digest();
  const rc4key = md5.subarray(0, 5);
  return rc4(rc4key, padPassword(userPw));
}

/** PDF 1.7 §7.6.3.4 Algorithm 4 (V=1, R=2): compute U (user) entry. */
function computeUEntry(key: Buffer): Buffer {
  return rc4(key, PAD);
}

/** Minimal RC4 (sufficient for fixture generation; not for production crypto). */
function rc4(key: Buffer, data: Buffer): Buffer {
  const s = new Uint8Array(256);
  for (let i = 0; i < 256; i++) s[i] = i;
  let j = 0;
  for (let i = 0; i < 256; i++) {
    j = (j + (s[i] as number) + (key[i % key.length] as number)) & 0xff;
    const tmp = s[i] as number;
    s[i] = s[j] as number;
    s[j] = tmp;
  }
  const out = Buffer.alloc(data.length);
  let i = 0;
  j = 0;
  for (let k = 0; k < data.length; k++) {
    i = (i + 1) & 0xff;
    j = (j + (s[i] as number)) & 0xff;
    const tmp = s[i] as number;
    s[i] = s[j] as number;
    s[j] = tmp;
    const t = ((s[i] as number) + (s[j] as number)) & 0xff;
    out[k] = (data[k] as number) ^ (s[t] as number);
  }
  return out;
}

/** Per-object key for stream/string encryption (V=1, R=2, §7.6.3.1 Algorithm 1). */
function objectKey(globalKey: Buffer, objNum: number, genNum: number): Buffer {
  const extended = Buffer.alloc(globalKey.length + 5);
  globalKey.copy(extended, 0);
  extended[globalKey.length] = objNum & 0xff;
  extended[globalKey.length + 1] = (objNum >> 8) & 0xff;
  extended[globalKey.length + 2] = (objNum >> 16) & 0xff;
  extended[globalKey.length + 3] = genNum & 0xff;
  extended[globalKey.length + 4] = (genNum >> 8) & 0xff;
  const digest = createHash("md5").update(extended).digest();
  const keyLen = Math.min(globalKey.length + 5, 16);
  return digest.subarray(0, keyLen);
}

function toHex(buf: Buffer): string {
  return buf.toString("hex").toUpperCase();
}

async function main(): Promise<void> {
  // Deterministic file ID (used both in trailer /ID and key derivation).
  const fileId = createHash("md5").update("pdf-to-docx-encrypted-fixture-v1").digest();

  // Permissions: PDF spec §7.6.3.2 — all-ones int32 except reserved low bits.
  // Use -4 (allow all) which is the default fully-permissive bitmask.
  const permissions = -4;

  const oEntry = computeOEntry(PASSWORD, PASSWORD);
  const key = computeKey(PASSWORD, oEntry, permissions, fileId);
  const uEntry = computeUEntry(key);

  // Build the page content stream (will be encrypted with the per-object key).
  const contentPlain = Buffer.from(
    "BT\n/F1 24 Tf\n72 720 Td\n(Encrypted fixture page 1) Tj\nET\n",
    "latin1",
  );
  const contentObjNum = 5;
  const contentEnc = rc4(objectKey(key, contentObjNum, 0), contentPlain);

  // Assemble the PDF body. We hand-craft a tiny but spec-conformant PDF 1.4
  // with an /Encrypt dict in the trailer.
  type Obj = { num: number; body: Buffer };
  const objects: Obj[] = [
    {
      num: 1,
      body: Buffer.from("<< /Type /Catalog /Pages 2 0 R >>", "latin1"),
    },
    {
      num: 2,
      body: Buffer.from("<< /Type /Pages /Kids [3 0 R] /Count 1 >>", "latin1"),
    },
    {
      num: 3,
      body: Buffer.from(
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] " +
          "/Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
        "latin1",
      ),
    },
    {
      num: 4,
      body: Buffer.from(
        "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
        "latin1",
      ),
    },
    {
      num: contentObjNum,
      body: Buffer.concat([
        Buffer.from(`<< /Length ${contentEnc.length} >>\nstream\n`, "latin1"),
        contentEnc,
        Buffer.from("\nendstream", "latin1"),
      ]),
    },
    {
      num: 6,
      body: Buffer.from(
        `<< /Filter /Standard /V 1 /R 2 /Length 40 ` +
          `/O <${toHex(oEntry)}> /U <${toHex(uEntry)}> /P ${permissions} >>`,
        "latin1",
      ),
    },
  ];

  const header = Buffer.from("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n", "latin1");
  const chunks: Buffer[] = [header];
  const offsets: number[] = [];
  let pos = header.length;
  for (const obj of objects) {
    offsets[obj.num] = pos;
    const prefix = Buffer.from(`${obj.num} 0 obj\n`, "latin1");
    const suffix = Buffer.from("\nendobj\n", "latin1");
    chunks.push(prefix, obj.body, suffix);
    pos += prefix.length + obj.body.length + suffix.length;
  }

  const xrefOffset = pos;
  const xrefLines: string[] = [];
  const numObjects = 7; // 0..6 inclusive
  xrefLines.push(`xref\n0 ${numObjects}\n`);
  xrefLines.push("0000000000 65535 f \n");
  for (let i = 1; i < numObjects; i++) {
    const off = offsets[i] ?? 0;
    xrefLines.push(`${String(off).padStart(10, "0")} 00000 n \n`);
  }
  const idHex = toHex(fileId);
  const trailer =
    `trailer\n<< /Size ${numObjects} /Root 1 0 R /Encrypt 6 0 R ` +
    `/ID [<${idHex}> <${idHex}>] >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  chunks.push(Buffer.from(xrefLines.join(""), "latin1"));
  chunks.push(Buffer.from(trailer, "latin1"));

  const pdfBytes = Buffer.concat(chunks);
  const outPath = path.resolve(
    import.meta.dirname,
    "../pdf/encrypted-known-password.pdf",
  );
  writeFileSync(outPath, pdfBytes);
  console.log(`Wrote ${outPath} (${pdfBytes.length} bytes, password="${PASSWORD}")`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
