import type { Feriado } from './types'
import { dayNames, getSemanaSanta } from './utils'

/**
 * Construye la ventana de feriados vigente desde `now` hasta un año adelante.
 * Reproduce la lógica de carga de App.svelte: rollover de fijos ya pasados al
 * año siguiente, agrega Semana Santa del año actual y del siguiente, filtra
 * al rango [now, now+1año], ordena ascendente y decora con el día de la semana.
 * App.svelte conserva fetch/reintentos/toasts y delega solo el mapeo.
 */
export function buildFeriadosWindow(fijos: Feriado[], now: Date): Feriado[] {
  const currentYear = now.getFullYear()

  const fijosProximos = fijos.map((f) => {
    let fechaOcurrencia = new Date(currentYear, f.mes - 1, f.dia)
    if (fechaOcurrencia < now) {
      fechaOcurrencia = new Date(currentYear + 1, f.mes - 1, f.dia)
    }
    return { ...f, anio: fechaOcurrencia.getFullYear() }
  })

  const moviles = [...getSemanaSanta(currentYear), ...getSemanaSanta(currentYear + 1)]

  const limiteFuturo = new Date(now)
  limiteFuturo.setFullYear(limiteFuturo.getFullYear() + 1)

  return [...fijosProximos, ...moviles]
    .filter((f) => {
      const d = new Date(f.anio!, f.mes - 1, f.dia)
      return d >= now && d <= limiteFuturo
    })
    .sort((a, b) => {
      const dateA = new Date(a.anio!, a.mes - 1, a.dia).getTime()
      const dateB = new Date(b.anio!, b.mes - 1, b.dia).getTime()
      return dateA - dateB
    })
    .map((f) => {
      const d = new Date(f.anio!, f.mes - 1, f.dia)
      const diaSemana = dayNames[d.getDay()]
      return { ...f, nombre: `${f.nombre} (${diaSemana})` }
    })
}
