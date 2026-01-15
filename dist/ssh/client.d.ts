/**
 * Options for connecting to an SSH server
 */
export interface SSHConnectOptions {
    host: string;
    username: string;
    privateKey: string;
    port?: number;
}
/**
 * Options for rsync file transfer
 */
export interface RsyncOptions {
    exclude?: string[];
    delete?: boolean;
}
/**
 * Options for configuring retry behavior
 */
export interface RetryOptions {
    /** Maximum number of connection attempts (default: 3) */
    maxAttempts?: number;
    /** Initial delay in milliseconds before first retry (default: 1000) */
    initialDelayMs?: number;
    /** Maximum delay in milliseconds between retries (default: 10000) */
    maxDelayMs?: number;
}
/**
 * Result of a command execution
 */
export interface CommandResult {
    stdout: string;
    stderr: string;
    code: number;
}
/**
 * SSH client interface for remote server operations
 */
export interface SSHClient {
    /**
     * Connect to an SSH server with automatic retry on transient failures
     */
    connect: (options: SSHConnectOptions, retryOptions?: RetryOptions) => Promise<void>;
    /**
     * Execute a command on the remote server
     * @throws Error if not connected or command fails with non-zero exit code
     */
    exec: (command: string) => Promise<string>;
    /**
     * Execute a command and return full result including exit code
     * Does not throw on non-zero exit codes
     */
    execRaw: (command: string) => Promise<CommandResult>;
    /**
     * Write content to a file on the remote server
     * Uses base64 encoding to handle special characters
     */
    writeFile: (remotePath: string, content: string) => Promise<void>;
    /**
     * Sync local directory to remote server using rsync
     */
    rsync: (localPath: string, remotePath: string, options?: RsyncOptions) => Promise<void>;
    /**
     * Close the SSH connection
     */
    disconnect: () => void;
    /**
     * Check if client is currently connected
     */
    isConnected: () => boolean;
}
/**
 * Calculate delay for exponential backoff with jitter
 */
declare function calculateBackoffDelay(attempt: number, initialDelayMs: number, maxDelayMs: number): number;
/**
 * Determine if an error is transient and worth retrying
 */
declare function isTransientError(error: unknown): boolean;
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
export declare function createSSHClient(): SSHClient;
export { isTransientError, calculateBackoffDelay };
//# sourceMappingURL=client.d.ts.map