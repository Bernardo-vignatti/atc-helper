// Aurora falso na porta 1130, para desenvolver sem o Aurora: npm run sim -- SBGR
import { Airports } from '../main/airports.ts'
import { serveWorld } from './server.ts'
import { World } from './world.ts'

const icao = (process.argv[2] ?? 'SBGR').toUpperCase()
const airport = new Airports('resources/airports.json').get(icao)
if (!airport) throw new Error(`Aeródromo ${icao} não encontrado`)
const world = new World(airport)
world.connect(`${icao}_TWR`, { arr: [airport.runways[0].id], dep: [airport.runways[0].id], tl: '', ta: '' })
setInterval(() => world.tick(1), 1000)
const { port } = await serveWorld(world, Number(process.env.PORT ?? 1130))
console.log(`Aurora falso em 127.0.0.1:${port}, como ${icao}_TWR`)
