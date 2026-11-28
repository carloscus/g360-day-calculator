import { describe, it, expect } from 'vitest'
import { formatDateDigits, parseFecha, sanitizeDays, parseDaysList } from './fechas'

describe('formatDateDigits', () => {
  it.each([
    ['', ''],
    ['2', ''],
    ['15', '15'],
    ['31', '31'],
    ['0101', '01/01'],
    ['9999', '31/12'],
    ['2902', '29/02'],
    ['0000', '01/01'],
    ['3204', '30/04'],
    ['1532', '15/12'],
    ['28042026', '28/04/2026'],
    ['280420265', '28/04/2026'],
    ['2804', '28/04'],
    ['15/03/2026', '15/03/2026'],
  ])('formatea %s -> %s', (input, expected) => {
    expect(formatDateDigits(input)).toBe(expected)
  })
})

describe('parseFecha', () => {
  it('parsa dd/mm/yyyy válida', () => {
    const d = parseFecha('25/12/2026')
    expect(d).not.toBeNull()
    expect(d!.getFullYear()).toBe(2026)
    expect(d!.getMonth()).toBe(11)
    expect(d!.getDate()).toBe(25)
  })

  it('acepta formato ISO yyyy/mm/dd (rama se mantiene)', () => {
    const d = parseFecha('2026/12/25')
    expect(d).not.toBeNull()
    expect(d!.getFullYear()).toBe(2026)
    expect(d!.getMonth()).toBe(11)
    expect(d!.getDate()).toBe(25)
  })

  it.each([
    '31/02/2026',
    '29/02/2026',
    '2026/13/01',
    '25-12-2026',
    'aa/bb/cccc',
    '20xx/12/25',
    '25/12/2026/',
    '2026/12',
    '0/1/2026',
    '25/12/26',
  ])('rechaza %s', (fecha) => {
    expect(parseFecha(fecha)).toBeNull()
  })

  it('acepta 29/02/2024 (bisiesto)', () => {
    const d = parseFecha('29/02/2024')
    expect(d).not.toBeNull()
    expect(d!.getFullYear()).toBe(2024)
  })

  it('acepta con espacios a la izquierda y con basura al final', () => {
    expect(parseFecha(' 25/12/2026')).not.toBeNull()
    expect(parseFecha('25/12/2026extra')).not.toBeNull()
  })
})

describe('sanitizeDays', () => {
  it.each([
    ['45', '45'],
    [',45', '45'],
    ['4,,5', '4,5'],
    ['45a', '45'],
    ['', ''],
    ['4 5', '45'],
    ['4,5,', '4,5,'],
    ['12,34,56', '12,34,56'],
    ['abc', ''],
  ])('sanitiza %s -> %s', (input, expected) => {
    expect(sanitizeDays(input)).toBe(expected)
  })
})

describe('parseDaysList', () => {
  it.each([
    ['45,60,75', [45, 60, 75]],
    ['45, 60', [45, 60]],
    ['45,,60', [45, 60]],
    ['4,5,', [4, 5]],
    ['45x', [45]],
    ['abc', []],
    ['', []],
  ])('parsea %s -> %s', (input, expected) => {
    expect(parseDaysList(input)).toEqual(expected)
  })
})
