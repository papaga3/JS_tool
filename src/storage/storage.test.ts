import { describe, expect, it } from 'vitest'
import { createMemoryStore, createWebStorageStore } from './store'
import { SHEET_SLOT, defaultSheet, loadSheet, readSheet, saveSheet } from './sheetSave'

/** Minimal in-memory implementation of the Web Storage API. */
function fakeStorage(): Storage {
  const m = new Map<string, string>()
  return {
    get length() {
      return m.size
    },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
  }
}

describe('web storage store', () => {
  it('round-trips JSON under a prefix and lists only its own slots', async () => {
    const storage = fakeStorage()
    storage.setItem('unrelated', 'x')
    const store = createWebStorageStore(storage)
    await store.save('a', { n: 1 })
    expect(await store.load('a')).toEqual({ n: 1 })
    expect(await store.list()).toEqual(['a'])
    await store.remove('a')
    expect(await store.load('a')).toBeNull()
  })
  it('treats corrupt JSON as no save', async () => {
    const storage = fakeStorage()
    storage.setItem('solo-heroes:a', '{oops')
    expect(await createWebStorageStore(storage).load('a')).toBeNull()
  })
})

describe('sheet save', () => {
  it('round-trips the sheet', async () => {
    const store = createMemoryStore()
    const sheet = defaultSheet()
    sheet.character.name = 'Aldric'
    sheet.character.scores.str = 16
    sheet.character.specialists = [{ id: '1', key: 'porter' }]
    sheet.modSystem = 'basicFantasy'
    await saveSheet(store, sheet)
    expect(await loadSheet(store)).toEqual(sheet)
  })
  it('returns null when nothing is saved', async () => {
    expect(await loadSheet(createMemoryStore())).toBeNull()
  })
  it('fills fields missing from old saves with defaults and drops mistyped ones', async () => {
    const store = createMemoryStore()
    await store.save(SHEET_SLOT, {
      version: 1,
      savedAt: '',
      data: { character: { name: 'Old', moneyCp: 'lots', scores: { str: 12 } } },
    })
    const sheet = await loadSheet(store)
    expect(sheet?.character.name).toBe('Old')
    expect(sheet?.character.moneyCp).toBe(0)
    expect(sheet?.character.specialists).toEqual([])
    expect(sheet?.character.scores).toEqual({ str: 12, dex: null, con: null, int: null, wis: null, cha: null })
    expect(sheet?.modSystem).toBe('scarletHeroes')
  })
  it('ignores saves from a newer version or with no envelope', () => {
    expect(readSheet({ version: 99, savedAt: '', data: {} })).toBeNull()
    expect(readSheet({ name: 'raw character' })).toBeNull()
  })
})
