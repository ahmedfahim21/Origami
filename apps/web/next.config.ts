import { join } from "node:path";
import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["@origami/core"],
  turbopack: { root: join(import.meta.dirname, "../..") },
};

export default config;
