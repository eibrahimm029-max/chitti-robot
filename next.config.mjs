/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // firebase-admin must run as a normal Node package, not be bundled.
  serverExternalPackages: ['firebase-admin'],
  // The build must not stop on lint rules. The code is checked by the tests instead.
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
