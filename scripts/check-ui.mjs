import { readFileSync } from 'node:fs'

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
const pares = [['#047857','#ffffff'],['#00d084','#06281c'],['#dc2626','#ffffff'],['#b45309','#ffffff'],['#15803d','#ffffff']]
for (const [f, b] of pares) {
  const c = contrast(f, b)
  check(c != null && c >= 4.5, `contraste ${f}/${b} = ${c ? c.toFixed(2) : 'n/a'} < 4.5`)
}

// (8) SW
const sw = read(ROOT + '/public/g360-sw.js')
check(sw.includes('g360-calculadora-v3'), 'SW sin CACHE_NAME g360-calculadora-v3')
check(sw.includes('g360-signature.js'), 'SW sin g360-signature.js')
check(!sw.includes('/assets/images/favicon.svg'), 'SW con ruta inexistente /assets/images/favicon.svg')

// (9) dist
try {
  const di = read(ROOT + '/dist/index.html')
  check(!di.includes('g360-theme.css'), 'dist/index.html referencia g360-theme.css')
} catch { /* sin dist */ }

console.log(fail === 0 ? 'check:ui OK' : `check:ui FALLO ${fail} error(es)`)
process.exit(fail === 0 ? 0 : 1)
