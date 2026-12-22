import jsQR from 'jsqr'

// 카메라에서 QR을 찾을 때마다 onCode를 부른다. onCode가 true를 돌려주면 멈춘다.
export function createScanner(video) {
  let stream = null
  let runId = 0

  function stop() {
    runId += 1
    stream?.getTracks().forEach((track) => track.stop())
    stream = null
    video.srcObject = null
  }

  async function start(onCode) {
    stop()
    const id = runId
    const media = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
    if (id !== runId) return media.getTracks().forEach((track) => track.stop())
    stream = media
    video.srcObject = media
    await video.play()
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d', { willReadFrequently: true })
    const tick = () => {
      if (id !== runId) return
      if (video.videoWidth) {
        const scale = Math.min(1, 640 / video.videoWidth)
        canvas.width = Math.round(video.videoWidth * scale)
        canvas.height = Math.round(video.videoHeight * scale)
        context.drawImage(video, 0, 0, canvas.width, canvas.height)
        const image = context.getImageData(0, 0, canvas.width, canvas.height)
        const code = jsQR(image.data, image.width, image.height, { inversionAttempts: 'dontInvert' })
        if (code && onCode(code.data)) return stop()
      }
      setTimeout(tick, 150)
    }
    tick()
  }

  return { start, stop }
}
