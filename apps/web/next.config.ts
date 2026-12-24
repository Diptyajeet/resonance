import type { NextConfig } from 'next';

const config: NextConfig = {
  transpilePackages: ['@resonance/form', '@resonance/shared'],
  devIndicators: false,
  // Next.js otherwise writes an AGENTS.md into the project on every start.
  agentRules: false,
  experimental: { agentUpgrade: false },
  poweredByHeader: false,
};

export default config;
