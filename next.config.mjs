/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: {
    // Reuse prefetched menu data briefly so operational data stays fresh.
    staleTimes: { static: 10 },
  },
};

export default nextConfig;
