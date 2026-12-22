const $ = (id) => document.getElementById(id)
const MARKS = { wait: '…', ok: '✓', fail: '!' }
let targets = []

function setStatus(name, state, message) {
  const item = $(`check-${name}`)
  item.className = state
  item.querySelector('.mark').textContent = MARKS[state]
  item.querySelector('p').textContent = message
}

function showPhone(phone) {
  if (!phone) return setStatus('phone', 'wait', 'QR을 찍으면 여기에 표시돼요')
  const time = new Date(phone.time).toLocaleTimeString('ko-KR')
  setStatus('phone', 'ok', `연결됨 (${phone.ip}, ${time})`)
}

function showTarget() {
  const target = targets[$('targets').selectedIndex]
  if (!target) return
  $('qr').src = target.qr
  $('address').textContent = target.address
}

export async function runHealthCheck() {
  $('retry').disabled = true
  for (const name of ['app', 'storage', 'network']) setStatus(name, 'wait', '확인 중')
  const result = await window.api.healthCheck()
  $('retry').disabled = false
  if (!result.ok) return setStatus('app', 'fail', result.message)
  const { version, storage, network, phone } = result.value
  setStatus('app', 'ok', `정상 (버전 ${version})`)
  setStatus('storage', storage.ok ? 'ok' : 'fail', storage.message)
  setStatus('network', network.ok ? 'ok' : 'fail', network.message)
  showPhone(phone)
  targets = network.targets
  $('targets').replaceChildren(...targets.map((target) => new Option(`${target.name} (${target.address})`)))
  $('picker').hidden = targets.length < 2
  $('connect').hidden = targets.length === 0
  showTarget()
}

$('retry').addEventListener('click', runHealthCheck)
$('targets').addEventListener('change', showTarget)
window.api.onPhoneConnected(showPhone)
