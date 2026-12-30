import '../web/boards.js'
import {readFile, writeFile} from 'node:fs/promises'

const boards = globalThis.HirePilotBoards || []
const updateSnapshot = process.argv.includes('--update')
const endpoints = {
  greenhouse: slug => `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs?content=true`,
  lever: slug => `https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json`,
  ashby: slug => `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}?includeCompensation=true`
}
if (boards.length < 100) throw Error(`Expected at least 100 boards; found ${boards.length}.`)
let cursor = 0
const failures = []
const current = []
async function next() {
  while (cursor < boards.length) {
    const board = boards[cursor++]
    try {
      let data
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const response = await fetch(endpoints[board.provider](board.slug), {
            redirect: 'error',
            headers: { Accept: 'application/json' },
            signal: AbortSignal.timeout(18000)
          })
          if (!response.ok) throw Error(`HTTP ${response.status}`)
          data = await response.json()
          break
        } catch (error) {
          if (attempt || error.name !== 'TimeoutError') throw error
        }
      }
      const jobs = Array.isArray(data) ? data : data?.jobs
      if (!Array.isArray(jobs)) throw Error('Unexpected public API response shape')
      current.push({ board, jobs: jobs.length })
    } catch (error) {
      failures.push(`${board.company} (${board.provider}/${board.slug}): ${error.message}`)
    }
  }
}
await Promise.all(Array.from({ length: 5 }, next))
console.log(`Live public ATS checks: ${current.length}/${boards.length} returned valid job JSON.`)
console.log(`Boards with currently open roles: ${current.filter(item => item.jobs > 0).length}/${current.length}.`)
console.log(`Current open listings across verified boards: ${current.reduce((total, item) => total + item.jobs, 0)}.`)
const empty = current.filter(item => item.jobs === 0).map(item => item.board.company)
if (empty.length) console.log(`No open roles returned by: ${empty.join(', ')}.`)
if (failures.length) {
  console.error(failures.join('\n'))
  process.exitCode = 1
}
if (updateSnapshot) {
  if (failures.length || empty.length || current.length !== boards.length) {
    console.error('Snapshot was not updated because at least one board failed or had no open roles.')
    process.exitCode = 1
  } else {
    const path = new URL('../web/boards.js', import.meta.url)
    const source = await readFile(path, 'utf8')
    const match = source.match(/globalThis\.HirePilotBoards=Object\.freeze\((\[[\s\S]*?\])\.map\(Object\.freeze\)\)/)
    if (!match) throw Error('Could not locate the board catalog for an atomic snapshot update.')
    const catalog = JSON.parse(match[1])
    const counts = new Map(current.map(item => [`${item.board.provider}/${item.board.slug}`, item.jobs]))
    const verifiedAt = new Date().toISOString().slice(0, 10)
    for (const board of catalog) {
      const count = counts.get(`${board.provider}/${board.slug}`)
      if (!Number.isInteger(count)) throw Error(`Missing verified count for ${board.provider}/${board.slug}.`)
      board.verifiedAt = verifiedAt
      board.jobs = count
    }
    const updated = `globalThis.HirePilotBoards=Object.freeze(${JSON.stringify(catalog, null, 2)}.map(Object.freeze))`
    await writeFile(path, source.replace(match[0], updated), 'utf8')
    console.log(`Updated ${catalog.length} board snapshots for ${verifiedAt}.`)
  }
}
