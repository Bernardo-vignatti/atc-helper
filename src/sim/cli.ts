// Fake Aurora on port 1130, to develop without Aurora: npm run sim -- SBGR
import { Airports } from '../main/airports.ts'
import { serveWorld } from './server.ts'
import { World } from './world.ts'

const icao = (process.argv[2] ?? 'SBGR').toUpperCase()
const airport = new Airports('resources/airports.json').get(icao)
if (!airport) throw new Error(`Airport ${icao} not found`)
const world = new World(airport)
world.connect(`${icao}_TWR`, { arr: [airport.runways[0].id], dep: [airport.runways[0].id], tl: '', ta: '' })
setInterval(() => world.tick(1), 1000)
const { port } = await serveWorld(world, Number(process.env.PORT ?? 1130))
console.log(`Fake Aurora on 127.0.0.1:${port}, as ${icao}_TWR`)
