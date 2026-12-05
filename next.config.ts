import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  serverExternalPackages: ["adm-zip", "archiver", "nodemailer", "exceljs", "imapflow", "mailparser"],
};

export default nextConfig;
