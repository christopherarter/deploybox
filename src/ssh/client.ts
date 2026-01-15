import { NodeSSH } from 'node-ssh'
import { exec } from 'child_process'
import { promisify } from 'util'
import { logger } from '../utils/logger'

const execAsync = promisify(exec)

// ============================================================================
// Types
// ============================================================================

/**
 * Options for connecting to an SSH server
 */
export interface SSHConnectOptions {
  host: string
  username: string
  privateKey: string
  port?: number
}

/**
 * Options for rsync file transfer
 */
export interface RsyncOptions {
  exclude?: string[]
  delete?: boolean
}

/**
 * Options for configuring retry behavior
 */
export interface RetryOptions {
  /** Maximum number of connection attempts (default: 3) */
  maxAttempts?: number
  /** Initial delay in milliseconds before first retry (default: 1000) */
  initialDelayMs?: number
  /** Maximum delay in milliseconds between retries (default: 10000) */
  maxDelayMs?: number
}

/**
 * Result of a command execution
 */
export interface CommandResult {
  stdout: string
  stderr: string
  code: number
}

/**
 * SSH client interface for remote server operations
 */
export interface SSHClient {
  /**
   * Connect to an SSH server with automatic retry on transient failures
   */
  connect: (options: SSHConnectOptions, retryOptions?: RetryOptions) => Promise<void>

  /**
   * Execute a command on the remote server
   * @throws Error if not connected or command fails with non-zero exit code
   */
  exec: (command: string) => Promise<string>

  /**
   * Execute a command and return full result including exit code
   * Does not throw on non-zero exit codes
   */
  execRaw: (command: string) => Promise<CommandResult>

  /**
   * Write content to a file on the remote server
   * Uses base64 encoding to handle special characters
   */
  writeFile: (remotePath: string, content: string) => Promise<void>

  /**
   * Sync local directory to remote server using rsync
   */
  rsync: (localPath: string, remotePath: string, options?: RsyncOptions) => Promise<void>

  /**
   * Close the SSH connection
   */
  disconnect: () => void

  /**
   * Check if client is currently connected
   */
  isConnected: () => boolean
}

// ============================================================================
// Retry Logic
// ============================================================================

const DEFAULT_RETRY_OPTIONS: Required<RetryOptions> = {
  maxAttempts: 3,
  initialDelayMs: 1000,
  maxDelayMs: 10000,
}

/**
 * Calculate delay for exponential backoff with jitter
 */
function calculateBackoffDelay(
  attempt: number,
  initialDelayMs: number,
  maxDelayMs: number
): number {
  // Exponential backoff: delay = initial * 2^attempt
  const exponentialDelay = initialDelayMs * Math.pow(2, attempt)
  // Add jitter (up to 25% of the delay) to prevent thundering herd
  const jitter = Math.random() * 0.25 * exponentialDelay
  // Cap at max delay
  return Math.min(exponentialDelay + jitter, maxDelayMs)
}

/**
 * Sleep for specified milliseconds
 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Determine if an error is transient and worth retrying
 */
function isTransientError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false
  }

  const message = error.message.toLowerCase()
  const transientPatterns = [
    'econnrefused',
    'econnreset',
    'etimedout',
    'enotfound',
    'socket hang up',
    'connection refused',
    'connection reset',
    'network is unreachable',
    'host is unreachable',
    'timeout',
    'timed out',
  ]

  return transientPatterns.some((pattern) => message.includes(pattern))
}

// ============================================================================
// Factory Function
// ============================================================================

/**
 * Create an SSH client for remote server operations.
 *
 * The client implements automatic retry with exponential backoff for transient
 * connection failures, and integrates with the logger for secret masking.
 *
 * @example
 * ```ts
 * const client = createSSHClient()
 *
 * await client.connect({
 *   host: '192.168.1.100',
 *   username: 'deploy',
 *   privateKey: sshPrivateKey,
 * })
 *
 * const output = await client.exec('docker ps')
 * console.log(output)
 *
 * client.disconnect()
 * ```
 */
