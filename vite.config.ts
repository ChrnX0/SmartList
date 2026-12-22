import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => ({
  // A versão dos testes vai para outra pasta, para nunca ser medida ou publicada no lugar da real.
  build: {
    outDir: mode === 'emulador' ? 'dist-emulador' : 'dist',
    // O Firebase sozinho passa de 500 kB (tamanho sem compressão), o limite padrão do aviso.
    // O limite que vale para o app é o total comprimido, conferido por "npm run peso".
    chunkSizeWarningLimit: 700,
    rolldownOptions: {
      output: {
        // O Firebase fica num arquivo próprio: ele muda pouco, então uma versão nova do app não o baixa de novo.
        codeSplitting: { groups: [{ name: 'firebase', test: /node_modules[\\/]@?firebase[\\/]/ }] },
      },
    },
  },
  plugins: [
    react(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      // O formato padrão (es) usa uma opção que o Vite 8 marcou como obsoleta.
      injectManifest: { rollupFormat: 'iife' },
      // Quem usa decide quando atualizar: trocar a versão sozinho poderia recarregar a tela no meio do trabalho.
      registerType: 'prompt',
      includeAssets: ['icones/icone.svg'],
      manifest: {
        name: 'SmartList',
        short_name: 'SmartList',
        description: 'Listas compartilhadas para a equipe.',
        lang: 'pt-BR',
        display: 'standalone',
        start_url: '/',
        background_color: '#f3f3f7',
        theme_color: '#f3f3f7',
        icons: [
          { src: '/icones/icone-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icones/icone-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icones/icone-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
}));
