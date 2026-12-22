import { runHealthCheck } from './health.mjs'
import { runShare } from './share.mjs'
import { searchNotes, splitMatches } from './search.mjs'

const api = window.api
const $ = (id) => document.getElementById(id)
const SCREENS = ['setup', 'unlock', 'broken', 'main']
const PANES = ['empty', 'viewer', 'editor', 'health', 'share']
const IDLE_MS = 5 * 60 * 1000

let notes = []
let selectedId = null
let editing = null // { id, title, category, body } 편집을 시작할 때의 값
let pane = 'empty'
let locking = false
let lastActivity = Date.now()

const editor = $('editor')
const setupForm = $('setup-form')
const unlockForm = $('unlock-form')

function showScreen(name) {
  for (const id of SCREENS) $(id).hidden = id !== name
  document.querySelector(`#${name} input[type=password]`)?.focus()
}

function showPane(name) {
  if (pane === 'health' && name !== 'health') api.healthStop()
  if (pane === 'share' && name !== 'share') api.shareStop()
  pane = name
  for (const id of PANES) $(id).hidden = id !== name
}

function setError(form, message = '') {
  form.querySelector('.error').textContent = message
}

let toastTimer
function toast(message) {
  $('toast').textContent = message
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { $('toast').textContent = '' }, 2500)
}

function ask(message, yes, no = '취소') {
  $('dialog-message').textContent = message
  $('dialog-yes').textContent = yes
  $('dialog-no').textContent = no
  $('dialog').returnValue = 'no'
  $('dialog').showModal()
  $('dialog-no').focus()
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
  const found = searchNotes(notes, $('search').value)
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
    button.type = 'button'
    button.dataset.id = note.id
    if (note.id === selectedId) button.setAttribute('aria-current', 'true')
    highlight(button, note.title)
    items.push(button)
  }
  if (!found.length) {
    const message = document.createElement('p')
    message.className = 'muted'
    message.textContent = notes.length ? '찾는 메모가 없어요' : '아직 메모가 없어요'
    items.push(message)
  }
  $('list').replaceChildren(...items)
  return found
}

function renderNote() {
  const note = notes.find((item) => item.id === selectedId)
  if (!note) {
    $('empty').textContent = notes.length ? '왼쪽에서 메모를 고르세요' : '새 메모를 눌러 첫 메모를 넣어 보세요'
    return showPane('empty')
  }
  highlight($('view-title'), note.title)
  $('view-meta').textContent = `${note.category} · ${new Date(note.updatedAt).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' })} 수정`
  highlight($('view-body'), note.body || '(내용 없음)')
  showPane('viewer')
}

async function select(id) {
  if (!(await leaveEditor())) return
  selectedId = id
  renderList()
  renderNote()
}

// 작성과 수정

function formValues() {
  const { title, category, body } = editor.elements
  return { title: title.value, category: category.value, body: body.value }
}

function isDirty() {
  if (!editing) return false
  const now = formValues()
  return editing.restored || ['title', 'category', 'body'].some((name) => now[name] !== editing[name])
}

function updateDirty() {
  api.setDirty(isDirty())
}

function openEditor(note, restored = false) {
  const { title = '', category = '', body = '' } = note ?? {}
  editing = { id: note?.id ?? null, title, category, body: body.replace(/\r\n?/g, '\n'), restored }
  editor.elements.title.value = title
  editor.elements.category.value = category
  editor.elements.body.value = body
  $('editor-heading').textContent = editing.id ? '메모 수정' : '새 메모'
  $('categories').replaceChildren(...[...new Set(notes.map((item) => item.category))].map((name) => new Option('', name)))
  setError(editor)
  showPane('editor')
  editor.elements.title.focus()
  updateDirty()
}

function closeEditor() {
  editing = null
  updateDirty()
}

async function leaveEditor() {
  if (!editing) return true
  if (isDirty()) {
    if (!(await ask('저장하지 않은 내용이 있어요. 버릴까요?', '버리기', '계속 쓰기'))) return false
    if (editing?.restored) await api.clearDraft()
  }
  closeEditor()
  return true
}

async function newNote() {
  if (!(await leaveEditor())) return
  selectedId = null
  renderList()
  openEditor()
}

let saving = false
async function save() {
  if (saving || !editing) return
  saving = true
  const result = await api.saveNote({ id: editing.id, ...formValues() })
  saving = false
  if (!result.ok) return setError(editor, result.message)
  const note = result.value
  notes = [...notes.filter((item) => item.id !== note.id), note]
  closeEditor()
  selectedId = note.id
  if (!searchNotes([note], $('search').value).length) $('search').value = ''
  renderList()
  renderNote()
  toast('저장했어요')
}

