const collator = new Intl.Collator('ko', { numeric: true })

export function toTerms(query) {
  return query.toLowerCase().split(/\s+/).filter(Boolean)
}

// 띄어쓰기로 나눈 낱말이 제목, 카테고리, 본문 어딘가에 모두 있으면 찾는다.
export function searchNotes(notes, query) {
  const terms = toTerms(query)
  return notes
    .filter((note) => {
      const text = `${note.title}\n${note.category}\n${note.body}`.toLowerCase()
      return terms.every((term) => text.includes(term))
    })
    .sort((a, b) => collator.compare(a.category, b.category) || collator.compare(a.title, b.title))
}

export function splitMatches(text, query) {
  const terms = toTerms(query).sort((a, b) => b.length - a.length)
  if (!terms.length) return [{ text, match: false }]
  const escaped = terms.map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  return text
    .split(new RegExp(`(${escaped.join('|')})`, 'gi'))
    .map((part, i) => ({ text: part, match: i % 2 === 1 }))
    .filter((part) => part.text)
}
