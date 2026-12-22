import { CapacitorHttp } from '@capacitor/core'
import jsQR from 'jsqr'
import { isPcAddress } from './address.js'

const $ = (id) => document.getElementById(id)
const MARKS = { wait: '…', ok: '✓', fail: '!' }
let stream = null
let scanId = 0

function setStatus(id, state, message) {
  const item = $(id)
  item.className = state
  item.querySelector('.mark').textContent = MARKS[state]
  item.querySelector('p').textContent = message
}

function stopCamera() {
  scanId += 1
  stream?.getTracks().forEach((track) => track.stop())
  stream = null
  $('video').srcObject = null
  $('camera').hidden = true
  $('scan').textContent = 'QR 찍기'
}

async function connect(url) {
  setStatus('pc', 'wait', 'PC에 연결하는 중')
  try {
    const res = await CapacitorHttp.get({ url, connectTimeout: 8000, readTimeout: 8000, responseType: 'text' })
    if (res.status === 200) setStatus('pc', 'ok', `연결됨 (${new URL(url).hostname})`)
    else setStatus('pc', 'fail', 'QR이 만료됐어요. PC 앱의 새 QR을 찍으세요')
  } catch {
    setStatus('pc', 'fail', '연결할 수 없어요. 같은 와이파이인지, PC 방화벽을 허용했는지 확인하세요')
  }
}

function scanFrame(id, canvas, context) {
  if (id !== scanId) return
  const video = $('video')
  if (video.videoWidth) {
    const scale = Math.min(1, 640 / video.videoWidth)
    canvas.width = Math.round(video.videoWidth * scale)
    canvas.height = Math.round(video.videoHeight * scale)
    context.drawImage(video, 0, 0, canvas.width, canvas.height)
    const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height)
    const code = jsQR(data, width, height, { inversionAttempts: 'dontInvert' })
    if (code && isPcAddress(code.data)) {
      stopCamera()
      connect(code.data)
      return
    }
    if (code) setStatus('pc', 'fail', 'PC 앱의 QR이 아니에요')
  }
  setTimeout(() => scanFrame(id, canvas, context), 150)
}

async function startCamera() {
  const id = ++scanId
  setStatus('pc', 'wait', 'PC 화면의 QR을 비추세요')
  $('scan').textContent = '취소'
  try {
    const media = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
    if (id !== scanId) return media.getTracks().forEach((track) => track.stop())
    stream = media
    $('video').srcObject = media
    $('camera').hidden = false
    await $('video').play()
    const canvas = document.createElement('canvas')
    scanFrame(id, canvas, canvas.getContext('2d', { willReadFrequently: true }))
  } catch {
    if (id !== scanId) return
    stopCamera()
    setStatus('pc', 'fail', '카메라를 쓸 수 없어요. 폰 설정에서 카메라 권한을 허용하세요')
  }
}

function cancel() {
  stopCamera()
  setStatus('pc', 'wait', 'PC 앱을 켜고 QR을 찍으세요')
}

$('scan').addEventListener('click', () => ($('scan').textContent === '취소' ? cancel() : startCamera()))
document.addEventListener('visibilitychange', () => {
  if (document.hidden && stream) cancel()
})
setStatus('app', 'ok', '정상 (버전 0.1.0)')
cancel()
