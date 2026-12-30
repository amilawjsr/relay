import { browse, launch } from './platform.mjs'
import { setTimeout as wait } from 'node:timers/promises'
const address =
  'http://127.0.0.1:' + Number(process.env.RELAY_PORT || 4783) + '/'
async function running() {
  try {
    const page = await fetch(address, {
      redirect: 'error',
      signal: AbortSignal.timeout(1000),
    })
    return (await page.text()).includes('<title>Relay')
  } catch {
    return false
  }
}
if (!(await running())) {
  await launch(process.execPath, ['server.mjs'], import.meta.dirname)
  for (let i = 0; i < 50 && !(await running()); i++) await wait(150)
  if (!(await running()))
    throw Error('Relay failed to start. Run node server.mjs for details.')
}
console.log('Relay is running at ' + address)
if (!process.env.RELAY_NO_OPEN) await browse(address)
