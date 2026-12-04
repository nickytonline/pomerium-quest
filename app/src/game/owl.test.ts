import { describe, expect, it } from 'vitest'
import { aviaryOrigin, setAviaryOrigin } from './owl.ts'

describe('aviaryOrigin', () => {
  it('swaps the first label of the game host when nothing is configured', () => {
    expect(aviaryOrigin('https://game.localhost.pomerium.io')).toBe('https://aviary.localhost.pomerium.io')
    expect(aviaryOrigin('https://game.example.dev:8443')).toBe('https://aviary.example.dev:8443')
  })

  it('uses the configured origin when the server has one, whatever the game host is called', () => {
    setAviaryOrigin('https://quest-aviary.example.dev')

    expect(aviaryOrigin('https://quest-game.example.dev')).toBe('https://quest-aviary.example.dev')
  })
})
