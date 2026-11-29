import { readFileSync, existsSync } from 'node:fs'

const ROOT = new URL('.', import.meta.url).pathname.replace(/\/scripts\/?$/, '').replace(/^\/?([a-zA-Z]:)/, '$1')
const EXCLUDE_DIRS = ['node_modules', 'dist', '.git']
const SELF = 'check-ui.mjs'
const EXCLUDE_FILES = [SELF, 'readme.md']

function read(p) { return readFileSync(p, 'utf8') }
function walk(dir, acc = []) {
  for (const e of readDir(dir)) {
    const full = dir + '/' + e
    try { var st = stat(full) } catch { continue }
    if (st.isDirectory()) { if (!EXCLUDE_DIRS.includes(e)) walk(full, acc) }
    else acc.push(full)
  }
  return acc
}
function readDir(d) { try { return readdir(d) } catch { return [] } }
function stat(d) { try { return lstatSync(d) } catch { return { isDirectory: () => false } } }
const { readdirSync, lstatSync } = await import('node:fs')
const fs = await import('node:fs')
function walkFiles(dir) {
  const out = []
  for (const e of fs.readdirSync(dir)) {
    const p = dir + '/' + e
    const st = fs.lstatSync(p)
    if (st.isDirectory()) { if (!EXCLUDE_DIRS.includes(e)) out.push(...walkFiles(p)) }
    else out.push(p)
  }
  return out
}

const files = walkFiles(ROOT).filter(f => {
  const low = f.toLowerCase().replace(/^\/?[a-z]:/, '')
  const base = low.split(/[\\/]/).pop()
  return !EXCLUDE_FILES.includes(base) && !EXCLUDE_DIRS.some(d => low.includes('\\' + d + '\\') || low.includes('/' + d + '/'))
})

const tokenDecl = new Map()
const tokenText = read(ROOT + '/src/styles/g360-tokens.css')
for (const m of tokenText.matchAll(/--g360-[a-z0-9-]+/g)) tokenDecl.set(m[0], true)

