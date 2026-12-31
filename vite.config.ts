import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      output: {
        onlyExplicitManualChunks: true,
        manualChunks(id) {
          const normId = id.replace(/\\/g, '/');
          if (normId.includes('/shared/allPlayers')) return 'nba-directory';
          if (normId.includes('/shared/simProfiles')) return 'sim-profiles';
          if (normId.includes('/shared/possessionKernel')) return 'possession-kernel';
          if (normId.includes('/shared/soloEngine')) return 'solo-engine';
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/socket.io': {
        target: 'http://localhost:3001',
        ws: true,
        changeOrigin: true,
      },
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
});
