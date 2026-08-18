import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // Raiz do dominio. O nginx serve os assets em `location ~* ^/assets/`;
  // qualquer prefixo aqui gera src="/prefixo/assets/..." que nao casa com essa
  // regra, cai no fallback do SPA e o navegador recebe HTML no lugar do JS.
  base: '/',
  build: {
    outDir: '../public',
    emptyOutDir: false,
  },
  server: {
    proxy: {
      // Dev local: API Node em backend-node (npm run dev, porta 3000)
      '/api': {
        target: 'http://127.0.0.1:3000',
        changeOrigin: true,
      },
      '/sistemas/rastor/rastor_v1/api': {
        target: 'https://trackmax.com.br',
        changeOrigin: true,
      }
    }
  }
})
