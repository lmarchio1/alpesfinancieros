// Corre en el cierre diario y en la actualización de la tarde (ver .github/workflows): lee
// del BCRA el último Relevamiento de Expectativas de Mercado (REM) y guarda en Supabase la
// fila `rem` con lo que muestra el sitio: inflación esperada y dólar esperado.
//
// Antes el sitio se lo pedía a argentinadatos, pero en diciembre de 2026 ese servicio siguió
// devolviendo el informe de octubre semanas después de que el BCRA publicara el de
// noviembre (3/12), y nada avisaba. Ahora sale directo del Excel del BCRA; argentinadatos
// queda como respaldo del sitio (ver src/services/remApi.js).
//
// El BCRA publica un Excel por mes (relevamiento-expectativas-mercado-tablas-AAAA-MM.xlsx).
// Se prueban los enlaces que figuran en su página más las direcciones de los últimos
// meses, y se usa el informe más nuevo que se pueda leer completo. Si ninguno sirve, no se
// pisa lo guardado.
//
// Prueba local sin tocar Supabase: DRY_RUN=1 node scripts/cachear-rem.mjs
// (con SALIDA=public/rem-dev.json escribe el resultado para verlo en localhost, y con
// ARCHIVO=ruta.xlsx lee un Excel local en vez de bajarlo).
import { abrirZip, celdasDeFila, fechaDeExcel, leerTextos } from './excel.mjs'

const SITIO_BCRA = 'https://www.bcra.gob.ar'
const PAGINA_DEL_REM = `${SITIO_BCRA}/relevamiento-expectativas-mercado-rem/`
const urlDelInforme = (informe) =>
  `${SITIO_BCRA}/archivos/Pdfs/PublicacionesEstadisticas/informes/relevamiento-expectativas-mercado-tablas-${informe}.xlsx`

const SUPABASE_URL = process.env.SUPABASE_URL
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY
const DRY_RUN = process.env.DRY_RUN === '1'
const ESPERA_MAXIMA_MS = 60 * 1000
// Meses hacia atrás que se prueban si la página del BCRA no responde o cambió.
const MESES_A_PROBAR = 4

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

if (!DRY_RUN && (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY)) {
  console.error('Faltan SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY en el entorno.')
  process.exit(1)
}

const esNumero = (v) => typeof v === 'number' && Number.isFinite(v)
const redondear = (v) => Number(v.toFixed(4))

// La hoja trae un cuadro debajo del otro: una fila con el nombre del indicador, una con los
// títulos ("Período", "Referencia", "Mediana"...) y las filas de datos. Devuelve los datos
// de un cuadro buscando todo por su nombre y no por su posición.
function leerCuadro(filas, empiezaCon) {
  const inicio = filas.findIndex((f) => Object.values(f).some((v) => typeof v === 'string' && v.trim().startsWith(empiezaCon)))
  if (inicio < 0) throw new Error(`no se encontró el cuadro "${empiezaCon}"`)
  const titulos = filas[inicio + 1] ?? {}
  const columna = (nombre) => Object.keys(titulos).find((c) => String(titulos[c]).trim().toLowerCase() === nombre)
  const [periodo, mediana] = [columna('período') ?? columna('periodo'), columna('mediana')]
  if (!periodo || !mediana) throw new Error(`el cuadro "${empiezaCon}" cambió de formato (faltan "Período" o "Mediana")`)

  const datos = []
  for (const fila of filas.slice(inicio + 2)) {
    // El cuadro termina en la primera fila sin valor (el título del cuadro siguiente).
    if (!esNumero(fila[mediana]) || fila[periodo] === undefined) break
    datos.push({ periodo: fila[periodo], mediana: fila[mediana] })
  }
  return datos
}

