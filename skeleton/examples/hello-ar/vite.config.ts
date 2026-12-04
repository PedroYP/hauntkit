import { defineConfig } from 'vite';

// Fixed port and an explicit IPv4 host: the phone reaches the dev server
// through `adb reverse tcp:5170 tcp:5170`, and a fixed address keeps the
// forwarding target unambiguous.
export default defineConfig({
  base: './',
  server: { host: '127.0.0.1', port: 5170, strictPort: true },
  preview: { host: '127.0.0.1', port: 5171, strictPort: true },
  // Two pages: the AR app, and the drawing page reached before AR (T12).
  build: {
    target: 'es2022',
    rolldownOptions: { input: { main: 'index.html', drawing: 'drawing.html' } },
  },
});
