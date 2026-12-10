import { execSync } from 'node:child_process'
import process from 'node:process'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Versión del build: SHA corto de git (Vercel lo da en VERCEL_GIT_COMMIT_SHA),
// o la hora del build si no hay git. La misma va a __APP_VERSION__ y a /version.json.
function versionDelBuild() {
  const sha = process.env.VERCEL_GIT_COMMIT_SHA
  if (sha) return sha.slice(0, 7)
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
  } catch {
    return `t${Date.now().toString(36)}`
  }
}

const APP_VERSION = versionDelBuild()

// Emite dist/version.json en cada build: el aviso de versión nueva lo compara con __APP_VERSION__.
function archivoVersion() {
  return {
    name: 'almacen-version-json',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: `${JSON.stringify({ version: APP_VERSION })}\n` })
    },
  }
}

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(APP_VERSION),
  },
  plugins: [
    react(),
    tailwindcss(),
    archivoVersion(),
  ],
})
