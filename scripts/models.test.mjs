import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parsePreferences, resolveModel, supportedEffort } from '../src/models.ts'

const first = { id: 'a', efforts: ['low', 'high'], defaultEffort: 'low', default: true }
const second = { id: 'b', efforts: ['medium', 'high'], defaultEffort: 'medium' }
const models = [first, second]
const preferences = { id: 'b', efforts: { a: 'high', b: 'medium' } }

test('upgrades the original single selection and remembers effort by model', () => {
  const old = parsePreferences('{"id":"a","effort":"high"}')
  assert.deepEqual(resolveModel(models, old), { model: first, effort: 'high' })
  const saved = parsePreferences(JSON.stringify(preferences))
  assert.deepEqual(resolveModel(models, saved), { model: second, effort: 'medium' })
  assert.deepEqual(resolveModel(models, { ...saved, id: 'a' }), { model: first, effort: 'high' })
})

test('chat or project choices take priority without leaking into another model', () => {
  const chosen = { model: 'a', effort: 'low' }
  assert.deepEqual(resolveModel(models, preferences, chosen), { model: first, effort: 'low' })
  assert.deepEqual(resolveModel([second], preferences, chosen), { model: second, effort: 'medium' })
  assert.deepEqual(resolveModel(models, preferences, chosen), { model: first, effort: 'low' })
})

test('empty catalogs, invalid efforts and models without controls are safe', () => {
  assert.equal(resolveModel([], preferences).model, undefined)
  assert.equal(resolveModel([first], preferences).effort, 'low')
  assert.equal(supportedEffort(second, 'low'), 'medium')
  assert.equal(supportedEffort({ ...second, defaultEffort: 'low' }), 'medium')
  assert.equal(supportedEffort({ ...second, efforts: [] }, 'high'), undefined)
  assert.deepEqual(parsePreferences('{"id":true,"efforts":{"a":42}}').efforts, {})
})
