import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@sonora/ui', '@sonora/shared', '@sonora/validation'],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
