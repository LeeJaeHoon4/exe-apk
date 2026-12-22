const crypto = require('node:crypto')
const fs = require('node:fs/promises')
const path = require('node:path')
const { promisify } = require('node:util')

const scrypt = promisify(crypto.scrypt)

const FILE_NAME = 'notes.wnotes'
const BACKUP_LIMIT = 5
const KDF = { name: 'scrypt', N: 2 ** 17, r: 8, p: 1 }
const MIN_PASSWORD = 8
const LIMITS = { title: 200, category: 50, body: 1_000_000 }

class VaultError extends Error {
  constructor(code, message) {
    super(message)
    this.code = code
  }
}

function deriveKey(password, salt) {
  // 한글 비밀번호는 기기마다 조합 방식이 달라서 정규화한다.
  const { N, r, p } = KDF
  return scrypt(password.normalize('NFKC'), salt, 32, { N, r, p, maxmem: 256 * 1024 * 1024 })
}

// 데이터 외의 값도 바뀌면 열리지 않도록 함께 인증한다.
function header(salt) {
  return { format: 'worknotes', version: 1, kdf: { ...KDF, salt: salt.toString('base64') } }
}

function encrypt(key, salt, data) {
  const head = header(salt)
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
  cipher.setAAD(Buffer.from(JSON.stringify(head)))
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(data), 'utf8'), cipher.final()])
  return JSON.stringify({
    ...head,
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    data: encrypted.toString('base64'),
  })
}

function parse(text) {
  try {
    const file = JSON.parse(text)
    const { N, r, p, name, salt } = file.kdf
    const valid =
      file.format === 'worknotes' && file.version === 1 &&
      name === KDF.name && N === KDF.N && r === KDF.r && p === KDF.p
    if (!valid) throw new Error('unsupported')
    const result = {
      salt: Buffer.from(salt, 'base64'),
      iv: Buffer.from(file.iv, 'base64'),
      tag: Buffer.from(file.tag, 'base64'),
      data: Buffer.from(file.data, 'base64'),
    }
    if (result.salt.length !== 16 || result.iv.length !== 12 || result.tag.length !== 16) throw new Error('length')
    return result
  } catch {
    throw new VaultError('DAMAGED', '메모 파일이 손상됐어요')
  }
}

function decrypt(key, file) {
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, file.iv, { authTagLength: 16 })
    decipher.setAAD(Buffer.from(JSON.stringify(header(file.salt))))
    decipher.setAuthTag(file.tag)
    return JSON.parse(Buffer.concat([decipher.update(file.data), decipher.final()]).toString('utf8'))
  } catch {
    throw new VaultError('WRONG_PASSWORD', '비밀번호가 맞지 않아요')
  }
}

function cleanNote(input) {
  const read = (name) => {
    const value = input?.[name] ?? ''
    if (typeof value !== 'string') throw new VaultError('INVALID', '저장할 수 없는 내용이에요')
    if (value.length > LIMITS[name]) throw new VaultError('INVALID', '내용이 너무 길어요')
    return value
  }
  const title = read('title').trim()
  if (!title) throw new VaultError('INVALID', '제목을 입력하세요')
  return { title, category: read('category').trim() || '기타', body: read('body') }
}

class Vault {
  constructor(dir) {
    this.dir = dir
    this.file = path.join(dir, FILE_NAME)
    this.backupDir = path.join(dir, 'backups')
    this.session = null
    this.queue = Promise.resolve()
  }

  // 'new' 처음 | 'locked' 파일 있음 | 'missing' 파일은 없는데 백업이 남아 있음
  async status() {
    if (await fs.access(this.file).then(() => true, () => false)) return 'locked'
    return (await this.listBackups()).length ? 'missing' : 'new'
  }

  async listBackups() {
    const names = await fs.readdir(this.backupDir).catch(() => [])
    return names.filter((name) => name.endsWith('.wnotes')).sort()
  }

  async create(password) {
    if (typeof password !== 'string' || password.length < MIN_PASSWORD) {
      throw new VaultError('INVALID', `비밀번호는 ${MIN_PASSWORD}자 이상으로 정하세요`)
    }
    if ((await this.status()) !== 'new') throw new VaultError('EXISTS', '이미 메모 파일이 있어요')
    const salt = crypto.randomBytes(16)
    const key = await deriveKey(password, salt)
    const data = { notes: [], draft: null, savedAt: new Date().toISOString() }
    await this.write(encrypt(key, salt, data))
    this.session = { key, salt, data }
    return structuredClone(data)
  }

