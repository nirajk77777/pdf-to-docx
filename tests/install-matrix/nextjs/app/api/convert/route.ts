import type { DocumentAST } from "pdf-to-docx";
import { generateDocx } from "pdf-to-docx";

export const runtime = "nodejs";

export async function POST(): Promise<Response> {
  const ast: DocumentAST = {
    pages: [
      {
        pageNumber: 1,
        blocks: [
          {
            type: "paragraph",
            runs: [{ text: "Hello from Next.js install-matrix" }],
          },
        ],
        source: "deterministic",
        confidence: 1.0,
      },
    ],
    metadata: { title: "Next smoke" },
  };
  const buf = await generateDocx(ast);
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": "attachment; filename=out.docx",
    },
  });
}
