import assert from 'node:assert/strict'
import test from 'node:test'
import { searchNotes, splitMatches } from '../renderer/search.mjs'

const notes = [
  { title: '운영 배포 순서', category: '서버', body: 'Jenkins 실행' },
  { title: '자주 쓰는 쿼리', category: 'DB', body: 'SELECT 1' },
  { title: '백업', category: 'DB', body: '배포 전에 실행' },
]
const titles = (query) => searchNotes(notes, query).map((note) => note.title)

test('제목, 카테고리, 본문에서 찾는다', () => {
  assert.deepEqual(titles('배포'), ['운영 배포 순서', '백업'])
  assert.deepEqual(titles('db'), ['백업', '자주 쓰는 쿼리'])
  assert.deepEqual(titles('jenkins'), ['운영 배포 순서'])
})

test('낱말이 여러 개면 모두 있는 것만 찾는다', () => {
  assert.deepEqual(titles('배포 db'), ['백업'])
  assert.deepEqual(titles('없는말'), [])
  assert.equal(titles('  ').length, 3)
})

test('일치하는 글자를 나눈다', () => {
  assert.deepEqual(splitMatches('a(b) A', 'a'), [
    { text: 'a', match: true }, { text: '(b) ', match: false }, { text: 'A', match: true },
  ])
  assert.deepEqual(splitMatches('a(b)', '(b'), [
    { text: 'a', match: false }, { text: '(b', match: true }, { text: ')', match: false },
  ])
})
