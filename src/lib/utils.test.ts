import { describe, it, expect } from 'vitest'
import feriadosJson from '../../public/feriados.json'
import { getSemanaSanta, getFinalDate, formatDate, getDayStatus, isHoliday } from './utils'
import type { Feriado } from './types'

const FERIADOS = feriadosJson.feriados as Feriado[]

// 32 entradas: 2026 (14) + 2027 (14) + Semana Santa 2026 (2) + Semana Santa 2027 (2)
const FERIADOS_2026_2027: Feriado[] = [
  ...FERIADOS.map((f) => ({ ...f, anio: 2026 })),
  ...FERIADOS.map((f) => ({ ...f, anio: 2027 })),
  ...getSemanaSanta(2026),
  ...getSemanaSanta(2027),
]

describe('fixtures', () => {
  it('FERIADOS_JSON tiene 14 entradas', () => {
    expect(FERIADOS).toHaveLength(14)
  })

  it('FERIADOS_JSON tiene 14 (dia,mes) distintos', () => {
    const pares = new Set(FERIADOS.map((f) => `${f.dia}-${f.mes}`))
    expect(pares.size).toBe(14)
  })

  it('FERIADOS_JSON tiene campo version y nombre no vacío', () => {
    expect((feriadosJson as { version?: string }).version).toBeDefined()
    expect(FERIADOS.every((f) => f.nombre && f.nombre.length > 0)).toBe(true)
    expect(FERIADOS.every((f) => f.dia >= 1 && f.dia <= 31 && f.mes >= 1 && f.mes <= 12)).toBe(true)
  })

  it('FERIADOS_JSON contiene 28/07 y 29/07', () => {
    expect(FERIADOS.some((f) => f.dia === 28 && f.mes === 7)).toBe(true)
    expect(FERIADOS.some((f) => f.dia === 29 && f.mes === 7)).toBe(true)
  })

  it('FERIADOS_2026_2027 tiene exactamente 32 entradas (auto-pinning)', () => {
    expect(FERIADOS_2026_2027).toHaveLength(32)
  })
})

describe('getSemanaSanta', () => {
  // Pascua | JS (Jueves) | VS (Viernes)
  const casos: [number, string, string, string][] = [
    [1994, '03/04', '31/03', '01/04'],
    [2024, '31/03', '28/03', '29/03'],
    [2025, '20/04', '17/04', '18/04'],
    [2026, '05/04', '02/04', '03/04'],
    [2027, '28/03', '25/03', '26/03'],
    [2028, '16/04', '13/04', '14/04'],
    [2035, '25/03', '22/03', '23/03'],
    [2038, '25/04', '22/04', '23/04'],
  ]

  it.each(casos)('año %i: Pascua %s, Jueves %s, Viernes %s', (year, pascua, jueves, viernes) => {
    const ss = getSemanaSanta(year)
    expect(ss).toHaveLength(2)
    expect(ss[0].nombre).toBe('Jueves Santo')
    expect(ss[1].nombre).toBe('Viernes Santo')
    expect(ss[0].anio).toBe(year)
    expect(ss[1].anio).toBe(year)
    // Diferencia 1 día entre Jueves y Viernes (redondeado para absorber el
    // cambio de horario de verano, que puede estirar el día a 25h)
    const j = new Date(year, ss[0].mes - 1, ss[0].dia)
    const v = new Date(year, ss[1].mes - 1, ss[1].dia)
    expect(Math.round((v.getTime() - j.getTime()) / 86400000)).toBe(1)
    // Coherencia con el formato dd/mm del algoritmo
    expect(`${String(ss[0].dia).padStart(2, '0')}/${String(ss[0].mes).padStart(2, '0')}`).toBe(jueves)
    expect(`${String(ss[1].dia).padStart(2, '0')}/${String(ss[1].mes).padStart(2, '0')}`).toBe(viernes)
  })
})

