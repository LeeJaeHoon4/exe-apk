import { App } from '@capacitor/app'
import { CapacitorHttp } from '@capacitor/core'
import { searchNotes, splitMatches } from '../../renderer/search.mjs'
import { isSyncAddress } from './address.js'
import { decrypt, deriveKey, parseFile } from './crypto.js'
import { createScanner } from './scanner.js'
import { load, store } from './storage.js'

const $ = (id) => document.getElementById(id)
const SCREENS = ['unlock', 'list', 'note', 'import']
const IDLE_MS = 5 * 60 * 1000

const scanner = createScanner($('video'))
let saved = null // 폰에 저장된 { text, receivedAt }
let incoming = null // 새로 받았지만 아직 비밀번호를 확인하지 못한 { text, file }
let session = null // { key, salt, notes, savedAt }
let selectedId = null
let screen = null
let receiving = false
let lastActivity = Date.now()

const formatTime = (value) => new Date(value).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' })

function show(name) {
  if (screen === 'import' && name !== 'import') scanner.stop()
  screen = name
  for (const id of SCREENS) $(id).hidden = id !== name
  if (name !== 'list') window.scrollTo(0, 0)
}

let toastTimer
function toast(message) {
  $('toast').textContent = message
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { $('toast').textContent = '' }, 2500)
}

function ask(message, yes) {
  $('dialog-message').textContent = message
  $('dialog-yes').textContent = yes
  $('dialog').returnValue = 'no'
  $('dialog').showModal()
  return new Promise((resolve) => {
    $('dialog').addEventListener('close', () => resolve($('dialog').returnValue === 'yes'), { once: true })
  })
}

function highlight(element, text) {
  element.replaceChildren(
    ...splitMatches(text, $('search').value).map((part) => {
      if (!part.match) return document.createTextNode(part.text)
      const mark = document.createElement('mark')
      mark.textContent = part.text
      return mark
    }),
  )
}

// 목록과 보기

function renderList() {
  const found = searchNotes(session.notes, $('search').value)
  const items = []
  let category
  for (const note of found) {
    if (note.category !== category) {
      category = note.category
      const heading = document.createElement('h2')
      heading.textContent = category
      items.push(heading)
    }
    const button = document.createElement('button')
    button.dataset.id = note.id
    highlight(button, note.title)
    items.push(button)
  }
  if (!found.length) {
    const message = document.createElement('p')
    message.className = 'muted'
    message.textContent = session.notes.length ? '찾는 메모가 없어요' : 'PC에 저장된 메모가 없어요'
    items.push(message)
  }
  $('items').replaceChildren(...items)
  $('received').textContent = `마지막으로 가져온 때: ${formatTime(saved.receivedAt)}`
}

function openNote(id) {
  const note = session.notes.find((item) => item.id === id)
  if (!note) return
  selectedId = id
  highlight($('note-title'), note.title)
  $('note-meta').textContent = `${note.category} · ${formatTime(note.updatedAt)} 수정`
  highlight($('note-body'), note.body || '(내용 없음)')
  show('note')
}

async function copyNote() {
  const { body } = session.notes.find((item) => item.id === selectedId)
  try {
    await navigator.clipboard.writeText(body)
  } catch {
    const area = document.createElement('textarea')
    area.value = body
    document.body.append(area)
    area.select()
    const done = document.execCommand('copy')
    area.remove()
    if (!done) return toast('복사하지 못했어요')
  }
  toast('복사했어요')
}

// 잠금

function showUnlock() {
  $('unlock-title').textContent = incoming ? '메모를 받았어요' : '업무 메모'
  $('unlock-help').hidden = !incoming
  $('unlock-import').textContent = incoming ? '취소' : 'PC에서 다시 가져오기'
  $('unlock-error').textContent = ''
  $('password').value = ''
  show('unlock')
}

function lock() {
  if (!session) return
  session = null
  selectedId = null
  incoming = null
  if ($('dialog').open) $('dialog').close('no')
  for (const id of ['items', 'note-title', 'note-meta', 'note-body']) $(id).replaceChildren()
  $('search').value = ''
  showUnlock()
}

async function unlock(event) {
  event.preventDefault()
  const button = $('unlock-submit')
  if (button.disabled) return
  button.disabled = true
  button.textContent = '여는 중'
  $('unlock-error').textContent = ''
  const target = incoming
  try {
    const file = target?.file ?? parseFile(saved.text)
    const key = await deriveKey($('password').value, file.salt)
    const data = await decrypt(key, file)
    if (!data) {
      $('unlock-error').textContent = '비밀번호가 맞지 않아요. PC에서 만든 비밀번호를 입력하세요'
      return
    }
    if (target) await keep(target.text)
    enter(key, file.salt, data)
  } catch (error) {
    $('unlock-error').textContent = `열지 못했어요. ${error.message}`
  } finally {
    button.disabled = false
    button.textContent = '열기'
  }
}

async function keep(text) {
  const next = { text, receivedAt: Date.now() }
  await store(next)
  saved = next
  incoming = null
}

