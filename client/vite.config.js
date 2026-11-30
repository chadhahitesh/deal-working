import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';
const hosted = process.env.VITE_HOSTED === '1';
export default defineConfig({
  plugins: [react(), ...(hosted ? [viteSingleFile()] : [])],
  build: hosted ? { outDir: 'dist-hosted', chunkSizeWarningLimit: 4000 } : { chunkSizeWarningLimit: 2000 },
  server: { port: 5173, proxy: { '/api': 'http://localhost:4000' }, fs: { allow: ['..'] } },
});