describe('getFinalDate', () => {
  const base = (y: number, m: number, d: number, h = 0) => new Date(y, m - 1, d, h)

  it('C1 base 2026-05-01, days 45, grace false -> 15/06/2026, extraDiff 0', () => {
    const { final, extraDiff } = getFinalDate(base(2026, 5, 1), 45, false, FERIADOS_2026_2027)
    expect(formatDate(final)).toBe('15/06/2026 (lun)')
    expect(extraDiff).toBe(0)
  })

  it('C2 base 2026-06-13, days 15, grace false -> 28/06/2026 (dom), extraDiff 0', () => {
    const { final, extraDiff } = getFinalDate(base(2026, 6, 13), 15, false, FERIADOS_2026_2027)
    expect(formatDate(final)).toBe('28/06/2026 (dom)')
    expect(extraDiff).toBe(0)
  })

  it('C3 base 2026-06-26, days 0, grace true -> 30/06/2026, extraDiff 4', () => {
    const { final, extraDiff } = getFinalDate(base(2026, 6, 26), 0, true, FERIADOS_2026_2027)
    expect(formatDate(final)).toBe('30/06/2026 (mar)')
    expect(extraDiff).toBe(4)
  })

  it('C4 base 2026-07-24, days 0, grace true -> 27/07/2026, extraDiff 3', () => {
    const { final, extraDiff } = getFinalDate(base(2026, 7, 24), 0, true, FERIADOS_2026_2027)
    expect(formatDate(final)).toBe('27/07/2026 (lun)')
    expect(extraDiff).toBe(3)
  })

  it('C5 base 2026-05-07, days 0, grace true -> 09/05/2026 (sáb), extraDiff 2', () => {
    const { final, extraDiff } = getFinalDate(base(2026, 5, 7), 0, true, FERIADOS_2026_2027)
    expect(formatDate(final)).toBe('09/05/2026 (sáb)')
    expect(extraDiff).toBe(2)
  })

  it('C6 base 2026-12-24, days 7, grace true -> 02/01/2027 (sáb), extraDiff 2', () => {
    const { final, extraDiff } = getFinalDate(base(2026, 12, 24), 7, true, FERIADOS_2026_2027)
    expect(formatDate(final)).toBe('02/01/2027 (sáb)')
    expect(extraDiff).toBe(2)
  })

  it('C7 base 2026-12-22, days 8, grace true -> 02/01/2027 (sáb), extraDiff 3', () => {
    const { final, extraDiff } = getFinalDate(base(2026, 12, 22), 8, true, FERIADOS_2026_2027)
    expect(formatDate(final)).toBe('02/01/2027 (sáb)')
    expect(extraDiff).toBe(3)
  })

  it('C8a base 2026-03-01, days 0, grace true -> 02/03/2027, extraDiff 366', () => {
    const saturados = feriadosPorRango(new Date(2026, 2, 3), new Date(2027, 2, 1))
    const { final, extraDiff } = getFinalDate(base(2026, 3, 1), 0, true, saturados)
    expect(formatDate(final)).toBe('02/03/2027 (mar)')
    expect(extraDiff).toBe(366)
  })

  it('C8b base 2026-03-01, days 0, grace true -> 03/03/2027, extraDiff 367 (saturación)', () => {
    const saturados = feriadosPorRango(new Date(2026, 2, 1), new Date(2027, 2, 5))
    const { final, extraDiff } = getFinalDate(base(2026, 3, 1), 0, true, saturados)
    expect(formatDate(final)).toBe('03/03/2027 (mié)')
    expect(extraDiff).toBe(367)
  })

  it('C9 base 2026-01-01 13:00, days 5, grace false -> 06/01/2026, base NO mutada', () => {
    const original = base(2026, 1, 1, 13)
    const clone = new Date(original.getTime())
    const { final } = getFinalDate(original, 5, false, FERIADOS_2026_2027)
    expect(formatDate(final)).toBe('06/01/2026 (mar)')
    expect(original.getTime()).toBe(clone.getTime())
  })

  it('C10 base 2026-07-15, days 0, grace false -> 15/07/2026', () => {
    const { final, extraDiff } = getFinalDate(base(2026, 7, 15), 0, false, FERIADOS_2026_2027)
    expect(formatDate(final)).toBe('15/07/2026 (mié)')
    expect(extraDiff).toBe(0)
  })

  it('L1 base 2028-03-01, days 365, grace false -> 01/03/2029 (bisiesto)', () => {
    const { final, extraDiff } = getFinalDate(base(2028, 3, 1), 365, false, FERIADOS_2026_2027)
    expect(formatDate(final)).toBe('01/03/2029 (jue)')
    expect(extraDiff).toBe(0)
  })

  it('L2 base 2027-03-01, days 365, grace false -> 29/02/2028 (bisiesto)', () => {
    const { final, extraDiff } = getFinalDate(base(2027, 3, 1), 365, false, FERIADOS_2026_2027)
    expect(formatDate(final)).toBe('29/02/2028 (mar)')
    expect(extraDiff).toBe(0)
  })

  it('L3 base 2026-07-15, days 45.7, grace false -> 29/08/2026 (truncamiento setDate)', () => {
    const { final, extraDiff } = getFinalDate(base(2026, 7, 15), 45.7, false, FERIADOS_2026_2027)
    expect(formatDate(final)).toBe('29/08/2026 (sáb)')
    expect(extraDiff).toBe(0)
  })

  it('L4 base 2026-07-15, days -5, grace false -> 10/07/2026', () => {
    const { final, extraDiff } = getFinalDate(base(2026, 7, 15), -5, false, FERIADOS_2026_2027)
    expect(formatDate(final)).toBe('10/07/2026 (vie)')
    expect(extraDiff).toBe(0)
  })
})