export function createSSHClient(): SSHClient {
  // Private state encapsulated via closure
  const ssh = new NodeSSH()
  let connected = false
  let connectionInfo: { host: string; username: string; privateKey: string } | null = null

  async function connect(
    options: SSHConnectOptions,
    retryOptions: RetryOptions = {}
  ): Promise<void> {
    const { host, username, privateKey, port = 22 } = options
    const { maxAttempts, initialDelayMs, maxDelayMs } = {
      ...DEFAULT_RETRY_OPTIONS,
      ...retryOptions,
    }

    // Mask the private key immediately to prevent accidental logging
    logger.maskSecret(privateKey)

    // Store connection info for rsync
    connectionInfo = { host, username, privateKey }

    let lastError: Error | null = null

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        if (attempt > 0) {
          const delay = calculateBackoffDelay(attempt - 1, initialDelayMs, maxDelayMs)
          logger.debug(`Retry attempt ${attempt + 1}/${maxAttempts} after ${Math.round(delay)}ms`)
          await sleep(delay)
        }

        logger.debug(`Connecting to ${username}@${host}:${port}`)

        await ssh.connect({
          host,
          username,
          privateKey,
          port,
          readyTimeout: 30000,
          tryKeyboard: false,
        })

        connected = true
        logger.debug('SSH connection established')
        return
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error))

        if (isTransientError(error) && attempt < maxAttempts - 1) {
          logger.warning(`SSH connection failed (transient): ${lastError.message}`)
          continue
        }

        // Non-transient error or final attempt
        break
      }
    }

    // All attempts failed
    const errorMessage =
      lastError?.message || 'Unknown error'
    throw new Error(
      `Failed to establish SSH connection after ${maxAttempts} attempts: ${errorMessage}. ` +
        `Check that the server is reachable and SSH is running on port ${options.port ?? 22}.`
    )
  }

  async function execRaw(command: string): Promise<CommandResult> {
    if (!connected) {
      throw new Error(
        'SSH client is not connected. Call connect() before executing commands.'
      )
    }

    // Truncate command for logging to avoid flooding logs with long scripts
    const truncatedCommand =
      command.length > 100 ? `${command.substring(0, 100)}...` : command
    logger.debug(`Executing: ${truncatedCommand}`)

    const result = await ssh.execCommand(command, {
      onStdout: (chunk) => {
        const output = chunk.toString('utf8').trim()
        if (output) logger.debug(`[stdout] ${output}`)
      },
      onStderr: (chunk) => {
        const output = chunk.toString('utf8').trim()
        if (output) logger.debug(`[stderr] ${output}`)
      },
    })

    return {
      stdout: result.stdout,
      stderr: result.stderr,
      code: result.code ?? 0,
    }
  }

  async function exec(command: string): Promise<string> {
    const result = await execRaw(command)

    if (result.code !== 0) {
      const errorOutput = result.stderr || result.stdout
      throw new Error(
        `Command failed with exit code ${result.code}: ${errorOutput}. ` +
          `Command: ${command.substring(0, 100)}${command.length > 100 ? '...' : ''}`
      )
    }

    return result.stdout
  }

  async function writeFile(remotePath: string, content: string): Promise<void> {
    if (!connected) {
      throw new Error(
        'SSH client is not connected. Call connect() before writing files.'
      )
    }

    logger.debug(`Writing file: ${remotePath}`)

    // Write content via echo and base64 to handle special characters safely
    const base64Content = Buffer.from(content).toString('base64')
    await exec(`echo '${base64Content}' | base64 -d > ${remotePath}`)
  }

  async function rsync(
    localPath: string,
    remotePath: string,
    options: RsyncOptions = {}
  ): Promise<void> {
    if (!connectionInfo) {
      throw new Error(
        'SSH client is not connected. Call connect() before using rsync.'
      )
    }

    const { exclude = [], delete: deleteRemote = false } = options
    const { host, username, privateKey } = connectionInfo

    // Write private key to temp file for rsync
    // Use a unique filename to avoid conflicts in concurrent deployments
    const tempKeyPath = `/tmp/deploybox-key-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`
    const fs = await import('fs/promises')

    try {
      await fs.writeFile(tempKeyPath, privateKey, { mode: 0o600 })

      const excludeArgs = exclude.map((e) => `--exclude='${e}'`).join(' ')
      const deleteArg = deleteRemote ? '--delete' : ''

      const rsyncCommand = [
        'rsync',
        '-avz',
        '--progress',
        `-e "ssh -i ${tempKeyPath} -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null"`,
        excludeArgs,
        deleteArg,
        `${localPath}/`,
        `${username}@${host}:${remotePath}/`,
      ]
        .filter(Boolean)
        .join(' ')

      logger.debug('Running rsync...')
      const { stdout, stderr } = await execAsync(rsyncCommand)
      if (stdout) logger.debug(stdout)
      if (stderr) logger.debug(stderr)
    } finally {
      // Always clean up temp key file
      await fs.unlink(tempKeyPath).catch(() => {
        // Ignore cleanup errors, but log for debugging
        logger.debug(`Failed to clean up temp key file: ${tempKeyPath}`)
      })
    }
  }

  function disconnect(): void {
    if (connected) {
      ssh.dispose()
      connected = false
      connectionInfo = null
      logger.debug('SSH connection closed')
    }
  }

  function isConnected(): boolean {
    return connected
  }

  return {
    connect,
    exec,
    execRaw,
    writeFile,
    rsync,
    disconnect,
    isConnected,
  }
}

// ============================================================================
// Exports
// ============================================================================

// Export retry utilities for testing
export { isTransientError, calculateBackoffDelay }
