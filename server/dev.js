const { spawn } = require('node:child_process')
const path = require('node:path')

const apiScript = path.join(__dirname, 'index.js')
const viteScript = path.resolve(__dirname, '..', 'node_modules', 'vite', 'bin', 'vite.js')
const children = []
let apiReady = false
let shuttingDown = false

const stopProcesses = (exitCode) => {
  if (shuttingDown) return
  shuttingDown = true
  if (Number.isInteger(exitCode)) process.exitCode = exitCode

  for (const child of children) {
    if (child.exitCode === null && child.signalCode === null && !child.killed) {
      child.kill('SIGTERM')
    }
  }
}

const startVite = () => {
  if (apiReady || shuttingDown) return
  apiReady = true

  const vite = spawn(process.execPath, [viteScript, ...process.argv.slice(2)], {
    env: process.env,
    stdio: 'inherit',
  })
  children.push(vite)

  vite.on('error', (error) => {
    console.error('Could not start Vite:', error.message)
    stopProcesses(1)
  })
  vite.on('exit', (code, signal) => {
    if (!shuttingDown) {
      if (code !== 0) console.error(`Vite exited${signal ? ` after ${signal}` : ''}.`)
      stopProcesses(code === 0 ? 0 : 1)
    }
  })
}

const api = spawn(process.execPath, [apiScript], {
  env: process.env,
  stdio: ['inherit', 'pipe', 'inherit'],
})
children.push(api)

let apiOutput = ''
api.stdout.setEncoding('utf8')
api.stdout.on('data', (chunk) => {
  process.stdout.write(chunk)
  apiOutput += chunk
  if (apiOutput.includes('Database API listening on ')) startVite()
  if (apiOutput.length > 2000) apiOutput = apiOutput.slice(-500)
})

api.on('error', (error) => {
  console.error('Could not start the database API:', error.message)
  stopProcesses(1)
})
api.on('exit', (code, signal) => {
  if (!shuttingDown) {
    if (!apiReady) {
      console.error(`Database API exited before becoming ready${signal ? ` after ${signal}` : ''}.`)
    } else {
      console.error(`Database API stopped${signal ? ` after ${signal}` : ''}.`)
    }
    stopProcesses(code === 0 ? 0 : 1)
  }
})

process.on('SIGINT', () => stopProcesses(130))
process.on('SIGTERM', () => stopProcesses(143))
