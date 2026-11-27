import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // transformers.js / onnxruntime / pg must stay server-side Node modules
  serverExternalPackages: ["@huggingface/transformers", "onnxruntime-node", "pg", "postgres", "exceljs"],
};
export default nextConfig;
