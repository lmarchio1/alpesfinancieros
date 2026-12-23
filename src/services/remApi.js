import { fetchPreciosCache } from './supabaseClient'

// Relevamiento de Expectativas de Mercado (REM) del BCRA: inflación y dólar esperados. Lo
// guarda una vez por día la tarea programada, leyendo el Excel del BCRA (ver
// scripts/cachear-rem.mjs): menos de 1 KB, contra los ~110 KB que pesa el informe entero.
//
// Hasta diciembre de 2026 se pedía a argentinadatos, que se quedó en el informe de octubre
// cuando el BCRA ya había publicado el de noviembre. Queda como respaldo, por si la fila no
// está: puede venir atrasado, pero la tarjeta dice de qué mes es el informe.
const URL_RESPALDO = 'https://api.argentinadatos.com/v1/finanzas/rem/ultimo'

// La fila se reescribe todas las noches aunque el informe sea el mismo. Si lleva dos meses
// sin poder guardarse, ya no es más confiable que el respaldo.
const ANTIGUEDAD_MAXIMA_MS = 60 * 24 * 60 * 60 * 1000

const esNumero = (v) => typeof v === 'number' && Number.isFinite(v)

// Un informe sirve si trae las dos cosas que se muestran. Lo que no pasa este control no
// llega a las tarjetas.
function validar(rem) {
  const anuales = Array.isArray(rem?.inflacion?.anuales) ? rem.inflacion.anuales.filter((a) => esNumero(a?.pct)) : []
  const meses = Array.isArray(rem?.dolar?.meses)
    ? rem.dolar.meses.filter((m) => /^\d{4}-\d{2}-\d{2}$/.test(m?.periodoDesde) && esNumero(m.mediana) && m.mediana > 0)
    : []
  if (typeof rem?.informe !== 'string' || !esNumero(rem.inflacion?.proximos12MesesPct) || meses.length === 0) return null
  return { informe: rem.informe, inflacion: { proximos12MesesPct: rem.inflacion.proximos12MesesPct, anuales }, dolar: { meses } }
}

// Solo en localhost: el resultado de correr el script en modo prueba, para ver las tarjetas
// antes de que exista la fila. En el sitio publicado esto ni siquiera se incluye.
async function datosDeDesarrollo() {
  if (!import.meta.env.DEV) return null
  try {
    const res = await fetch('/rem-dev.json')
    return res.ok ? await res.json() : null
  } catch {
    return null
  }
}

// El informe de argentinadatos, llevado a la misma forma que la fila guardada (mediana del
// panel completo de participantes, "todos").
async function fetchRespaldo() {
  const res = await fetch(URL_RESPALDO)
  if (!res.ok) throw new Error('No se pudo obtener el REM del BCRA')
  const registros = (await res.json()).filter((r) => r.muestra === 'todos')
  const ipc = registros.filter((r) => r.indicador.startsWith('Precios minoristas (IPC nivel general'))
  return {
    informe: registros[0]?.informe,
    inflacion: {
      proximos12MesesPct: ipc.find((r) => r.periodoTipo === 'proximos_12_meses')?.mediana,
      anuales: ipc.filter((r) => r.periodoTipo === 'anual').map((r) => ({ anio: r.periodo, pct: r.mediana })),
    },
    dolar: {
      meses: registros
        .filter((r) => r.indicador === 'Tipo de cambio nominal' && r.periodoTipo === 'mensual')
        .map((r) => ({ periodoDesde: r.periodoDesde, mediana: r.mediana }))
        .sort((a, b) => a.periodoDesde.localeCompare(b.periodoDesde)),
    },
  }
}

// Las tarjetas de Dólar Esperado (Renta Fija) e Inflación Esperada (Inflación) usan el mismo
// informe: se pide una sola vez por visita. Si falla no se guarda, así el reintento vuelve
// a pedirlo.
let pedido = null

async function fetchRem() {
  pedido ??= (async () => {
    const rem =
      validar(await fetchPreciosCache('rem', ANTIGUEDAD_MAXIMA_MS)) ?? validar(await datosDeDesarrollo()) ?? validar(await fetchRespaldo())
    if (!rem) throw new Error('No se pudo obtener el REM del BCRA')
    return rem
  })()
  try {
    return await pedido
  } catch (err) {
    pedido = null
    throw err
  }
}

// Mediana de pronósticos de inflación (IPC nivel general): próximos 12 meses y año en curso.
export async function fetchExpectativaInflacionREM() {
  const { informe, inflacion } = await fetchRem()
  const anio = new Date().getFullYear().toString()
  return {
    informe,
    proximos12MesesPct: inflacion.proximos12MesesPct,
    anioActual: inflacion.anuales.find((a) => a.anio === anio) ?? null,
  }
}

// Mediana de pronósticos del tipo de cambio nominal ($/USD), mes a mes.
export async function fetchDolarEsperadoREM() {
  const { informe, dolar } = await fetchRem()
  return { informe, meses: dolar.meses }
}
