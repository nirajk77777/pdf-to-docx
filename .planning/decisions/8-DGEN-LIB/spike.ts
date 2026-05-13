/**
 * DGEN-01 Spike — DOCX Generator Library Triple-Gate Test
 *
 * Goal: Determine empirically whether dolanmiu/docx v9.6.1 can emit an
 * absolutely-positioned text frame within +/-2pt of a target rect, with an
 * embedded TTF font visibly applied, and that Microsoft Word desktop opens
 * the file without a repair dialog.
 *
 * Triple gate (D-08):
 *   1. Word opens without error/repair dialog
 *   2. Frame within +/-2pt of (x=72pt, y=598pt from top, w=200pt, h=50pt)
 *   3. Embedded font (Liberation Sans) visibly applied
 *
 * Two output files:
 *   - sample.docx     : dolanmiu/docx path (w:framePr)
 *   - sample-raw.docx : raw OOXML + jszip path (wp:anchor + wps:txbx)
 *
 * Run: npx tsx .planning/decisions/8-DGEN-LIB/spike.ts
 */

import { writeFileSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  Document,
  Paragraph,
  TextRun,
  Packer,
  FrameAnchorType,
  HorizontalPositionAlign,
  VerticalPositionAlign,
} from "docx";
import JSZip from "jszip";

// ---------- Spike constants ----------
const PT = 12700; // 1 PDF point = 12700 EMU (English Metric Units)
const TARGET_X_PT = 72; // 1.0 in from left
const TARGET_Y_WORD_PT = 598; // 792 (page height) - 144 (y from PDF bottom) - 50 (h)
const TARGET_W_PT = 200;
const TARGET_H_PT = 50;
const PAGE_W_PT = 612; // US Letter
const PAGE_H_PT = 792;

const HERE = dirname(fileURLToPath(import.meta.url));
const FONT_PATH = join(HERE, "LiberationSans-Regular.ttf");
const FONT_NAME = "Liberation Sans";

const fontBytes = readFileSync(FONT_PATH);

// =====================================================================
// Step A — dolanmiu/docx path (w:framePr legacy text frame)
// =====================================================================

async function emitDolanmiu(): Promise<void> {
  const frameDescriptor = {
    position: {
      x: TARGET_X_PT * PT,
      y: TARGET_Y_WORD_PT * PT,
    },
    width: TARGET_W_PT * PT,
    height: TARGET_H_PT * PT,
    anchor: {
      horizontal: FrameAnchorType.PAGE,
      vertical: FrameAnchorType.PAGE,
    },
    alignment: {
      x: HorizontalPositionAlign.LEFT,
      y: VerticalPositionAlign.TOP,
    },
  } as const;

  // Note on font embedding via dolanmiu:
  // The Document constructor accepts a `fonts` array: { name, data }. This
  // adds the font to word/fontTable.xml and embeds the binary into the
  // package. Word desktop only renders the embedded font if the font name
  // referenced from TextRun matches the registered name exactly.
  const doc = new Document({
    fonts: [{ name: FONT_NAME, data: fontBytes }],
    sections: [
      {
        properties: {
          page: {
            size: {
              width: PAGE_W_PT * 20, // docx uses twips here (1pt = 20 twips)
              height: PAGE_H_PT * 20,
            },
          },
        },
        children: [
          new Paragraph({
            frame: frameDescriptor,
            children: [
              new TextRun({
                text: "Line one of the text frame.",
                font: FONT_NAME,
                size: 24, // half-points -> 12pt
              }),
            ],
          }),
          new Paragraph({
            frame: frameDescriptor,
            children: [
              new TextRun({
                text: "Line two.",
                font: FONT_NAME,
                size: 24,
              }),
            ],
          }),
        ],
      },
    ],
  });

  const buf = await Packer.toBuffer(doc);
  const outPath = join(HERE, "sample.docx");
  writeFileSync(outPath, buf);
  // eslint-disable-next-line no-console
  console.log(`[dolanmiu] wrote ${outPath} (${buf.byteLength} bytes)`);
}

// =====================================================================
// Step B — Raw OOXML + jszip fallback path
// =====================================================================

const CONTENT_TYPES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="ttf" ContentType="application/x-font-ttf"/>
  <Default Extension="obfx" ContentType="application/vnd.openxmlformats-officedocument.obfuscatedFont"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>
  <Override PartName="/word/fontTable.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.fontTable+xml"/>
  <Override PartName="/word/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>
