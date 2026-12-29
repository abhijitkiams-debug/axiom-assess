/** @type {import('next').NextConfig} */
const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Camera + microphone are needed by the proctored test room only (same origin).
  { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=()" },
];
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  experimental: { serverActions: { bodySizeLimit: "6mb" }, instrumentationHook: true },
  async headers() {
    // Location is for marking attendance, on that page and on the one shown there without signal; nowhere else (time-and-exit D10).
    const located = [{ key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(self)" }];
    return [{ source: "/:path*", headers: securityHeaders }, ...["/my/attendance", "/attendance-offline.html"].map((source) => ({ source, headers: located }))];
  },
};
export default nextConfig;
