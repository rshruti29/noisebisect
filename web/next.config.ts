import type { NextConfig } from "next";

const config: NextConfig = { agentRules: false, experimental: { optimizePackageImports: ["@phosphor-icons/react"] } };

export default config;
