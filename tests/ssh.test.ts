import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from 'vitest'

// ============================================================================
// Mocks - Must be defined before imports that use them
// ============================================================================

// Create shared mock instance that all NodeSSH instances will use
const mockSSHInstance = {
  connect: vi.fn(),
  execCommand: vi.fn(),
  dispose: vi.fn(),
}

// Mock the logger - hoisted to top
vi.mock('../src/utils/logger', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    success: vi.fn(),
    step: vi.fn(),
    maskSecret: vi.fn(),
    maskSecrets: vi.fn(),
    group: vi.fn((_name: string, fn: () => unknown) => fn()),
  },
}))

// Mock node-ssh module - returns the shared instance
vi.mock('node-ssh', () => ({
  NodeSSH: vi.fn(() => mockSSHInstance),
}))

// Mock child_process exec for rsync
vi.mock('child_process', () => ({
  exec: vi.fn((_cmd: string, callback: (err: null, result: { stdout: string; stderr: string }) => void) =>
    callback(null, { stdout: '', stderr: '' })),
}))

// Mock fs/promises for rsync key file operations
vi.mock('fs/promises', () => ({
  writeFile: vi.fn().mockResolvedValue(undefined),
  unlink: vi.fn().mockResolvedValue(undefined),
}))

// Import after mocks are set up
import {
  createSSHClient,
  isTransientError,
  calculateBackoffDelay,
  type SSHClient,
  type SSHConnectOptions,
} from '../src/ssh/client'

// Get the actual mocked logger for assertions
import { logger } from '../src/utils/logger'

// Type for mocked logger
type MockedLogger = {
  debug: Mock
  info: Mock
  warning: Mock
  warn: Mock
  error: Mock
  success: Mock
  step: Mock
  maskSecret: Mock
  maskSecrets: Mock
  group: Mock
}

// Cast logger to mocked type for test assertions
const mockLogger = logger as unknown as MockedLogger

// ============================================================================
// Test Fixtures
// ============================================================================

const validConnectOptions: SSHConnectOptions = {
  host: '192.168.1.100',
  username: 'deploy',
  privateKey: '-----BEGIN OPENSSH PRIVATE KEY-----\ntest-key-content\n-----END OPENSSH PRIVATE KEY-----',
  port: 22,
}

// ============================================================================
// Unit Tests: Utility Functions
// ============================================================================

describe('isTransientError', () => {
  it('should return true for connection refused errors', () => {
    expect(isTransientError(new Error('ECONNREFUSED'))).toBe(true)
    expect(isTransientError(new Error('connection refused'))).toBe(true)
  })

  it('should return true for connection reset errors', () => {
    expect(isTransientError(new Error('ECONNRESET'))).toBe(true)
    expect(isTransientError(new Error('connection reset'))).toBe(true)
  })

  it('should return true for timeout errors', () => {
    expect(isTransientError(new Error('ETIMEDOUT'))).toBe(true)
    expect(isTransientError(new Error('timeout'))).toBe(true)
    expect(isTransientError(new Error('timed out'))).toBe(true)
  })

  it('should return true for DNS errors', () => {
    expect(isTransientError(new Error('ENOTFOUND'))).toBe(true)
  })

  it('should return true for network unreachable errors', () => {
    expect(isTransientError(new Error('network is unreachable'))).toBe(true)
    expect(isTransientError(new Error('host is unreachable'))).toBe(true)
  })

  it('should return true for socket hang up', () => {
    expect(isTransientError(new Error('socket hang up'))).toBe(true)
  })

  it('should return false for authentication errors', () => {
    expect(isTransientError(new Error('Authentication failed'))).toBe(false)
    expect(isTransientError(new Error('Permission denied'))).toBe(false)
  })

  it('should return false for non-Error values', () => {
    expect(isTransientError('string error')).toBe(false)
    expect(isTransientError(null)).toBe(false)
    expect(isTransientError(undefined)).toBe(false)
    expect(isTransientError(123)).toBe(false)
  })

  it('should be case-insensitive', () => {
    expect(isTransientError(new Error('TIMEOUT'))).toBe(true)
    expect(isTransientError(new Error('Connection Refused'))).toBe(true)
  })
})

