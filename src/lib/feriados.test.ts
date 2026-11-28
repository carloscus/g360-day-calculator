import { describe, it, expect } from 'vitest'
import feriadosJson from '../../public/feriados.json'
import { buildFeriadosWindow } from './feriados-window'
import { getSemanaSanta, getFinalDate, formatDate, getDayStatus } from './utils'
import type { Feriado } from './types'

const FERIADOS = feriadosJson.feriados as Feriado[]

// 32 entradas: 2026 (14) + 2027 (14) + Semana Santa 2026 (2) + Semana Santa 2027 (2)
const FERIADOS_2026_2027: Feriado[] = [
  ...FERIADOS.map((f) => ({ ...f, anio: 2026 })),
  ...FERIADOS.map((f) => ({ ...f, anio: 2027 })),
  ...getSemanaSanta(2026),
  ...getSemanaSanta(2027),
]

const nombres = (feriados: Feriado[]) => feriados.map((f) => f.nombre)

describe('fixture del archivo', () => {
  it('tiene 14 entradas', () => {
    expect(FERIADOS).toHaveLength(14)
  })

  it('tiene 14 (dia,mes) distintos', () => {
    const pares = new Set(FERIADOS.map((f) => `${f.dia}-${f.mes}`))
    expect(pares.size).toBe(14)
  })

  it('dia en [1,31], mes en [1,12], nombre no vacío', () => {
    expect(FERIADOS.every((f) => f.dia >= 1 && f.dia <= 31)).toBe(true)
    expect(FERIADOS.every((f) => f.mes >= 1 && f.mes <= 12)).toBe(true)
    expect(FERIADOS.every((f) => f.nombre && f.nombre.length > 0)).toBe(true)
  })

  it('contiene 28/07 y 29/07 y campo version', () => {
    expect(FERIADOS.some((f) => f.dia === 28 && f.mes === 7)).toBe(true)
    expect(FERIADOS.some((f) => f.dia === 29 && f.mes === 7)).toBe(true)
    expect((feriadosJson as { version?: string }).version).toBeDefined()
  })
})

describe('buildFeriadosWindow', () => {
  it('F1 now=2026-11-28 -> 16 entradas, igualdad exacta de la lista completa', () => {
    const now = new Date(2026, 10, 28)
    now.setHours(0, 0, 0, 0)
    const window = buildFeriadosWindow(FERIADOS, now)
    expect(window).toHaveLength(16)
    // buildFeriadosWindow devuelve nombre = 'nombre completo (día)' sin fecha;
    // la fecha la arma el consumidor (HolidaysModal usa formatDate(f.dia, f.mes, f.anio)).
    expect(nombres(window)).toEqual([
      'Inmaculada Concepción (mar)',
      'Batalla de Ayacucho (mié)',
      'Navidad (vie)',
      'Año Nuevo (vie)',
      'Jueves Santo (jue)',
      'Viernes Santo (vie)',
      'Día del Trabajo (sáb)',
      'Batalla de Arica y Día de la Bandera (lun)',
      'San Pedro y San Pablo (mar)',
      'Día de la Fuerza Aérea del Perú (vie)',
      'Fiestas Patrias (mié)',
      'Fiestas Patrias (jue)',
      'Batalla de Junín (vie)',
      'Santa Rosa de Lima (lun)',
      'Combate de Angamos (vie)',
      'Día de Todos los Santos (lun)',
    ])
  })

  it('F2 now=2026-01-01 -> 16 entradas, todas 2026', () => {
    const now = new Date(2026, 0, 1)
    now.setHours(0, 0, 0, 0)
    const window = buildFeriadosWindow(FERIADOS, now)
    expect(window).toHaveLength(16)
    expect(window.every((f) => f.anio === 2026)).toBe(true)
    expect(nombres(window)).toEqual([
      'Año Nuevo (jue)',
      'Jueves Santo (jue)',
      'Viernes Santo (vie)',
      'Día del Trabajo (vie)',
      'Batalla de Arica y Día de la Bandera (dom)',
      'San Pedro y San Pablo (lun)',
      'Día de la Fuerza Aérea del Perú (jue)',
      'Fiestas Patrias (mar)',
      'Fiestas Patrias (mié)',
      'Batalla de Junín (jue)',
      'Santa Rosa de Lima (dom)',
      'Combate de Angamos (jue)',
      'Día de Todos los Santos (dom)',
      'Inmaculada Concepción (mar)',
      'Batalla de Ayacucho (mié)',
      'Navidad (vie)',
    ])
  })

  it('F3 now=2028-02-29 -> 16 entradas (15 en 2028 + 1 en 2029)', () => {
    const now = new Date(2028, 1, 29)
    now.setHours(0, 0, 0, 0)
    const window = buildFeriadosWindow(FERIADOS, now)
    expect(window).toHaveLength(16)
    expect(window.filter((f) => f.anio === 2028)).toHaveLength(15)
    expect(window.filter((f) => f.anio === 2029)).toHaveLength(1)
    expect(nombres(window)).toEqual([
      'Jueves Santo (jue)',
      'Viernes Santo (vie)',
      'Día del Trabajo (lun)',
      'Batalla de Arica y Día de la Bandera (mié)',
      'San Pedro y San Pablo (jue)',
      'Día de la Fuerza Aérea del Perú (dom)',
      'Fiestas Patrias (vie)',
      'Fiestas Patrias (sáb)',
      'Batalla de Junín (dom)',
      'Santa Rosa de Lima (mié)',
      'Combate de Angamos (dom)',
      'Día de Todos los Santos (mié)',
      'Inmaculada Concepción (vie)',
      'Batalla de Ayacucho (sáb)',
      'Navidad (lun)',
      'Año Nuevo (lun)',
    ])
  })
})

describe('buildFeriadosWindow - integración (base === now, como producción)', () => {
  it('F4 now=2027-04-01, days=45, grace=true -> final 18/05/2027, extraDiff 2, target1 16/05/2027, status working', () => {
    const now = new Date(2027, 3, 1)
    now.setHours(0, 0, 0, 0)
    const window = buildFeriadosWindow(FERIADOS, now)
    const { final, target1, extraDiff } = getFinalDate(now, 45, true, window)
    expect(formatDate(final)).toBe('18/05/2027 (mar)')
    expect(extraDiff).toBe(2)
    expect(formatDate(target1)).toBe('16/05/2027 (dom)')
    expect(getDayStatus(final, window)).toBe('working')
  })
})
