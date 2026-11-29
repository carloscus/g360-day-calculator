<script lang="ts">
  import { onMount } from 'svelte'
  import ExcelJS from 'exceljs'
  // Componentes UI
  import LogoG360 from './lib/LogoG360.svelte'
  import HolidaysModal from './lib/HolidaysModal.svelte'
  // Tipos de datos
  import type { Feriado, CalculationRow } from './lib/types'
  // Utilidades de cálculo y formato
  import { formatDate, isHoliday, getFinalDate, dayNames, getDayStatus } from './lib/utils'
  import { buildFeriadosWindow } from './lib/feriados-window'
  import { parseFecha, formatDateDigits, sanitizeDays, parseDaysList } from './lib/fechas'

  /**
   * ==========================================
   * ESTADOS PRINCIPALES DE LA APLICACIÓN
   * ==========================================
   */

  // Fecha actual del sistema (se recalcula en cada uso)
  function getCurrentDateLabel(): string {
    return formatDate(new Date())
  }

  // Control de visibilidad de modales y secciones
  let showHolidays = $state(false) // Controla la visibilidad del modal de feriados

  // Lista de feriados cargados desde el servidor
  let feriados = $state<Feriado[]>([])

  // Filas de cálculo en la tabla
  // Cada fila representa un cálculo independiente
  let rows = $state<CalculationRow[]>([
    { id: crypto.randomUUID(), fecha: '', dias: '', resultado: '' }
  ])

  // Asegurar que siempre haya al menos una fila vacía
  function ensureEmptyRow() {
    const hasEmpty = rows.some(r => !r.fecha && !r.dias)
    if (!hasEmpty) {
      rows = [...rows, { id: crypto.randomUUID(), fecha: '', dias: '', resultado: '' }]
    }
  }

  // Configuración de UI
  let toast = $state<{ show: boolean; message: string }>({
    show: false,
    message: ''
  })
  let toastTimer: ReturnType<typeof setTimeout> | null = null
  let darkMode = $state(false)
  let diasGracia = $state(false)
  let quickActionsCollapsed = $state(true)
  let loadingFeriados = $state(true)

  // Timers para el debounce de cálculos por fila
  let calculationTimers = new Map<string, ReturnType<typeof setTimeout>>();

  /**
   * ==========================================
   * Inicializa la aplicación al cargar el componente.
   * Carga preferencias guardadas y feriados del servidor.
   */
  onMount(() => {
    // Cargar modo oscuro desde localStorage o preferencia del sistema
    let storedDark: string | null = null
    try {
      storedDark = localStorage.getItem('g360_dark_mode')
    } catch { /* modo privado */ }
    darkMode =
      storedDark === 'true' ||
      (!storedDark && window.matchMedia('(prefers-color-scheme: dark)').matches)
    applyDarkMode()

    // Cargar feriados desde el archivo JSON público con retry
    const MAX_RETRIES = 2
    async function loadFeriados(attempt = 0): Promise<void> {
      try {
        const res = await fetch(`${import.meta.env.BASE_URL}feriados.json`)
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const data = await res.json()
        const fijos = data.feriados || []
        const now = new Date()
        now.setHours(0, 0, 0, 0)
        feriados = buildFeriadosWindow(fijos, now)
      } catch (err) {
        if (attempt < MAX_RETRIES) {
          await new Promise(r => setTimeout(r, 1000 * (attempt + 1)))
          return loadFeriados(attempt + 1)
        }
        feriados = []
        showToast('Error cargando feriados. Los cálculos pueden ser imprecisos.')
      } finally {
        loadingFeriados = false
      }
    }
    loadFeriados()

    // Configurar atajos de teclado globales
    const handleKeydown = (e: KeyboardEvent) => {
      // Ctrl/Cmd + tecla para acciones rápidas
      if (e.ctrlKey || e.metaKey) {
        switch (e.key.toLowerCase()) {
          case 'd':
            e.preventDefault()
            toggleDarkMode()
            break
          case 'n':
            e.preventDefault()
            addRow()
            break
          case 'e':
            e.preventDefault()
            exportXLSX()
            break
          case 'l':
            e.preventDefault()
            clearAll()
            break
        }
      }
      // Escape cierra modales
      if (e.key === 'Escape') {
        showHolidays = false // Cierra el modal de feriados
      }
    }

    // Agregar y remover listener de teclado
    window.addEventListener('keydown', handleKeydown)
    return () => {
      window.removeEventListener('keydown', handleKeydown)
      if (toastTimer) clearTimeout(toastTimer)
      calculationTimers.forEach(t => clearTimeout(t))
      calculationTimers.clear()
    }
  })

  /**
   * ==========================================
   * FUNCIONES DE MANEJO DE UI
   * ==========================================
   */

  /**
   * Aplica el modo oscuro cambiando la clase en el elemento html
   * y guarda la preferencia en localStorage.
   */
  function applyDarkMode() {
    document.documentElement.classList.toggle('dark', darkMode)
    try {
      localStorage.setItem('g360_dark_mode', String(darkMode))
    } catch { /* modo privado o storage lleno */ }
  }

  /**
   * Muestra un mensaje toast temporal durante 3 segundos.
   * @param message - Mensaje a mostrar
   */
  function showToast(message: string) {
    if (toastTimer) clearTimeout(toastTimer)
    toast = { show: true, message }
    toastTimer = setTimeout(() => {
      toast = { show: false, message: '' }
      toastTimer = null
    }, 3000)
  }

  // Track de botones activos: derivado automáticamente de las filas existentes
  let activeButtons = $derived(new Set(
    rows.filter(r => !r.fecha && !isNaN(parseInt(r.dias)))
        .map(r => parseInt(r.dias))
  ));

  function toggleQuickAction(dias: number) {
    const diasStr = String(dias);
    const existingRowIndex = rows.findIndex(r => r.dias === diasStr && !r.fecha);

    if (existingRowIndex !== -1) {
      rows = rows.filter((_, i) => i !== existingRowIndex);
    } else {
      if (rows.length >= MAX_ROWS) {
        showToast(`Máximo ${MAX_ROWS} filas permitidas`)
        return
      }
      const newRow = { id: crypto.randomUUID(), fecha: '', dias: diasStr, resultado: '' };
      const currentNonEmptyRows = rows.filter(r => r.fecha || r.dias);
      rows = [newRow, ...currentNonEmptyRows];
      calculateForRow(newRow, 'dias', true);
    }
    ensureEmptyRow();
  }

  function toggleGroupActions(combos: number[]) {
    const allCombosCurrentlyActive = combos.every(d => activeButtons.has(d));
    let currentNonEmptyRows = rows.filter(r => r.fecha || r.dias);

    if (allCombosCurrentlyActive) {
      currentNonEmptyRows = currentNonEmptyRows.filter(r => !combos.includes(parseInt(r.dias)) || r.fecha !== '');
    } else {
      const missingCombos = combos.filter(d => !currentNonEmptyRows.some(r => r.dias === String(d) && !r.fecha));
      if (currentNonEmptyRows.length + missingCombos.length > MAX_ROWS) {
        showToast(`Máximo ${MAX_ROWS} filas permitidas`)
        return
      }
      missingCombos.forEach(diasNum => {
        const newRow = { id: crypto.randomUUID(), fecha: '', dias: String(diasNum), resultado: '' };
        currentNonEmptyRows = [newRow, ...currentNonEmptyRows];
        calculateForRow(newRow, 'dias', true);
      });
    }
    rows = currentNonEmptyRows; // Reasignar rows para disparar reactividad
    ensureEmptyRow(); // Asegurar que siempre haya una fila vacía
  }

  /**
   * Limpia los campos de una fila para permitir cambiar el modo de cálculo.
   */
  function clearRow(row: CalculationRow) {
    row.fecha = '';
    row.dias = '';
    row.resultado = '';
    row.status = '';
    calculateForRow(row, undefined, true);
  }

  /**
   * Valida el input de días para permitir solo números y comas.
   * @param input - Elemento input del DOM
   * @param row - Objeto de la fila
   */
  function validateDaysInput(input: HTMLInputElement, row: CalculationRow) {
    row.dias = sanitizeDays(input.value)
    calculateForRow(row, 'dias')
  }

  /**
   * Obtiene el estado visual (holiday, saturday, working) para un número de días
   * desde hoy, considerando los feriados cargados y los días de gracia.
   */
  function getQuickStatus(days: number): string {
    const base = new Date(); // Siempre usa la fecha actual del sistema
    base.setHours(0, 0, 0, 0);
    const { final } = getFinalDate(base, days, diasGracia, feriados);
    const dayNum = final.getDay();
    const isH = isHoliday(final, feriados);
    if (dayNum === 0 || isH) return 'holiday';
    if (dayNum === 6) return 'saturday';
    return 'working';
  }

  /**
   * ==========================================
   * FUNCIONES DE FORMATEO Y PARSEO
   * ==========================================
   */

  /**
   * Da formato de fecha al input mientras el usuario escribe.
   * Convierte 28042026 -> 28/04/2026
   * @param input - Elemento input del DOM
   * @param row - Objeto de la fila para actualizar el estado
   */
  function formatDateInput(input: HTMLInputElement, row: CalculationRow) {
    row.fecha = formatDateDigits(input.value)
  }

  function getDayName(date: Date): string {
    return dayNames[date.getDay()]
  }

  /**
   * ==========================================
   * FUNCIONES DE CÁLCULO
   * ==========================================
   */

  /**
   * Calcula el resultado para una fila específica.
   */
  function calculateForRow(row: CalculationRow, mode?: 'fecha' | 'dias', immediate = false) {
    if (calculationTimers.has(row.id)) {
      clearTimeout(calculationTimers.get(row.id));
    }

    const execute = () => {
      row.errorFecha = ''
      row.errorDias = ''
      const hasFecha = row.fecha && row.fecha.length === 10
      const hasDias = row.dias && String(row.dias).replace(/[^0-9]/g, '').length > 0

      if ((hasFecha && !hasDias) || mode === 'fecha') {
        calculateFromDate(row)
      } else if ((hasDias && !hasFecha) || mode === 'dias') {
        calculateFromDays(row)
      } else if (!hasFecha && !hasDias) {
        row.resultado = ''
        row.status = ''
      }
      calculationTimers.delete(row.id);
    };

    if (immediate) execute();
    else calculationTimers.set(row.id, setTimeout(execute, 250));
  }

  /**
   * Helper: Devuelve la observación descriptiva basada en el estado del día
   */
  function getObservaciones(date: Date, feriados: Feriado[]): string {
    const status = getDayStatus(date, feriados)
    if (status === 'holiday') return 'Feriado / Domingo'
    if (status === 'saturday') return 'Sábado'
    return 'Día hábil'
  }

  /**
   * Helper: Calcula diferencia de días desde una fecha ingresada
   */
  function calculateFromDate(row: CalculationRow) {
    const from = parseFecha(row.fecha)
    if (!from || isNaN(from.getTime())) {
      row.errorFecha = 'Fecha inválida'
      row.resultado = ''
      row.nombreDiaResultado = undefined
      row.observaciones = undefined
      return
    }

    const base = new Date()
    base.setHours(0, 0, 0, 0)
    const diffTime = from.getTime() - base.getTime()
    const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24))
    const dayName = getDayName(from)

    const suffix = diffDays === 0 ? ' (Hoy)' : (diffDays < 0 ? ' pasado' : '')
    row.resultado = diffDays === 0 ? `Hoy (${dayName})` : `${Math.abs(diffDays)} día(s)${suffix} (${dayName})`
    row.status = getDayStatus(from, feriados)
    row.nombreDiaResultado = dayName
    row.observaciones = getObservaciones(from, feriados)
    row.mode = 'fecha'
  }

  /**
   * Helper: Calcula fecha resultante desde un número de días
   */
  function calculateFromDays(row: CalculationRow) {
    const diasArray = parseDaysList(row.dias)

    if (diasArray.length === 0) {
      row.resultado = ''
      row.status = ''
      row.nombreDiaResultado = undefined
      row.observaciones = undefined
      return
    }

    const base = new Date()
    base.setHours(0, 0, 0, 0)
    const inputDays = diasArray[0]
    const { final, extraDiff } = getFinalDate(base, inputDays, diasGracia, feriados)
    
    row.resultado = diasGracia 
      ? `${formatDate(final)} (+${extraDiff} proceso)` 
      : formatDate(final)
    
    row.status = getDayStatus(final, feriados)
    row.nombreDiaResultado = dayNames[final.getDay()]
    row.observaciones = getObservaciones(final, feriados)
    row.mode = 'dias'
  }

  /**
   * ==========================================
   * FUNCIONES DE GESTIÓN DE FILAS
   * ==========================================
   */

  function removeRow(id: string) {
    rows = rows.filter(r => r.id !== id)
    ensureEmptyRow()
  }

  function toggleDarkMode() {
    darkMode = !darkMode
    applyDarkMode()
  }

  function clearAll() {
    rows = [{ id: crypto.randomUUID(), fecha: '', dias: '', resultado: '' }]
    showToast('Campos limpiados')
  }

  function copyResults() {
    const texto = rows
      .filter(r => r.resultado)
      .map((r, i) => `${i + 1}. ${r.fecha || r.dias + ' días'} -> ${r.resultado}`)
      .join('\n')
    
    if (!texto) {
      showToast('No hay resultados para copiar')
      return
    }

    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(texto)
        .then(() => showToast('Resultados copiados al portapapeles'))
        .catch(() => fallbackCopy(texto))
    } else {
      fallbackCopy(texto)
    }
  }

  function fallbackCopy(text: string) {
    const textarea = document.createElement('textarea')
    textarea.value = text
    textarea.style.position = 'fixed'
    textarea.style.opacity = '0'
    document.body.appendChild(textarea)
    textarea.select()
    try {
      document.execCommand('copy')
      showToast('Resultados copiados al portapapeles')
    } catch {
      showToast('No se pudo copiar. Selecciona manualmente el texto.')
    }
    document.body.removeChild(textarea)
  }

  async function exportXLSX() {
    const fullDayNames = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
    const workbook = new ExcelJS.Workbook()
    const worksheet = workbook.addWorksheet('Cálculos')

    worksheet.columns = [
      { header: 'Fecha consultada', key: 'fechaConsultada', width: 20 },
      { header: 'Días', key: 'dias', width: 10 },
      { header: 'Resultado', key: 'resultado', width: 18 },
      { header: 'Fecha resultado', key: 'fechaResultado', width: 20 },
      { header: 'Día', key: 'dia', width: 16 },
    ]

    const headerRow = worksheet.getRow(1)
    headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11, name: 'Calibri' }
    headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } }
    headerRow.alignment = { horizontal: 'center', vertical: 'middle' }
    headerRow.height = 22
    headerRow.eachCell(c => {
      c.border = {
        top: { style: 'thin', color: { argb: 'FF334155' } },
        left: { style: 'thin', color: { argb: 'FF334155' } },
        bottom: { style: 'thin', color: { argb: 'FF334155' } },
        right: { style: 'thin', color: { argb: 'FF334155' } },
      }
    })

    const filteredRows = rows.filter(r => r.resultado)

    filteredRows.forEach((r, i) => {
      let rowData: Record<string, string | number> = {}
      if (r.mode === 'fecha') {
        const daysMatch = r.resultado?.match(/(\d+)\s*día\(s\)/)
        const resultadoTexto = daysMatch ? `${daysMatch[1]} días` : r.resultado || ''
        const parsed = parseFecha(r.fecha)
        const dayName = parsed ? fullDayNames[parsed.getDay()] : ''
        rowData = { fechaConsultada: r.fecha, dias: '', resultado: resultadoTexto, fechaResultado: r.fecha, dia: dayName }
      } else if (r.mode === 'dias') {
        const dateMatch = r.resultado?.match(/(\d{2}\/\d{2}\/\d{4})/)
        const resultDate = dateMatch ? dateMatch[1] : r.resultado || ''
        const parsed = parseFecha(resultDate)
        const dayName = parsed ? fullDayNames[parsed.getDay()] : ''
        rowData = { fechaConsultada: '', dias: parseInt(r.dias), resultado: resultDate, fechaResultado: resultDate, dia: dayName }
      }

      const row = worksheet.addRow(rowData)
      const zebra = i % 2 === 0 ? 'FFF8FAFC' : 'FFE2E8F0'
      row.eachCell(c => {
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: zebra } }
        c.font = { size: 11, name: 'Calibri', color: { argb: 'FF0F172A' } }
        c.alignment = { horizontal: 'center', vertical: 'middle' }
        c.border = {
          top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        }
      })
    })

    const buffer = await workbook.xlsx.writeBuffer()
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `calculo_fechas_${new Date().toISOString().slice(0, 10)}.xlsx`
    link.click()
    URL.revokeObjectURL(url)
  }

  const MAX_ROWS = 20

  function addRow() {
    if (rows.length >= MAX_ROWS) {
      showToast(`Máximo ${MAX_ROWS} filas permitidas`)
      return
    }
    rows = [...rows, { id: crypto.randomUUID(), fecha: '', dias: '', resultado: '' }]
  }
