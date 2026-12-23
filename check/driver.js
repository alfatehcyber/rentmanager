(() => {
  const S = 'http://localhost:3010', wait = t => new Promise(r => setTimeout(r, t))
  const log = m => fetch(`${S}/log?m=${encodeURIComponent(m)}`)
  const shot = async n => { await wait(1500); await fetch(`${S}/shot?n=${n}`) }
  const set = (el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })) }
  const $ = s => document.querySelector(s), go = async p => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate', { state: {} })); await wait(2000) }
  const btn = t => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === t)
  addEventListener('error', e => log('ERROR ' + e.message)); addEventListener('unhandledrejection', e => log('REJECT ' + (e.reason?.message ?? e.reason)))
  addEventListener('load', async () => {
    try {
      const run = Number(localStorage.run ?? 0) + 1; localStorage.run = run
      await wait(3000)
      log(`run ${run} lang=${navigator.language} safe=${getComputedStyle(document.documentElement).getPropertyValue('--safe-top')} strip=${getComputedStyle(document.body, '::before').height} inner=${innerWidth}x${innerHeight} path=${location.pathname}`)
      if (run === 1) {
        await shot('1-login')
        set($('#email'), 'ahmed@example.com'); set($('#password'), 'password123'); $('button[type=submit]').click(); await wait(4000)
        await shot('2-home'); scrollTo(0, 500); await shot('3-scrolled'); scrollTo(0, 99999); await shot('4-bottom'); scrollTo(0, 0)
        $('header button').click(); await shot('5-menu'); await go('/buildings')
        $('header [aria-expanded]').click(); await shot('6-notifications'); await go('/tenants')
        ;[...document.querySelectorAll('main button')].find(b => /إضافة|Add/.test(b.textContent)).click(); await shot('7-form'); $('[role=dialog] button').click()
        await go('/payments'); await shot('8-payments')
        await go('/reports'); await shot('9-reports'); btn('PDF').click(); await wait(6000); await shot('10-share-pdf')
      } else if (run === 2) {
        await shot('11-still-signed-in'); await go('/reports'); $('main button').click(); await wait(5000); await shot('12-print')
      } else { document.documentElement.classList.add('dark'); await shot('13-ipad-or-dark') }
      log('DONE ' + run)
    } catch (e) { log('FAILED ' + e.stack) }
  })
})()
