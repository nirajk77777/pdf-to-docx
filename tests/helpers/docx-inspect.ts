// DOCX inspection harness for Phase 2 generate tests.
//
// Unzips a generated DOCX `Buffer` and parses the four files we make assertions against:
//   - word/document.xml        (body, paragraphs, runs, hyperlinks, drawings, table cells)
//   - word/numbering.xml       (w:abstractNum + w:num)
//   - word/_rels/document.xml.rels  (hyperlink + image relationships)
//   - docProps/core.xml        (dc:title, dc:creator, dc:subject, cp:keywords)
//
// Returns BOTH parsed objects and raw strings — substring assertions against raw XML are
// the right tool for shipped-DOCX inspection (we own both sides; regexes are robust).

import { XMLParser } from "fast-xml-parser";
import JSZip from "jszip";

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  // Keep order-sensitive arrays intact (paragraphs, runs).
  preserveOrder: false,
  allowBooleanAttributes: true,
});

export interface DocxInspection {
  document: unknown;
  numbering: unknown;
  rels: unknown;
  core: unknown;
  raw: {
    docXml: string;
    numXml: string;
    relsXml: string;
    coreXml: string;
  };
  zip: JSZip;
}

export async function inspectDocx(buffer: Buffer): Promise<DocxInspection> {
  const zip = await JSZip.loadAsync(buffer);

  const docFile = zip.file("word/document.xml");
  const numFile = zip.file("word/numbering.xml");
  const relsFile = zip.file("word/_rels/document.xml.rels");
  const coreFile = zip.file("docProps/core.xml");

  if (!docFile) throw new Error("word/document.xml missing from DOCX");
  if (!relsFile) throw new Error("word/_rels/document.xml.rels missing from DOCX");
  if (!coreFile) throw new Error("docProps/core.xml missing from DOCX");

  const docXml = await docFile.async("string");
  const numXml = numFile ? await numFile.async("string") : "";
  const relsXml = await relsFile.async("string");
  const coreXml = await coreFile.async("string");

  return {
    document: parser.parse(docXml),
    numbering: numXml ? parser.parse(numXml) : null,
    rels: parser.parse(relsXml),
    core: parser.parse(coreXml),
    raw: { docXml, numXml, relsXml, coreXml },
    zip,
  };
}
