import { defineConfig } from 'vite';
// Fixed port (5190, after Z-Day Drill's 5180): the phone reaches it through
// `adb reverse tcp:5190 tcp:5190`. Two pages: the menu and the mouth in AR.
export default defineConfig({
  base: './',
  server: { host: '127.0.0.1', port: 5190, strictPort: true },
  preview: { host: '127.0.0.1', port: 5191, strictPort: true },
  build: {
    target: 'es2022',
    rolldownOptions: {
      input: { menu: 'index.html', play: 'play.html' },
    },
  },
});
