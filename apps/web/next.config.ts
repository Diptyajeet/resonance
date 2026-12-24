import type { NextConfig } from 'next';

const config: NextConfig = {
  transpilePackages: ['@resonance/form', '@resonance/shared'],
  devIndicators: false,
  poweredByHeader: false,
  // Next.js otherwise writes an AGENTS.md into the project on every start.
  agentRules: false,
  experimental: { agentUpgrade: false },
  headers: async () => [
    {
      // Both are needed before a browser allows shared memory with the audio thread.
      source: '/:path*',
      headers: [
        { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
        { key: 'Cross-Origin-Embedder-Policy', value: 'require-corp' },
      ],
    },
  ],
};

export default config;
