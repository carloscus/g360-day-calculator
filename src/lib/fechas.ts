/**
 * Convierte una cadena de fecha a objeto Date.
 * Admite formatos: dd/mm/yyyy y yyyy/mm/dd (ISO)
 * @param fecha - Cadena de fecha con formato dd/mm/yyyy o yyyy/mm/dd
 * @returns Objeto Date o null si es inválida
 */
export function parseFecha(fecha: string): Date | null {
  const partes = fecha.split('/')

  // Detectar formato ISO (yyyy/mm/dd)
  if (partes[0].length === 4 && partes.length === 3) {
    const year = parseInt(partes[0])
    const month = parseInt(partes[1]) - 1
    const day = parseInt(partes[2])
    const date = new Date(year, month, day)
    // Validar que la fecha no rebote (ej: 31/02 -> 03/03)
    if (date.getFullYear() !== year || date.getMonth() !== month || date.getDate() !== day) return null
    return date
  }

  // Formato tradicional dd/mm/yyyy (requiere 3 partes)
  if (partes.length === 3) {
    const day = parseInt(partes[0])
    const month = parseInt(partes[1]) - 1
    const year = parseInt(partes[2])
    if (isNaN(day) || isNaN(month) || isNaN(year)) return null
    const date = new Date(year, month, day)
    // Validar que la fecha no rebote (ej: 31/02 -> 03/03)
    if (date.getFullYear() !== year || date.getMonth() !== month || date.getDate() !== day) return null
    return date
  }

  return null
}

/**
 * Da formato de fecha a partir de cualquier cadena de dígitos.
 * Acepta '15032026' o '15/03/2026'; internamente elimina no-dígitos y
 * reconstruye dd/mm/yyyy aplicando las mismas reglas de clamping del input.
 */
export function formatDateDigits(value: string): string {
  let digitos = value.replace(/\D/g, '')

  // Validar día (01-31)
  if (digitos.length >= 2) {
    let d = parseInt(digitos.slice(0, 2))
    if (d > 31) digitos = '31' + digitos.slice(2)
    if (d === 0 && digitos.length >= 2) digitos = '01' + digitos.slice(2)
  }

  // Validar mes (01-12)
  if (digitos.length >= 4) {
    let m = parseInt(digitos.slice(2, 4))
    if (m > 12) digitos = digitos.slice(0, 2) + '12' + digitos.slice(4)
    if (m === 0) digitos = digitos.slice(0, 2) + '01' + digitos.slice(4)
  }

  // Validar coherencia día/mes (ej: 31/02 -> 28/02, usando 2024 como año bisiesto)
  if (digitos.length >= 4) {
    const d = parseInt(digitos.slice(0, 2))
    const m = parseInt(digitos.slice(2, 4))
    const maxDay = new Date(2024, m, 0).getDate()
    if (d > maxDay) digitos = String(maxDay).padStart(2, '0') + digitos.slice(2)
  }

  // Reconstruir el formato dd/mm/yyyy basado en los dígitos procesados
  let formatted = ''
  if (digitos.length >= 2) formatted = digitos.slice(0, 2)
  if (digitos.length >= 4) formatted += '/' + digitos.slice(2, 4)
  if (digitos.length >= 6) formatted += '/' + digitos.slice(4, 8)

  return formatted
}

/**
 * Valida/sanitiza un string de días: solo números y comas, sin coma inicial ni
 * comas consecutivas. Se usa para el input de días de una fila.
 */
export function sanitizeDays(value: string): string {
  // Reemplazar cualquier caracter que no sea número o coma
  let result = value.replace(/[^0-9,]/g, '')
  // No permitir comas al inicio
  if (result.startsWith(',')) result = result.slice(1)
  // No permitir comas consecutivas
  result = result.replace(/,+/g, ',')
  return result
}

/**
 * Parsea una lista de días separados por coma a un array de números.
 * Descarta tokens no numéricos y entradas vacías.
 */
export function parseDaysList(raw: string): number[] {
  return raw
    .split(',')
    .map((d) => parseInt(d.trim()))
    .filter((d) => !isNaN(d))
}
