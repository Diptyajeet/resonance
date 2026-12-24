import type { NextConfig } from 'next';

const config: NextConfig = {
  transpilePackages: ['@resonance/form', '@resonance/shared'],
  devIndicators: false,
  poweredByHeader: false,
  // Next.js otherwise writes an AGENTS.md into the project on every start.
  agentRules: false,
  experimental: { agentUpgrade: false },
  serverExternalPackages: ['@electric-sql/pglite', 'pg'],
  // Read from the disk while running, so a build has to bring them along.
  outputFileTracingIncludes: { '/**': ['./public/tracks/*.json', './drizzle/**'] },
  headers: async () => [
    {
      // Both are needed before a browser allows shared memory with the audio thread.
      source: '/:path*',
      headers: [
        { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
        { key: 'Cross-Origin-Embedder-Policy', value: 'require-corp' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Permissions-Policy', value: 'microphone=(self), camera=(), geolocation=()' },
      ],
    },
  ],
};

export default config;
