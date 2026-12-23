// Último paso de la tarea de precios (ver .github/workflows/cachear-precios.yml): desde las
// 20:30 ART de cada día hábil lanza, una sola vez, la actualización de la tarde
// (.github/workflows/actualizar-tarde.yml).
//
// Se hace desde acá porque el horario nativo de GitHub corre con horas de atraso en este
// repo, mientras que la tarea de precios la dispara cada 5 minutos un servicio externo. Se
// mira una ventana y no el minuto exacto: si la corrida de las 20:30 falla o se demora, la
// lanza la siguiente. Para no repetirla se consulta si ya hubo una desde las 20:30 de hoy.
//
// Prueba local: DRY_RUN=1 AHORA=2026-12-22T20:31:00-03:00 GITHUB_TOKEN=... GITHUB_REPOSITORY=...

const { GITHUB_TOKEN, GITHUB_REPOSITORY, DRY_RUN, AHORA } = process.env
const WORKFLOW = 'actualizar-tarde.yml'
const DESDE = '20:30'
// Más tarde ya no tiene sentido: a las 00:15 el cierre diario guarda lo mismo.
const HASTA = '23:00'

const ahora = AHORA ? new Date(AHORA) : new Date()
const partes = Object.fromEntries(
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
    .formatToParts(ahora)
    .map((p) => [p.type, p.value]),
)
const hoy = `${partes.year}-${partes.month}-${partes.day}`
const hora = `${partes.hour}:${partes.minute}`
const diaDeSemana = new Date(`${hoy}T00:00:00Z`).getUTCDay()

async function github(ruta, opciones = {}) {
  const res = await fetch(`https://api.github.com/repos/${GITHUB_REPOSITORY}/actions/workflows/${WORKFLOW}/${ruta}`, {
    ...opciones,
    headers: { Authorization: `Bearer ${GITHUB_TOKEN}`, Accept: 'application/vnd.github+json' },
    signal: AbortSignal.timeout(20000),
  })
  if (!res.ok) throw new Error(`GitHub respondió ${res.status} a ${ruta}`)
  return res.status === 204 ? null : res.json()
}

async function main() {
  if (diaDeSemana === 0 || diaDeSemana === 6 || hora < DESDE || hora >= HASTA) {
    console.log(`Actualización de la tarde: fuera de horario (${hoy} ${hora} ART).`)
    return
  }
  // Argentina no cambia la hora: siempre UTC-3.
  const inicio = new Date(`${hoy}T${DESDE}:00-03:00`)
  const { workflow_runs: corridas } = await github('runs?per_page=1')
  const ultima = corridas[0]
  if (ultima && new Date(ultima.created_at) >= inicio) {
    console.log(`Actualización de la tarde: ya se lanzó hoy (${ultima.created_at}).`)
    return
  }
  if (DRY_RUN === '1') {
    console.log(`[prueba] Se lanzaría la actualización de la tarde (${hoy} ${hora} ART).`)
    return
  }
  await github('dispatches', { method: 'POST', body: JSON.stringify({ ref: 'master' }) })
  console.log(`Actualización de la tarde: lanzada (${hoy} ${hora} ART).`)
}

main().catch((err) => {
  console.error(`No se pudo lanzar la actualización de la tarde: ${err.message}`)
  process.exit(1)
})
