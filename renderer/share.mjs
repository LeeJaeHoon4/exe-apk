import { showQr } from './qr.mjs'

const api = window.api
const box = document.getElementById('share-qr')
const status = document.getElementById('share-status')

function setStatus(message, state = '') {
  status.className = state
  status.textContent = message
}

export async function runShare() {
  showQr(box, [])
  setStatus('준비 중')
  const result = await api.shareStart()
  if (!result.ok) return setStatus(result.message, 'fail')
  showQr(box, result.value)
  if (result.value.length) setStatus('폰을 기다리는 중')
  else setStatus('와이파이나 랜선 연결을 찾을 수 없어요. 파일로 내보내기를 쓰세요', 'fail')
}

api.onShareStatus((state) => {
  if (state === 'sending') setStatus('보내는 중')
  if (state === 'failed') setStatus('보내다가 끊겼어요. 폰에서 다시 찍으세요', 'fail')
  if (state === 'done') {
    showQr(box, [])
    setStatus('폰으로 보냈어요', 'ok')
  }
})
