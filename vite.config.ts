import { defineConfig } from 'vite'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

export default defineConfig({
  base: './',
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (/\/src\/(ui\/|render\/(variants|itemArt)\.ts$)/.test(id)) return 'hud'
          if (/\/src\/(core|entities|systems|world)\//.test(id)) return 'gameplay'
        },
        onlyExplicitManualChunks: true,
      },
    },
  },
  plugins: [{
    name: 'grazhda-offline',
    apply: 'build',
    generateBundle(_options, bundle) {
      const shell = [
        './index.html', './manifest.webmanifest', './assets/ui/grazhda-192.webp', './assets/ui/grazhda-512.webp',
        ...['spring', 'summer', 'autumn', 'winter'].map(season => `./assets/terrain/slope_${season}.png`),
        ...Object.keys(bundle).filter(file => /\.(js|css)$/.test(file)).map(file => `./${file}`),
      ]
      const worker = readFileSync(new URL('./src/pwa/sw.js', import.meta.url), 'utf-8')
      const revision = createHash('sha256').update(JSON.stringify(shell) + worker).digest('hex').slice(0, 16)
      this.emitFile({
        type: 'asset', fileName: 'sw.js',
        source: `const REVISION = ${JSON.stringify(revision)};\nconst SHELL = ${JSON.stringify(shell)};\n${worker}`,
      })
    },
  }],
})
