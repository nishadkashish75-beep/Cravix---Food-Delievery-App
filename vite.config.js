import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
const rootDir = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(rootDir, "frontend");
const distDir = path.resolve(rootDir, "dist");
const localFirebaseConfigPath = path.resolve(rootDir, "firebase-applet-config.json");
const localFirebaseConfig = fs.existsSync(localFirebaseConfigPath)
  ? JSON.parse(fs.readFileSync(localFirebaseConfigPath, "utf8"))
  : {};
var stdin_default = defineConfig(() => {
  return {
    root: frontendDir,
    envDir: rootDir,
    publicDir: path.resolve(frontendDir, "public"),
    define: {
      __FIREBASE_CONFIG__: JSON.stringify(localFirebaseConfig)
    },
    build: {
      outDir: distDir,
      emptyOutDir: true,
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: "vendor-react",
                test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/
              },
              {
                name: "vendor-firebase",
                test: /[\\/]node_modules[\\/](firebase|@firebase)[\\/]/
              },
              {
                name: "vendor-charts",
                test: /[\\/]node_modules[\\/](recharts|d3-|victory-)[\\/]/
              },
              {
                name: "vendor-maps",
                test: /[\\/]node_modules[\\/]@vis\.gl[\\/]/
              },
              {
                name: "vendor-ui",
                test: /[\\/]node_modules[\\/](lucide-react|motion|framer-motion)[\\/]/
              },
              {
                name: "app-data",
                test: /[\\/]frontend[\\/]src[\\/]data[\\/]/
              },
              {
                name: "app-admin",
                test: /[\\/]frontend[\\/]src[\\/]components[\\/](Admin|EarningsSettlement|MongoDatabase|PartnerApproval|RestaurantMigration|CustomizationGroup)/
              },
              {
                name: "app-dashboards",
                test: /[\\/]frontend[\\/]src[\\/]components[\\/](DeliveryPartner|DeliveryEarnings|RestaurantDashboard|RestaurantLogin|LiveOrderTracker|LandingPage|DiscoveryMap)/
              },
              {
                name: "app-modals",
                test: /[\\/]frontend[\\/]src[\\/]components[\\/](CartDrawer|DiningAssistant|DishCustomization|LocationModal|OrderSuccess|RazorpayCheckout|RestaurantMenu|RestaurantReviews|SupportTickets|UserProfile|AddressesView)/
              }
            ]
          }
        }
      }
    },
    plugins: [
      react(),
      tailwindcss(),
      // Copies frontend/src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: "copy-unbundled-src-assets",
        apply: "build",
        closeBundle(error) {
          if (error) {
            return;
          }
          const srcAssets = path.resolve(frontendDir, "src/assets");
          const distAssets = path.resolve(distDir, "src/assets");
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
        }
      }
    ],
    resolve: {
      alias: {
        "@": frontendDir
      }
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== "true",
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === "true" ? null : {}
    }
  };
});
export {
  stdin_default as default
};
