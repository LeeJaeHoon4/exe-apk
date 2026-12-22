// 암호화된 파일을 그대로 폰의 앱 전용 저장소에 둔다.
function open() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('worknotes', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('vault')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function run(mode, action) {
  const db = await open()
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction('vault', mode)
      const request = action(transaction.objectStore('vault'))
      transaction.oncomplete = () => resolve(request.result)
      transaction.onerror = () => reject(transaction.error)
      transaction.onabort = () => reject(transaction.error)
    })
  } finally {
    db.close()
  }
}

// { text, receivedAt } 또는 undefined
export const load = () => run('readonly', (store) => store.get('current'))
export const store = (value) => run('readwrite', (target) => target.put(value, 'current'))