function enter(key, salt, data) {
  session = { key, salt, notes: data.notes, savedAt: data.savedAt }
  $('password').value = ''
  $('search').value = ''
  lastActivity = Date.now()
  renderList()
  show('list')
}

// 가져오기

function setImportStatus(message, state = '') {
  $('import-status').className = state
  $('import-status').textContent = message
}

async function openImport() {
  incoming = null
  $('import-back').hidden = !saved
  show('import')
  await scan()
}

async function scan() {
  $('rescan').hidden = true
  $('camera').hidden = false
  setImportStatus('PC와 같은 와이파이에 연결하세요')
  try {
    await scanner.start((text) => {
      if (!isSyncAddress(text)) {
        setImportStatus('PC 앱의 폰으로 보내기에 나온 QR을 찍으세요', 'fail')
        return false
      }
      receive(text)
      return true
    })
  } catch {
    if (screen === 'import') failImport('카메라를 쓸 수 없어요. 폰 설정에서 카메라 권한을 허용하세요')
  }
}

function failImport(message) {
  setImportStatus(message, 'fail')
  $('camera').hidden = true
  $('rescan').hidden = false
}

async function receive(url) {
  if (receiving) return
  receiving = true
  setImportStatus('메모를 받는 중')
  $('camera').hidden = true
  const options = { headers: { 'X-WorkNotes': '1' }, connectTimeout: 8000, readTimeout: 30000, responseType: 'text' }
  try {
    const res = await CapacitorHttp.get({ url, ...options })
    if (res.status !== 200) return failImport('QR이 만료됐어요. PC에서 폰으로 보내기를 다시 여세요')
    const text = typeof res.data === 'string' ? res.data : JSON.stringify(res.data)
    parseFile(text)
    CapacitorHttp.get({ url: `${url}/done`, ...options }).catch(() => {})
    await accept(text)
  } catch (error) {
    failImport(error.message === '업무 메모 파일이 아니에요'
      ? error.message
      : '연결할 수 없어요. 같은 와이파이인지, PC 방화벽을 허용했는지 확인하세요')
  } finally {
    receiving = false
  }
}

// 지금 열려 있는 비밀번호로 풀리면 바로 바꾸고, 아니면 비밀번호를 묻는다.
// 새 파일이 열리기 전에는 기존 메모를 건드리지 않는다.
async function accept(text) {
  const file = parseFile(text)
  const data = session?.salt === file.salt ? await decrypt(session.key, file) : null
  if (!data) {
    incoming = { text, file }
    return showUnlock()
  }
  if (data.savedAt && session.savedAt && data.savedAt < session.savedAt &&
    !(await ask('폰에 있는 메모보다 오래된 파일이에요. 바꿀까요?', '바꾸기'))) {
    return failImport('기존 메모를 그대로 뒀어요')
  }
  if (!session) return
  await keep(text)
  enter(session.key, file.salt, data)
  toast('메모를 가져왔어요')
}

async function importFile(event) {
  const [file] = event.target.files
  event.target.value = ''
  if (!file) return
  scanner.stop()
  try {
    await accept(await file.text())
  } catch (error) {
    failImport(error.message)
  }
}

function back() {
  if ($('dialog').open) return $('dialog').close('no')
  if (screen === 'note') return show('list')
  if (screen === 'import' && saved) return session ? show('list') : showUnlock()
  if (screen === 'unlock' && incoming) return cancelIncoming()
  App.minimizeApp()
}

function cancelIncoming() {
  incoming = null
  if (session) show('list')
  else if (saved) showUnlock()
  else openImport()
}

$('unlock-form').addEventListener('submit', unlock)
$('unlock-import').addEventListener('click', () => (incoming ? cancelIncoming() : openImport()))
$('search').addEventListener('input', renderList)
$('items').addEventListener('click', (event) => {
  const button = event.target.closest('button')
  if (button) openNote(button.dataset.id)
})
$('open-import').addEventListener('click', openImport)
$('note-back').addEventListener('click', () => show('list'))
$('copy').addEventListener('click', copyNote)
$('import-back').addEventListener('click', back)
$('rescan').addEventListener('click', scan)
$('pick').addEventListener('click', () => $('file').click())
$('file').addEventListener('change', importFile)
App.addListener('backButton', back)

// 앱이 뒤에 있으면 카메라를 끄고, 5분 동안 쓰지 않으면 잠근다.
function checkIdle() {
  if (Date.now() - lastActivity >= IDLE_MS) lock()
}
for (const name of ['pointerdown', 'keydown', 'scroll']) {
  window.addEventListener(name, () => { lastActivity = Date.now() }, { passive: true, capture: true })
}
setInterval(checkIdle, 5000)
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return checkIdle()
  if (screen === 'import' && !$('camera').hidden) {
    scanner.stop()
    failImport('카메라를 멈췄어요')
  }
})

try {
  saved = await load()
} catch {
  toast('폰에 저장된 메모를 읽지 못했어요')
}
if (saved) showUnlock()
else openImport()
