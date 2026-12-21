try {
  // Automatically load .env (or supabase/.env fallback) into process.env in Node 20+
  if (typeof process !== 'undefined' && typeof (process as any).loadEnvFile === 'function') {
    try {
      (process as any).loadEnvFile();
    } catch {
      // No root .env
    }
    if (!process.env.SUPABASE_SECRET_KEY) {
      try {
        (process as any).loadEnvFile('supabase/.env');
      } catch {
        // No supabase/.env
      }
    }
  }
} catch {
  // Ignore
}

import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";
import { adminApiPlugin } from "./src/server/adminVitePlugin.ts";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
  },
  plugins: [
    adminApiPlugin(),
    react(),
    mode === 'development' && componentTagger(),
  ].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          if (id.includes('react-dom') || id.includes('react-router-dom') || id.includes('/react/')) {
            return 'vendor-react';
          }
          if (id.includes('@supabase/supabase-js')) {
            return 'vendor-supabase';
          }
          if (id.includes('@tanstack/react-query')) {
            return 'vendor-query';
          }
          if (id.includes('recharts') || id.includes('d3-')) {
            return 'vendor-charts';
          }
          if (id.includes('framer-motion')) {
            return 'vendor-motion';
          }
          if (id.includes('@radix-ui') || id.includes('lucide-react')) {
            return 'vendor-ui';
          }
        },
      },
    },
  },
}));
