// Browser test (Supabase mocked): App Store rating (2026-11-30).
// - Settings → Reviews & Support has Ratings & Reviews and Email Support again (the fold in 4c1ad6c had lost them and
//   shown the email row twice). "Rate on the App Store" shows only in the phone app.
// - Apple's rating prompt is asked once, on a finished Daily Drill, once drills are on three different days. A stand-in
//   (window.__AA_TEST_REVIEW__) takes the place of the phone's prompt here.
// Run: npx vite build && node tests/rating.cjs dist
let chromium; try { ({ chromium } = require('playwright')) } catch { ({ chromium } = require('/opt/npm-tools/node_modules/playwright')) }
const http = require('http'), fs = require('fs'), path = require('path')
const DIST = path.resolve(process.argv[2] || 'dist'), PORT = 4797
const server = http.createServer((req, res) => {
  let f = path.join(DIST, decodeURIComponent(req.url.split('?')[0]))
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(DIST, 'index.html')
  res.setHeader('Content-Type', { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' }[path.extname(f)] || 'application/octet-stream')
  fs.createReadStream(f).pipe(res)
})
const UID = '00000000-0000-4000-8000-000000000001'
const user = { id: UID, aud: 'authenticated', role: 'authenticated', email: 'test@example.com', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' }
const token = { access_token: 'x.' + Buffer.from(JSON.stringify({ sub: UID, exp: 4102444800 })).toString('base64') + '.y', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, refresh_token: 'r', user }
const results = []; const check = (n, ok, x = '') => results.push((ok ? 'PASS ' : 'FAIL ') + n + (x ? ' — ' + x : ''))
const day = (back) => { const d = new Date(); d.setDate(d.getDate() - back); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') }

async function open(browser, { drillDaysBefore = 0, stand = true }) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } }); const errs = []
  page.on('pageerror', (e) => errs.push(e.message))
  const entries = Array.from({ length: drillDaysBefore }, (_, i) => ({ id: 'e' + i, user_id: UID, weapon_id: 0, field_key: 'drill_' + day(i + 1), field_value: '1', updated_at: '2026-11-01T00:00:00Z' }))
  await page.route('https://cvtukqamaqrhjtdvmslb.supabase.co/**', async (route) => {
    const u = route.request().url()
    if (u.includes('/rpc/aa_load_profile')) return route.fulfill({ json: { id: UID, email: user.email, paid: true, onboarded: true, light_mode: false, saved: [] } })
    if (u.includes('/auth/v1/user')) return route.fulfill({ json: user })
    if (route.request().method() !== 'GET') return route.fulfill({ status: 201, json: [] })
    if (u.includes('aa_weapon_entries')) return route.fulfill({ json: entries })
    return route.fulfill({ json: [] })
  })
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ body: '' }))
  await page.route('https://eloraradiance.com/**', (r) => r.fulfill({ json: {} }))
  if (stand) await page.addInitScript(() => {
    const mem = {}; window.__asked = 0
    window.__AA_TEST_REVIEW__ = { store: { get: async ({ key }) => ({ value: mem[key] || null }), set: async ({ key, value }) => { mem[key] = value } }, request: async () => { window.__asked++ } }
  })
  await page.goto(`http://localhost:${PORT}/`)
  await page.evaluate(([s]) => { localStorage.clear(); localStorage.setItem('sb-cvtukqamaqrhjtdvmslb-auth-token', JSON.stringify(s)); localStorage.setItem('aa_onboarded', 'true') }, [token])
  await page.goto(`http://localhost:${PORT}/`); await page.waitForTimeout(1400)
  return { page, errs }
}
async function runDrill(page) {
  await page.getByRole('button', { name: 'Start drill' }).first().click(); await page.waitForTimeout(500)
  for (let i = 0; i < 30; i++) {
    if (await page.locator('.dr-done').count()) return true
    const skip = page.locator('.dr-foot .dr-link', { hasText: 'Skip for now' })
    const next = page.locator('.dr-foot .dr-primary')
    // Rebuild the verse: tap each phrase until the placed text grows (a wrong tap only shakes)
    for (let guard = 0; guard < 60 && (await page.locator('.dr-chunks .dr-chunk').count()); guard++) {
      const before = (await page.locator('.dr-built').innerText()).length
      const chunks = page.locator('.dr-chunks .dr-chunk'); const n = await chunks.count()
      for (let k = 0; k < n; k++) { await chunks.nth(k).click(); await page.waitForTimeout(60); if ((await page.locator('.dr-built').innerText()).length > before) break }
    }
    // Declaration and other check chips: mark them
    for (const chip of await page.locator('.dr-card .dr-chip[aria-pressed="false"]').all()) await chip.click()
    // A written plan or prayer: type something so the step can finish
    for (const ta of await page.locator('.dr-card textarea').all()) if (!(await ta.inputValue())) await ta.fill('At work, when the thought comes back.')
    const disabled = (await next.count()) ? await next.isDisabled() : true
    if (disabled && await skip.count()) await skip.click()
    else if (!disabled) await next.click()
    else if (process.env.DEBUG) { console.log('stuck on card', i, (await page.locator('.dr-card').innerText()).slice(0, 300)); return false }
    else return false
    await page.waitForTimeout(250)
  }
  return !!(await page.locator('.dr-done').count())
}

