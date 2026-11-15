import { describe, expect, it } from 'vitest'
import { assetPackProblems, tempPacks, type AssetPack } from './assetPacks'
import packsJson from '../../public/assets/packs.json'

const pack = (key: string, status: AssetPack['status'] = 'temp'): AssetPack => ({
  key, name: key, author: 'a', source: 'https://x', license: 'CC0 1.0', licenseUrl: 'https://y', status,
})

describe('asset packs', () => {
  it('flags unlisted folders, missing folders, duplicates and bad statuses', () => {
    expect(assetPackProblems([pack('a'), pack('b')], ['a', 'b'])).toEqual([])
    expect(assetPackProblems([pack('a'), pack('a')], ['a'])).toEqual(['duplicate pack key "a"'])
    expect(assetPackProblems([pack('a')], ['a', 'c'])).toEqual(['folder public/assets/c/ is not listed in packs.json'])
    expect(assetPackProblems([pack('a')], [])[0]).toMatch(/no folder/)
    expect(assetPackProblems([{ ...pack('a'), status: 'ok' as never }], ['a'])[0]).toMatch(/unknown status/)
  })

  it('only approved packs may ship', () => {
    expect(tempPacks([pack('a'), pack('b', 'approved')]).map((p) => p.key)).toEqual(['a'])
  })

  it('packs.json matches public/assets/, and every pack folder has a license file', () => {
    const licenses = Object.keys(import.meta.glob('../../public/assets/*/{LICENSE,License}.txt'))
    const folders = licenses.map((f) => f.replace(/^.*public\/assets\//, '').replace(/\/[^/]+$/, ''))
    expect(assetPackProblems(packsJson as AssetPack[], [...new Set(folders)])).toEqual([])
  })
})
