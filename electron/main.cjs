const { app, BrowserWindow, ipcMain } = require('electron')
const { randomUUID } = require('node:crypto')
const fs = require('node:fs/promises')
const path = require('node:path')
const QRCode = require('qrcode')
const { listAddresses, startServer } = require('./server.cjs')

let win
let lastPhone = null
let serverPromise

function getServer() {
  serverPromise ??= startServer({
    onPhone(ip) {
      lastPhone = { ip, time: Date.now() }
      if (win && !win.isDestroyed()) win.webContents.send('phone-connected', lastPhone)
    },
  }).catch((error) => {
    serverPromise = undefined
    throw error
  })
  return serverPromise
}

async function checkStorage() {
  const file = path.join(app.getPath('userData'), `health-${randomUUID()}.tmp`)
  try {
    await fs.mkdir(path.dirname(file), { recursive: true })
    await fs.writeFile(file, 'ok')
    const ok = (await fs.readFile(file, 'utf8')) === 'ok'
    return { ok, message: ok ? '정상' : '저장한 내용이 달라요' }
  } catch (error) {
    return { ok: false, message: `저장할 수 없어요 (${error.code ?? error.message})` }
  } finally {
    await fs.rm(file, { force: true }).catch(() => {})
  }
}

async function checkNetwork() {
  try {
    const server = await getServer()
    const targets = await Promise.all(
      listAddresses().map(async ({ name, address }) => {
        const url = `http://${address}:${server.port}/${server.token}`
        return { name, address, url, qr: await QRCode.toDataURL(url, { width: 440, margin: 2 }) }
      }),
    )
    return targets.length
      ? { ok: true, message: `준비됨 (포트 ${server.port})`, targets }
      : { ok: false, message: '와이파이나 랜선 연결을 찾을 수 없어요', targets }
  } catch (error) {
    return { ok: false, message: `서버를 열 수 없어요 (${error.code ?? error.message})`, targets: [] }
  }
}

ipcMain.handle('health-check', async () => {
  const [storage, network] = await Promise.all([checkStorage(), checkNetwork()])
  return { version: app.getVersion(), storage, network, phone: lastPhone }
})

app.whenReady().then(() => {
  win = new BrowserWindow({
    width: 860,
    height: 600,
    minWidth: 720,
    minHeight: 540,
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs') },
  })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (event) => event.preventDefault())
  win.loadFile(path.join(__dirname, '../renderer/index.html'))
})

app.on('window-all-closed', () => app.quit())
