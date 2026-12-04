import { createServerFn } from '@tanstack/react-start'
import { Effect } from 'effect'
import { QuestConfig } from './config.ts'
import { runtime } from './runtime.ts'

/** The Aviary's public origin as the server knows it, so the browser shows the URL the owl really calls. */
export const getAviaryOrigin = createServerFn().handler(() =>
  runtime.runPromise(
    Effect.gen(function* () {
      const config = yield* QuestConfig

      return config.aviaryOrigin
    }),
  ),
)
