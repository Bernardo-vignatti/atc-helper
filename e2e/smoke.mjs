// Usa o app como uma pessoa: assistente, treino, ATIS, conferência, controle, faixa compacta e fim.
// Uso: npm run test:e2e     (FOTOS=pasta guarda as telas; APP=caminho testa o app instalado)
import assert from 'node:assert/strict'
import { execSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

let electron
try { ({ _electron: electron } = await import('playwright')) } catch { ({ _electron: electron } = createRequire(execSync('npm root -g').toString().trim() + '/')('playwright')) }
const shots = process.env.FOTOS
if (shots) mkdirSync(shots, { recursive: true })
const data = mkdtempSync(join(tmpdir(), 'atc-helper-'))
const flags = process.platform === 'linux' ? ['--no-sandbox'] : []
const app = await electron.launch({
  ...(process.env.APP ? { executablePath: process.env.APP, args: flags } : { executablePath: createRequire(import.meta.url)('electron'), args: ['.', ...flags] }),
  env: { ...process.env, ATC_HELPER_DATA: data, ATC_HELPER_SIM_SPEED: '6' },
})
const errors = []
const watchdog = setTimeout(() => { console.error('Tempo esgotado'); app.process().kill('SIGKILL'); process.exit(1) }, 75_000)
try {
  const p = await app.firstWindow()
  p.setDefaultTimeout(6_000)
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  const shot = async (name) => { if (shots) { await p.waitForTimeout(450); await p.screenshot({ path: join(shots, `${name}.png`) }) } }
  const button = (name) => p.getByRole('button', { name })

  await p.getByText('Sua sessão, em ordem').waitFor()
  await shot('01-assistente')
  await button('Continuar').click()
  await p.getByLabel('VID da IVAO').fill('12345')
  await p.getByText('O VID tem 6 números.').waitFor()
  await p.getByLabel('VID da IVAO').fill('123456')
  await button('Continuar').click()
  await p.getByText('Ligue o Aurora ao app').waitFor()
  await shot('02-assistente-aurora')
  await button('Continuar').click()
  await button('Abrir o painel').click()
  await p.getByText('Pronto para assumir a posição?').waitFor()
  await p.locator('.wizard').waitFor({ state: 'detached' })
  await shot('03-painel')

  await button('Treinar com simulador').click()
  await p.getByLabel('SBGR, Guarulhos, Congonhas...').fill('guarulhos')
  await p.keyboard.press('Enter')
  await p.getByText('sugeridas pelo vento').waitFor()
  await p.getByLabel('Altitude (TA), em pés').fill('8000')
  await p.waitForFunction(() => [...document.querySelectorAll('input')].some((i) => i.value === 'FL085'))
  await shot('04-preparar')
  await button('Montar o ATIS').click()

  await p.getByLabel('Remarks').first().fill('CPDLC NOT AVAILABLE')
  await button('Copiar o próximo: Callsign').click()
  await button('Copiar o próximo: ICAO Airport Code').click()
  await p.waitForTimeout(100)
  assert.equal(await app.evaluate(({ clipboard }) => clipboard.readText()), 'SBGR')
  await shot('05-atis')
  await button('Já colei, conferir').click()
  await p.getByText('Conecte no Aurora como SBGR_TWR').waitFor()
  await shot('06-conferir')
  await p.getByRole('heading', { name: 'Tudo conferido' }).waitFor({ timeout: 25_000 })
  await shot('07-conferido')
  await button('Entrar no controle').click()

  await p.locator('.strip', { hasText: 'GLO1432' }).waitFor()
  await p.getByText('AAL995 com squawk 2000').waitFor()
  await p.locator('.strip', { hasText: 'TAM3390' }).click()
  await p.getByLabel('Nota sobre este voo').fill('Vai pedir a 10L')
  await p.getByLabel('Nota sobre este voo').press('Enter')
  await button('Lembrar em 1 min').click()
  await p.getByText('Chamar TAM3390').waitFor()
  await shot('08-controle')
  await p.getByText('AZU4105 em 7700, emergência').waitFor({ timeout: 25_000 })
  await shot('09-emergencia')
  await button('METAR e NOTAM').click()
  await p.getByText('TREINO 1').waitFor()
  await shot('10-gaveta')
  await button('Fechar').click()
  // Nada importante pode aparecer cortado numa strip, da janela pequena à grande.
  const cut = {}
  for (const width of [1440, 1240, 1180, 1100, 1024, 900, 780]) {
    await app.evaluate(({ BrowserWindow }, w) => BrowserWindow.getAllWindows()[0].setSize(w, 740), width)
    await p.waitForTimeout(500)
    const texts = await p.$$eval('.bays .strip b, .bays .s-sqk small', (els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent))
    const page = await p.evaluate(() => [innerWidth, document.documentElement.scrollWidth])
    if (texts.length || page[1] > page[0]) cut[`${width} (${page})`] = texts
    if ([1024, 780].includes(width)) await shot(`tamanho-${width}`)
  }
  assert.deepEqual(cut, {}, 'texto cortado nas strips')
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1240, 800))

  const size = () => app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; return [w.getBounds().width, w.isAlwaysOnTop()] })
  const before = (await size())[0]
  await button('Compacto').click()
  await button('Expandir').waitFor()
  assert.equal((await size())[0], 400)
  await shot('11-compacto')
  await button('Expandir').click()
  await button('Encerrar').waitFor()
  assert.equal((await size())[0], before)

  await p.getByLabel('Configurações').click()
  await p.getByText('Avisar vento de cauda acima de').waitFor()
  await p.getByRole('radio', { name: /Sala clara/ }).click()
  await shot('12-configuracoes-dia')
  await p.getByLabel('SBGR_TWR').click()
  await shot('13-controle-dia')

  // O X só esconde: o app segue na bandeja.
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close())
  assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible()), false)
  await app.evaluate(({ app }) => app.emit('second-instance'))
  assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible()), true)

  await button('Encerrar').click()
  await p.getByText('Encerrar a sessão?').waitFor()
  await p.getByRole('alertdialog').getByRole('button', { name: 'Encerrar' }).click()
  await p.getByRole('heading', { name: 'Sessão encerrada' }).waitFor()
  await shot('14-resumo')
  await button('Voltar ao painel').click()
  await p.getByText('Última sessão').waitFor()

  const saved = JSON.parse(readFileSync(join(data, 'atc-helper.json'), 'utf8'))
  assert.equal(saved.settings.vid, '123456')
  assert.equal(saved.settings.transitionAltitude.SBGR, '8000')
  assert.deepEqual(errors, [])
  console.log('App percorrido do início ao fim, sem erros na tela')
} catch (e) {
  if (shots) await (await app.firstWindow()).screenshot({ path: join(shots, 'falha.png') }).catch(() => {})
  console.error(e, errors)
  process.exitCode = 1
} finally {
  clearTimeout(watchdog)
  await Promise.race([app.evaluate(({ app }) => app.quit()).catch(() => {}), new Promise((r) => setTimeout(r, 3000))])
  app.process().kill()
}
process.exit()
