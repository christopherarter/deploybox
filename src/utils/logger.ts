import * as core from '@actions/core'

/**
 * Log levels supported by the logger
 */
export type LogLevel = 'debug' | 'info' | 'warning' | 'error'

/**
 * Logger interface for structured logging with secret masking
 */
export interface Logger {
  /** Log a debug message (only visible when ACTIONS_STEP_DEBUG is set) */
  debug: (message: string) => void
  /** Log an informational message */
  info: (message: string) => void
  /** Log a warning message */
  warning: (message: string) => void
  /** Log a warning message (alias for warning) */
  warn: (message: string) => void
  /** Log an error message */
  error: (message: string) => void
  /** Log a success message (info level with visual distinction) */
  success: (message: string) => void
  /** Log a step progress message */
  step: (current: number, total: number, message: string) => void
  /**
   * Register a secret value to be masked in all log output.
   * The value will be registered with GitHub Actions and sanitized from messages.
   */
  maskSecret: (secret: string) => void
  /**
   * Register multiple secret values to be masked
   */
  maskSecrets: (secrets: string[]) => void
  /**
   * Group related log messages under a collapsible section.
   * The callback can be sync or async.
   */
  group: <T>(name: string, fn: () => T | Promise<T>) => Promise<T>
}

/**
 * Options for creating a logger instance
 */
export interface LoggerOptions {
  /** Prefix to prepend to all log messages */
  prefix?: string
  /** Whether to include timestamps in console output */
  timestamps?: boolean
}

/**
 * ANSI color codes for console output
 */
const colors = {
  reset: '\x1b[0m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  gray: '\x1b[90m',
} as const

/**
 * Format a timestamp for log output
 */
function formatTimestamp(): string {
  return new Date().toISOString().split('T')[1].split('.')[0]
}

/**
 * Create a formatted console message with optional color and timestamp
 */
function formatConsoleMessage(
  level: LogLevel | 'success',
  message: string,
  options: { timestamp: boolean; prefix?: string }
): string {
  const parts: string[] = []

  if (options.timestamp) {
    parts.push(`[${formatTimestamp()}]`)
  }

  if (options.prefix) {
    parts.push(`[${options.prefix}]`)
  }

  const levelLabel = level.toUpperCase()
  parts.push(`${levelLabel}:`)
  parts.push(message)

  const text = parts.join(' ')

  const colorMap: Record<LogLevel | 'success', string> = {
    debug: colors.gray,
    info: colors.blue,
    warning: colors.yellow,
    error: colors.red,
    success: colors.green,
  }

  return `${colorMap[level]}${text}${colors.reset}`
}

/**
 * Create a logger instance with secret masking and GitHub Actions integration.
 *
 * @example
 * ```ts
 * const logger = createLogger({ prefix: 'provision' })
 *
 * // Register secrets before logging anything that might contain them
 * logger.maskSecret(process.env.API_TOKEN)
 * logger.maskSecrets([dbPassword, sshKey])
 *
 * // All logged messages will have secrets redacted
 * logger.info(`Connecting to server with token ${token}`) // token is masked
 *
 * // Group related operations
 * await logger.group('Installing dependencies', async () => {
 *   logger.info('Running npm install...')
 *   await exec('npm install')
 * })
 * ```
 */
export function createLogger(options: LoggerOptions = {}): Logger {
  const { prefix, timestamps = true } = options

  // Store registered secrets for sanitization
  // Using a Set for O(1) lookup and deduplication
  const registeredSecrets = new Set<string>()

  /**
   * Sanitize a message by replacing any registered secrets with [REDACTED]
   * This provides defense-in-depth beyond GitHub's masking
   */
  function sanitize(message: string): string {
    let sanitized = message

    for (const secret of registeredSecrets) {
      // Only replace non-empty secrets
      if (secret && secret.length > 0) {
        // Use global replace to catch all occurrences
        // Escape special regex characters in the secret
        const escaped = secret.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        sanitized = sanitized.replace(new RegExp(escaped, 'g'), '[REDACTED]')
      }
    }

    return sanitized
  }

  /**
   * Log to both GitHub Actions and console with sanitization
   */
  function log(
    level: LogLevel,
    message: string,
    coreMethod: (msg: string) => void
  ): void {
    const sanitizedMessage = sanitize(message)

    // Log to GitHub Actions
    coreMethod(sanitizedMessage)

    // Also log to console with formatting for local development
    // In GitHub Actions, this creates duplicate output but ensures visibility
    // during local testing where core.* methods may not produce visible output
    if (process.env.GITHUB_ACTIONS !== 'true') {
      console.log(
        formatConsoleMessage(level, sanitizedMessage, { timestamp: timestamps, prefix })
      )
    }
  }

  const logger: Logger = {
    debug(message: string): void {
      log('debug', message, core.debug)
    },

    info(message: string): void {
      log('info', message, core.info)
    },

    warning(message: string): void {
      log('warning', message, core.warning)
    },

    warn(message: string): void {
      log('warning', message, core.warning)
    },

    error(message: string): void {
      log('error', message, core.error)
    },

    success(message: string): void {
      const sanitizedMessage = sanitize(message)
      core.info(sanitizedMessage)

      if (process.env.GITHUB_ACTIONS !== 'true') {
        console.log(
          formatConsoleMessage('success', sanitizedMessage, { timestamp: timestamps, prefix })
        )
      }
    },

    step(current: number, total: number, message: string): void {
      const stepMessage = `[${current}/${total}] ${message}`
      const sanitizedMessage = sanitize(stepMessage)
      core.info(sanitizedMessage)

      if (process.env.GITHUB_ACTIONS !== 'true') {
        console.log(`${colors.blue}${sanitizedMessage}${colors.reset}`)
      }
    },

    maskSecret(secret: string): void {
      // Ignore empty or whitespace-only values
      if (!secret || secret.trim().length === 0) {
        return
      }

      // Register with GitHub Actions to mask in all output
      core.setSecret(secret)

      // Also store for our own sanitization layer
      registeredSecrets.add(secret)

      // For multi-line secrets (like SSH keys), also mask each line
      // This catches partial matches in formatted output
      if (secret.includes('\n')) {
        const lines = secret.split('\n').filter((line) => line.trim().length > 0)
        for (const line of lines) {
          if (line.length > 3) {
            // Only mask lines with meaningful content
            core.setSecret(line)
            registeredSecrets.add(line)
          }
        }
      }
    },

    maskSecrets(secrets: string[]): void {
      for (const secret of secrets) {
        logger.maskSecret(secret)
      }
    },

    async group<T>(name: string, fn: () => T | Promise<T>): Promise<T> {
      const sanitizedName = sanitize(name)
      return core.group(sanitizedName, async () => fn())
    },
  }

  return logger
}

/**
 * Default logger instance for simple use cases.
 * For most scenarios, prefer creating a logger with `createLogger()`
 * to configure prefixes and ensure proper secret masking per context.
 */
export const logger = createLogger()
