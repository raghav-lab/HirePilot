import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import fs from 'node:fs'
import http from 'node:http'
import https from 'node:https'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const root = path.resolve(new URL('..', import.meta.url).pathname)
const extension = path.join(root, 'extension')
let dashboardOrigin
const employerOrigin = 'https://jobs.lever.co'
const jobPath = '/mock/123/apply'
const profile = { name: 'QA User', email: 'qa@example.org' }
const chromeCandidates = [
  process.argv[2],
  process.env.CHROME_BIN,
  '/Applications/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser'
].filter(Boolean)
const chromePath = chromeCandidates.find(file => fs.existsSync(file))
assert.ok(chromePath, 'Set CHROME_BIN to Chromium or Chrome for Testing to run this extension integration check.')

class DevTools {
  constructor(socket) {
    this.socket = socket
    this.sequence = 0
    this.pending = new Map()
    this.listeners = new Map()
    socket.addEventListener('message', event => {
      const message = JSON.parse(event.data)
      if (message.id) {
        const pending = this.pending.get(message.id)
        if (!pending) return
        this.pending.delete(message.id)
        clearTimeout(pending.timer)
        if (message.error) pending.reject(Error(message.error.message))
        else pending.resolve(message.result)
        return
      }
      const handlers = this.listeners.get(message.method) || []
      for (const handler of handlers) handler(message.params, message.sessionId)
    })
  }

  on(method, handler) {
    const handlers = this.listeners.get(method) || []
    handlers.push(handler)
    this.listeners.set(method, handlers)
  }

  send(method, params = {}, sessionId) {
    const id = ++this.sequence
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(Error('Chrome DevTools timed out on ' + method))
      }, 15000)
      this.pending.set(id, { resolve, reject, timer })
      this.socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }))
    })
  }
}

async function until(fn, message, timeout = 20000) {
  const end = Date.now() + timeout
  while (Date.now() < end) {
    const value = await fn()
    if (value) return value
    await delay(100)
  }
  throw Error(message)
}

async function listen(server, port, host = '127.0.0.1') {
  server.listen(port, host)
  await once(server, 'listening')
  return server.address().port
}