</Types>`;

const ROOT_RELS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

const DOCUMENT_RELS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/fontTable" Target="fontTable.xml"/>
  <Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>
</Relationships>`;

// fontTable.xml references the embedded font via a relationship in
// word/_rels/fontTable.xml.rels. Word reads embedRegular's r:id to locate the font binary.
const FONT_TABLE_RELS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdFontReg" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/font" Target="fonts/LiberationSans-Regular.ttf"/>
</Relationships>`;

const FONT_TABLE_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:fonts xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
         xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:font w:name="Liberation Sans">
    <w:panose1 w:val="020B0604020202020204"/>
    <w:charset w:val="00"/>
    <w:family w:val="swiss"/>
    <w:pitch w:val="variable"/>
    <w:embedRegular r:id="rIdFontReg"/>
  </w:font>
</w:fonts>`;

const SETTINGS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:embedTrueTypeFonts/>
  <w:embedSystemFonts/>
  <w:doNotSaveAsSingleFile/>
</w:settings>`;

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="Liberation Sans" w:hAnsi="Liberation Sans" w:cs="Liberation Sans"/>
        <w:sz w:val="24"/>
      </w:rPr>
    </w:rPrDefault>
    <w:pPrDefault/>
  </w:docDefaults>
</w:styles>`;

// Minimal theme1.xml — Word requires it for the part to be valid even if
// nothing in the document references it.
const THEME_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Office Theme">
  <a:themeElements>
    <a:clrScheme name="Office">
      <a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1>
      <a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1>
      <a:dk2><a:srgbClr val="44546A"/></a:dk2>
      <a:lt2><a:srgbClr val="E7E6E6"/></a:lt2>
      <a:accent1><a:srgbClr val="4472C4"/></a:accent1>
      <a:accent2><a:srgbClr val="ED7D31"/></a:accent2>
      <a:accent3><a:srgbClr val="A5A5A5"/></a:accent3>
      <a:accent4><a:srgbClr val="FFC000"/></a:accent4>
      <a:accent5><a:srgbClr val="5B9BD5"/></a:accent5>
      <a:accent6><a:srgbClr val="70AD47"/></a:accent6>
      <a:hlink><a:srgbClr val="0563C1"/></a:hlink>
      <a:folHlink><a:srgbClr val="954F72"/></a:folHlink>
    </a:clrScheme>
    <a:fontScheme name="Office">
      <a:majorFont>
        <a:latin typeface="Liberation Sans"/>
        <a:ea typeface=""/>
        <a:cs typeface=""/>
      </a:majorFont>
      <a:minorFont>
        <a:latin typeface="Liberation Sans"/>
        <a:ea typeface=""/>
        <a:cs typeface=""/>
      </a:minorFont>
    </a:fontScheme>
    <a:fmtScheme name="Office">
      <a:fillStyleLst>
        <a:solidFill><a:schemeClr val="phClr"/></a:solidFill>
        <a:solidFill><a:schemeClr val="phClr"/></a:solidFill>
        <a:solidFill><a:schemeClr val="phClr"/></a:solidFill>
      </a:fillStyleLst>
      <a:lnStyleLst>
        <a:ln w="6350" cap="flat" cmpd="sng" algn="ctr"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>
        <a:ln w="12700" cap="flat" cmpd="sng" algn="ctr"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>
        <a:ln w="19050" cap="flat" cmpd="sng" algn="ctr"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>
      </a:lnStyleLst>
      <a:effectStyleLst>
        <a:effectStyle><a:effectLst/></a:effectStyle>
        <a:effectStyle><a:effectLst/></a:effectStyle>
        <a:effectStyle><a:effectLst/></a:effectStyle>
      </a:effectStyleLst>
      <a:bgFillStyleLst>
        <a:solidFill><a:schemeClr val="phClr"/></a:solidFill>
        <a:solidFill><a:schemeClr val="phClr"/></a:solidFill>
        <a:solidFill><a:schemeClr val="phClr"/></a:solidFill>
      </a:bgFillStyleLst>
    </a:fmtScheme>
  </a:themeElements>
