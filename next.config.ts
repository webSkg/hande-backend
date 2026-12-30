import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Reserve room for multipart headers and text fields around a 10 MiB file.
  experimental: { proxyClientMaxBodySize: "11mb" },
  serverExternalPackages: ["@hyzyla/pdfium", "sharp"],
  // Local uploads are runtime data, never part of a build or standalone package.
  outputFileTracingExcludes: { "/*": ["./private/**/*", "./public/uploads/**/*"] },
  outputFileTracingIncludes: { "/api/{documents/*,csr-enquiries,admin/media/upload-public}": ["./node_modules/@hyzyla/pdfium/dist/*.wasm"] },
  output: process.env.NEXT_STANDALONE === "1" ? "standalone" : undefined,
};

export default nextConfig;
