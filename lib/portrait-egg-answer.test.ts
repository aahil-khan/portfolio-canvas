import assert from 'node:assert/strict'
import { test } from 'node:test'

import { ANSWER_MAX, answerMatches, answerOf, squash } from './portrait-egg-answer.ts'

test('squash forgives case, punctuation and doubled letters', () => {
  assert.equal(squash('  AaLoo! '), 'alo')
  assert.equal(squash('aalu'), 'alu')
  assert.equal(squash('ALLOO'), 'alo')
})

test('an answer matches any accepted spelling, as squash reads both', () => {
  const accepted = ['aloo', 'aalu']
  for (const a of ['aloo', 'Aloo!', 'aaloo', 'alu', 'AALU']) assert.ok(answerMatches(a, accepted), a)
  for (const a of ['', '!!!', 'potato', 'al', 'aloe']) assert.ok(!answerMatches(a, accepted), a)
})

test('nothing but a short string against a list can match', () => {
  assert.ok(!answerMatches(undefined, ['aloo']))
  assert.ok(!answerMatches(['aloo'], ['aloo']))
  assert.ok(!answerMatches('aloo', 'aloo'))
  assert.ok(!answerMatches('aloo', undefined))
  assert.ok(!answerMatches('a'.repeat(ANSWER_MAX) + 'loo', ['aloo']))
  // an accepted entry that squashes to nothing never matches an empty answer
  assert.ok(!answerMatches('?', ['!']))
})

test('the body is {"answer": "…"} and nothing else', () => {
  assert.equal(answerOf('{"answer":"aloo"}'), 'aloo')
  assert.equal(answerOf('{"answer":3}'), null)
  assert.equal(answerOf('aloo'), null)
  assert.equal(answerOf('null'), null)
  assert.equal(answerOf(JSON.stringify({ answer: 'x'.repeat(ANSWER_MAX * 4) })), null)
})
