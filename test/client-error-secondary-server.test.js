'use strict'

const { describe, test } = require('node:test')
const { connect } = require('node:net')
const dns = require('node:dns').promises
const Fastify = require('..')

function sendMalformedRequest ({ address, port }) {
  return new Promise((resolve, reject) => {
    let response = ''
    const socket = connect(port, address)
    socket.setEncoding('utf8')
    socket.on('data', (chunk) => { response += chunk })
    socket.on('error', reject)
    socket.on('close', () => resolve(response))
    socket.write('NOT HTTP\r\n\r\n')
  })
}

describe('client errors on both servers', async () => {
  const localAddresses = await dns.lookup('localhost', { all: true })
  const skip = localAddresses.length === 1 && 'requires both IPv4 and IPv6'

  await test('custom clientErrorHandler is called on IPv4 and IPv6', { skip }, async t => {
    t.plan(7)

    const fastify = Fastify({
      clientErrorHandler (err, socket) {
        t.assert.strictEqual(this, fastify)
        t.assert.strictEqual(err.code, 'HPE_INVALID_METHOD')
        socket.end('HTTP/1.1 400 Bad Request\r\nContent-Length: 6\r\n\r\ncustom')
      }
    })

    await fastify.listen({ port: 0 })
    t.after(() => fastify.close())

    const addresses = fastify.addresses()
    t.assert.strictEqual(addresses.length, 2)
    for (const address of addresses) {
      t.assert.match(await sendMalformedRequest(address), /custom$/)
    }
  })

  await test('default clientErrorHandler is used on IPv4 and IPv6', { skip }, async t => {
    t.plan(3)

    const fastify = Fastify()

    await fastify.listen({ port: 0 })
    t.after(() => fastify.close())

    const addresses = fastify.addresses()
    t.assert.strictEqual(addresses.length, 2)
    for (const address of addresses) {
      const response = await sendMalformedRequest(address)
      t.assert.deepStrictEqual(JSON.parse(response.split('\r\n\r\n')[1] || '{}'), {
        error: 'Bad Request',
        message: 'Client Error',
        statusCode: 400
      })
    }
  })
})