function leerInforme(contenido) {
  const leer = abrirZip(contenido)
  const hoja = leer('xl/worksheets/sheet1.xml')
  if (!hoja) throw new Error('no trae la hoja esperada')
  const textos = leerTextos(leer('xl/sharedStrings.xml'))
  const filas = [...hoja.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)]
    .map(([, fila]) => celdasDeFila(fila, textos))
    .filter((f) => Object.keys(f).length > 0)

  // El mes sale del título de la hoja ("... (REM) - BCRA - Noviembre 2026"), no del nombre
  // del archivo.
  const titulo = filas.slice(0, 5).flatMap((f) => Object.values(f)).find((v) => /REM/.test(String(v)) && /20\d\d/.test(String(v)))
  const [, mes, anio] = /([a-záéíóúñ]+)\s+(?:de\s+)?(20\d\d)/i.exec(String(titulo ?? '')) ?? []
  const numeroDeMes = MESES.indexOf(String(mes).toLowerCase()) + 1
  if (!numeroDeMes) throw new Error('no se pudo leer de qué mes es el informe')
  const informe = `${anio}-${String(numeroDeMes).padStart(2, '0')}`

  const esAnio = (p) => /^20\d\d$/.test(String(p))
  const inflacion = leerCuadro(filas, 'Precios minoristas (IPC nivel general')
  const proximos12 = inflacion.find((d) => /12 meses/.test(String(d.periodo)))
  const anuales = inflacion.filter((d) => esAnio(d.periodo)).map((d) => ({ anio: String(d.periodo), pct: redondear(d.mediana) }))

  const meses = leerCuadro(filas, 'Tipo de cambio nominal')
    .filter((d) => esNumero(d.periodo) && !esAnio(d.periodo))
    .map((d) => ({ periodoDesde: `${fechaDeExcel(d.periodo).slice(0, 7)}-01`, mediana: redondear(d.mediana) }))
    .sort((a, b) => a.periodoDesde.localeCompare(b.periodoDesde))

  // Controles: con un cuadro corrido de lugar, los números no pasarían por acá.
  if (!proximos12 || proximos12.mediana <= 0 || proximos12.mediana > 500) throw new Error('la inflación a 12 meses no es válida')
  if (anuales.length === 0 || anuales.some((a) => a.pct <= 0 || a.pct > 500)) throw new Error('la inflación anual no es válida')
  if (meses.length < 3) throw new Error(`el dólar esperado trae solo ${meses.length} meses`)
  if (meses.some((m) => m.periodoDesde.slice(0, 7) < informe)) throw new Error('el dólar esperado trae meses anteriores al informe')
  if (meses.some((m, i) => i > 0 && Math.abs(m.mediana / meses[i - 1].mediana - 1) > 0.5)) throw new Error('el dólar esperado trae saltos imposibles')

  return { informe, inflacion: { proximos12MesesPct: redondear(proximos12.mediana), anuales }, dolar: { meses } }
}

async function enlacesDeLaPagina() {
  try {
    const res = await fetch(PAGINA_DEL_REM, { signal: AbortSignal.timeout(ESPERA_MAXIMA_MS) })
    if (!res.ok) return []
    const html = await res.text()
    return [...html.matchAll(/href="([^"]*tablas-20\d\d-\d\d[^"]*\.xlsx)"/gi)].map(([, href]) => new URL(href, PAGINA_DEL_REM).href)
  } catch {
    return []
  }
}

async function bajarInforme(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(ESPERA_MAXIMA_MS) })
    // El informe del mes que viene todavía no existe: es lo normal, no hace falta anotarlo.
    if (res.status === 404) return null
    if (!res.ok) throw new Error(`respondió ${res.status}`)
    const informe = leerInforme(Buffer.from(await res.arrayBuffer()))
    return { ...informe, archivo: url, publicado: res.headers.get('last-modified') }
  } catch (err) {
    console.log(`  ${url}: no sirve (${err.message})`)
    return null
  }
}

function ultimosMeses() {
  const hoy = new Date()
  return Array.from({ length: MESES_A_PROBAR }, (_, i) =>
    new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth() - i, 1)).toISOString().slice(0, 7),
  )
}

async function main() {
  let rem
  if (process.env.ARCHIVO) {
    const { readFileSync } = await import('node:fs')
    rem = leerInforme(readFileSync(process.env.ARCHIVO))
  } else {
    const urls = [...new Set([...(await enlacesDeLaPagina()), ...ultimosMeses().map(urlDelInforme)])]
    const informes = (await Promise.all(urls.map(bajarInforme))).filter(Boolean)
    if (informes.length === 0) throw new Error('No se pudo leer ningún informe del REM: no se pisa lo que ya está guardado.')
    rem = informes.reduce((a, b) => (b.informe > a.informe ? b : a))
  }

  const { inflacion, dolar } = rem
  const texto = `REM ${rem.informe}: inflación 12 meses ${inflacion.proximos12MesesPct}% · ${inflacion.anuales.map((a) => `${a.anio} ${a.pct}%`).join(' · ')} · dólar ${dolar.meses.map((m) => `${m.periodoDesde.slice(0, 7)} $${Math.round(m.mediana)}`).join(', ')}.`

  if (DRY_RUN) {
    console.log(`[prueba, no se guardó nada] ${texto}`)
    if (process.env.SALIDA) {
      const { writeFileSync } = await import('node:fs')
      writeFileSync(process.env.SALIDA, JSON.stringify(rem))
    }
    return
  }

  const { createClient } = await import('@supabase/supabase-js')
  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)
  const { error } = await supabase
    .from('precios_cache')
    .upsert({ fuente: 'rem', datos: rem, actualizado_en: new Date().toISOString() }, { onConflict: 'fuente' })
  if (error) throw new Error(`Error al guardar en Supabase: ${error.message}`)
  console.log(texto)
}

main().catch((err) => {
  console.error(err.message)
  process.exit(1)
})
