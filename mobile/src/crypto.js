import { scryptAsync } from '@noble/hashes/scrypt.js'

// PC의 electron/vault.cjs와 같은 형식을 읽는다.
const KDF = { name: 'scrypt', N: 2 ** 17, r: 8, p: 1 }

const fromBase64 = (text) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0))

export function parseFile(text) {
  try {
    const file = JSON.parse(text)
    const { name, N, r, p, salt } = file.kdf
    const valid =
      file.format === 'worknotes' && file.version === 1 &&
      name === KDF.name && N === KDF.N && r === KDF.r && p === KDF.p
    if (!valid) throw new Error('unsupported')
    const tag = fromBase64(file.tag)
    const data = fromBase64(file.data)
    const iv = fromBase64(file.iv)
    if (tag.length !== 16 || iv.length !== 12 || fromBase64(salt).length !== 16) throw new Error('length')
    const sealed = new Uint8Array(data.length + tag.length)
    sealed.set(data)
    sealed.set(tag, data.length)
    return { salt, iv, sealed }
  } catch {
    throw new Error('업무 메모 파일이 아니에요')
  }
}

export async function deriveKey(password, salt) {
  const bytes = new TextEncoder().encode(password.normalize('NFKC'))
  const { N, r, p } = KDF
  const raw = await scryptAsync(bytes, fromBase64(salt), { N, r, p, dkLen: 32, maxmem: 256 * 1024 * 1024 })
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt'])
  raw.fill(0)
  return key
}

// 비밀번호가 다르거나 파일이 바뀌었으면 null
export async function decrypt(key, file) {
  const head = { format: 'worknotes', version: 1, kdf: { ...KDF, salt: file.salt } }
  try {
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: file.iv, additionalData: new TextEncoder().encode(JSON.stringify(head)) },
      key,
      file.sealed,
    )
    return JSON.parse(new TextDecoder().decode(plain))
  } catch {
    return null
  }
}
