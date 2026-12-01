import { defineConfig } from 'vite';

export default defineConfig({
  // Puerto fijo: Chrome guarda el permiso del control (y luego los récords) por dirección.
  server: { host: 'localhost', port: 5173, strictPort: true },
});