</script>

<div class="app-container">
  <div class="container py-4">
      <header class="pb-4 mb-5 border-b">
        <div class="d-flex align-items-center justify-content-between">
          <div class="d-flex align-items-center gap-3">
            <LogoG360 class="logo-sm" aria-hidden="true" />
            <h1 class="app-title mb-0">CALCULADORA DE DÍAS</h1>
          </div>
          <div class="d-flex align-items-center">
            <button
              class="btn-theme btn-theme-toggle"
              onclick={() => toggleDarkMode()}
              title="Alternar modo oscuro (Ctrl+D)"
              aria-label={darkMode ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
              aria-live="polite"
            >
              {#if darkMode}
                <svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 11a3 3 0 1 1 0-6 3 3 0 0 1 0 6m0 1a4 4 0 1 0 0-8 4 4 0 0 0 0 8M8 0a.5.5 0 0 1 .5.5v2a.5.5 0 0 1-1 0v-2A.5.5 0 0 1 8 0m0 13a.5.5 0 0 1 .5.5v2a.5.5 0 0 1-1 0v-2A.5.5 0 0 1 8 13m8-5a.5.5 0 0 1-.5.5h-2a.5.5 0 0 1 0-1h2a.5.5 0 0 1 .5.5M3 8a.5.5 0 0 1-.5.5h-2a.5.5 0 0 1 0-1h2A.5.5 0 0 1 3 8m10.657-5.657a.5.5 0 0 1 0 .707l-1.414 1.415a.5.5 0 1 1-.707-.708l1.414-1.414a.5.5 0 0 1 .707 0m-9.193 9.193a.5.5 0 0 1 0 .707L3.05 13.657a.5.5 0 0 1-.707-.707l1.414-1.414a.5.5 0 0 1 .707 0m9.193 2.121a.5.5 0 0 1-.707 0l-1.414-1.414a.5.5 0 0 1 .707-.707l1.414 1.414a.5.5 0 0 1 0 .707M4.464 4.465a.5.5 0 0 1-.707 0L2.343 3.05a.5.5 0 1 1 .707-.707l1.414 1.414a.5.5 0 0 1 0 .708"/></svg>
              {:else}
                <svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 .278a.77.77 0 0 1 .08.858 7.2 7.2 0 0 0-.878 3.46c0 4.021 3.278 7.277 7.318 7.277q.792-.001 1.533-.16a.79.79 0 0 1 .81.316.73.73 0 0 1-.031.893A8.35 8.35 0 0 1 8.344 16C3.734 16 0 12.286 0 7.71 0 4.266 2.114 1.312 5.124.06A.75.75 0 0 1 6 .278M4.858 1.311A7.27 7.27 0 0 0 1.025 7.71c0 4.02 3.279 7.276 7.319 7.276a7.32 7.32 0 0 0 5.205-2.162q-.506.063-1.029.063c-4.61 0-8.343-3.714-8.343-8.29 0-1.167.242-2.278.681-3.286"/><path d="M10.794 3.148a.217.217 0 0 1 .412 0l.387 1.162c.173.518.579.924 1.097 1.097l1.162 .387a.217.217 0 0 1 0 .412l-1.162 .387a1.73 1.73 0 0 0-1.097 1.097l-.387 1.162a.217.217 0 0 1-.412 0l-.387-1.162A1.73 1.73 0 0 0 9.31 6.593l-1.162-.387a.217.217 0 0 1 0-.412l1.162-.387a1.73 1.73 0 0 0 1.097-1.097zM13.863.099a.145.145 0 0 1 .274 0l.258 .774c.115 .346.386 .617 .732 .732l.774 .258a.145.145 0 0 1 0 .274l-.774 .258a1.16 1.16 0 0 0-.732 .732l-.258 .774a.145.145 0 0 1-.274 0l-.258-.774a1.16 1.16 0 0 0-.732-.732l-.774-.258a.145.145 0 0 1 0-.274l.774-.258c.346-.115 .617-.386 .732-.732z"/></svg>
              {/if}
            </button>
          </div>
        </div>
      </header>

    <main id="main-content">

      <!--
        Sección de "Acciones Rápidas". Permite realizar cálculos predefinidos
        y activar/desactivar el modo de "+2 días por proceso".
      -->
<!-- Acciones rápidas -->
      <div class="g360-card mb-4">
        <div class="card-header d-flex align-items-center justify-content-between">
          <h2>Acciones Rápidas</h2>
          <button class="btn-collapse" onclick={() => quickActionsCollapsed = !quickActionsCollapsed} aria-label={quickActionsCollapsed ? 'Expandir acciones rápidas' : 'Colapsar acciones rápidas'} aria-expanded={!quickActionsCollapsed}>
            {#if quickActionsCollapsed}<svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><path fill-rule="evenodd" d="M1.646 4.646a.5.5 0 0 1 .708 0L8 10.293l5.646-5.647a.5.5 0 0 1 .708 .708l-6 6a.5.5 0 0 1-.708 0l-6-6a.5.5 0 0 1 0-.708"/></svg>{:else}<svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><path fill-rule="evenodd" d="M7.646 4.646a.5.5 0 0 1 .708 0l6 6a.5.5 0 0 1-.708 .708L8 5.707l-5.646 5.647a.5.5 0 0 1-.708-.708z"/></svg>{/if}
          </button>
        </div>
        <div class="card-body" class:collapse={quickActionsCollapsed}>
          {#if loadingFeriados}
            <div class="text-muted text-xs py-2">Cargando feriados...</div>
          {/if}
          <div class="quick-actions-container">
            <div class="quick-actions-group">
              <span class="quick-actions-label">Individuales</span>
              <div class="quick-actions-buttons">
                {#each [45, 60, 75, 90, 108, 120] as d}
                  <button 
                    class="g360-btn-quick" 
                    class:active={activeButtons.has(d)}
                    class:status-holiday={activeButtons.has(d) && getQuickStatus(d) === 'holiday'}
                    class:status-saturday={activeButtons.has(d) && getQuickStatus(d) === 'saturday'}
                    class:status-working={activeButtons.has(d) && getQuickStatus(d) === 'working'}
                    onclick={() => toggleQuickAction(d)}
                  >
                    {d}d
                  </button>
                {/each}
              </div>
            </div>
            <div class="quick-actions-group">
              <span class="quick-actions-label">Grupos</span>
              <div class="quick-actions-buttons">
                {#each [
                  {l: '45/60', v: [45, 60]}, 
                  {l: '45/60/75', v: [45, 60, 75]}, 
                  {l: '60/75', v: [60, 75]}, 
                  {l: '75/90', v: [75, 90]}, 
                  {l: '40/50/60', v: [40, 50, 60]}, 
                  {l: '45/55/65/75', v: [45, 55, 65, 75]}] as group}
                  <button class="g360-btn-quick" class:active={group.v.every(d => activeButtons.has(d))} onclick={() => toggleGroupActions(group.v)}>{group.l}</button>
                {/each}
              </div>
            </div>
          </div>
        </div>
      </div>
      <!--
        Sección de "Opciones de Exportación". Contiene botones para exportar
        los resultados a XLSX, copiarlos al portapapeles o limpiar todos los campos.
      -->
      <div class="g360-card g360-card-thin mb-3">
        <div class="card-body-thin">
          <div class="form-check form-switch mb-0 d-flex align-items-center gap-2">
            <input class="form-check-input" type="checkbox" role="switch" id="diasGracia" bind:checked={diasGracia} onchange={() => { rows.forEach(r => calculateForRow(r)); }}>
            <label class="form-check-label" for="diasGracia">+2 días despacho</label>
          </div>
        </div>
      </div>

      <div class="g360-card mb-4">
        <div class="card-header">
          <div class="d-flex align-items-center justify-content-between w-100">
            <h2>Cálculo de Fechas <small class="fecha-base-indicator">(Hoy: {getCurrentDateLabel()})</small></h2>
            <div class="base-date-selector d-flex align-items-center gap-2">
              <!-- La fecha base es siempre "hoy" y no es editable.
                   Los cálculos se realizan a partir de la fecha actual del sistema. -->
            </div>
          </div>
        </div>
        <div class="card-body p-0" aria-live="polite" aria-label="Resultados de cálculo">
      {#each rows as row, i (row.id)}
      <!--
        Cada 'calc-row' representa una fila de cálculo individual.
        Contiene el índice, los inputs de fecha y días, el resultado y los botones de acción.
      -->
      <div class="calc-row">
        <div class="calc-cell index-cell">
          <span class="index-badge">{i + 1}</span>
        </div>
        <div class="calc-cell date-cell">
          <input 
type="text" 
            class="g360-input" 
            bind:value={row.fecha}
            placeholder="dd/mm/yyyy" 
            maxlength={10}
            autocomplete="off"
            disabled={row.dias !== '' && row.dias !== undefined} 
            oninput={() => calculateForRow(row, 'fecha')}
            onfocus={(e) => e.currentTarget.select()}
            onblur={(e) => { formatDateInput(e.currentTarget, row); calculateForRow(row, 'fecha', true) }}
           >
          <button class="btn-input-action" onclick={() => clearRow(row)} title="Limpiar campos">
            <svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M8.086 2.207a2 2 0 0 1 2.828 0l3.879 3.879a2 2 0 0 1 0 2.828l-5.5 5.5A2 2 0 0 1 7.879 15H5.12a2 2 0 0 1-1.414-.586l-2.5-2.5a2 2 0 0 1 0-2.828zm2.121.707a1 1 0 0 0-1.414 0L4.16 7.547l5.293 5.293 4.633-4.633a1 1 0 0 0 0-1.414zM8.746 13.547 3.453 8.254 1.914 9.793a1 1 0 0 0 0 1.414l2.5 2.5a1 1 0 0 0 .707.293H7.88a1 1 0 0 0 .707-.293z"/></svg>
          </button>
          <!-- svelte-ignore a11y_label_has_associated_control -->
          <label class="input-label">Fecha</label>
        </div>
        <div class="calc-cell days-cell">
          <input 
            type="text" 
            class="g360-input" 
            bind:value={row.dias}
            placeholder="Días"
            autocomplete="off"
            disabled={row.fecha !== '' && row.fecha !== undefined && row.fecha.length >= 6} 
            oninput={(e) => validateDaysInput(e.currentTarget, row)}
            onfocus={(e) => e.currentTarget.select()}
          >
          <!-- svelte-ignore a11y_label_has_associated_control -->
          <label class="input-label">Días</label>
        </div>
        <div class="calc-cell result-cell" class:has-tooltip={row.status === 'holiday'}>
          <input 
            type="text" 
            class="g360-input result-input status-{row.status}" 
            bind:value={row.resultado} 
            placeholder="Resultado"
            readonly
            title={row.status === 'holiday' ? 'Fecha feriado' : ''}
          >
          <!-- svelte-ignore a11y_label_has_associated_control -->
          <label class="input-label">Resultado</label>
        </div>
        <div class="calc-cell btn-cell">
          {#if i === rows.length - 1}
            <button class="btn-add" onclick={() => addRow()} title="Añadir fila (Ctrl+N)"> 
              <svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 15A7 7 0 1 1 8 1a7 7 0 0 1 0 14m0 1A8 8 0 1 0 8 0a8 8 0 0 0 0 16"/><path d="M8 4a.5.5 0 0 1 .5 .5v3h3a.5.5 0 0 1 0 1h-3v3a.5.5 0 0 1-1 0v-3h-3a.5.5 0 0 1 0-1h3v-3A.5.5 0 0 1 8 4"/></svg>
            </button>
          {:else}
            <button class="btn-remove" onclick={() => removeRow(row.id)} title="Eliminar"> 
              <svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 15A7 7 0 1 1 8 1a7 7 0 0 1 0 14m0 1A8 8 0 1 0 8 0a8 8 0 0 0 0 16"/><path d="M4 8a.5.5 0 0 1 .5-.5h7a.5.5 0 0 1 0 1h-7A.5.5 0 0 1 4 8"/></svg>
            </button>
          {/if}
        </div>
      </div>
      {/each}
      </div>
      </div>

      <!-- Acciones -->
      <div class="g360-card mb-4">
        <div class="card-header">
          <h2>Opciones de Exportación</h2>
        </div>
        <div class="card-body">
          <div class="actions-row">
            <button class="btn-primary" onclick={() => exportXLSX()} title="Descargar en Excel (Ctrl+E)" aria-label="Descargar resultados en formato Excel">
              <svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M5.884 6.68a.5.5 0 1 0-.768.64L7.349 10l-2.233 2.68a.5.5 0 0 0 .768.64L8 10.781l2.116 2.54a.5.5 0 0 0 .768-.641L8.651 10l2.233-2.68a.5.5 0 0 0-.768-.64L8 9.219l-2.116-2.54z"/><path d="M14 14V4.5L9.5 0H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2M9.5 3A1.5 1.5 0 0 0 11 4.5h2V14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V2a1 1 0 0 1 1-1h5.5z"/></svg> XLSX
            </button>
            <button class="btn-secondary" onclick={() => copyResults()} title="Copiar resultados" aria-label="Copiar resultados al portapapeles">
              <svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 1.5H3a2 2 0 0 0-2 2V14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V3.5a2 2 0 0 0-2-2h-1v1h1a1 1 0 0 1 1 1V14a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V3.5a1 1 0 0 1 1-1h1z"/><path d="M9.5 1a.5.5 0 0 1 .5.5v1a.5.5 0 0 1-.5.5h-3a.5.5 0 0 1-.5-.5v-1a.5.5 0 0 1 .5-.5zm-3-1A1.5 1.5 0 0 0 5 1.5v1A1.5 1.5 0 0 0 6.5 4h3A1.5 1.5 0 0 0 11 2.5v-1A1.5 1.5 0 0 0 9.5 0z"/></svg> Copiar
            </button>
            <button class="btn-theme" onclick={() => showHolidays = true} title="Ver lista de feriados" aria-label="Abrir lista de feriados">
              <svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M14 0H2a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V2a2 2 0 0 0-2-2M1 3.857C1 3.384 1.448 3 2 3h12c.552 0 1 .384 1 .857v10.286c0 .473-.448 .857-1 .857H2c-.552 0-1-.384-1-.857z"/><path d="M6.5 7a1 1 0 1 0 0-2 1 1 0 0 0 0 2m3 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2m3 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2m-9 3a1 1 0 1 0 0-2 1 1 0 0 0 0 2m3 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2m3 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2m3 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2m-9 3a1 1 0 1 0 0-2 1 1 0 0 0 0 2m3 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2m3 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2"/></svg> Feriados
            </button>
            <button class="btn-danger" onclick={() => clearAll()} title="Limpiar todos los campos (Ctrl+L)" aria-label="Limpiar todos los campos de cálculo">
              <svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M5.5 5.5A.5.5 0 0 1 6 6v6a.5.5 0 0 1-1 0V6a.5.5 0 0 1 .5-.5m2.5 0a.5.5 0 0 1 .5 .5v6a.5.5 0 0 1-1 0V6a.5.5 0 0 1 .5-.5m3 .5a.5.5 0 0 0-1 0v6a.5.5 0 0 0 1 0z"/><path d="M14.5 3a1 1 0 0 1-1 1H13v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V4h-.5a1 1 0 0 1-1-1V2a1 1 0 0 1 1-1H6a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1h3.5a1 1 0 0 1 1 1zM4.118 4 4 4.059V13a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1V4.059L11.882 4zM2.5 3h11V2h-11z"/></svg> Limpiar
            </button>
          </div>

          <div class="leyenda d-flex align-items-center gap-3 mt-5 pt-3 border-t">
            <span class="leyenda-item"><span class="leyenda-chip status-holiday-chip"></span> Feriado / Domingo</span>
            <span class="leyenda-item"><span class="leyenda-chip status-saturday-chip"></span> Sábado</span>
            <span class="leyenda-item"><span class="leyenda-chip status-working-chip"></span> Día hábil</span>
          </div>

      </div>
    </div>

  </main>

    <footer class="app-footer">
      <g360-signature mode="own"></g360-signature>
    </footer>

  </div>
</div>

<HolidaysModal bind:isOpen={showHolidays} {feriados} />

<!-- Toast -->
{#if toast.show}
  <div class="toast-container position-fixed bottom-0 end-0 p-3" style="z-index: 1100;">
    <div class="toast show" role="alert">
      <div class="toast-body">{toast.message}</div>
    </div>
  </div>
{/if}

<!--
  ==========================================
  ESTILOS GLOBALES Y DE COMPONENTES
  ==========================================
-->
<style>
  .table-responsive {
    overflow-x: auto;
  }

  .btn-theme {
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: var(--g360-radius-md);
    border: 1px solid var(--g360-border);
    background: transparent;
    color: var(--g360-text);
    cursor: pointer;
    transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
  }

  .btn-theme:hover {
    background: color-mix(in srgb, var(--g360-accent), transparent 90%);
    border-color: var(--g360-accent);
    color: var(--g360-accent);
    transform: translateY(-1px);
  }

  .btn-theme:active {
    transform: scale(0.95);
  }

  .btn-theme-toggle {
    width: 48px;
    height: 48px;
    font-size: 1.25rem;
  }

  .btn-agregar {
    padding: 0.5rem;
  }

  .btn-outline-secondary {
    border-width: 1px;
    font-size: 0.85rem;
  }

  /* Botones de acciones rápidas estandarizados */
  .g360-btn-quick {
    padding: 0.4rem 0.6rem;
    min-width: 54px;
    height: 34px;
    text-align: center;
    background: transparent;
    border: 1px solid var(--g360-border);
    border-radius: var(--g360-radius-sm);
    color: var(--g360-text);
    font-size: 0.8rem;
    font-family: var(--g360-font-family);
    font-weight: 500;
    cursor: pointer;
    transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
    position: relative;
    overflow: hidden;
    box-shadow: var(--g360-shadow-xs);
  }

  .g360-btn-quick:hover {
    border-color: var(--g360-accent);
    background: color-mix(in srgb, var(--g360-accent), transparent 90%);
    box-shadow: var(--g360-shadow-accent);
    transform: translateY(-1px);
  }

  .g360-btn-quick:active {
    transform: scale(0.92);
    background: color-mix(in srgb, var(--g360-accent), transparent 70%);
  }

  /* Efecto Glow para botones activos según estado — más elegante */
  .g360-btn-quick.active {
    background: var(--g360-accent);
    border-color: var(--g360-accent);
    color: var(--g360-on-accent);
    font-weight: 600;
    transform: translateY(-1px);
    box-shadow: var(--g360-shadow-accent);
  }
  .g360-btn-quick.active.status-holiday {
    background: var(--g360-status-holiday);
    border-color: var(--g360-status-holiday);
    box-shadow: var(--g360-shadow-accent);
  }
  .g360-btn-quick.active.status-saturday {
    background: var(--g360-status-saturday);
    border-color: var(--g360-status-saturday);
    box-shadow: var(--g360-shadow-accent);
  }
  .g360-btn-quick.active.status-working {
    background: var(--g360-status-working);
    border-color: var(--g360-status-working);
    box-shadow: var(--g360-shadow-accent);
    color: var(--g360-on-accent);
  }
  .g360-btn-quick.active.status-holiday,
  .g360-btn-quick.active.status-saturday {
    color: #fff;
  }

  .btn-collapse:hover {
    color: var(--g360-accent);
    background: color-mix(in srgb, var(--g360-accent), transparent 90%);
  }

  .app-container {
    min-height: 100vh;
    background: var(--g360-bg);
    color: var(--g360-text);
    transition: background 0.3s, color 0.3s;
  }

  header {
    border-bottom: 1px solid var(--g360-border);
    padding: var(--g360-space-md) 0;
  }

  .app-title {
    font-size: 1.5rem;
    font-weight: 700;
    color: var(--g360-text);
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }

  :global(.logo-sm) {
    transform: scale(1.1);
    transform-origin: center center;
    display: block;
    margin: 0;
  }

  @media (max-width: 480px) {
    .header-container {
      gap: 0.5rem;
    }
    .header-brand {
      flex: 1;
      gap: 0.25rem !important;
    }
    :global(.logo-sm) {
      transform: scale(0.85);
      transform-origin: left center;
    }
  }

  @media (max-width: 420px) {
    .header-container {
      gap: 0.25rem;
    }
    .header-brand {
      flex: 0 0 auto;
      gap: 0.25rem !important;
    }
    :global(.logo-sm) {
      transform: scale(0.6);
    }
    .app-title {
      line-height: 1.2 !important;
      padding: 0 !important;
      font-size: clamp(0.95rem, 4vw, 1.2rem) !important;
    }
  }

  .app-title {
    font-size: clamp(1.1rem, 3vw, 1.5rem);
    font-weight: 700;
    color: var(--g360-text);
    text-transform: uppercase;
    letter-spacing: 0.05em;
    line-height: 1;
    margin: 0;
    padding: 4px 0;
  }

  .fecha-base-indicator {
    color: var(--g360-accent);
    font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    font-size: 0.85rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.02em;
    margin-left: 0.5rem;
    box-sizing: border-box;
  }

  /* Estados de colores para el input de resultado (tokens de estado) */
  .result-input.status-holiday {
    background-color: var(--g360-status-holiday-bg) !important;
    border-color: var(--g360-status-holiday) !important;
    color: var(--g360-status-holiday-ink) !important;
  }

  .result-input.status-saturday {
    background-color: var(--g360-status-saturday-bg) !important;
    border-color: var(--g360-status-saturday) !important;
    color: var(--g360-status-saturday-ink) !important;
  }

  .result-input.status-working {
    background-color: var(--g360-status-working-bg) !important;
    border-color: var(--g360-status-working) !important;
    color: var(--g360-status-working-ink) !important;
  }

  /* Estilos para los chips de la leyenda (tokens de estado: bg e ink) */
  .leyenda-chip {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 20px;
    border-radius: var(--g360-radius-md);
    font-size: 0.65rem;
    font-weight: 600;
  }

  /* Container */
  .container {
    max-width: 800px;
    margin: 0 auto;
    padding: 1rem;
  }

  /* Container */
  .container {
    max-width: 800px;
    margin: 0 auto;
    padding: 1rem;
  }

  .border-b {
    border-bottom: 1px solid var(--g360-border);
  }

  .g360-card {
    background: var(--g360-surface);
    border: 1px solid var(--g360-border);
    border-radius: var(--g360-radius-md);
    overflow: hidden;
    box-shadow: var(--g360-shadow-md);
    transition: transform 0.2s ease, box-shadow 0.2s ease;
  }

  .g360-card:hover {
    transform: translateY(-2px);
    box-shadow: var(--g360-shadow-lg);
  }

  /*
    Estilos para el encabezado principal de la aplicación.
    Define el borde inferior para separación visual.
  */
  header {
    border-color: var(--g360-border);
  }

  /*
    Estilos para cada fila de cálculo en la tabla.
    Define el layout grid para la distribución horizontal de los elementos.
  */
  .calc-row {
    display: grid;
    grid-template-areas: "index date days result action";
    grid-template-columns: 32px 1fr 100px 1fr 40px;
    gap: var(--g360-space-md, 16px);
    align-items: stretch;
    padding: var(--g360-space-md);
    min-width: 0;
    box-sizing: border-box;
  }
  .calc-row + .calc-row {
    border-top: 1px solid var(--g360-border);
  }
  .calc-cell.index-cell { grid-area: index; }
  .calc-cell.date-cell { grid-area: date; }
  .calc-cell.days-cell { grid-area: days; }
  .calc-cell.result-cell { grid-area: result; }
  .calc-cell.btn-cell {
    grid-area: action;
    justify-self: center;
  }
  .calc-cell.index-cell {
    justify-content: center;
    align-items: center;
  }
  @media (max-width: 640px) {
    .calc-row {
      min-width: 0;
      grid-template-areas:
        "index date   days"
        ".     result action";
      grid-template-columns: 32px 1fr 1fr;
      row-gap: var(--g360-space-lg);
    }
    .calc-cell.result-cell {
      margin-top: -1.5rem;
    }
  }

  /*
    Quick actions responsive
  */
  .quick-actions-container {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    width:100%;
  }

  .quick-actions-group {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .quick-actions-label {
    font-size:0.7rem;
    color: var(--g360-muted);
    font-weight:500;
    text-transform: uppercase;
    letter-spacing:0.5px;
    min-width: 90px;
  }

  .quick-actions-buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    width: 100%;
  }

  /* Layout Móvil: Grid 3 columnas, total 4 filas (2 por grupo) */
  @media (max-width: 767px) {
    .quick-actions-buttons {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
    }
    .g360-btn-quick {
      min-width: 0;
      width: 100%;
    }
  }

  /* Layout Escritorio: 2 líneas horizontales con etiquetas al lado */
  @media (min-width: 768px) {
    .quick-actions-group {
      flex-direction: row;
      align-items: center;
    }
  }

  /*
    Estilos base para cada celda dentro de una fila de cálculo.
    Usa flex-direction column para apilar el input y el label.
  */
  .calc-cell {
    position: relative;
    display: flex;
    flex-direction: column;
    min-width: 0;
    padding-top: 1.25rem;
    box-sizing: border-box;
  }
  .calc-cell .g360-input {
    width: 100%;
    padding-top: 1.25rem;
    padding-bottom: 0.375rem;
  }
  .calc-cell .input-label {
    position: absolute;
    top: 50%;
    left: 0.875rem;
    font-size: var(--g360-font-body);
    color: var(--g360-muted);
    pointer-events: none;
    transition: all 0.15s ease-out;
    background: var(--g360-bg);
    padding: 0 0.25rem;
    line-height: 1;
    transform: translateY(-50%);
  }
  .calc-cell .g360-input:focus ~ .input-label, 
  .calc-cell .g360-input:not([value=""]) ~ .input-label {
    top: 0;
    transform: translateY(-50%);
    font-size: var(--g360-font-sm);
    color: var(--g360-accent);
  }
  .btn-input-action {
    position: absolute;
    top: 50%;
    right: 0.5rem;
    transform: translateY(-50%);
    background: none;
    border: none;
    color: var(--g360-muted);
    cursor: pointer;
    padding: 0.25rem;
    font-size: 1rem;
    opacity: 0;
    transition: opacity 0.2s ease;
    z-index: 5;
  }
  .calc-cell:focus-within .g360-input:not([value=""]) + .btn-input-action,
  .calc-cell .btn-input-action:hover {
    opacity: 1;
  }
  .btn-input-action:hover {
    color: var(--g360-accent);
  }
  .g360-input:focus {
    outline: none;
    border-color: var(--g360-accent);
    box-shadow: var(--g360-ring-accent);
  }
  .g360-input:disabled {
    opacity: 0.5;
    background: color-mix(in srgb, var(--g360-bg), var(--g360-surface) 50%);
    cursor: not-allowed;
  }
  .g360-input::placeholder {
    color: var(--g360-muted);
    opacity: 0.7;
  }
  .g360-input[readonly] {
    background: var(--g360-surface);
    cursor: default;
  }
  .index-badge {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    background-color: var(--g360-surface);
    border: 1px solid var(--g360-border);
    border-radius: 50%;
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--g360-muted);
  }
  .calc-row:hover .index-badge {
    border-color: var(--g360-accent);
    color: var(--g360-accent);
  }
  .btn-add,
  .btn-remove {
    width: 36px;
    height: 36px;
    display: flex;
    align-items: center;
    justify-content: center;
    border: none;
    border-radius: var(--g360-radius-sm);
    cursor: pointer;
    font-size: 1.25rem;
  }
  .btn-add {
    background: var(--g360-accent);
    color: var(--g360-bg);
    transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
  }
  .btn-add:hover {
    transform: translateY(-1px);
    box-shadow: var(--g360-shadow-accent);
  }
  .btn-add:active {
    transform: scale(0.92);
  }
  .btn-remove {
    background: var(--g360-error);
    color: var(--g360-bg);
    transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
  }
  .btn-remove:hover {
    transform: translateY(-1px);
    box-shadow: var(--g360-shadow-accent);
  }
  .btn-remove:active {
    transform: scale(0.92);
  }



  /*
    Estilos para el encabezado de las tarjetas (g360-card).
    Define el fondo, borde inferior y padding.
  */
  .card-header {
    background: transparent;
    border-bottom: 1px solid var(--g360-border);
    padding: 0.75rem 1rem;
  }

  @media (max-width: 420px) {
    .card-header {
      padding: 0.5rem 0.75rem;
    }
  }

  /* Estilos para el título h2 dentro del card-header */
  .card-header h2 {
    font-size: 0.95rem;
    font-weight: 600;
    margin: 0;
    color: var(--g360-text);
    text-transform: uppercase;
    letter-spacing: 0.025em;
  }

  /* Estilos para el cuerpo de las tarjetas (g360-card) */
  .card-body {
    background: transparent;
    color: var(--g360-text);
    padding: 1rem;
    overflow-x: auto;
  }

  .card-body.p-0 {
    overflow-x: auto;
    min-width: 100%;
  }

  .g360-card-thin {
    background: var(--g360-surface);
    border: 1px solid var(--g360-border);
    border-radius: var(--g360-radius-sm);
  }

  .card-body-thin {
    padding: 0.5rem 1rem;
  }

  @media (max-width: 420px) {
    .card-body-thin {
      padding: 0.4rem 0.75rem;
    }
  }

  /*
    Estilos generales para los controles de formulario de Bootstrap.
    Asegura la consistencia con el tema G360.
  */
  .form-control {
    background: var(--g360-bg);
    color: var(--g360-text);
    border: 1px solid var(--g360-border);
    border-radius: var(--g360-radius-sm);
    padding: 0.5rem 0.75rem;
  }

  /* Estilos para el control de formulario cuando está en foco */
  .form-control:focus {
    border-color: var(--g360-accent);
    box-shadow: var(--g360-ring-accent);
  }

  /* Estilos para el placeholder del control de formulario */
  .form-control::placeholder {
    color: var(--g360-muted);
    opacity: 0.6;
  }

  /* Estilos para el input de checkbox/switch */
  .form-check-input {
    background-color: var(--g360-bg);
    border-color: var(--g360-border);
    transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
    cursor: pointer;
  }

  .form-check-input:hover {
    border-color: var(--g360-accent);
    box-shadow: var(--g360-ring-accent);
  }

  /* Estilos para el input de checkbox/switch cuando está marcado */
  .form-check-input:checked {
    background-color: var(--g360-accent);
    border-color: var(--g360-accent);
    box-shadow: var(--g360-ring-accent);
  }

  /* Estilos específicos para el switch */
  .form-switch .form-check-input {
    background-color: var(--g360-bg);
  }

  /* Estilos base para todos los botones */
  .btn {
    border-radius: var(--g360-radius-sm);
    font-weight: 600;
    padding: 0.6rem 1.25rem;
    transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    cursor: pointer;
  }

  .btn:active {
    transform: scale(0.97);
  }

  /* Estilos para botones con borde secundario */
  .btn-outline-secondary {
    background: transparent;
    border-color: var(--g360-border);
    color: var(--g360-text);
  }

  /* Efecto hover para botones con borde secundario */
  .btn-outline-secondary:hover {
    background: var(--g360-surface);
    border-color: var(--g360-accent);
    color: var(--g360-accent);
  }

  /* Estilos para botones de éxito (verde G360) */
  .btn-success {
    background: var(--g360-accent);
    border-color: var(--g360-accent);
    color: var(--g360-bg);
    transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
  }

  .btn-success:hover {
    transform: translateY(-1px);
    box-shadow: var(--g360-shadow-accent);
  }

  .btn-success:active {
    transform: scale(0.97);
  }

  /*
    Estilos para la cuadrícula de resultados en el panel de resumen.
    Divide el espacio en 3 columnas iguales.
  */
  /* Result grid */
  .result-grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 1rem;
    text-align: center;
  }

  /* Estilos para cada elemento dentro de la cuadrícula de resultados */
  .result-item {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  /* Estilos para la fila de botones de acción */
  /* Actions row */
  .actions-row {
    display: flex;
    gap: 0.75rem;
    flex-wrap: wrap;
    width: 100%;
    animation: slideUp 0.6s cubic-bezier(0.16, 1, 0.3, 1) forwards;
  }

  @keyframes slideUp {
    0% {
      opacity: 0;
      transform: translateY(20px);
    }
    100% {
      opacity: 1;
      transform: translateY(0);
    }
  }

  .actions-row button {
    flex: 1 1 140px;
    min-width: 140px;
    white-space: nowrap;
  }

  @media (max-width: 640px) {
    .actions-row button {
      flex: 1 1 calc(50% - 0.75rem);
    }
  }

  @media (max-width: 380px) {
    .actions-row button {
      flex: 1 1 100%;
    }
  }

  /*
    Estilos para la tabla de resultados múltiples.
    Define el colapso de bordes y el tamaño de fuente.
  */
  /* Buttons */
  .btn-primary {
    background: var(--g360-accent);
    color: var(--g360-bg);
    border: none;
    cursor: pointer;
    transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
  }

  .btn-primary:hover {
    transform: translateY(-1px);
    box-shadow: var(--g360-shadow-accent);
  }

  .btn-primary:active {
    transform: scale(0.97);
  }

  /* Estilos para botones secundarios */
  .btn-secondary {
    background: transparent;
    border: 1px solid var(--g360-border);
    color: var(--g360-text);
    cursor: pointer;
    transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
  }

  .btn-secondary:hover {
    background: color-mix(in srgb, var(--g360-accent), transparent 90%);
    border-color: var(--g360-accent);
    color: var(--g360-accent);
    transform: translateY(-1px);
    box-shadow: var(--g360-shadow-sm);
  }

  .btn-secondary:active {
    transform: scale(0.97);
  }

  /* Estilos para botones de peligro */
  .btn-danger {
    background: var(--g360-status-holiday);
    color: var(--g360-status-on);
    border: none;
    cursor: pointer;
    transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
  }

  .btn-danger:hover {
    background: var(--g360-error);
    transform: translateY(-1px);
    box-shadow: var(--g360-shadow-accent);
  }

  .btn-danger:active {
    transform: scale(0.97);
  }

  .btn-collapse {
    background: transparent;
    border: none;
    color: var(--g360-muted);
    padding: 0.25rem 0.5rem;
    cursor: pointer;
    font-size: 1.25rem;
  }

  .card-body.collapse {
    display: none;
  }

  @media (max-width: 499px) {
    .card-body.collapse {
      display: none;
    }
    .quick-actions-container.collapse-mobile {
      display: none;
    }
    .quick-actions-container.collapse-mobile.show {
      display: flex;
    }
  }

  .leyenda {
    padding-top: 10px;
  }

  /* Colores específicos para los chips de la leyenda (bg e ink por estado) */
  .status-holiday-chip {
    background-color: var(--g360-status-holiday-bg);
    color: var(--g360-status-holiday-ink);
  }

  .status-saturday-chip {
    background-color: var(--g360-status-saturday-bg);
    color: var(--g360-status-saturday-ink);
  }

  .status-working-chip {
    background-color: var(--g360-status-working-bg);
    color: var(--g360-status-working-ink);
  }

  .app-footer {
    display: flex;
    justify-content: flex-end;
    padding: 2rem 0 1rem;
    margin-top: 1rem;
  }
</style>





