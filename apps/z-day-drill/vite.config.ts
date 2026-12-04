import { defineConfig } from 'vite';

// Fixed port (5180, next to hello-ar's 5170): the phone reaches it through
// `adb reverse tcp:5180 tcp:5180`. Two pages: the menu and the drill in AR.
export default defineConfig({
  base: './',
  server: { host: '127.0.0.1', port: 5180, strictPort: true },
  preview: { host: '127.0.0.1', port: 5181, strictPort: true },
  build: {
    target: 'es2022',
    rolldownOptions: {
      input: { menu: 'index.html', play: 'play.html' },
    },
  },
});
