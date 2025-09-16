import { build } from 'esbuild'
import { builtinModules } from 'module'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const production = process.argv[2] === 'production'

export default async function buildPlugin() {
  const config = {
    entryPoints: ['src/main.ts'],
    bundle: true,
    external: [
      'obsidian',
      'electron',
      '@codemirror/*',
      ...builtinModules
    ],
    format: 'cjs',
    platform: 'node',
    target: 'node16',
    logLevel: 'info',
    sourcemap: production ? false : 'inline',
    outfile: 'main.js',
    minify: production,
    define: {
      'process.env.NODE_ENV': JSON.stringify(production ? 'production' : 'development')
    }
  }

  try {
    await build(config)
    console.log('Build completed successfully')
  } catch (error) {
    console.error('Build failed:', error)
    process.exit(1)
  }
}

buildPlugin()