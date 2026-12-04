import { describe, expect, it } from 'vitest'
import { aviaryOrigin, setAviaryOrigin } from './owl.ts'

describe('aviaryOrigin', () => {
  it('says so when the configured origin has not been loaded', () => {
    expect(() => aviaryOrigin()).toThrow('not loaded')
  })

  it('returns the origin the server was configured with', () => {
    setAviaryOrigin('https://quest-aviary.example.dev')

    expect(aviaryOrigin()).toBe('https://quest-aviary.example.dev')
  })
})
