import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  output: "standalone",
  serverExternalPackages: [
    "pdfkit",
    "tesseract.js",
    "jszip",
    "pngjs",
    "pdf-lib",
    "@prisma/client",
    "prisma",
  ],
  turbopack: {
    root: path.join(__dirname),
  },
};

export default nextConfig;
