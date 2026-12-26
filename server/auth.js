const { randomBytes, scrypt: scryptCallback, timingSafeEqual } = require('node:crypto')
const { promisify } = require('node:util')

const scrypt = promisify(scryptCallback)
const SCRYPT_OPTIONS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }
const PASSWORD_BYTES = 64

const hashPassword = async (password) => {
  const salt = randomBytes(16)
  const hash = await scrypt(password, salt, PASSWORD_BYTES, SCRYPT_OPTIONS)
  return `scrypt$16384$8$1$${salt.toString('base64url')}$${hash.toString('base64url')}`
}

const verifyPassword = async (password, passwordHash) => {
  const [algorithm, n, r, p, saltValue, hashValue] = passwordHash.split('$')
  if (algorithm !== 'scrypt' || n !== '16384' || r !== '8' || p !== '1') return false

  const salt = Buffer.from(saltValue, 'base64url')
  const expectedHash = Buffer.from(hashValue, 'base64url')
  if (salt.length !== 16 || expectedHash.length !== PASSWORD_BYTES) return false

  const actualHash = await scrypt(password, salt, PASSWORD_BYTES, SCRYPT_OPTIONS)
  return timingSafeEqual(expectedHash, actualHash)
}

module.exports = { hashPassword, verifyPassword }
