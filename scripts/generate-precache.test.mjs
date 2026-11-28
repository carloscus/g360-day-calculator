import { describe, it, expect } from 'vitest'
import {
  collectHashedAssets,
  buildPrecacheList,
  injectPrecache,
} from './generate-precache.mjs'

const base = new URL('https://g360.example.com/').href

describe('buildPrecacheList', () => {
  it('solo toma .js/.css y prefija "./"', () => {
    const files = ['index-pOdLRn8J.js', 'index-D6RJF28z.css', 'readme.txt', 'data.json']
    const out = buildPrecacheList(files)
    expect(out.sort()).toEqual(['./index-D6RJF28z.css', './index-pOdLRn8J.js'])
    for (const entry of out) {
      expect(entry.startsWith('./')).toBe(true)
      expect(entry.startsWith('/')).toBe(false)
      expect(entry.startsWith('//')).toBe(false)
      expect(/^https?:/i.test(entry)).toBe(false)
    }
  })

  it('rechaza entradas absolutas', () => {
    expect(() => buildPrecacheList(['/index.js'])).toThrow(/absoluta/)
    expect(() => buildPrecacheList(['//cdn.test/x.js'])).toThrow(/absoluta/)
    expect(() => buildPrecacheList(['https://test/x.js'])).toThrow(/absoluta/)
  })

  it('lista vacía lanza error', () => {
    expect(() => buildPrecacheList([])).toThrow(/vacía/)
  })
})

describe('injectPrecache', () => {
  const sw = `const CACHE_NAME = 'g360-calculadora-v3'\nconst BUILD_ASSETS = [] // g360-precache:build\nconst ASSETS = []\n`

  it('es idempotente (2da pasada = mismo output)', () => {
    const list = ['./g360-assets/x.js']
    const once = injectPrecache(sw, list)
    const twice = injectPrecache(once, list)
    expect(twice).toBe(once)
    expect(once).toContain("const BUILD_ASSETS = [\"./g360-assets/x.js\"] // g360-precache:build")
  })

  it('falla si falta el marcador', () => {
    expect(() => injectPrecache('const ASSETS = []\n', [])).toThrow(/marcador.*no encontrado/)
  })
})

describe('activate: purga sin canonicalizar barra final', () => {
  it('sobrevive "./" y borra "./viejo.txt"; "./" !== "./index.html"', () => {
    // Simula cache.keys() con URLs absolutas resueltas desde el base.
    const want = new Set([
      new URL('./', base).href,
      new URL('./index.html', base).href,
    ])
    const keys = [new URL('./', base), new URL('./viejo.txt', base)]
    const deleted = []
    for (const k of keys) {
      if (!want.has(k.href)) deleted.push(k.href)
    }
    expect(deleted).toEqual([new URL('./viejo.txt', base).href])
    expect(new URL('./', base).href).not.toBe(new URL('./index.html', base).href)
  })
})
