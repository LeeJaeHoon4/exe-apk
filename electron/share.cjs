const { makeTargets, page, startServer } = require('./server.cjs')

// 폰으로 보내기 화면이 열려 있는 동안만 암호화된 메모 파일을 내준다.
// 폰이 받았다고 알리면 주소를 바로 닫는다.
class Share {
  constructor({ onStatus, port }) {
    Object.assign(this, { onStatus, port, server: null })
  }

  async start(file) {
    await this.stop()
    const body = Buffer.from(file)
    const starting = startServer({
      prefix: '/sync',
      port: this.port,
      routes: {
        '': (req, res) => {
          // 폰 카메라나 브라우저로 연 경우에는 파일 대신 안내를 보여준다.
          if (req.headers['x-worknotes'] !== '1') {
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
            res.end(page('업무 메모 앱으로 찍으세요', '폰의 업무 메모 앱에서 메모 가져오기를 누르고<br>PC 화면의 QR을 찍으면 돼요.'))
            return
          }
          this.onStatus('sending')
          res.on('close', () => {
            if (!res.writableFinished && this.server === starting) this.onStatus('failed')
          })
          res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Length': body.length })
          res.end(body)
        },
        '/done': (_req, res) => {
          if (this.server !== starting) return res.writeHead(404).end()
          res.on('finish', () => this.stop())
          res.writeHead(204).end()
          this.onStatus('done')
        },
      },
    })
    this.server = starting
    try {
      return await makeTargets(await starting)
    } catch (error) {
      if (this.server === starting) await this.stop()
      throw error
    }
  }

  async stop() {
    const { server } = this
    this.server = null
    await server?.then((item) => item.close(), () => {})
  }
}

module.exports = { Share }
