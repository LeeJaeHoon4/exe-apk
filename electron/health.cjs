const { randomUUID } = require('node:crypto')
const fs = require('node:fs/promises')
const path = require('node:path')
const { makeTargets, page, startServer } = require('./server.cjs')

async function checkStorage(dir) {
  const file = path.join(dir, `health-${randomUUID()}.tmp`)
  try {
    await fs.mkdir(dir, { recursive: true })
    await fs.writeFile(file, 'ok')
    const ok = (await fs.readFile(file, 'utf8')) === 'ok'
    return { ok, message: ok ? '정상' : '저장한 내용이 달라요' }
  } catch (error) {
    return { ok: false, message: `저장할 수 없어요 (${error.code ?? error.message})` }
  } finally {
    await fs.rm(file, { force: true }).catch(() => {})
  }
}

// 상태 점검 화면이 열려 있는 동안만 폰의 접속을 받는다.
class Health {
  constructor({ dir, version, onPhone }) {
    Object.assign(this, { dir, version, onPhone, phone: null, server: null })
  }

  start() {
    this.server ??= startServer({
      routes: {
        '': (_req, res, ip) => {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
          res.end(page('✓ 연결 성공', 'PC와 폰이 같은 와이파이에서 통신돼요.<br>PC 화면도 확인해 보세요.'))
          this.phone = { ip, time: Date.now() }
          this.onPhone(this.phone)
        },
      },
    }).catch((error) => {
      this.server = null
      throw error
    })
    return this.server
  }

  async stop() {
    const { server } = this
    this.server = null
    this.phone = null
    await server?.then((item) => item.close(), () => {})
  }

  async checkNetwork() {
    try {
      const server = await this.start()
      const targets = await makeTargets(server)
      return targets.length
        ? { ok: true, message: `준비됨 (포트 ${server.port})`, targets }
        : { ok: false, message: '와이파이나 랜선 연결을 찾을 수 없어요', targets }
    } catch (error) {
      return { ok: false, message: `서버를 열 수 없어요 (${error.code ?? error.message})`, targets: [] }
    }
  }

  async check() {
    const [storage, network] = await Promise.all([checkStorage(this.dir), this.checkNetwork()])
    return { version: this.version, storage, network, phone: this.phone }
  }
}

module.exports = { Health }
