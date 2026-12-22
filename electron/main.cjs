const { app, BrowserWindow, clipboard, dialog, ipcMain, powerMonitor, shell } = require('electron')
const fs = require('node:fs/promises')
const path = require('node:path')
const { Health } = require('./health.cjs')
const { Share } = require('./share.cjs')
const { Vault, VaultError } = require('./vault.cjs')

let win
let dirty = false

function send(channel, ...args) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, ...args)
}

function createWindow() {
  win = new BrowserWindow({
    width: 1000,
    height: 680,
    minWidth: 760,
    minHeight: 560,
    title: '업무 메모',
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), backgroundThrottling: false },
  })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (event) => event.preventDefault())
  win.on('close', (event) => {
    if (!dirty) return
    const choice = dialog.showMessageBoxSync(win, {
      type: 'warning',
      message: '저장하지 않은 내용이 있어요',
      buttons: ['계속 쓰기', '버리고 닫기'],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
    })
    if (choice === 0) event.preventDefault()
  })
  win.loadFile(path.join(__dirname, '../renderer/index.html'))
}

// 화면으로 오류 코드와 문구만 보낸다.
function handle(channel, action) {
  ipcMain.handle(channel, async (_event, ...args) => {
    try {
      return { ok: true, value: await action(...args) }
    } catch (error) {
      if (error instanceof VaultError) return { ok: false, code: error.code, message: error.message }
      console.error(channel, error.code ?? error.name)
      return { ok: false, code: 'FAILED', message: `처리하지 못했어요 (${error.code ?? error.name})` }
    }
  })
}

function start() {
  const dir = app.getPath('userData')
  const vault = new Vault(path.join(dir, 'vault'))
  const health = new Health({ dir, version: app.getVersion(), onPhone: (phone) => send('phone-connected', phone) })
  const share = new Share({ onStatus: (state) => send('share-status', state) })

  handle('status', () => vault.status())
  handle('create', (password) => vault.create(password))
  handle('unlock', (password) => vault.unlock(password))
  handle('lock', async (draft) => {
    if (draft) await vault.saveDraft(draft)
    await vault.queue
    vault.lock()
    await Promise.all([health.stop(), share.stop()])
  })
  handle('save-note', (note) => vault.saveNote(note))
  handle('delete-note', (id) => vault.deleteNote(id))
  handle('clear-draft', () => vault.saveDraft(null))
  handle('copy', (text) => clipboard.writeText(String(text)))
  handle('open-backups', async () => {
    const error = await shell.openPath(vault.backupDir)
    if (error) throw new Error(error)
  })
  handle('share-start', async () => share.start(await vault.export()))
  handle('share-stop', () => share.stop())
  handle('share-file', async () => {
    const file = await vault.export()
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      title: '파일로 내보내기',
      defaultPath: path.join(app.getPath('downloads'), 'worknotes.wnotes'),
      filters: [{ name: '업무 메모 파일', extensions: ['wnotes'] }],
    })
    if (canceled) return false
    await fs.writeFile(filePath, file)
    return true
  })
  handle('health-check', () => health.check())
  handle('health-stop', () => health.stop())
  ipcMain.on('dirty', (_event, value) => { dirty = value === true })

  powerMonitor.on('lock-screen', () => send('lock-request'))
  powerMonitor.on('suspend', () => send('lock-request'))
  createWindow()
}

// 두 번 실행해서 같은 메모 파일을 동시에 고치는 일을 막는다.
if (app.requestSingleInstanceLock()) {
  app.on('second-instance', () => {
    if (!win || win.isDestroyed()) return
    if (win.isMinimized()) win.restore()
    win.focus()
  })
  app.on('window-all-closed', () => app.quit())
  app.whenReady().then(start)
} else {
  app.quit()
}
