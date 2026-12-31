import { browse, launch } from './platform.mjs'
import { setTimeout as wait } from 'node:timers/promises'
const address =
  'http://127.0.0.1:' + Number(process.env.RELAY_PORT || 4783) + '/'
if (process.argv[2] === 'update') {
  try {
    await (await import('./update.mjs')).update(address)
  } catch (e) {
    console.error('Update stopped. ' + e.message)
    process.exit(1)
  }
  process.exit(0)
}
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
if (process.argv.includes('--stop')) {
  if (!(await running())) {
    console.log('Relay is already stopped.')
    process.exit(0)
  }
  const key = (
    await (await fetch(address, { redirect: 'error' })).text()
  ).match(/name="token" content="([a-f0-9-]+)"/)?.[1]
  const response = await fetch(address + 'shutdown', {
    method: 'POST',
    redirect: 'error',
    headers: { origin: new URL(address).origin, 'x-relay': key },
    body: '{}',
  })
  if (!response.ok) throw Error((await response.json()).error)
  console.log('Relay stopped.')
  process.exit(0)
}
if (!(await running())) {
  await launch(process.execPath, ['server.mjs'], import.meta.dirname)
  for (let i = 0; i < 50 && !(await running()); i++) await wait(150)
  if (!(await running()))
    throw Error('Relay failed to start. Run node server.mjs for details.')
}
console.log('Relay is running at ' + address)
if (!process.env.RELAY_NO_OPEN) await browse(address)
