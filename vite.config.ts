import {defineConfig} from 'vite';
export default defineConfig({
 base:'./',
 server:{proxy:{'/api/ambient':'http://127.0.0.1:8787'}},
 build:{rollupOptions:{output:{manualChunks:{three:['three'],audio:['howler']}}}}
});