  async unlock(password) {
    const file = parse(await fs.readFile(this.file, 'utf8'))
    const key = await deriveKey(String(password), file.salt)
    const data = decrypt(key, file)
    this.session = { key, salt: file.salt, data }
    return structuredClone(data)
  }

  lock() {
    this.session?.key.fill(0)
    this.session = null
  }

  // 저장에 성공한 뒤에만 메모리의 내용을 바꾼다. 요청은 순서대로 처리한다.
  update(change) {
    const run = this.queue.then(async () => {
      const { session } = this
      if (!session) throw new VaultError('LOCKED', '잠겨 있어요')
      const next = structuredClone(session.data)
      const result = change(next)
      next.savedAt = new Date().toISOString()
      await this.write(encrypt(session.key, session.salt, next))
      session.data = next
      return result
    })
    this.queue = run.catch(() => {})
    return run
  }

  // 폰으로 보낼 암호화 파일. 작성 중이던 내용은 빼고, 같은 비밀번호로 열린다.
  async export() {
    await this.queue
    if (!this.session) throw new VaultError('LOCKED', '잠겨 있어요')
    const { key, salt, data } = this.session
    const savedAt = data.savedAt ?? new Date().toISOString()
    return encrypt(key, salt, { notes: data.notes, savedAt })
  }

  saveNote(input) {
    return this.update((data) => {
      const note = { ...cleanNote(input), updatedAt: new Date().toISOString() }
      if (input.id) {
        const index = data.notes.findIndex((item) => item.id === input.id)
        if (index < 0) throw new VaultError('NOT_FOUND', '메모를 찾을 수 없어요')
        note.id = input.id
        data.notes[index] = note
      } else {
        note.id = crypto.randomUUID()
        data.notes.push(note)
      }
      data.draft = null
      return note
    })
  }

  deleteNote(id) {
    return this.update((data) => {
      const index = data.notes.findIndex((item) => item.id === id)
      if (index < 0) throw new VaultError('NOT_FOUND', '메모를 찾을 수 없어요')
      data.notes.splice(index, 1)
    })
  }

  // 작성 중에 잠기면 입력하던 내용을 암호화 파일 안에 보관한다.
  saveDraft(draft) {
    return this.update((data) => {
      const text = (name) => String(draft?.[name] ?? '').slice(0, LIMITS[name])
      data.draft = draft && {
        id: draft.id ? String(draft.id) : null,
        title: text('title'),
        category: text('category'),
        body: text('body'),
      }
    })
  }

  // 임시 파일에 다 쓴 뒤 교체해서, 도중에 꺼져도 기존 파일이 남는다.
  async write(text) {
    await fs.mkdir(this.backupDir, { recursive: true })
    const temp = `${this.file}.tmp`
    const handle = await fs.open(temp, 'w', 0o600)
    try {
      await handle.writeFile(text)
      await handle.sync()
    } finally {
      await handle.close()
    }
    const backups = await this.listBackups()
    const last = Number(backups.at(-1)?.match(/^notes-(\d+)/)?.[1] ?? 0)
    const stamp = String(Math.max(Date.now(), last + 1)).padStart(15, '0')
    await fs.copyFile(this.file, path.join(this.backupDir, `notes-${stamp}.wnotes`)).catch((error) => {
      if (error.code !== 'ENOENT') throw error
    })
    await this.replace(temp)
    for (const name of (await this.listBackups()).slice(0, -BACKUP_LIMIT)) {
      await fs.rm(path.join(this.backupDir, name), { force: true }).catch(() => {})
    }
  }

  // Windows에서는 백신이 파일을 잠깐 잡고 있을 수 있어 몇 번 다시 시도한다.
  async replace(temp) {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await fs.rename(temp, this.file)
      } catch (error) {
        if (attempt >= 5 || !['EPERM', 'EACCES', 'EBUSY'].includes(error.code)) throw error
        await new Promise((resolve) => setTimeout(resolve, 100 * (attempt + 1)))
      }
    }
  }
}

module.exports = { Vault, VaultError }