describe('formatDate / getDayStatus', () => {
  it('formatDate 2026-04-02 -> 02/04/2026 (jue)', () => {
    expect(formatDate(new Date(2026, 3, 2))).toBe('02/04/2026 (jue)')
  })

  it('formatDate 2026-12-25 -> 25/12/2026 (vie)', () => {
    expect(formatDate(new Date(2026, 11, 25))).toBe('25/12/2026 (vie)')
  })

  it('getDayStatus 2026-11-29 -> holiday', () => {
    expect(getDayStatus(new Date(2026, 10, 29), [])).toBe('holiday')
  })

  it('getDayStatus 2026-11-28 -> saturday', () => {
    expect(getDayStatus(new Date(2026, 10, 28), [])).toBe('saturday')
  })

  it('getDayStatus 2026-12-25 con FERIADOS_JSON -> holiday', () => {
    expect(getDayStatus(new Date(2026, 11, 25), FERIADOS)).toBe('holiday')
  })

  it('getDayStatus 2026-12-02 con FERIADOS_JSON -> working', () => {
    expect(getDayStatus(new Date(2026, 11, 2), FERIADOS)).toBe('working')
  })

  it('getDayStatus 2026-07-28 con FERIADOS_JSON -> holiday', () => {
    expect(getDayStatus(new Date(2026, 6, 28), FERIADOS)).toBe('holiday')
  })
})

describe('isHoliday', () => {
  it('2026-07-28 con fixture -> true', () => {
    expect(isHoliday(new Date(2026, 6, 28), FERIADOS_2026_2027)).toBe(true)
  })

  it('2026-01-01 -> true', () => {
    expect(isHoliday(new Date(2026, 0, 1), FERIADOS_2026_2027)).toBe(true)
  })

  it('2026-07-15 -> false', () => {
    expect(isHoliday(new Date(2026, 6, 15), FERIADOS_2026_2027)).toBe(false)
  })

  it('{dia25,mes12,anio2026} vs 2026-12-25 -> true', () => {
    expect(isHoliday(new Date(2026, 11, 25), [{ dia: 25, mes: 12, anio: 2026, nombre: 'X' }])).toBe(true)
  })

  it('mismo vs 2027-12-25 -> false (year-scope)', () => {
    expect(isHoliday(new Date(2027, 11, 25), [{ dia: 25, mes: 12, anio: 2026, nombre: 'X' }])).toBe(false)
  })

  it('{dia29,mes2,anio2024} vs 2024-02-29 -> true', () => {
    expect(isHoliday(new Date(2024, 1, 29), [{ dia: 29, mes: 2, anio: 2024, nombre: 'X' }])).toBe(true)
  })

  it('mismo vs 2023-02-28 -> false', () => {
    expect(isHoliday(new Date(2023, 1, 28), [{ dia: 29, mes: 2, anio: 2024, nombre: 'X' }])).toBe(false)
  })

  it('anio: undefined explícito -> true (truthiness)', () => {
    expect(isHoliday(new Date(2026, 11, 25), [{ dia: 25, mes: 12, anio: undefined, nombre: 'X' }])).toBe(true)
  })

  it('propiedad anio ausente -> true (truthiness)', () => {
    expect(isHoliday(new Date(2026, 11, 25), [{ dia: 25, mes: 12, nombre: 'X' } as Feriado])).toBe(true)
  })
})

/**
 * Genera un feriado por cada día del rango [inicio, fin], con su año respectivo.
 * Se usa para los fixtures de saturación de C8a y C8b.
 */
function feriadosPorRango(inicio: Date, fin: Date): Feriado[] {
  const out: Feriado[] = []
  for (let d = new Date(inicio); d <= fin; d.setDate(d.getDate() + 1)) {
    out.push({ dia: d.getDate(), mes: d.getMonth() + 1, anio: d.getFullYear(), nombre: 'Feriado' })
  }
  return out
}
