// QR 상자에 첫 번째 네트워크의 QR을 보여주고, 여러 개면 고를 수 있게 한다.
export function showQr(box, targets) {
  const select = box.querySelector('select')
  const show = () => {
    const target = targets[select.selectedIndex]
    if (!target) return
    box.querySelector('img').src = target.qr
    box.querySelector('p').textContent = target.address
  }
  select.replaceChildren(...targets.map((target) => new Option(`${target.name} (${target.address})`)))
  select.onchange = show
  box.querySelector('label').hidden = targets.length < 2
  box.hidden = targets.length === 0
  show()
}
