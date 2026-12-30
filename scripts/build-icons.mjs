// Draws the icons and the installer art from resources/logo.svg. Needs Playwright with Chromium.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { execSync } from 'node:child_process'

let chromium
try { ({ chromium } = await import('playwright')) } catch { ({ chromium } = createRequire(execSync('npm root -g').toString().trim() + '/')('playwright')) }
const svg = await readFile('resources/logo.svg', 'utf8')
const browser = await chromium.launch()
const draw = async (size) => {
  const p = await browser.newPage({ viewport: { width: size, height: size } })
  await p.setContent(`<style>*{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`)
  const png = await p.screenshot({ omitBackground: true })
  await p.close()
  return png
}
await mkdir('build', { recursive: true })
await writeFile('resources/icon.png', await draw(256))
await writeFile('resources/tray.png', await draw(16))
await writeFile('resources/tray@2x.png', await draw(32))
await writeFile('build/icon.png', await draw(512))

// An .ico is just an index followed by the PNGs.
const sizes = [16, 24, 32, 48, 64, 128, 256]
const pngs = await Promise.all(sizes.map(draw))
const head = Buffer.alloc(6 + 16 * pngs.length)
head.writeUInt16LE(1, 2)
head.writeUInt16LE(pngs.length, 4)
let offset = head.length
pngs.forEach((png, i) => {
  const o = 6 + i * 16
  head[o] = head[o + 1] = sizes[i] % 256
  head.writeUInt16LE(1, o + 4)
  head.writeUInt16LE(32, o + 6)
  head.writeUInt32LE(png.length, o + 8)
  head.writeUInt32LE(offset, o + 12)
  offset += png.length
})
await writeFile('build/icon.ico', Buffer.concat([head, ...pngs]))

// Installer art. NSIS only takes BMP: 24 bits, bottom row first, rows padded to 4 bytes.
const font = async (name) => `url(data:font/woff2;base64,${(await readFile(`node_modules/@fontsource/${name}.woff2`)).toString('base64')})`
const fonts = `<style>@font-face{font-family:B612;font-weight:700;src:${await font('b612/files/b612-latin-700-normal')}}@font-face{font-family:Mono;font-weight:700;src:${await font('b612-mono/files/b612-mono-latin-700-normal')}}*{margin:0;box-sizing:border-box}</style>`
const bmp = async (file, width, height, html) => {
  const p = await browser.newPage({ viewport: { width, height } })
  await p.setContent(fonts + html)
  await p.evaluate(() => document.fonts.ready)
  const png = (await p.screenshot()).toString('base64')
  const rgba = Buffer.from(await p.evaluate(async (src) => {
    const img = new Image()
    img.src = `data:image/png;base64,${src}`
    await img.decode()
    const c = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height }).getContext('2d')
    c.drawImage(img, 0, 0)
    return [...c.getImageData(0, 0, img.width, img.height).data]
  }, png))
  await p.close()
  const row = Math.ceil((width * 3) / 4) * 4
  const out = Buffer.alloc(54 + row * height)
  out.write('BM')
  out.writeUInt32LE(out.length, 2)
  out.writeUInt32LE(54, 10)
  out.writeUInt32LE(40, 14)
  out.writeInt32LE(width, 18)
  out.writeInt32LE(height, 22)
  out.writeUInt16LE(1, 26)
  out.writeUInt16LE(24, 28)
  out.writeUInt32LE(row * height, 34)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const from = (y * width + x) * 4, to = 54 + (height - 1 - y) * row + x * 3
    out[to] = rgba[from + 2]
    out[to + 1] = rgba[from + 1]
    out[to + 2] = rgba[from]
  }
  await writeFile(file, out)
}
const strip = ([color, call, info, shift]) => `<div style="display:flex;align-items:center;justify-content:space-between;height:24px;margin-left:${shift}px;padding:0 9px 0 8px;border-left:6px solid ${color};border-radius:4px 0 0 4px;background:#263a33;color:#eaf2ec;font:700 10.5px Mono;box-shadow:0 3px 8px #0008">${call}<span style="color:#a9bdb4">${info}</span></div>`
const sidebar = (strips) => `<div style="position:relative;width:164px;height:314px;overflow:hidden;background:linear-gradient(#1d352e,#0d1714)">
  <svg width="164" height="314" style="position:absolute;inset:0" fill="none" stroke="#7fdcc0"><path d="M82 262 164 96v218H60z" fill="#7fdcc0" fill-opacity=".1" stroke="none"/><g stroke-opacity=".22"><circle cx="82" cy="262" r="46"/><circle cx="82" cy="262" r="92"/><circle cx="82" cy="262" r="138"/></g></svg>
  <div style="position:absolute;left:18px;top:22px;width:50px;height:50px">${svg.replace('<svg ', '<svg width="50" height="50" ')}</div>
  <b style="position:absolute;left:18px;top:82px;color:#eaf2ec;font:700 19px B612">ATC-Helper</b>
  <div style="position:absolute;left:18px;right:0;bottom:24px;display:grid;gap:6px">${strips.map(strip).join('')}</div>
</div>`
const orange = '#f5ae42', blue = '#6db8f7', green = '#7fdcc0'
await bmp('build/installerSidebar.bmp', 164, 314, sidebar([[orange, 'GLO1432', '3 min', 0], [orange, 'TAM3390', '8 min', 0], [green, 'SBGR_TWR', '10L', -10], [blue, 'DLH507', 'Taxi', 0], [blue, 'AZU2714', 'A03', 0]]))
await bmp('build/uninstallerSidebar.bmp', 164, 314, sidebar([[blue, 'DLH507', '', 34], [blue, 'AZU2714', '', 66]]))
await bmp('build/installerHeader.bmp', 150, 57, `<div style="display:flex;align-items:center;justify-content:flex-end;gap:8px;width:150px;height:57px;padding-right:12px;background:#fff;color:#18231f;font:700 14px B612">ATC-Helper<span style="display:block;width:34px;height:34px">${svg.replace('<svg ', '<svg width="34" height="34" ')}</span></div>`)
await browser.close()
