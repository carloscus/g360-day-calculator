import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const MARKER = 'BUILD_ASSETS'
const JS_CSS = /\.(js|css)$/
const EXCLUDE_FROM_PRECACHE = ['g360-sw.js', 'g360-precache.json']

/**
 * Recorre dist/g360-assets/ y devuelve los paths relativos de los archivos
 * .js/.css. Recorre el directorio, no el HTML: cubre chunks dinámicos futuros.
 */
export function collectHashedAssets(distDir) {
  const assetsDir = join(distDir, 'g360-assets')
  if (!existsSync(assetsDir)) return []
  return readdirSync(assetsDir)
    .filter((f) => JS_CSS.test(f))
    .map((f) => `./g360-assets/${f}`)
    .sort()
}

/**
 * Extrae refs de link[href] y script[src] de dist/index.html (NO meta).
 * Devuelve un Set de paths tal como aparecen en el HTML.
 */
export function collectHtmlRefs(distDir) {
  const html = join(distDir, 'index.html')
  if (!existsSync(html)) return new Set()
  const text = readFileSync(html, 'utf8')
  const refs = new Set()
  for (const m of text.matchAll(/<(?:link|script)\b[^>]*?(?:href|src)=["']([^"']+)["']/gi)) {
    refs.add(m[1])
  }
  return refs
}

/**
 * Construye la lista de precache: ./<nombre>. Invariante: ninguna entrada
 * empieza con /, // ni esquema http:/https:. Lista vacía -> error.
 * Conjunto = refs del HTML ∪ assets hasheados del dir ∪ {./, ./index.html, ./feriados.json},
 * excluyendo g360-sw.js y g360-precache.json. Dedup, ordenado.
 */
export function buildPrecacheList(files) {
  const jsCss = files.filter((f) => JS_CSS.test(f))
  return validatePrecacheList(jsCss)
}

/**
 * Valida que ninguna entrada sea absoluta (/ , // , http: , https:).
 * Lista vacía -> error. No filtra por extensión: se usa para la lista final
 * que incluye .svg, .json y las entradas sin extensión (./, ./index.html).
 */
export function validatePrecacheList(files) {
  const list = files.map((f) => {
    if (f.startsWith('/') || f.startsWith('//') || /^https?:/i.test(f)) {
      throw new Error(`validatePrecacheList: entrada absoluta prohibida "${f}"`)
    }
    const clean = f.replace(/^\.\//, '')
    return `./${clean}`
  })
  if (list.length === 0) throw new Error('validatePrecacheList: lista de precache vacía — no se escribe un SW que precachea nada')
  return list
}

/**
 * Reemplaza por línea completa el marcador BUILD_ASSETS con la declaración
 * de la lista. Idempotente. Falla ruidoso si falta el marcador.
 */
export function injectPrecache(swSource, list) {
  const decl = `const BUILD_ASSETS = ${JSON.stringify(list)} // g360-precache:build`
  const lines = swSource.split('\n')
  let replaced = false
  const out = lines.map((line) => {
    if (line.includes(MARKER)) {
      replaced = true
      return decl
    }
    return line
  })
  if (!replaced) {
    throw new Error(`injectPrecache: marcador "${MARKER}" no encontrado en el SW — agregá "const BUILD_ASSETS = [] // g360-precache:build" a public/g360-sw.js`)
  }
  return out.join('\n')
}

function normEntry(e) {
  return e.replace(/^\.\//, '').replace(/\\/g, '/').toLowerCase()
}

/**
 * Lee dist/g360-sw.js, inyecta la lista de precache, escribe dist/g360-sw.js
 * y dist/g360-precache.json (array JSON plano de strings, sin timestamps).
 * Exit ≠ 0 en cualquier error.
 */
export function main() {
  const distDir = 'dist'
  const swPath = join(distDir, 'g360-sw.js')
  if (!existsSync(swPath)) throw new Error(`main: no existe ${swPath} — corré "vite build" primero`)

  const htmlRefs = collectHtmlRefs(distDir)
  const hashed = collectHashedAssets(distDir)
  const obligatorios = ['./', './index.html', './feriados.json']

  const set = new Set()
  for (const r of htmlRefs) set.add(r)
  for (const h of hashed) set.add(h)
  for (const o of obligatorios) set.add(o)
  for (const ex of EXCLUDE_FROM_PRECACHE) for (const key of [...set]) if (normEntry(key) === normEntry(ex)) set.delete(key)

  const files = [...set].sort()
  const list = validatePrecacheList(files)

  const swSource = readFileSync(swPath, 'utf8')
  const swInjected = injectPrecache(swSource, list)
  writeFileSync(swPath, swInjected)
  writeFileSync(join(distDir, 'g360-precache.json'), JSON.stringify(list, null, 2) + '\n')
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  try {
    main()
  } catch (err) {
    console.error(err.message)
    process.exit(1)
  }
}
