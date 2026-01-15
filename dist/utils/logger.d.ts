/**
 * Log levels supported by the logger
 */
export type LogLevel = 'debug' | 'info' | 'warning' | 'error';
/**
 * Logger interface for structured logging with secret masking
 */
export interface Logger {
    /** Log a debug message (only visible when ACTIONS_STEP_DEBUG is set) */
    debug: (message: string) => void;
    /** Log an informational message */
    info: (message: string) => void;
    /** Log a warning message */
    warning: (message: string) => void;
    /** Log a warning message (alias for warning) */
    warn: (message: string) => void;
    /** Log an error message */
    error: (message: string) => void;
    /** Log a success message (info level with visual distinction) */
    success: (message: string) => void;
    /** Log a step progress message */
    step: (current: number, total: number, message: string) => void;
    /**
     * Register a secret value to be masked in all log output.
     * The value will be registered with GitHub Actions and sanitized from messages.
     */
    maskSecret: (secret: string) => void;
    /**
     * Register multiple secret values to be masked
     */
    maskSecrets: (secrets: string[]) => void;
    /**
     * Group related log messages under a collapsible section.
     * The callback can be sync or async.
     */
    group: <T>(name: string, fn: () => T | Promise<T>) => Promise<T>;
}
/**
 * Options for creating a logger instance
 */
export interface LoggerOptions {
    /** Prefix to prepend to all log messages */
    prefix?: string;
    /** Whether to include timestamps in console output */
    timestamps?: boolean;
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
export declare function createLogger(options?: LoggerOptions): Logger;
/**
 * Default logger instance for simple use cases.
 * For most scenarios, prefer creating a logger with `createLogger()`
 * to configure prefixes and ensure proper secret masking per context.
 */
export declare const logger: Logger;
//# sourceMappingURL=logger.d.ts.map