import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { decrypt, deriveKey, parseFile } from '../src/crypto.js'

const { Vault } = createRequire(import.meta.url)('../../electron/vault.cjs')
const PASSWORD = '테스트-password-1'

test('PC가 내보낸 파일을 같은 비밀번호로 연다', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'worknotes-'))
  t.after(() => fs.rm(dir, { recursive: true, force: true }))
  const vault = new Vault(dir)
  await vault.create(PASSWORD)
  await vault.saveNote({ title: '운영 배포', category: '서버', body: '한글 내용 😀' })
  await vault.saveDraft({ id: null, title: '쓰던 것', category: '', body: '' })
  const file = parseFile(await vault.export())

  const data = await decrypt(await deriveKey(PASSWORD.normalize('NFD'), file.salt), file)
  assert.equal(data.notes[0].body, '한글 내용 😀')
  assert.ok(data.savedAt)
  assert.equal('draft' in data, false)
  assert.equal(await decrypt(await deriveKey('wrong-password', file.salt), file), null)
})

test('다른 파일은 거부한다', () => {
  for (const text of ['', '{}', '<html>', '{"format":"worknotes","version":1}']) {
    assert.throws(() => parseFile(text), /업무 메모 파일이 아니에요/)
  }
})
