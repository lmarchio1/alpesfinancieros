import { fetchPreciosCache } from './supabaseClient'
import { serieBreakeven } from '../utils/treasuryCurva'

// Curva de rendimientos del Tesoro de EE.UU. (par yield curve), el dato oficial contra
// el que se mide el riesgo país. Se publica una sola vez por día, después del cierre.
//
// Se lee solo la fila que deja cacheada el GitHub Action (ver scripts/cachear-treasuries.mjs).
// Hasta diciembre de 2026 había además un pedido directo al Tesoro como respaldo, pero el
// Tesoro dio de baja ese servicio y los archivos nuevos no se pueden leer desde el
// navegador (sin CORS): el respaldo ahora es mostrar la última curva guardada.
const FUENTE = 'treasury_curva'

// Una semana: el dato es diario, pero entre fin de semana largo y feriados de EE.UU. la
// última publicación puede quedar varios días atrás sin que eso signifique que algo
// falló. Más viejo que eso sí es señal de que el Action dejó de correr (y el control de
// frescura de la tarea nocturna avisa).
const MAX_ANTIGUEDAD_MS = 7 * 24 * 60 * 60 * 1000

// Si la fila está más vieja que una semana (la tarea dejó de poder guardarla), se muestra
// igual lo último guardado -la tarjeta dice de qué fecha es- en vez de dejar la pestaña
// sin curva.
async function ultimaGuardada() {
  const vieja = await fetchPreciosCache(FUENTE, Infinity)
  return Array.isArray(vieja?.dias) && vieja.dias.length > 0 ? vieja.dias : null
}

export async function fetchCurvaTreasury() {
  const cache = await fetchPreciosCache(FUENTE, MAX_ANTIGUEDAD_MS)
  let dias = Array.isArray(cache?.dias) && cache.dias.length > 0 ? cache.dias : null
  if (!dias) dias = await ultimaGuardada()
  if (!dias || dias.length === 0) throw new Error('No se pudo obtener la curva del Tesoro')
  return { dias, desdeCache: Boolean(cache?.dias?.length) }
}

// Historia del breakeven para el gráfico de la tarjeta de inflación esperada. La arma la
// tarea programada (tres años, a partir de los archivos anuales del Tesoro, que tardan
// unos 20 segundos cada uno y por eso nunca los pide el navegador). Si esa fila no está,
// el gráfico se arma con los días que ya trae la curva, alrededor de dos meses.
const FUENTE_HISTORIA = 'breakeven_historia'

export async function fetchHistoriaBreakeven(diasDeLaCurva = []) {
  const cache = await fetchPreciosCache(FUENTE_HISTORIA, MAX_ANTIGUEDAD_MS)
  if (Array.isArray(cache?.puntos) && cache.puntos.length > 0) return { puntos: cache.puntos, completa: true }
  return { puntos: serieBreakeven(diasDeLaCurva), completa: false }
}