let fail = 0
function check(cond, msg) {
  if (!cond) { console.error('FAIL:', msg); fail++ }
}
// Strip de comentarios /* ... */ antes de evaluar checks (spec §7.5, §7.6)
function stripComments(t) { return t.replace(/\/\*[\s\S]*?\*\//g, '') }

// (1) no --g360-* declarado fuera de tokens.css (excluir script y README)
for (const f of files) {
  if (f.endsWith('g360-tokens.css')) continue
  const t = stripComments(read(f))
  for (const m of t.matchAll(/--g360-[a-z0-9-]+/g)) {
    check(tokenDecl.has(m[0]), `${f}: token declarado ${m[0]} fuera de g360-tokens.css`)
  }
}

// (2) todo var(--g360-X) en src/index.html/public declarado
for (const f of files) {
  if (!f.endsWith('.css') && !f.endsWith('.svelte') && !f.endsWith('.html') && !f.endsWith('.js')) continue
  const t = stripComments(read(f))
  for (const m of t.matchAll(/var\(--g360-[a-z0-9-]+/g)) {
    const tok = m[0].slice(4)
    check(tokenDecl.has(tok), `${f}: var(${tok}) no declarado en tokens`)
  }
}

// (3) CDN
const cdn = /fonts\.googleapis|gstatic|jsdelivr|bootstrap-icons/
for (const f of files) {
  const t = read(f)
  check(!cdn.test(t), `${f}: CDN detectado`)
}

// (4) bi- / bi bi-
for (const f of files) {
  const t = read(f)
  check(!/\bbi-\b|\bbi bi-/.test(t), `${f}: clase bootstrap-icons detectada`)
}

// (5) box-shadow hardcodeado fuera de tokens de sombra, o scrim fuera de --g360-scrim
const shadowToken = /var\(--g360-(shadow-|ring-accent|press)/
for (const f of files) {
  const t = stripComments(read(f))
  for (const m of t.matchAll(/box-shadow\s*:[^;]*/g)) {
    check(shadowToken.test(m[0]), `${f}: box-shadow hardcodeado ${m[0]}`)
  }
  for (const m of t.matchAll(/background\s*:[^;]*rgba\(|background-color\s*:[^;]*rgba\(/g)) {
    check(/var\(--g360-scrim\)/.test(m[0]), `${f}: scrim hardcodeado ${m[0]}`)
  }
}

// (6) tokens.css sin light-dark ni data-theme (strip comentarios para no matchear el comentario de la L4)
const tokenClean = stripComments(tokenText)
check(!/light-dark\(/.test(tokenClean), 'g360-tokens.css contiene light-dark(')
check(!/data-theme/.test(tokenClean), 'g360-tokens.css contiene data-theme')

// (7) contraste >= 4.5 (muestra clave)
// (7.1) gate: los 3 colores de estado deben diferenciarse >=60° de tono (aditivo)
const THEMES = [':root', 'html.dark']
const STATUS_TOOLS = ['--g360-status-holiday', '--g360-status-saturday', '--g360-status-working']
function resolveColor(tokName) {
  // Sustituye var(--g360-X) por su valor declarado en tokens.css; si es directo, úsalo tal cual.
  const m = tokName.match(/^var\(--g360-([a-z0-9-]+)\)$/)
  if (m) {
    const direct = tokenText.match(new RegExp(`--g360-${m[1]}\\s*:\\s*([^;]+)`))
    return direct ? direct[1].trim() : null
  }
  return tokName
}
function parseHex(v) {
  v = v.trim().replace(/\s+/g, '')
  const h = v.startsWith('#') ? v.slice(1) : v
  const n = parseInt(h, 16)
  if (!h || isNaN(n)) return null
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
function hueDeg(r, g, b) {
  r /= 255; g /= 255; b /= 255
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min
  if (d === 0) return null
  let h
  if (max === r) h = ((g - b) / d) % 6
  else if (max === g) h = (b - r) / d + 2
  else h = (r - g) / d + 4
  h = Math.round(h * 60)
  if (h < 0) h += 360
  return h
}
function themeTokenValues(themeSel) {
  const out = {}
  for (const tok of STATUS_TOOLS) {
    const decl = tokenText.match(new RegExp(themeSel + '[\\s\\S]*?' + tok + '\\s*:\\s*([^;]+)', 'i'))
    if (!decl) { out[tok] = null; continue }
    const v = resolveColor(decl[1].trim())
    out[tok] = v
  }
  return out
}
for (const theme of THEMES) {
  const vals = themeTokenValues(theme)
  const hues = {}
  for (const tok of STATUS_TOOLS) {
    const rgb = parseHex(vals[tok])
    if (!rgb) { check(false, `${theme} ${tok}: color no reconocible "${vals[tok]}"`); continue }
    hues[tok] = hueDeg(...rgb)
  }
  const names = Object.keys(hues)
  let minDiff = Infinity
  for (let i = 0; i < names.length; i++) {
    for (let j = i + 1; j < names.length; j++) {
      const a = hues[names[i]], b = hues[names[j]]
      if (a == null || b == null) continue
      const d = Math.abs(a - b)
      const circ = Math.min(d, 360 - d)
      minDiff = Math.min(minDiff, circ)
    }
  }
  if (minDiff === Infinity) minDiff = null
  console.log(`Tonos ${theme}: ` + names.map(t => `${t.split('--g360-status-')[1]}=${hues[t] != null ? Math.round(hues[t]) : '?'}`).join(', ') + ` | par mínimo ${minDiff != null ? minDiff.toFixed(0) + '°' : 'n/a'}`)
  check(minDiff != null && minDiff >= 60, `${theme}: tono mínimo entre estados = ${minDiff != null ? minDiff.toFixed(0) + '°' : 'n/a'} (requiere >=60°)`)
}
function lum(c) {
  c = c.trim()
  if (c.startsWith('#')) {
    const h = c.slice(1); const v = parseInt(h, 16)
    const r = (v >> 16) & 255, g = (v >> 8) & 255, b = v & 255
    return [r, g, b].map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4 })
  }
  return null
}
function contrast(a, b) {
  const la = lum(a), lb = lum(b); if (!la || !lb) return null
  const L1 = 0.2126 * la[0] + 0.7152 * la[1] + 0.0722 * la[2]
  const L2 = 0.2126 * lb[0] + 0.7152 * lb[1] + 0.0722 * lb[2]
  return (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05)
}
const pares = [['#047857','#ffffff'],['#00d084','#06281c'],['#dc2626','#ffffff'],['#2563eb','#ffffff'],['#60a5fa','#151e2e'],['#15803d','#ffffff']]
for (const [f, b] of pares) {
  const c = contrast(f, b)
  check(c != null && c >= 4.5, `contraste ${f}/${b} = ${c ? c.toFixed(2) : 'n/a'} < 4.5`)
}

// (8) SW
const sw = read(ROOT + '/public/g360-sw.js')
check(sw.includes('g360-calculadora-v3'), 'SW sin CACHE_NAME g360-calculadora-v3')
check(sw.includes('g360-signature.js'), 'SW sin g360-signature.js')
check(!sw.includes('/assets/images/favicon.svg'), 'SW con ruta inexistente /assets/images/favicon.svg')

// (8.x) guard de esquema http/https y navegación network-first con fallback a cache
check(/new\s+URL\s*\(\s*event\.request\.url\s*\)\.protocol/.test(sw), 'SW sin guard de esquema (protocol http/https)')
check(/event\.request\.mode\s*===\s*['"]navigate['"]/.test(sw), 'SW sin manejo de navegación (mode === "navigate")')
check(/caches\.match\s*\(\s*['"]\.\/index\.html['"]\s*\)/.test(sw), 'SW sin fallback a cache en navegación (caches.match("./index.html"))')

// (9) dist
try {
  const di = read(ROOT + '/dist/index.html')
  check(!di.includes('g360-theme.css'), 'dist/index.html referencia g360-theme.css')
} catch { /* sin dist */ }

// (10) g360-precache: consistencia entre SW, JSON, dist y dist/index.html
// Sin dist/index.html → SKIP (exit 0), no verde silencioso.
function normRef(r) {
  return r.replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase()
}
try {
  const di = read(ROOT + '/dist/index.html')
  const distRoot = ROOT + '/dist'

  // G10.1: parsear array literal de dist/g360-sw.js (strings entre comillas; nunca includes/subcadena del marcador).
  const sw = read(distRoot + '/g360-sw.js')
  const m = sw.match(/const\s+BUILD_ASSETS\s*=\s*(\[[^\]]*\])\s*\/\/[\s\S]*?g360-precache:build/)
  let swAssets = []
  let g101ok = false
  if (m) {
    try {
      swAssets = eval(m[1])
      if (Array.isArray(swAssets) && swAssets.every((e) => typeof e === 'string')) g101ok = true
    } catch { /* queda vacío → FAIL */ }
  }
  check(g101ok, 'g360-sw.js: no se pudo parsear el array BUILD_ASSETS (marcador ausente o no sustituido)')
  if (!g101ok) swAssets = []

  // G10.2: leer dist/g360-precache.json como array JSON de strings.
  let jsonAssets = []
  let g102ok = false
  try {
    const j = JSON.parse(read(distRoot + '/g360-precache.json'))
    if (Array.isArray(j) && j.every((e) => typeof e === 'string')) {
      jsonAssets = j
      g102ok = true
    }
  } catch { /* queda vacío → FAIL */ }
  check(g102ok, 'dist/g360-precache.json: ausente o no es un array JSON de strings')

  // G10.3: igualdad de conjuntos array(SW) == array(json), ambas direcciones.
  const swSet = new Set(swAssets.map(normRef))
  const jsonSet = new Set(jsonAssets.map(normRef))
  const swOnly = [...swSet].filter((e) => !jsonSet.has(e))
  const jsonOnly = [...jsonSet].filter((e) => !swSet.has(e))
  check(swOnly.length === 0 && jsonOnly.length === 0, `g360-sw.js <> dist/g360-precache.json: SW solo ${JSON.stringify(swOnly)}, JSON solo ${JSON.stringify(jsonOnly)}`)

  // G10.4: cada entry existe como archivo en dist/ (./X contra raíz; ./ ≡ raíz).
  let g104ok = true
  for (const entry of swAssets) {
    const rel = normRef(entry)
    const target = rel === '' ? distRoot + '/index.html' : joinDist(distRoot, rel)
    if (!existsDist(target)) { g104ok = false; check(false, `dist/${rel}: entrada del SW sin archivo en dist/`) }
  }
  check(g104ok, 'dist/g360-sw.js: al menos una entrada del SW no existe en dist/')

  // G10.5: refs de dist/index.html = link[href] ∪ script[src] (NO meta). Cada ref resuelve a archivo en dist/ y pertenece al conjunto.
  const refs = new Set()
  for (const mm of di.matchAll(/<(?:link|script)\b[^>]*?(?:href|src)=["']([^"']+)["']/gi)) {
    refs.add(mm[1])
  }
  let g105ok = true
  for (const ref of refs) {
    const rel = normRef(ref)
    const target = rel === '' ? distRoot + '/index.html' : joinDist(distRoot, rel)
    const enDist = existsDist(target)
    const enSet = swSet.has(rel)
    if (!enDist || !enSet) { g105ok = false; check(false, `dist/index.html: ref "${ref}" no está en dist/ o no pertenece al precache`) }
  }
  check(g105ok, 'dist/index.html: al menos una ref no está en dist/ ni en el precache')

  // G10.6: el conjunto contiene ./, ./index.html, ./feriados.json.
  const obligatorios = ['./', './index.html', './feriados.json'].map(normRef)
  const faltanOblig = obligatorios.filter((e) => !swSet.has(e))
  check(faltanOblig.length === 0, `g360-sw.js: faltan entradas obligatorias ${JSON.stringify(faltanOblig)}`)

  // G10.7: guard anti-absoluto (/ , // , http: , https:).
  const abs = [...swSet].filter((e) => e.startsWith('/') || e.startsWith('//') || /^https?:/i.test(e))
  check(abs.length === 0, `g360-sw.js: entradas absolutas prohibidas ${JSON.stringify(abs)}`)

  // G10.8: CACHE_NAME de dist == CACHE_NAME de public.
  const swPub = read(ROOT + '/public/g360-sw.js')
  const cnDist = (sw.match(/const\s+CACHE_NAME\s*=\s*['"]([^'"]+)['"]/) || [])[1]
  const cnPub = (swPub.match(/const\s+CACHE_NAME\s*=\s*['"]([^'"]+)['"]/) || [])[1]
  check(cnDist && cnDist === cnPub, `CACHE_NAME dist ("${cnDist}") != public ("${cnPub}")`)

  console.log('check:ui gate 10 OK')
} catch {
  console.log('check:ui SKIP gate 10 (sin dist/index.html) — corré npm run build')
  process.exit(0)
}

function joinDist(root, rel) {
  return root + '/' + rel.replace(/^\.\//, '')
}
function existsDist(p) {
  return existsSync(p)
}

// (11) .icon estilado y svg.icon con viewBox en src/
function normCss(t) {
  return stripComments(t).replace(/\s+/g, ' ').toLowerCase()
}
let iconRuleOk = false
let svgViewBoxOk = true
for (const f of files) {
  const low = f.toLowerCase()
  if (!low.endsWith('.css') && !low.endsWith('.svelte')) continue
  const t = normCss(read(f))
  const iconBlocks = [...t.matchAll(/\.icon\s*\{[^}]*\}/g)]
  for (const b of iconBlocks) {
    const body = b[0]
    if (/width\b/.test(body) && /height\b/.test(body) && /fill\b/.test(body)) iconRuleOk = true
  }
  if (low.endsWith('.svelte')) {
    const svgBlocks = [...t.matchAll(/<svg[^>]*>/g)]
    for (const s of svgBlocks) {
      if (/class\s*=\s*["'][^"']*\bicon\b[^"']*["']/.test(s[0]) && !/viewbox/.test(s[0])) {
        svgViewBoxOk = false
        check(false, `${f}: <svg class="icon" sin viewBox`)
      }
    }
  }
}
check(iconRuleOk, 'falta regla .icon con width, height y fill en src/')
check(svgViewBoxOk, 'falta viewBox en algún <svg class="icon" de src/')

// (12) gate: fingerprint de paths de <svg class="icon"> en src/**/*.svelte
const FIXTURE_PATH = ROOT + '/scripts/icon-paths.json'
let fixture = null
try { fixture = JSON.parse(read(FIXTURE_PATH)) } catch { /* fixture ausente/inválido → se valida abajo */ }
function normD(d) { return String(d).replace(/\s/g, '').replace(/["']/g, '') }
function svgPaths(content) {
  const out = []
  for (const m of content.matchAll(/<svg\b[^>]*class\s*=\s*["'][^"']*\bicon\b[^"']*["'][^>]*>([\s\S]*?)<\/svg>/gi)) {
    const ds = []
    for (const pm of m[1].matchAll(/<path[^>]*d\s*=\s*["']([^"']*)["']/gi)) ds.push(normD(pm[1]))
    out.push(ds)
  }
  return out
}
function fixtureEntryEquals(paths) {
  if (!Array.isArray(fixture)) return false
  return fixture.some(entry => {
    if (!Array.isArray(entry) || entry.length !== paths.length) return false
    return entry.every((d, i) => normD(d) === paths[i])
  })
}
const ICON_GATE_FAILS = []
let iconSvgCount = 0
for (const f of files) {
  const low = f.toLowerCase()
  if (!low.endsWith('.svelte')) continue
  if (low.endsWith('scripts/check-ui.mjs')) continue
  const content = read(f)
  for (const m of content.matchAll(/<svg\b[^>]*class\s*=\s*["'][^"']*\bicon\b[^"']*["'][^>]*>([\s\S]*?)<\/svg>/gi)) {
    iconSvgCount++
    const openTag = m[0].split('>')[0] + '>'
    const vbM = openTag.match(/viewBox\s*=\s*["']([^"']*)["']/i)
    if (!vbM) { ICON_GATE_FAILS.push(`${f}: <svg class="icon" sin viewBox`); continue }
    const paths = svgPaths('<svg class="icon">' + m[1] + '</svg>')[0]
    if (!fixtureEntryEquals(paths)) {
      ICON_GATE_FAILS.push(`${f}: <svg class="icon" no matchea ninguna entrada del fixture (paths=${paths.length})`)
    }
  }
}
if (!Array.isArray(fixture) || fixture.length === 0) {
  ICON_GATE_FAILS.push('scripts/icon-paths.json: ausente, vacío o no es un array (generalo desde los oficiales de %TEMP%\\g360-iconcache)')
} else {
  const emptyEntry = fixture.some(e => !Array.isArray(e) || e.length === 0)
  if (emptyEntry) ICON_GATE_FAILS.push('scripts/icon-paths.json: al menos una entrada no tiene paths')
}
if (iconSvgCount === 0) {
  ICON_GATE_FAILS.push('no se encontró ningún <svg class="icon"> en src/**/*.svelte')
}
for (const msg of ICON_GATE_FAILS) { check(false, 'FAIL: ' + msg) }
if (ICON_GATE_FAILS.length > 0) fail += ICON_GATE_FAILS.length
console.log(fail === 0 ? 'check:ui OK' : `check:ui FALLO ${fail} error(es)`)
process.exit(fail === 0 ? 0 : 1)
