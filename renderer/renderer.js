const $ = (id) => document.getElementById(id)
const MARKS = { wait: '…', ok: '✓', fail: '!' }
let targets = []

function setStatus(id, state, message) {
  const item = $(id)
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

async function run() {
  $('retry').disabled = true
  for (const id of ['app', 'storage', 'network']) setStatus(id, 'wait', '확인 중')
  try {
    const { version, storage, network, phone } = await window.api.healthCheck()
    setStatus('app', 'ok', `정상 (버전 ${version})`)
    setStatus('storage', storage.ok ? 'ok' : 'fail', storage.message)
    setStatus('network', network.ok ? 'ok' : 'fail', network.message)
    showPhone(phone)
    targets = network.targets
    $('targets').replaceChildren(...targets.map((t) => new Option(`${t.name} (${t.address})`)))
    $('picker').hidden = targets.length < 2
    $('connect').hidden = targets.length === 0
    showTarget()
  } finally {
    $('retry').disabled = false
  }
}

$('retry').addEventListener('click', run)
$('targets').addEventListener('change', showTarget)
window.api.onPhoneConnected(showPhone)
run()
