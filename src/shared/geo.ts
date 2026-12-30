const rad = Math.PI / 180

export function distanceNm(la1: number, lo1: number, la2: number, lo2: number): number {
  const h = Math.sin(((la2 - la1) * rad) / 2) ** 2 + Math.cos(la1 * rad) * Math.cos(la2 * rad) * Math.sin(((lo2 - lo1) * rad) / 2) ** 2
  return 2 * 3440.065 * Math.asin(Math.min(1, Math.sqrt(h)))
}

export function bearing(la1: number, lo1: number, la2: number, lo2: number): number {
  const y = Math.sin((lo2 - lo1) * rad) * Math.cos(la2 * rad)
  const x = Math.cos(la1 * rad) * Math.sin(la2 * rad) - Math.sin(la1 * rad) * Math.cos(la2 * rad) * Math.cos((lo2 - lo1) * rad)
  return (Math.atan2(y, x) / rad + 360) % 360
}

export function project(lat: number, lon: number, brg: number, nm: number): [number, number] {
  const d = nm / 3440.065
  const la = Math.asin(Math.sin(lat * rad) * Math.cos(d) + Math.cos(lat * rad) * Math.sin(d) * Math.cos(brg * rad))
  const lo = lon * rad + Math.atan2(Math.sin(brg * rad) * Math.sin(d) * Math.cos(lat * rad), Math.cos(d) - Math.sin(lat * rad) * Math.sin(la))
  return [la / rad, ((lo / rad + 540) % 360) - 180]
}