async function main() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'hirepilot-chrome-'))
  const profileDir = path.join(temp, 'chrome-profile')
  const keyFile = path.join(temp, 'key.pem')
  const certFile = path.join(temp, 'cert.pem')
  const pdfFile = path.join(temp, 'synthetic-resume.pdf')
  const appFile = path.join(temp, 'dashboard.html')
  fs.writeFileSync(pdfFile, '%PDF-1.7\nsynthetic HirePilot Chrome integration fixture\n%%EOF\n')
  fs.writeFileSync(appFile, '<!doctype html><meta charset="utf-8"><title>HirePilot Chrome test fixture</title><input id="batchCV" type="file" accept="application/pdf">')

  const cert = spawnSync('openssl', [
    'req', '-x509', '-nodes', '-newkey', 'rsa:2048', '-keyout', keyFile,
    '-out', certFile, '-days', '1', '-subj', '/CN=jobs.lever.co',
    '-addext', 'subjectAltName=DNS:jobs.lever.co'
  ], { stdio: 'ignore' })
  assert.equal(cert.status, 0, 'Could not create the temporary fixture certificate with openssl.')

  let submissions = 0
  let attachmentSeen = false
  let profileFieldsSeen = false
  const dashboardServer = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
    fs.createReadStream(appFile).pipe(res)
  })
  const dashboardPort = await listen(dashboardServer, 0)
  dashboardOrigin = `http://127.0.0.1:${dashboardPort}`
  const testExtension = path.join(temp, 'extension')
  fs.cpSync(extension, testExtension, { recursive: true })
  const manifestFile = path.join(testExtension, 'manifest.json')
  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'))
  manifest.host_permissions.push(dashboardOrigin + '/*')
  manifest.content_scripts[0].matches.push(dashboardOrigin + '/*')
  fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2) + '\n')
  const backgroundFile = path.join(testExtension, 'background.js')
  const background = fs.readFileSync(backgroundFile, 'utf8')
  assert.ok(background.includes("'http://127.0.0.1:9031'"), 'Extension local-origin allowlist changed; update this isolated fixture explicitly.')
  fs.writeFileSync(backgroundFile, background.replace("'http://127.0.0.1:9031'", JSON.stringify(dashboardOrigin)))

  const employerServer = https.createServer({ key: fs.readFileSync(keyFile), cert: fs.readFileSync(certFile) }, (req, res) => {
    if (req.url !== jobPath) {
      res.writeHead(404).end()
      return
    }
    if (req.method === 'GET') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
      res.end(`<!doctype html><meta charset="utf-8"><title>Synthetic employer form</title>
        <form method="post" enctype="multipart/form-data" action="${jobPath}">
          <label>Name <input name="name" required></label>
          <label>Email <input type="email" name="email" required></label>
          <label>Resume <input type="file" name="resume" aria-label="Resume" required></label>
          <button type="submit">Submit application</button>
        </form>`)
      return
    }
    if (req.method !== 'POST') {
      res.writeHead(405).end()
      return
    }
    const chunks = []
    req.on('data', chunk => chunks.push(chunk))
    req.on('end', () => {
      submissions++
      const body = Buffer.concat(chunks)
      const bodyText = body.toString('latin1')
      profileFieldsSeen = bodyText.includes(profile.name) && bodyText.includes(profile.email)
      attachmentSeen = bodyText.includes('%PDF-1.7')
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
      res.end('<!doctype html><meta charset="utf-8"><main>We received your application. Application ID: QA-12345</main>')
    })
  })
  const employerPort = await listen(employerServer, 0)

  const browser = spawn(chromePath, [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    '--disable-background-networking', '--disable-component-update', '--disable-sync',
    '--disable-default-apps', '--no-first-run', '--no-default-browser-check',
    '--ignore-certificate-errors', '--remote-debugging-port=0',
    `--user-data-dir=${profileDir}`,
    `--disable-extensions-except=${testExtension}`, `--load-extension=${testExtension}`,
    `--host-resolver-rules=MAP jobs.lever.co 127.0.0.1:${employerPort}`,
    ...(process.env.HP_CHROME_DEBUG === '1' ? ['--enable-logging=stderr'] : []),
    'about:blank'
  ], { stdio: process.env.HP_CHROME_DEBUG === '1' ? ['ignore', 'ignore', 'inherit'] : 'ignore' })

  let devtools
  try {
    const activePortFile = path.join(profileDir, 'DevToolsActivePort')
    await until(() => fs.existsSync(activePortFile), 'Chrome did not expose a DevTools endpoint.')
    const [port, browserPath] = fs.readFileSync(activePortFile, 'utf8').trim().split('\n')
    const socket = new WebSocket(`ws://127.0.0.1:${port}${browserPath}`)
    await once(socket, 'open')
    devtools = new DevTools(socket)
    console.log('Chrome started in an isolated profile.')

    const blockedOrigins = new Set()
    devtools.on('Target.attachedToTarget', ({ sessionId, targetInfo }) => {
      const start = async () => {
        await devtools.send('Runtime.enable', {}, sessionId)
        if (targetInfo.type === 'page') {
          await devtools.send('Page.enable', {}, sessionId)
          if (!targetInfo.url.startsWith('chrome://')) await devtools.send('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] }, sessionId)
        }
        await devtools.send('Runtime.runIfWaitingForDebugger', {}, sessionId)
      }
      start().catch(() => {})
    })
    devtools.on('Fetch.requestPaused', ({ requestId, request }, sessionId) => {
      let allowed = false
      try {
        const url = new URL(request.url)
        allowed = (url.origin === dashboardOrigin) || (url.origin === employerOrigin)
        if (!allowed) blockedOrigins.add(url.origin)
      } catch {
        blockedOrigins.add('invalid URL')
      }
      devtools.send(allowed ? 'Fetch.continueRequest' : 'Fetch.failRequest', allowed
        ? { requestId }
        : { requestId, errorReason: 'BlockedByClient' }, sessionId).catch(() => {})
    })
    devtools.on('Page.javascriptDialogOpening', (_params, sessionId) => {
      devtools.send('Page.handleJavaScriptDialog', { accept: true }, sessionId).catch(() => {})
    })

    await devtools.send('Target.setDiscoverTargets', { discover: true })
    const { targetId } = await devtools.send('Target.createTarget', { url: 'about:blank' })
    const { sessionId } = await devtools.send('Target.attachToTarget', { targetId, flatten: true })
    await devtools.send('Runtime.enable', {}, sessionId)
    await devtools.send('Page.enable', {}, sessionId)
    await devtools.send('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] }, sessionId)
    await devtools.send('Page.navigate', { url: dashboardOrigin + '/' }, sessionId)
    await until(async () => {
      const { result } = await devtools.send('Runtime.evaluate', { expression: 'location.href', returnByValue: true }, sessionId)
      return result.value === dashboardOrigin + '/' ? true : false
    }, 'Dashboard fixture navigation did not complete.')
    console.log('Loopback dashboard fixture opened.')
    await until(async () => {
      const { result } = await devtools.send('Runtime.evaluate', {
        expression: '({installed:document.documentElement.dataset.hpInstalled,pair:document.documentElement.dataset.hpPair})',
        returnByValue: true
      }, sessionId)
      return result?.value?.installed === '0.8' && result.value.pair === '1' ? true : false
    }, 'HirePilot content script did not load on the isolated dashboard fixture.', 8000).catch(async error => {
      const { targetInfos } = await devtools.send('Target.getTargets')
      const extensionTargets = targetInfos.filter(target => target.url.startsWith('chrome-extension://')).map(target => `${target.type}:${new URL(target.url).pathname}`).join(', ')
      throw Error(error.message + (extensionTargets ? ` Chrome extension targets: ${extensionTargets}` : ' No Chrome extension targets appeared.'))
    })
    console.log('HirePilot extension content script loaded.')
    await devtools.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true })

    await devtools.send('DOM.enable', {}, sessionId)
    const { root: doc } = await devtools.send('DOM.getDocument', {}, sessionId)
    const { nodeId } = await devtools.send('DOM.querySelector', { nodeId: doc.nodeId, selector: '#batchCV' }, sessionId)
    assert.ok(nodeId, 'Dashboard fixture PDF input was not found.')
    await devtools.send('DOM.setFileInputFiles', { nodeId, files: [pdfFile] }, sessionId)

    const callSource = `window.hpTestCall = (cmd, data = {}) => new Promise((resolve, reject) => {
      const id = crypto.randomUUID();
      const value = { id, cmd, email: ${JSON.stringify(profile.email)}, items: [], limit: 2, ...data };
      const finish = event => {
        const raw = document.documentElement.dataset.hpBatchReply;
        if (!raw) return;
        const result = JSON.parse(raw);
        if (result.id !== id) return;
        document.removeEventListener('hp-batch-result', finish);
        resolve(result.response);
      };
      const timeout = setTimeout(() => { document.removeEventListener('hp-batch-result', finish); reject(Error('fixture bridge timed out')); }, 12000);
      document.addEventListener('hp-batch-result', event => { finish(event); clearTimeout(timeout); }, { once: true });
      document.documentElement.dataset.hpBatch = JSON.stringify(value);
      document.dispatchEvent(new Event('hp-batch'));
      delete document.documentElement.dataset.hpBatch;
    });`
    await devtools.send('Runtime.evaluate', { expression: callSource }, sessionId)
    const call = async (cmd, data = {}) => {
      const { result, exceptionDetails } = await devtools.send('Runtime.evaluate', {
        expression: `hpTestCall(${JSON.stringify(cmd)}, ${JSON.stringify(data)})`,
        awaitPromise: true,
        returnByValue: true
      }, sessionId)
      assert.equal(exceptionDetails, undefined, 'Dashboard bridge call failed.')
      return result.value
    }

    const firstId = crypto.randomUUID()
    const job = { id: firstId, url: employerOrigin + jobPath, title: 'Synthetic QA role' }
    const unpaired = await call('start', { items: [job], limit: 2 })
    assert.match(unpaired.error || '', /Pair this profile first/)
    assert.equal(submissions, 0, 'Unpaired queue request reached the employer fixture.')

    const paired = await call('pair', { profile })
    assert.equal(paired.paired, true, 'Synthetic profile could not pair through the Chrome content bridge.')
    console.log('Synthetic profile pairing completed.')
    const accepted = await call('start', { items: [job], limit: 2 })
    assert.equal(accepted.ok, true, 'Approved synthetic job was not accepted into the Chrome queue.')

    const receipt = await until(async () => {
      const status = await call('status')
      const item = status.items?.[0]
      if (item?.state === 'receipt') return item
      if (item?.state === 'unknown' && !item.reason?.startsWith('Dispatch started.')) throw Error('Chrome left the controlled form in an unknown state: ' + item.reason)
      return false
    }, 'The real Chrome extension did not reach the synthetic employer receipt.')
    assert.equal(receipt.receipt, 'QA-12345')
    assert.equal(submissions, 1, 'The controlled employer fixture should receive exactly one submission.')
    assert.equal(profileFieldsSeen, true, 'The controlled fixture did not receive the approved synthetic name and email.')
    assert.equal(attachmentSeen, true, 'The controlled fixture did not receive the synthetic PDF attachment.')
    console.log('Controlled employer receipt and PDF attachment verified.')

    const duplicate = await call('start', { items: [{ ...job, id: crypto.randomUUID() }], limit: 2 })
    assert.equal(duplicate.ok, true, 'The duplicate guard fixture was rejected before dispatch.')
    const duplicateResult = await until(async () => {
      const status = await call('status')
      const item = status.items?.[0]
      return item?.state === 'unknown' && /Existing attempt/.test(item.reason || '') ? item : false
    }, 'The extension did not stop the duplicate synthetic application.')
    assert.match(duplicateResult.reason, /Existing attempt/)
    assert.equal(submissions, 1, 'Duplicate guard allowed a second synthetic submission.')
    assert.deepEqual([...blockedOrigins], [], 'Chrome attempted a request outside the controlled local fixtures.')

    console.log('Chrome extension integration passed: unpaired rejection, pairing, PDF attachment, one confirmed synthetic submission, duplicate guard, and network block.')
  } finally {
    try { devtools?.socket.close() } catch {}
    browser.kill('SIGTERM')
    await Promise.race([once(browser, 'exit').catch(() => {}), delay(3000)])
    if (browser.exitCode === null) {
      browser.kill('SIGKILL')
      await Promise.race([once(browser, 'exit').catch(() => {}), delay(1000)])
    }
    dashboardServer.close()
    employerServer.close()
    await delay(200)
    try { fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) } catch {}
  }
}

main().catch(error => {
  console.error(error.message)
  process.exitCode = 1
})
