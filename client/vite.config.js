import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In development, calls to /api go to the Express server on port 5000.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    fs: { allow: ['..'] },          // the shared calculation in ../shared
    proxy: { '/api': 'http://localhost:5000' }
  }
});
