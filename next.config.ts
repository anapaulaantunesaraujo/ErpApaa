import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  serverExternalPackages: ["archiver", "nodemailer", "exceljs", "imapflow", "mailparser"],
};

export default nextConfig;
