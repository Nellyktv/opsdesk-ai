import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import config from '../../config.json';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: config.webPort,
    strictPort: true,
    proxy: { '/api': 'http://127.0.0.1:' + config.apiPort },
  },
});
