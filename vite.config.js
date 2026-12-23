import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url)))

// Writes sw.js with the list of every built file, so the site opens without internet.
const serviceWorker = () => ({
  name: 'service-worker',
  apply: 'build',
  generateBundle(_, bundle) {
    const files = ['/', '/favicon.svg', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png',
      ...Object.keys(bundle).filter(f => f !== 'index.html').map(f => `/${f}`)]
    const hash = createHash('sha256').update(files.join()).update(readFileSync(new URL('./index.html', import.meta.url))).digest('hex').slice(0, 12)
    const source = readFileSync(new URL('./src/service-worker.js', import.meta.url), 'utf8')
      .replace('__VERSION__', hash).replace('__FILES__', JSON.stringify(files))
    this.emitFile({ type: 'asset', fileName: 'sw.js', source })
  }
})

export default defineConfig({
  plugins: [react(), tailwindcss(), serviceWorker()],
  define: { __APP_VERSION__: JSON.stringify(version) }
})