describe('calculateBackoffDelay', () => {
  beforeEach(() => {
    // Mock Math.random for predictable jitter
    vi.spyOn(Math, 'random').mockReturnValue(0.5)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('should calculate exponential delay for attempt 0', () => {
    const delay = calculateBackoffDelay(0, 1000, 10000)
    // 1000 * 2^0 = 1000, + 0.5 * 0.25 * 1000 = 125 jitter = 1125
    expect(delay).toBe(1125)
  })

  it('should calculate exponential delay for attempt 1', () => {
    const delay = calculateBackoffDelay(1, 1000, 10000)
    // 1000 * 2^1 = 2000, + 0.5 * 0.25 * 2000 = 250 jitter = 2250
    expect(delay).toBe(2250)
  })

  it('should calculate exponential delay for attempt 2', () => {
    const delay = calculateBackoffDelay(2, 1000, 10000)
    // 1000 * 2^2 = 4000, + 0.5 * 0.25 * 4000 = 500 jitter = 4500
    expect(delay).toBe(4500)
  })

  it('should cap delay at maxDelayMs', () => {
    const delay = calculateBackoffDelay(10, 1000, 5000)
    // Would be 1000 * 2^10 = 1024000, but capped at 5000
    expect(delay).toBe(5000)
  })

  it('should handle zero initial delay', () => {
    const delay = calculateBackoffDelay(0, 0, 10000)
    expect(delay).toBe(0)
  })
})

// ============================================================================
// Unit Tests: SSH Client Factory
// ============================================================================

describe('createSSHClient', () => {
  let client: SSHClient

  beforeEach(() => {
    vi.clearAllMocks()
    // Reset mock implementations
    mockSSHInstance.connect.mockReset()
    mockSSHInstance.execCommand.mockReset()
    mockSSHInstance.dispose.mockReset()
    client = createSSHClient()
  })

  afterEach(() => {
    client.disconnect()
  })

  describe('factory function', () => {
    it('should create a client with all required methods', () => {
      expect(client.connect).toBeInstanceOf(Function)
      expect(client.exec).toBeInstanceOf(Function)
      expect(client.execRaw).toBeInstanceOf(Function)
      expect(client.writeFile).toBeInstanceOf(Function)
      expect(client.rsync).toBeInstanceOf(Function)
      expect(client.disconnect).toBeInstanceOf(Function)
      expect(client.isConnected).toBeInstanceOf(Function)
    })

    it('should start in disconnected state', () => {
      expect(client.isConnected()).toBe(false)
    })

    it('should create independent instances', () => {
      const client2 = createSSHClient()
      expect(client).not.toBe(client2)
      client2.disconnect()
    })
  })

  describe('connect', () => {
    it('should connect successfully on first attempt', async () => {
      mockSSHInstance.connect.mockResolvedValue(undefined)

      await client.connect(validConnectOptions)

      expect(client.isConnected()).toBe(true)
      expect(mockSSHInstance.connect).toHaveBeenCalledTimes(1)
      expect(mockSSHInstance.connect).toHaveBeenCalledWith({
        host: validConnectOptions.host,
        username: validConnectOptions.username,
        privateKey: validConnectOptions.privateKey,
        port: 22,
        readyTimeout: 30000,
        tryKeyboard: false,
      })
    })

    it('should use default port 22 when not specified', async () => {
      mockSSHInstance.connect.mockResolvedValue(undefined)

      const optionsWithoutPort = { ...validConnectOptions }
      delete (optionsWithoutPort as Partial<SSHConnectOptions>).port

      await client.connect(optionsWithoutPort)

      expect(mockSSHInstance.connect).toHaveBeenCalledWith(
        expect.objectContaining({ port: 22 })
      )
    })

    it('should use custom port when specified', async () => {
      mockSSHInstance.connect.mockResolvedValue(undefined)

      await client.connect({ ...validConnectOptions, port: 2222 })

      expect(mockSSHInstance.connect).toHaveBeenCalledWith(
        expect.objectContaining({ port: 2222 })
      )
    })

    it('should mask the private key before connection', async () => {
      mockSSHInstance.connect.mockResolvedValue(undefined)

      await client.connect(validConnectOptions)

      expect(mockLogger.maskSecret).toHaveBeenCalledWith(validConnectOptions.privateKey)
      // Ensure masking happens before any logging
      const maskCall = mockLogger.maskSecret.mock.invocationCallOrder[0]
      const debugCalls = mockLogger.debug.mock.invocationCallOrder
      expect(maskCall).toBeLessThan(debugCalls[0])
    })
  })

  describe('connect with retry', () => {
    beforeEach(() => {
      // Speed up tests by mocking setTimeout
      vi.useFakeTimers()
    })

    afterEach(() => {
      vi.useRealTimers()
    })

    it('should retry on transient connection failure', async () => {
      mockSSHInstance.connect
        .mockRejectedValueOnce(new Error('ECONNREFUSED'))
        .mockResolvedValueOnce(undefined)

      const connectPromise = client.connect(validConnectOptions, {
        maxAttempts: 3,
        initialDelayMs: 100,
      })

      // Fast-forward through retries
      await vi.runAllTimersAsync()
      await connectPromise

      expect(client.isConnected()).toBe(true)
      expect(mockSSHInstance.connect).toHaveBeenCalledTimes(2)
      expect(mockLogger.warning).toHaveBeenCalledWith(
        expect.stringContaining('transient')
      )
    })

    it('should fail after max attempts on persistent transient errors', async () => {
      mockSSHInstance.connect.mockRejectedValue(new Error('ECONNREFUSED'))

      const connectPromise = client.connect(validConnectOptions, {
        maxAttempts: 3,
        initialDelayMs: 100,
      })

      // Attach rejection handler BEFORE running timers to avoid unhandled rejection warnings
      const assertionPromise = expect(connectPromise).rejects.toThrow(
        'Failed to establish SSH connection after 3 attempts'
      )

      await vi.runAllTimersAsync()
      await assertionPromise

      expect(mockSSHInstance.connect).toHaveBeenCalledTimes(3)
    })

    it('should not retry on non-transient errors', async () => {
      mockSSHInstance.connect.mockRejectedValue(new Error('Authentication failed'))

      await expect(
        client.connect(validConnectOptions, { maxAttempts: 3 })
      ).rejects.toThrow('Authentication failed')

      expect(mockSSHInstance.connect).toHaveBeenCalledTimes(1)
    })

    it('should provide actionable error message on failure', async () => {
      mockSSHInstance.connect.mockRejectedValue(new Error('ECONNREFUSED'))

      const connectPromise = client.connect(
        { ...validConnectOptions, port: 2222 },
        { maxAttempts: 2, initialDelayMs: 10 }
      )

      // Attach rejection handler BEFORE running timers to avoid unhandled rejection warnings
      const assertionPromise = expect(connectPromise).rejects.toThrow('SSH is running on port 2222')

      await vi.runAllTimersAsync()
      await assertionPromise
    })

    it('should use custom retry options', async () => {
      mockSSHInstance.connect.mockRejectedValue(new Error('ETIMEDOUT'))

      const connectPromise = client.connect(validConnectOptions, {
        maxAttempts: 2,
        initialDelayMs: 50,
        maxDelayMs: 100,
      })

      // Attach rejection handler BEFORE running timers to avoid unhandled rejection warnings
      const assertionPromise = expect(connectPromise).rejects.toThrow()

      await vi.runAllTimersAsync()
      await assertionPromise

      expect(mockSSHInstance.connect).toHaveBeenCalledTimes(2)
    })
  })

  describe('exec', () => {
    beforeEach(async () => {
      mockSSHInstance.connect.mockResolvedValue(undefined)
      await client.connect(validConnectOptions)
    })

    it('should execute command and return stdout', async () => {
      mockSSHInstance.execCommand.mockResolvedValue({
        code: 0,
        stdout: 'command output',
        stderr: '',
      })

      const result = await client.exec('echo hello')

      expect(result).toBe('command output')
      expect(mockSSHInstance.execCommand).toHaveBeenCalledWith(
        'echo hello',
        expect.objectContaining({
          onStdout: expect.any(Function),
          onStderr: expect.any(Function),
        })
      )
    })

    it('should throw on non-zero exit code', async () => {
      mockSSHInstance.execCommand.mockResolvedValue({
        code: 1,
        stdout: '',
        stderr: 'command not found',
      })

      await expect(client.exec('invalid-command')).rejects.toThrow(
        'Command failed with exit code 1: command not found'
      )
    })

    it('should include command in error message', async () => {
      mockSSHInstance.execCommand.mockResolvedValue({
        code: 127,
        stdout: '',
        stderr: 'not found',
      })

      await expect(client.exec('docker ps')).rejects.toThrow('docker ps')
    })

    it('should throw if not connected', async () => {
      client.disconnect()

      await expect(client.exec('echo test')).rejects.toThrow(
        'SSH client is not connected'
      )
    })

    it('should truncate long commands in logs', async () => {
      mockSSHInstance.execCommand.mockResolvedValue({
        code: 0,
        stdout: 'ok',
        stderr: '',
      })

      const longCommand = 'echo ' + 'a'.repeat(200)
      await client.exec(longCommand)

      const debugCall = mockLogger.debug.mock.calls.find(
        (call) => typeof call[0] === 'string' && call[0].includes('Executing:')
      )
      expect(debugCall?.[0]).toContain('...')
      expect(debugCall?.[0].length).toBeLessThan(longCommand.length)
    })
  })

  describe('execRaw', () => {
    beforeEach(async () => {
      mockSSHInstance.connect.mockResolvedValue(undefined)
      await client.connect(validConnectOptions)
    })

    it('should return full command result', async () => {
      mockSSHInstance.execCommand.mockResolvedValue({
        code: 0,
        stdout: 'output',
        stderr: 'warnings',
      })

      const result = await client.execRaw('some-command')

      expect(result).toEqual({
        code: 0,
        stdout: 'output',
        stderr: 'warnings',
      })
    })

    it('should not throw on non-zero exit code', async () => {
      mockSSHInstance.execCommand.mockResolvedValue({
        code: 1,
        stdout: '',
        stderr: 'error',
      })

      const result = await client.execRaw('failing-command')

      expect(result.code).toBe(1)
      expect(result.stderr).toBe('error')
    })

    it('should handle null exit code as 0', async () => {
      mockSSHInstance.execCommand.mockResolvedValue({
        code: null,
        stdout: 'ok',
        stderr: '',
      })

      const result = await client.execRaw('command')

      expect(result.code).toBe(0)
    })
  })

  describe('writeFile', () => {
    beforeEach(async () => {
      mockSSHInstance.connect.mockResolvedValue(undefined)
      mockSSHInstance.execCommand.mockResolvedValue({ code: 0, stdout: '', stderr: '' })
      await client.connect(validConnectOptions)
    })

    it('should write file using base64 encoding', async () => {
      const content = 'Hello, World!'
      const expectedBase64 = Buffer.from(content).toString('base64')

      await client.writeFile('/tmp/test.txt', content)

      expect(mockSSHInstance.execCommand).toHaveBeenCalledWith(
        expect.stringContaining(expectedBase64),
        expect.any(Object)
      )
      expect(mockSSHInstance.execCommand).toHaveBeenCalledWith(
        expect.stringContaining('/tmp/test.txt'),
        expect.any(Object)
      )
    })

    it('should handle special characters in content', async () => {
      const content = "Line1\nLine2\n\"quotes\" and 'apostrophes' and $variables"

      await client.writeFile('/tmp/special.txt', content)

      // Verify base64 is used (which safely encodes special chars)
      expect(mockSSHInstance.execCommand).toHaveBeenCalledWith(
        expect.stringContaining('base64 -d'),
        expect.any(Object)
      )
    })

    it('should throw if not connected', async () => {
      client.disconnect()

      await expect(client.writeFile('/tmp/test.txt', 'content')).rejects.toThrow(
        'SSH client is not connected'
      )
    })

    it('should log the file path', async () => {
      await client.writeFile('/var/www/app/config.yml', 'test: value')

      expect(mockLogger.debug).toHaveBeenCalledWith(
        'Writing file: /var/www/app/config.yml'
      )
    })
  })

  describe('disconnect', () => {
    it('should dispose SSH connection', async () => {
      mockSSHInstance.connect.mockResolvedValue(undefined)
      await client.connect(validConnectOptions)

      client.disconnect()

      expect(mockSSHInstance.dispose).toHaveBeenCalled()
      expect(client.isConnected()).toBe(false)
    })

    it('should be idempotent', async () => {
      mockSSHInstance.connect.mockResolvedValue(undefined)
      await client.connect(validConnectOptions)

      client.disconnect()
      client.disconnect()
      client.disconnect()

      // dispose should only be called once
      expect(mockSSHInstance.dispose).toHaveBeenCalledTimes(1)
    })

    it('should be safe to call when never connected', () => {
      expect(() => client.disconnect()).not.toThrow()
    })

    it('should log disconnection', async () => {
      mockSSHInstance.connect.mockResolvedValue(undefined)
      await client.connect(validConnectOptions)

      client.disconnect()

      expect(mockLogger.debug).toHaveBeenCalledWith('SSH connection closed')
    })
  })

  describe('isConnected', () => {
    it('should return false before connection', () => {
      expect(client.isConnected()).toBe(false)
    })

    it('should return true after successful connection', async () => {
      mockSSHInstance.connect.mockResolvedValue(undefined)

      await client.connect(validConnectOptions)

      expect(client.isConnected()).toBe(true)
    })

    it('should return false after disconnect', async () => {
      mockSSHInstance.connect.mockResolvedValue(undefined)
      await client.connect(validConnectOptions)

      client.disconnect()

      expect(client.isConnected()).toBe(false)
    })
  })
})

// ============================================================================
// Secret Masking Tests
// ============================================================================

describe('SSHClient secret masking', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockSSHInstance.connect.mockReset()
    mockSSHInstance.execCommand.mockReset()
    mockSSHInstance.dispose.mockReset()
  })

  it('should mask private key on connect', async () => {
    const client = createSSHClient()
    mockSSHInstance.connect.mockResolvedValue(undefined)

    const secretKey = '-----BEGIN RSA PRIVATE KEY-----\nMIIEpAIBAAKCAQEA...\n-----END RSA PRIVATE KEY-----'

    await client.connect({
      host: 'example.com',
      username: 'user',
      privateKey: secretKey,
    })

    expect(mockLogger.maskSecret).toHaveBeenCalledWith(secretKey)
    client.disconnect()
  })

  it('should mask private key before logging connection attempt', async () => {
    const client = createSSHClient()
    mockSSHInstance.connect.mockResolvedValue(undefined)

    await client.connect(validConnectOptions)

    // Get call order to verify masking happens first
    const maskCallOrder = mockLogger.maskSecret.mock.invocationCallOrder[0]
    const firstDebugCallOrder = mockLogger.debug.mock.invocationCallOrder[0]

    expect(maskCallOrder).toBeLessThan(firstDebugCallOrder)
    client.disconnect()
  })

  it('should mask private key even if connection fails', async () => {
    const client = createSSHClient()
    mockSSHInstance.connect.mockRejectedValue(new Error('Auth failed'))

    const secretKey = 'super-secret-key-content'

    await expect(
      client.connect({
        host: 'example.com',
        username: 'user',
        privateKey: secretKey,
      })
    ).rejects.toThrow()

    expect(mockLogger.maskSecret).toHaveBeenCalledWith(secretKey)
  })
})

