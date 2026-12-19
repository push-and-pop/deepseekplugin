/** Small HTTP helpers shared by the plugin's owner-only management routes. */

export function sendJson(res, status, payload) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'referrer-policy': 'no-referrer',
    'x-content-type-options': 'nosniff',
  })
  res.end(JSON.stringify(payload))
}

/** Read a small JSON object body. Undefined means invalid or absent. */
export async function readJsonBody(req, limit = 32 * 1024) {
  if (req.headers['content-type']?.split(';')[0]?.trim().toLowerCase() !== 'application/json') return undefined
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.byteLength
    if (size > limit) {
      req.resume()
      return undefined
    }
    chunks.push(chunk)
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? value : undefined
  } catch {
    return undefined
  }
}

/** Browser-origin checks for the local Tailscale management routes. */
export function isLocalLoopbackRequest(req) {
  const host = req.headers.host
  if (host === undefined || req.headers.forwarded !== undefined || req.headers['x-forwarded-host'] !== undefined) return false
  try {
    const url = new URL(`http://${host}`)
    return ['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname)
      && ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '')
  } catch {
    return false
  }
}

/** Require an authenticated owner and a loopback-local browser request. */
export function requireLocalOwner(req, res, peer) {
  if (peer?.principal.kind !== 'owner' || !isLocalLoopbackRequest(req)) {
    sendJson(res, 403, { state: 'error', code: 'forbidden' })
    return false
  }
  return true
}