server.listen(PORT, async () => {
  const browser = await chromium.launch()
  try {
    // Settings
    let { page, errs } = await open(browser, {})
    await page.locator('nav[aria-label="Main"] button', { hasText: /Settings/i }).click(); await page.waitForTimeout(500)
    await page.getByText('Reviews & Support').first().click(); await page.waitForTimeout(400)
    const t = await page.locator('body').innerText()
    check('Settings: Ratings & Reviews and Email Support are back', /Ratings & Reviews/.test(t) && /Email Support/.test(t) && (await page.locator('a[href="mailto:support@eloraradiance.com"]').count()) >= 1)
    check('Settings: the email row is not repeated in Reviews & Support', (t.match(/Lifetime Access ✦/g) || []).length <= 1, String((t.match(/Lifetime Access ✦/g) || []).length))
    check('Website: no "Rate on the App Store" row', (await page.locator('[data-rate-app-store]').count()) === 0)
    await page.getByRole('button', { name: 'Open', exact: true }).first().click(); await page.waitForTimeout(500)
    check('Ratings & Reviews opens', /Write a Review|No reviews yet/.test(await page.locator('body').innerText()))
    check('No page errors (settings)', errs.length === 0, errs.join(' | ')); await page.close()

    // Two earlier drill days: today's drill makes three → asked once
    ;({ page, errs } = await open(browser, { drillDaysBefore: 2 }))
    check('Drill finishes (3rd day)', await runDrill(page)); await page.waitForTimeout(1700)
    check('Third drill day: the rating prompt is asked', (await page.evaluate(() => window.__asked)) === 1)
    await page.locator('.dr-done .dr-wide').click(); await page.waitForTimeout(400)
    await page.getByRole('button', { name: 'Drill another weapon' }).click(); await page.waitForTimeout(400)
    await page.locator('.dr-grid .dr-wpn:not(.is-done)').first().click(); await page.waitForTimeout(400)
    check('A second drill the same day finishes', await runDrill(page)); await page.waitForTimeout(1700)
    check('Asked only once', (await page.evaluate(() => window.__asked)) === 1, String(await page.evaluate(() => window.__asked)))
    check('No page errors (third day)', errs.length === 0, errs.join(' | ')); await page.close()

    // One earlier drill day: today makes two → not asked
    ;({ page, errs } = await open(browser, { drillDaysBefore: 1 }))
    check('Drill finishes (2nd day)', await runDrill(page)); await page.waitForTimeout(1700)
    check('Second drill day: no prompt yet', (await page.evaluate(() => window.__asked)) === 0)
    await page.close()

    // Website (no stand-in): nothing is asked and nothing breaks
    ;({ page, errs } = await open(browser, { drillDaysBefore: 5, stand: false }))
    check('Website: drill finishes with no prompt and no errors', (await runDrill(page)) && errs.length === 0, errs.join(' | ')); await page.waitForTimeout(1500)
    await page.close()
  } catch (e) { results.push('FAIL crashed — ' + e.message.split('\n')[0]) }
  await browser.close(); server.close()
  console.log(results.join('\n')); const f = results.filter((r) => r.startsWith('FAIL')).length
  console.log(`\n${f} failed of ${results.length}`); process.exit(f ? 1 : 0)
})