// ============================================================================
// Integration-style Tests (with mocks)
// ============================================================================

describe('SSHClient workflow', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockSSHInstance.connect.mockReset()
    mockSSHInstance.execCommand.mockReset()
    mockSSHInstance.dispose.mockReset()
  })

  it('should support typical deployment workflow', async () => {
    const client = createSSHClient()

    // Setup mocks for full workflow
    mockSSHInstance.connect.mockResolvedValue(undefined)
    mockSSHInstance.execCommand
      .mockResolvedValueOnce({ code: 0, stdout: 'pulled', stderr: '' })
      .mockResolvedValueOnce({ code: 0, stdout: 'built', stderr: '' })
      .mockResolvedValueOnce({ code: 0, stdout: 'started', stderr: '' })

    // Execute workflow
    await client.connect(validConnectOptions)
    expect(client.isConnected()).toBe(true)

    const pullResult = await client.exec('git pull')
    expect(pullResult).toBe('pulled')

    const buildResult = await client.exec('docker build .')
    expect(buildResult).toBe('built')

    const startResult = await client.exec('docker compose up -d')
    expect(startResult).toBe('started')

    client.disconnect()
    expect(client.isConnected()).toBe(false)
  })

  it('should handle command failure in workflow', async () => {
    const client = createSSHClient()

    mockSSHInstance.connect.mockResolvedValue(undefined)
    mockSSHInstance.execCommand
      .mockResolvedValueOnce({ code: 0, stdout: 'pulled', stderr: '' })
      .mockResolvedValueOnce({ code: 1, stdout: '', stderr: 'build failed' })

    await client.connect(validConnectOptions)

    await client.exec('git pull') // succeeds

    await expect(client.exec('docker build .')).rejects.toThrow('build failed')

    // Client should still be connected for cleanup
    expect(client.isConnected()).toBe(true)

    client.disconnect()
  })
})
