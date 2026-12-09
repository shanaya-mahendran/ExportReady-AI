import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  serverExternalPackages: ["@napi-rs/canvas", "tesseract.js", "pdfjs-dist"],
  outputFileTracingIncludes: {
    "/api/shipments/**/documents": [
      "./prompts/**/*",
      "./node_modules/pdfjs-dist/legacy/build/**/*",
      "./node_modules/tesseract.js/src/**/*",
      "./node_modules/tesseract.js/package.json",
      "./node_modules/tesseract.js-core/**/*",
      "./node_modules/wasm-feature-detect/**/*",
      "./node_modules/zlibjs/**/*",
      "./node_modules/regenerator-runtime/**/*",
      "./node_modules/bmp-js/**/*",
      "./node_modules/is-url/**/*",
    ],
    "/api/shipments/**/checks": ["./prompts/**/*"],
    "/api/issues/**": ["./prompts/**/*"],
    "/api/evaluation": ["./eval/out/**/*"],
  },
  turbopack: {
    root: path.resolve(__dirname),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