async function removeNote() {
  const note = notes.find((item) => item.id === selectedId)
  if (!note || !(await ask(`"${note.title}" 메모를 삭제할까요?`, '삭제'))) return
  const result = await api.deleteNote(note.id)
  if (!result.ok) return toast(result.message)
  notes = notes.filter((item) => item.id !== note.id)
  selectedId = null
  renderList()
  renderNote()
  toast('삭제했어요')
}

// 잠금

function enter(data) {
  notes = data.notes
  selectedId = null
  $('search').value = ''
  lastActivity = Date.now()
  showScreen('main')
  renderList()
  if (data.draft) {
    openEditor(data.draft, true)
    toast('작성 중이던 내용을 불러왔어요')
  } else {
    renderNote()
    $('search').focus()
  }
}

async function lock() {
  if (locking || $('main').hidden) return
  if (saving) return setTimeout(lock, 200)
  locking = true
  const draft = isDirty() ? { id: editing.id, ...formValues() } : null
  const result = await api.lock(draft)
  locking = false
  if (!result.ok) {
    lastActivity = Date.now()
    return toast(`잠그지 못했어요. ${result.message}`)
  }
  if ($('dialog').open) $('dialog').close('no')
  closeEditor()
  notes = []
  selectedId = null
  editor.reset()
  showPane('empty')
  for (const id of ['list', 'view-title', 'view-meta', 'view-body', 'categories']) $(id).replaceChildren()
  $('search').value = ''
  showScreen('unlock')
}

async function submitPassword(form, action) {
  const button = form.querySelector('button')
  button.disabled = true
  setError(form)
  const result = await action()
  button.disabled = false
  if (result.ok) {
    form.reset()
    return enter(result.value)
  }
  if (result.code === 'DAMAGED') return showBroken(result.message)
  setError(form, result.message)
  form.elements.password.select()
}

function showBroken(message) {
  $('broken-message').textContent = message
  showScreen('broken')
}

setupForm.addEventListener('submit', (event) => {
  event.preventDefault()
  const { password, confirm } = setupForm.elements
  if (password.value !== confirm.value) return setError(setupForm, '두 비밀번호가 달라요')
  submitPassword(setupForm, () => api.create(password.value))
})
unlockForm.addEventListener('submit', (event) => {
  event.preventDefault()
  submitPassword(unlockForm, () => api.unlock(unlockForm.elements.password.value))
})
$('open-backups').addEventListener('click', () => api.openBackups())

$('list').addEventListener('click', (event) => {
  const button = event.target.closest('button')
  if (button) select(button.dataset.id)
})
$('search').addEventListener('input', () => {
  renderList()
  if (pane === 'viewer') renderNote()
})
$('search').addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' || event.isComposing) return
  const first = searchNotes(notes, $('search').value)[0]
  if (first) select(first.id)
})
$('new').addEventListener('click', newNote)
$('edit').addEventListener('click', () => openEditor(notes.find((item) => item.id === selectedId)))
$('delete').addEventListener('click', removeNote)
$('copy').addEventListener('click', async () => {
  const note = notes.find((item) => item.id === selectedId)
  const result = await api.copy(note.body)
  toast(result.ok ? '복사했어요' : result.message)
})
editor.addEventListener('input', updateDirty)
editor.addEventListener('submit', (event) => {
  event.preventDefault()
  save()
})
$('cancel').addEventListener('click', async () => {
  if (await leaveEditor()) renderNote()
})
$('lock').addEventListener('click', lock)
$('open-health').addEventListener('click', async () => {
  if (!(await leaveEditor())) return
  showPane('health')
  runHealthCheck()
})
$('close-health').addEventListener('click', renderNote)
$('open-share').addEventListener('click', async () => {
  if (!(await leaveEditor())) return
  showPane('share')
  runShare()
})
$('close-share').addEventListener('click', renderNote)
$('share-file').addEventListener('click', async () => {
  const result = await api.shareFile()
  if (!result.ok) toast(result.message)
  else if (result.value) toast('파일로 내보냈어요')
})

window.addEventListener('keydown', (event) => {
  if (!event.ctrlKey || event.altKey || event.shiftKey || $('main').hidden || $('dialog').open) return
  const action = {
    KeyF: () => $('search').select(),
    KeyN: newNote,
    KeyS: save,
    KeyL: lock,
  }[event.code]
  if (!action) return
  event.preventDefault()
  action()
})

for (const name of ['pointerdown', 'pointermove', 'keydown', 'wheel']) {
  window.addEventListener(name, () => { lastActivity = Date.now() }, { passive: true, capture: true })
}
setInterval(() => {
  if (Date.now() - lastActivity >= IDLE_MS) lock()
}, 5000)
api.onLockRequest(lock)

const status = await api.status()
if (!status.ok) showBroken(status.message)
else if (status.value === 'missing') showBroken('메모 파일이 없어졌지만 백업은 남아 있어요.')
else showScreen(status.value === 'new' ? 'setup' : 'unlock')
