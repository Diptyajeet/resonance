import type { NextConfig } from 'next';

const config: NextConfig = {
  transpilePackages: ['@resonance/form', '@resonance/shared'],
  devIndicators: false,
  agentRules: false,
  poweredByHeader: false,
};

export default config;
