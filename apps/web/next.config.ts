import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@secret-hitler/shared-types", "@secret-hitler/game-engine"],
};

export default nextConfig;
