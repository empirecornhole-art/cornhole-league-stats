/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    // 40 is used by the faint hero watermark; 75 is Next's default for everything else.
    qualities: [40, 75],
    // Week photos live in the public Vercel Blob store; allow the image optimizer to resize them.
    remotePatterns: [{ protocol: "https", hostname: "*.public.blob.vercel-storage.com" }],
  },
  // The weekly reel is built with ffmpeg and sharp on the server. Keep them as real
  // node_modules (not bundled) and make sure the ffmpeg binary and the card assets
  // ship with the two routes that build reels.
  serverExternalPackages: ["ffmpeg-static", "sharp"],
  outputFileTracingIncludes: {
    "/api/cron/social": ["./node_modules/ffmpeg-static/ffmpeg*", "./app/fonts/anton-400.ttf", "./public/ec-logo.png"],
    "/api/admin/auto-post": ["./node_modules/ffmpeg-static/ffmpeg*", "./app/fonts/anton-400.ttf", "./public/ec-logo.png"],
  },
};
module.exports = nextConfig;
