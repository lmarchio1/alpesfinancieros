// Lector mínimo de Excel para las tareas que leen archivos del BCRA (cachear-itcrm.mjs y
// cachear-rem.mjs). Un .xlsx es un zip con XML adentro: se lee con zlib, que ya viene con
// Node, sin sumar ninguna librería.
import { inflateRawSync } from 'node:zlib'

// Lector mínimo de zip: el índice está al final del archivo (directorio central) y dice
// dónde empieza cada parte. Solo se descomprimen las partes que se piden.
export function abrirZip(buf) {
  try {
    return abrirZipSinControl(buf)
  } catch (err) {
    if (err instanceof RangeError) throw new Error('El archivo del BCRA vino incompleto o dañado')
    throw err
  }
}

function abrirZipSinControl(buf) {
  let fin = -1
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      fin = i
      break
    }
  }
  if (fin < 0) throw new Error('El archivo del BCRA no es un Excel válido')
  const partes = new Map()
  let p = buf.readUInt32LE(fin + 16)
  for (let n = buf.readUInt16LE(fin + 10); n > 0; n--) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('El índice del Excel del BCRA está dañado')
    const largoNombre = buf.readUInt16LE(p + 28)
    partes.set(buf.toString('utf8', p + 46, p + 46 + largoNombre), {
      metodo: buf.readUInt16LE(p + 10),
      comprimido: buf.readUInt32LE(p + 20),
      local: buf.readUInt32LE(p + 42),
    })
    p += 46 + largoNombre + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32)
  }
  return (nombre) => {
    const parte = partes.get(nombre)
    if (!parte) return null
    try {
      const inicio = parte.local + 30 + buf.readUInt16LE(parte.local + 26) + buf.readUInt16LE(parte.local + 28)
      const datos = buf.subarray(inicio, inicio + parte.comprimido)
      return (parte.metodo === 0 ? datos : inflateRawSync(datos)).toString('utf8')
    } catch {
      throw new Error(`El Excel del BCRA vino dañado (no se pudo leer ${nombre})`)
    }
  }
}

// Fecha de Excel (días desde el 30/12/1899) a AAAA-MM-DD.
export const fechaDeExcel = (serie) => new Date(Date.UTC(1899, 11, 30) + Math.round(serie) * 86400000).toISOString().slice(0, 10)

// Textos compartidos del Excel (los títulos de las columnas viven acá, no en la hoja).
export function leerTextos(xml) {
  if (!xml) return []
  return [...xml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map(([, si]) =>
    [...si.matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map(([, t]) => t).join('').trim(),
  )
}

export function celdasDeFila(fila, textos) {
  const celdas = {}
  for (const [, columna, atributos, contenido] of fila.matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
    const crudo = /<v>([^<]*)<\/v>/.exec(contenido ?? '')?.[1]
    if (crudo === undefined) continue
    celdas[columna] = /t="s"/.test(atributos) ? (textos[Number(crudo)] ?? '') : /t="(str|inlineStr)"/.test(atributos) ? crudo : Number(crudo)
  }
  return celdas
}
