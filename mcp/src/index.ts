// The Aviary: the MCP server chapter two's owl talks to, built from
// https://github.com/nickytonline/mcp-typescript-template. Pomerium serves it at one route, whose
// policy decides which owls get in and which tools they may call; nothing else can reach it.
import { toNodeHandler } from '@modelcontextprotocol/node'
import { McpServer, createMcpHandler } from '@modelcontextprotocol/server'
import express from 'express'
import { fileURLToPath } from 'node:url'
import { nodeSkillFiles } from '@modelcontextprotocol/server/ext/skills/node'
import { MCP_PATH, TOWER_PATH } from '../../app/src/game/owl.ts'
import { getConfig } from './config.ts'
import { pomeriumVerifier } from './identity.ts'
import { logger } from './logger.ts'
import { keycloakGrant } from './oracle.ts'
import { loadShelf, registerSkills } from './skills.ts'
import { registerTools } from './tools.ts'

const config = getConfig()
const verify = pomeriumVerifier(config)
const grant = keycloakGrant(config)
const shelf = await loadShelf(nodeSkillFiles(fileURLToPath(new URL('../skills/', import.meta.url))))

// The factory runs fresh for every request, so each one gets tools bound to whoever Pomerium says sent it.
const handler = createMcpHandler(
  async ({ requestInfo }) => {
    const server = new McpServer({ name: config.SERVER_NAME, version: config.SERVER_VERSION })
    registerTools(server, await verify(requestInfo?.headers ?? new Headers()), grant)

    return server
  },
  { onerror: (error) => logger.error({ error: error.message }, 'error handling MCP request') },
)

// The Scribe's Tower is a second MCP server in the same process, with its own route and policy.
const towerHandler = createMcpHandler(
  async ({ requestInfo }) => {
    const server = new McpServer({ name: `${config.SERVER_NAME}-tower`, version: config.SERVER_VERSION })
    registerSkills(server, shelf, await verify(requestInfo?.headers ?? new Headers()))

    return server
  },
  { onerror: (error) => logger.error({ error: error.message }, 'error handling Scribe request') },
)

const adapt = (mcp: typeof handler) =>
  toNodeHandler(mcp, {
    onerror: (error) => logger.error({ error: error.message }, 'error adapting MCP request for Node'),
  })

const nodeHandler = adapt(handler)
const towerNodeHandler = adapt(towerHandler)

const app = express()

app.use(express.json())

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' })
})

const serve = (path: string, nodeHandler: ReturnType<typeof adapt>) => {
  app.all(path, (req, res) => {
    nodeHandler(req, res, req.body).catch((error: Error) => {
      logger.error({ error: error.message }, 'unhandled error serving MCP request')

      if (res.headersSent) {
        res.end()

        return
      }

      res
        .status(500)
        .json({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal server error' }, id: null })
    })
  })
}

serve(MCP_PATH, nodeHandler)

serve(TOWER_PATH, towerNodeHandler)

const shutDown = () => {
  logger.info('shutting down')
  void Promise.all([handler.close(), towerHandler.close()]).finally(() => process.exit(0))
}

process.on('SIGTERM', shutDown)

process.on('SIGINT', shutDown)

app.listen(config.PORT, () => {
  logger.info(`${config.SERVER_NAME} listening on port ${config.PORT}`)
})