</a:theme>`;

// EMU values (1pt = 12700 EMU)
const POS_X_EMU = TARGET_X_PT * PT; // 914400
const POS_Y_EMU = TARGET_Y_WORD_PT * PT; // 7594600
const EXT_W_EMU = TARGET_W_PT * PT; // 2540000
const EXT_H_EMU = TARGET_H_PT * PT; // 635000
const PAGE_W_TWIPS = PAGE_W_PT * 20; // 12240
const PAGE_H_TWIPS = PAGE_H_PT * 20; // 15840

const DOCUMENT_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document
  xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
  xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
  xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
  xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
  xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape">
  <w:body>
    <w:p>
      <w:r>
        <w:drawing>
          <wp:anchor distT="0" distB="0" distL="0" distR="0"
                     simplePos="0" relativeHeight="251658240"
                     behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1">
            <wp:simplePos x="0" y="0"/>
            <wp:positionH relativeFrom="page">
              <wp:posOffset>${POS_X_EMU}</wp:posOffset>
            </wp:positionH>
            <wp:positionV relativeFrom="page">
              <wp:posOffset>${POS_Y_EMU}</wp:posOffset>
            </wp:positionV>
            <wp:extent cx="${EXT_W_EMU}" cy="${EXT_H_EMU}"/>
            <wp:effectExtent l="0" t="0" r="0" b="0"/>
            <wp:wrapNone/>
            <wp:docPr id="1" name="TextBox1"/>
            <wp:cNvGraphicFramePr/>
            <a:graphic>
              <a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape">
                <wps:wsp>
                  <wps:cNvSpPr txBox="1"/>
                  <wps:spPr>
                    <a:xfrm>
                      <a:off x="${POS_X_EMU}" y="${POS_Y_EMU}"/>
                      <a:ext cx="${EXT_W_EMU}" cy="${EXT_H_EMU}"/>
                    </a:xfrm>
                    <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
                    <a:noFill/>
                    <a:ln><a:noFill/></a:ln>
                  </wps:spPr>
                  <wps:txbx>
                    <w:txbxContent>
                      <w:p>
                        <w:pPr><w:rPr><w:rFonts w:ascii="Liberation Sans" w:hAnsi="Liberation Sans"/><w:sz w:val="24"/></w:rPr></w:pPr>
                        <w:r>
                          <w:rPr><w:rFonts w:ascii="Liberation Sans" w:hAnsi="Liberation Sans"/><w:sz w:val="24"/></w:rPr>
                          <w:t>Line one of the text frame.</w:t>
                        </w:r>
                      </w:p>
                      <w:p>
                        <w:pPr><w:rPr><w:rFonts w:ascii="Liberation Sans" w:hAnsi="Liberation Sans"/><w:sz w:val="24"/></w:rPr></w:pPr>
                        <w:r>
                          <w:rPr><w:rFonts w:ascii="Liberation Sans" w:hAnsi="Liberation Sans"/><w:sz w:val="24"/></w:rPr>
                          <w:t>Line two.</w:t>
                        </w:r>
                      </w:p>
                    </w:txbxContent>
                  </wps:txbx>
                  <wps:bodyPr wrap="square" rtlCol="0" anchor="t"/>
                </wps:wsp>
              </a:graphicData>
            </a:graphic>
          </wp:anchor>
        </w:drawing>
      </w:r>
    </w:p>
    <w:sectPr>
      <w:pgSz w:w="${PAGE_W_TWIPS}" w:h="${PAGE_H_TWIPS}"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;

async function emitRawOoxml(): Promise<void> {
  const zip = new JSZip();
  zip.file("[Content_Types].xml", CONTENT_TYPES_XML);
  zip.file("_rels/.rels", ROOT_RELS_XML);
  zip.file("word/document.xml", DOCUMENT_XML);
  zip.file("word/_rels/document.xml.rels", DOCUMENT_RELS_XML);
  zip.file("word/fontTable.xml", FONT_TABLE_XML);
  zip.file("word/_rels/fontTable.xml.rels", FONT_TABLE_RELS_XML);
  zip.file("word/settings.xml", SETTINGS_XML);
  zip.file("word/styles.xml", STYLES_XML);
  zip.file("word/fonts/LiberationSans-Regular.ttf", fontBytes);
  zip.file("word/theme/theme1.xml", THEME_XML);

  const buf = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  const outPath = join(HERE, "sample-raw.docx");
  writeFileSync(outPath, buf);
  // eslint-disable-next-line no-console
  console.log(`[raw-ooxml] wrote ${outPath} (${buf.byteLength} bytes)`);
}

// =====================================================================
// Main
// =====================================================================
async function main(): Promise<void> {
  await emitDolanmiu();
  await emitRawOoxml();
  // eslint-disable-next-line no-console
  console.log("DGEN-01 spike complete.");
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error(err);
  process.exit(1);
});
