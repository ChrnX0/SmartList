import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => ({
  // O Firestore traz uma biblioteca grande para um tipo de busca que o app não faz. Ver o arquivo que entra no lugar.
  resolve: { alias: { re2js: fileURLToPath(new URL('./src/dados/sem-re2js.ts', import.meta.url)) } },
  // A versão dos testes vai para outra pasta, para nunca ser medida ou publicada no lugar da real.
  build: {
    outDir: mode === 'emulador' ? 'dist-emulador' : 'dist',
    // O Firebase sozinho passa de 500 kB (tamanho sem compressão), o limite padrão do aviso.
    // O limite que vale para o app é o total comprimido, conferido por "npm run peso".
    chunkSizeWarningLimit: 700,
    rolldownOptions: {
      output: {
        // O Firebase fica num arquivo próprio: ele muda pouco, então uma versão nova do app não o baixa de novo.
        // O de avisos fica à parte: todos o guardam (uns 8 KB), mas só o executa quem liga os avisos.
        codeSplitting: {
          groups: [
            // Primeiro o que todos usam: um grupo leva junto tudo de que depende, e o de avisos levaria o Firebase inteiro.
            { name: 'firebase', test: /node_modules[\\/](@firebase[\\/](?!messaging|installations)|firebase[\\/](?!messaging))/, priority: 2 },
            { name: 'mensagens', test: /node_modules[\\/]@firebase[\\/](messaging|installations)[\\/]/, priority: 1 },
          ],
        },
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
      // O arquivo de avisos também entra na cópia do aparelho: depois de uma publicação, a rede já não tem o da versão aberta.
      injectManifest: { rollupFormat: 'iife', globPatterns: ['**/*.{js,css,html,woff2}'] },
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
        background_color: '#ffffff',
        theme_color: '#ffffff',
        icons: [
          { src: '/icones/icone-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icones/icone-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icones/icone-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
}));
