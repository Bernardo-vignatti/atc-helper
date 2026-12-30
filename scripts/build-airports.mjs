// Builds resources/airports.json from OurAirports (public domain).
// Usage: npm run data          (downloads)   |   npm run data -- <folder with the CSV files>
import { readFile, writeFile } from 'node:fs/promises'

const BASE = 'https://raw.githubusercontent.com/davidmegginson/ourairports-data/main/'
const dir = process.argv[2]
const load = async (name) => (dir ? readFile(`${dir}/${name}`, 'utf8') : (await fetch(BASE + name)).text())

function parseCsv(text) {
  const rows = []
  let row = [], cell = '', quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++ }
      else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"') quoted = true
    else if (c === ',') { row.push(cell); cell = '' }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = '' }
    else if (c !== '\r') cell += c
  }
  const [head, ...body] = rows
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])))
}

const rad = Math.PI / 180
function bearing(la1, lo1, la2, lo2) {
  const y = Math.sin((lo2 - lo1) * rad) * Math.cos(la2 * rad)
  const x = Math.cos(la1 * rad) * Math.sin(la2 * rad) - Math.sin(la1 * rad) * Math.cos(la2 * rad) * Math.cos((lo2 - lo1) * rad)
  return (Math.atan2(y, x) / rad + 360) % 360
}

const [airports, runways] = await Promise.all([load('airports.csv').then(parseCsv), load('runways.csv').then(parseCsv)])
const ends = new Map()
// Some records have "1" instead of "01".
const pad = (id) => (/^\d[LRC]?$/.test(id) ? '0' + id : id)
for (const r of runways) {
  r.le_ident = pad(r.le_ident)
  r.he_ident = pad(r.he_ident)
  if (r.closed === '1' || !/^\d{2}[LRC]?$/.test(r.le_ident) || !/^\d{2}[LRC]?$/.test(r.he_ident)) continue
  const pos = [r.le_latitude_deg, r.le_longitude_deg, r.he_latitude_deg, r.he_longitude_deg]
  // True heading: published, else from the thresholds, else from the runway number (approximate).
  let le = r.le_heading_degT ? Number(r.le_heading_degT) : NaN
  if (!Number.isFinite(le) && pos.every(Boolean)) le = bearing(...pos.map(Number))
  const exact = Number.isFinite(le)
  if (!exact) le = Number(r.le_ident.slice(0, 2)) * 10
  const he = (le + 180) % 360
  const list = ends.get(r.airport_ident) ?? []
  list.push([r.le_ident, Math.round(le), r.he_ident, Math.round(he), Number(r.length_ft) || 0, exact ? 1 : 0])
  ends.set(r.airport_ident, list)
}
const out = []
for (const a of airports) {
  const icao = [a.icao_code, a.gps_code, a.ident].find((c) => /^[A-Z]{4}$/.test(c))
  const rw = ends.get(a.ident)
  if (!icao || !rw || a.type === 'closed' || a.type === 'heliport') continue
  out.push([icao, a.name, a.municipality, a.iso_country, +(+a.latitude_deg).toFixed(4), +(+a.longitude_deg).toFixed(4), Number(a.elevation_ft) || 0, rw])
}
const unique = [...new Map(out.map((a) => [a[0], a])).values()].sort((a, b) => (a[0] < b[0] ? -1 : 1))
await writeFile('resources/airports.json', JSON.stringify(unique))
console.log(`${unique.length} airports, ${unique.filter((a) => a[3] === 'BR').length} in Brazil`)
