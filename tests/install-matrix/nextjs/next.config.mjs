/** @type {import('next').NextConfig} */
export default {
  // T-02-15 mitigation: keep native bindings out of the serverless bundle.
  // Next 15 honours `serverExternalPackages` for server components and route handlers.
  serverExternalPackages: ["pdfjs-dist", "@napi-rs/canvas"],
};
