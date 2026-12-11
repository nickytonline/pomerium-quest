import { MCP_PATH, TOWER_PATH } from '../game/owl.ts'
import type { OwlCall } from '../game/perch.ts'

/** Which MCP endpoint on the Aviary's host answers each request: skills come from the Scribe's Tower. */
const PATHS: Record<OwlCall['method'], string> = {
  'tools/list': MCP_PATH,
  'tools/call': MCP_PATH,
  'skills/list': TOWER_PATH,
  'skills/get': TOWER_PATH,
  'resources/read': TOWER_PATH,
}

/** The endpoint path and the JSON-RPC message the owl carries for one call. */
export function owlTarget(call: OwlCall) {
  const base = { jsonrpc: '2.0', id: 1, method: call.method } as const

  switch (call.method) {
    case 'tools/call':
      return {
        path: PATHS[call.method],
        rpc: { ...base, params: { name: call.tool, arguments: call.args ?? {} } },
      }
    case 'skills/get':
    case 'resources/read':
      return { path: PATHS[call.method], rpc: { ...base, params: { uri: call.uri } } }
    case 'skills/list':
      return { path: PATHS[call.method], rpc: { ...base, params: {} } }
    case 'tools/list':
      return { path: PATHS[call.method], rpc: base }
  }
}
