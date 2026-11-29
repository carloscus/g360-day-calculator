# G360 Day Calculator

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="public/assets/images/logo-g360-light.svg">
  <img alt="G360 Day Calculator" height="48" src="public/assets/images/logo-g360.svg">
</picture>

> Calculadora de dias habiles con feriados peruanos. Calcula dias calendario considerando feriados fijos y moviles (Semana Santa).

[![Version](https://img.shields.io/badge/version-1.0.0-blue)](https://github.com/carloscus/g360-day-calculator)
[![Svelte](https://img.shields.io/badge/Svelte-5-orange)](https://svelte.dev)
[![License](https://img.shields.io/badge/license-MIT-green)](LICENSE)

```mermaid
flowchart TD
    A[Usuario] -->|Ingresa fechas| B[App Svelte]
    B --> C[Calculo bidireccional]
    C --> D[Feriados peruanos]
    D --> E[Exportacion XLSX]
    E --> F[GitHub Pages]
```

---

## Tabla de Contenidos

- [Descripcion](#descripcion)
- [Caracteristicas](#caracteristicas)
- [Tecnologias](#tecnologias)
- [Estructura](#estructura)
- [Instalacion](#instalacion)
- [Desarrollo](#desarrollo)
- [Despliegue](#despliegue)
- [Contribucion](#contribucion)
- [Licencia](#licencia)
- [Familia G360](#familia-g360)

---

## Descripcion

Aplicacion web PWA para calcular dias habiles considerando feriados peruanos fijos y moviles (Semana Santa). Permite calculo bidireccional: ingresa una fecha y obtiene los dias de diferencia, o ingresa dias y obtiene la fecha resultante.

**Tipo**: Web App (PWA)
**Framework**: Svelte 5 + Vite 8
**Compatibilidad**: Todos los navegadores modernos

---

## Caracteristicas

- **Calculo bidireccional**: ingresa una fecha y obtiene los dias de diferencia, o ingresa dias y obtiene la fecha resultante
- **Feriados peruanos**: carga automática con feriados fijos y Semana Santa (algoritmo de Meeus/Jones–Butcher, cómputus gregorrano válido para 1583–4099)
- **Acciones rapidas**: botones predefinidos para 45, 60, 75, 90, 108 y 120 dias, plus grupos (45/60, 45/60/75, etc.)
- **+2 dias despacho**: suma 2 dias calendario adicionales al resultado (toggle). El valor mostrado como `(+N proceso)` es `extraDiff`: días calendario entre `base + días` y la fecha final, **incluyendo** los +2 de gracia
- **Contrato de días**: se ingresa un único número. La UI muestra grupos (ej. 45/60/75) pero el cálculo solo usa el primer número de cada grupo — limitación conocida, no se arregla en esta versión
- **Exportacion XLSX**: descarga el reporte con 5 columnas y estilo zebra via ExcelJS
- **Copia al portapapeles**: copia rapida de todos los resultados
- **Modo oscuro**: toggle con persistencia en localStorage y deteccion de preferencia del sistema
- **PWA**: instalable como aplicacion con service worker (`g360-calculadora-v3`, manifest light-first)
- **Atajos de teclado**:
  - `Ctrl+N` nueva fila
  - `Ctrl+E` exportar XLSX
  - `Ctrl+L` limpiar campos
  - `Ctrl+D` modo oscuro

---

## Tecnologias

| Capa | Tecnologia |
|---|---|
| Framework | Svelte 5 + Vite 8 |
| Language | TypeScript |
| Excel | ExcelJS |
| Icons | SVG inline (sin CDN) |
| Fonts | system-ui (Google Fonts eliminado) |
| PWA | Custom service worker + manifest (light-first) |
| Deploy | gh-pages |
| UI gates | scripts/check-ui.mjs (10 gates) |

---

## Estructura

```
g360-day-calculator/
├── src/
│   ├── App.svelte          # Componente principal (estado, logica, UI)
│   ├── main.ts             # Bootstrap + registro service worker
│   ├── app.css             # Estilos globales y utilidades
│   └── lib/
│       ├── utils.ts        # Funciones de calculo y formato de fechas
│       ├── types.ts        # Interfaces Feriado, CalculationRow
│       ├── LogoG360.svelte # Logo SVG inline
│       └── HolidaysModal.svelte  # Modal de lista de feriados
├── public/
│   ├── feriados.json       # Feriados peruanos fijos
│   ├── g360-signature.js   # Web Component footer G360
│   ├── g360-sw.js          # Service Worker PWA (g360-calculadora-v3)
│   └── g360-manifest.json  # PWA manifest (light-first)
├── scripts/
│   ├── check-ui.mjs        # 10 gates de UI (tokens, SW, precache, firma, etc.)
│   └── generate-precache.mjs # Genera la lista de precache del SW (g360-precache.json)
└── package.json
```

---

## Prerrequisito

- **Node ≥ 22.12** (el repositorio declara `engines` con ese piso; Node 23 y 25 quedan fuera por `vitest@5`).

## Instalacion

```bash
git clone https://github.com/carloscus/g360-day-calculator.git
cd g360-day-calculator
npm ci
```

## Verificacion

Un solo comando deja el repo listo y verifica que todo esté en verde:

```bash
npm ci              # red, una vez (instala dependencias del lockfile)
npm run verify      # sin red: build + check + test + check:ui
```

`npm run verify` ejecuta `vite build` + `svelte-check` + `vitest run` + `check:ui` (10 gates de UI: tokens eliminados, chips de leyenda, SW `g360-calculadora-v3`, manifest light-first, `g360-theme.css` eliminado, firma G360 fuera del gate de contraste, script anti-FOUC, iconos SVG inline, tipografía system-ui, consistencia del precache entre SW/JSON/dist/index.html). No requiere red ni intervención humana una vez instaladas las dependencias.

**Offline frío:** tras la primera visita online, el SW precachea la entry (./, ./index.html, ./feriados.json) y los assets hasheados de dist/g360-assets/.

- **Navegación (HTML):** network-first con fallback a cache. Con red se sirve el HTML fresco; sin red se sirve el `index.html` precacheado, nunca queda en blanco.
- **Subrecursos (JS/CSS/imágenes con hash):** cache-first, eficientes offline.

**Firma G360:** el web component `:host{opacity:.4}` de `g360-signature.js` queda fuera del gate de contraste de `check:ui`.

---

## Desarrollo

```bash
# Servidor de desarrollo (http://localhost:3000)
npm run dev

# Verificar tipos
npm run check

# UI gates (10 checks)
npm run check:ui

# Correr tests (vitest, sin watch)
npm test

# Verificacion completa: build + check + test + check:ui
npm run verify

# Build de produccion (regenera dist/g360-sw.js y dist/g360-precache.json)
npm run build

# Previsualizar build
npm run preview
```

---

## Despliegue

```bash
npm run build    # genera dist/ + dist/g360-sw.js (con precache) + dist/g360-precache.json
npm run deploy   # publica dist/ en GitHub Pages via gh-pages
```

**No servir `public/` directamente:** `public/g360-sw.js` tiene el marcador `BUILD_ASSETS` sin sustituir, por eso solo es servible tras `npm run build` (que inyecta la lista real de assets hasheados).

**Despliegue:** `dist/g360-sw.js` se regenera en cada build → `npm run deploy` **siempre después de `npm run build`**, nunca `vite build` directo.

**Rollback:** `Remove-Item -Recurse -Force dist` **antes** de rebuild (`gh-pages -d dist` publica lo que haya en `dist/`).

El proyecto se despliega automaticamente en la rama `gh-pages` del repositorio.

Service Worker: el SW usa `skipWaiting()` dentro de `event.waitUntil` en `install` y `clients.claim()` en `activate`, por lo que la nueva versión entra en vigor sin recarga manual. El `CACHE_NAME` sigue `g360-calculadora-v3`; el archivo cambia de bytes por build y el navegador detecta el SW nuevo.

---

## Contribucion

1. Fork el repositorio
2. Crea una rama (`git checkout -b feature/nueva-funcion`)
3. Commit cambios (`git commit -m 'Agregar funcion'`)
4. Push a la rama (`git push origin feature/nueva-funcion`)
5. Abre un Pull Request

---

## Licencia

MIT License - ver [LICENSE](LICENSE) para mas detalles.

---

## Familia G360

Este proyecto forma parte de la familia de microherramientas **G360** para apoyo CRM y gestion de datos en escritorio, enfocadas en areas como ventas, finanzas y logistica.

### Herramientas Relacionadas

- **[g360-cli](https://github.com/carloscus/g360-cli)**: CLI para bootstrap de proyectos G360
- **[g360-signature](https://github.com/carloscus/g360-signature)**: Web component de branding G360
- **[g360-order-xlsx](https://github.com/carloscus/g360-day-calculator)**: Generador de cotizaciones Excel
- **[g360-signature-creator](https://github.com/carloscus/g360-signature-creator)**: Generador de firmas corporativas

---

**Marca**: G360
**Isotipo**: 3 puntos verticales paralelos (gris-verde-gris) + chevron `>`
**Autor**: Carlos Cusi
**Desarrollo**: Con asistencia de herramientas de codigo IA (Vibe Code)
**Powered by**: [g360-signature](https://github.com/carloscus/g360-signature)
