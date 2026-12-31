// Uses the app like a person: wizard, training, ATIS, checks, control, compact strip, both languages and the end.
// Usage: npm run test:e2e     (SHOTS=folder keeps the screens; APP=path tests the installed app)
import assert from 'node:assert/strict'
import { execSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

let electron
try { ({ _electron: electron } = await import('playwright')) } catch { ({ _electron: electron } = createRequire(execSync('npm root -g').toString().trim() + '/')('playwright')) }
const shots = process.env.SHOTS
if (shots) mkdirSync(shots, { recursive: true })
const data = mkdtempSync(join(tmpdir(), 'atc-helper-'))
const flags = [...(process.platform === 'linux' ? ['--no-sandbox'] : []), ...process.argv.slice(2)]
const app = await electron.launch({
  ...(process.env.APP ? { executablePath: process.env.APP, args: flags } : { executablePath: createRequire(import.meta.url)('electron'), args: ['.', ...flags] }),
  env: { ...process.env, ATC_HELPER_DATA: data, ATC_HELPER_SIM_SPEED: '6' },
})
const errors = []
const watchdog = setTimeout(() => { console.error('Timed out'); app.process().kill('SIGKILL'); process.exit(1) }, 75_000)
try {
  const p = await app.firstWindow()
  p.setDefaultTimeout(6_000)
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  const shot = async (name) => { if (shots) { await p.waitForFunction(() => [...document.querySelectorAll('main > *')].every((e) => getComputedStyle(e).opacity === '1')); await p.waitForTimeout(450); await p.screenshot({ path: join(shots, `${name}.png`) }) } }
  const button = (name) => p.getByRole('button', { name })

  // The first language comes from Windows, so pick one here.
  await p.getByRole('radio', { name: 'Português' }).click()
  await p.getByText('Sua sessão, em ordem').waitFor()
  await p.getByRole('radio', { name: 'English' }).click()
  await p.getByText('Your session, in order').waitFor()
  await shot('01-wizard')
  await button('Continue').click()
  await p.getByLabel('IVAO VID').fill('12345')
  await p.getByText('A VID has 6 digits.').waitFor()
  await p.getByLabel('IVAO VID').fill('123456')
  await button('Continue').click()
  await p.getByText('Connect Aurora to the app').waitFor()
  await shot('02-wizard-aurora')
  await button('Continue').click()
  await button('Open the dashboard').click()
  await p.getByText('Ready to take the position?').waitFor()
  await p.locator('.wizard').waitFor({ state: 'detached' })
  await shot('03-dashboard')

  await button('Train with the simulator').click()
  await p.getByLabel('SBGR, Guarulhos, Congonhas...').fill('guarulhos')
  await p.keyboard.press('Enter')
  await p.getByText('suggested by the wind').waitFor()
  await p.getByLabel('Altitude (TA), in feet').fill('8000')
  await p.waitForFunction(() => [...document.querySelectorAll('input')].some((i) => i.value === 'FL085'))
  // A look at another tab must not lose what was filled in.
  await p.getByRole('radio', { name: /^GND/ }).click()
  await p.getByLabel('Settings').click()
  await p.getByText('Warn about tailwind above').waitFor()
  await p.getByLabel('Session').click()
  await p.getByText('SBGR_GND').first().waitFor()
  assert.equal(await p.getByLabel('Level (TL)').inputValue(), 'FL085')
  await p.getByRole('radio', { name: /^TWR/ }).click()
  await shot('04-prepare')
  await button('Build the ATIS').click()

  await p.getByLabel('Remarks').first().fill('CPDLC NOT AVAILABLE')
  await button('Copy next: Callsign').click()
  await button('Copy next: ICAO Airport Code').click()
  await p.waitForTimeout(100)
  assert.equal(await app.evaluate(({ clipboard }) => clipboard.readText()), 'SBGR')
  await shot('05-atis')
  await button('Pasted, verify now').click()
  await p.getByText('Connect in Aurora as SBGR_TWR').waitFor()
  await shot('06-verify')
  await p.getByRole('heading', { name: 'All verified' }).waitFor({ timeout: 25_000 })
  await shot('07-verified')
  await button('Start the session').click()

  await p.locator('.strip', { hasText: 'GLO1432' }).waitFor()
  await p.getByText('AAL995 with squawk 2000').waitFor()
  await p.locator('.strip', { hasText: 'TAM3390' }).click()
  await p.getByLabel('Note about this flight').fill('Will ask for 10L')
  await p.getByLabel('Note about this flight').press('Enter')
  await button('Remind in 1 min').click()
  await p.getByText('Call TAM3390').waitFor()
  await shot('08-control')
  await p.getByText('AZU4105 squawking 7700, emergency').waitFor({ timeout: 25_000 })
  await shot('09-emergency')
  await button('METAR and NOTAM').click()
  await p.getByText('TRAINING 1').waitFor()
  await shot('10-drawer')
  await button('Close').click()
  // Nothing important may be cut off on a strip, from the small window to the large one.
  const cut = {}
  const measure = async (lang) => { for (const width of [1440, 1240, 1180, 1100, 1024, 900, 780]) {
    await app.evaluate(({ BrowserWindow }, w) => BrowserWindow.getAllWindows()[0].setSize(w, 740), width)
    await p.waitForTimeout(500)
    const texts = await p.$$eval('.bays .strip b, .bays .s-sqk small', (els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent))
    const page = await p.evaluate(() => [innerWidth, document.documentElement.scrollWidth])
    if (texts.length || page[1] > page[0]) cut[`${lang} ${width} (${page})`] = texts
    if ([1024, 780].includes(width)) await shot(`size-${width}-${lang}`)
  } }
  await measure('en')
  assert.deepEqual(cut, {}, 'text cut off on the strips')
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1240, 800))
  await p.waitForTimeout(300)

  const size = () => app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; return [w.getBounds().width, w.isAlwaysOnTop()] })
  const before = (await size())[0]
  await button('Compact').click()
  await button('Expand').waitFor()
  assert.equal((await size())[0], 400)
  await shot('11-compact')
  await button('Expand').click()
  await button('End').waitFor()
  assert.equal((await size())[0], before)
  // The same with the window maximized, which is how many people use it.
  const maximized = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isMaximized())
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].maximize())
  await p.waitForTimeout(400)
  if (await maximized()) {
    await button('Compact').click()
    await button('Expand').waitFor()
    await p.waitForTimeout(400)
    assert.deepEqual([(await size())[0], await maximized()], [400, false])
    await button('Expand').click()
    await button('End').waitFor()
    await p.waitForTimeout(400)
    assert.equal(await maximized(), true)
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].unmaximize())
  } else assert.notEqual(process.platform, 'win32', 'the window did not maximize')

  await p.getByLabel('Settings').click()
  await p.getByText('Warn about tailwind above').waitFor()
  await p.getByRole('radio', { name: /Bright room/ }).click()
  await shot('12-settings-day')
  await p.getByLabel('SBGR_TWR').click()
  await shot('13-control-day')

  // The language changes right away, alerts included.
  await p.getByLabel('Settings').click()
  await p.getByRole('radio', { name: 'Português' }).click()
  await p.getByText('Avisar vento de cauda acima de').waitFor()
  await shot('14-settings-pt')
  await p.getByLabel('SBGR_TWR').click()
  await p.getByText('AZU4105 em 7700, emergência').waitFor()
  await measure('pt')
  assert.deepEqual(cut, {}, 'text cut off on the strips')
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1240, 800))
  await shot('15-control-pt')
  await p.getByLabel('Configurações').click()
  await p.getByRole('radio', { name: 'English' }).click()
  await p.getByLabel('SBGR_TWR').click()

  // The X only hides: the app keeps running in the tray.
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close())
  assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible()), false)
  await app.evaluate(({ app }) => app.emit('second-instance'))
  assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible()), true)

  await button('End').click()
  await p.getByText('End the session?').waitFor()
  await p.getByRole('alertdialog').getByRole('button', { name: 'End' }).click()
  await p.getByRole('heading', { name: 'Session ended' }).waitFor()
  await shot('16-summary')
  await button('Back to the dashboard').click()
  await p.getByText('Last session').waitFor()

  const saved = JSON.parse(readFileSync(join(data, 'atc-helper.json'), 'utf8'))
  assert.equal(saved.settings.vid, '123456')
  assert.equal(saved.settings.language, 'en')
  assert.equal(saved.settings.transitionAltitude.SBGR, '8000')
  assert.deepEqual(errors, [])
  console.log('Used the app from start to finish, no errors on screen')
} catch (e) {
  if (shots) await (await app.firstWindow()).screenshot({ path: join(shots, 'failure.png') }).catch(() => {})
  console.error(e, errors)
  process.exitCode = 1
} finally {
  clearTimeout(watchdog)
  await Promise.race([app.evaluate(({ app }) => app.quit()).catch(() => {}), new Promise((r) => setTimeout(r, 3000))])
  app.process().kill()
}
process.exit()
