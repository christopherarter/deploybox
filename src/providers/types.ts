/**
 * Cloud Provider Types for DeployBox
 *
 * This module defines the abstract interface for cloud providers (Hetzner, DigitalOcean, Vultr, etc.)
 * enabling provider-agnostic server provisioning and management.
 */

// =============================================================================
// Server Status Types
// =============================================================================

/**
 * Possible states a server can be in during its lifecycle.
 * Using a discriminated union for type-safe status handling.
 */
export type ServerStatus =
  | 'initializing' // Server is being created
  | 'starting' // Server is booting up
  | 'running' // Server is operational
  | 'stopping' // Server is shutting down
  | 'off' // Server is powered off
  | 'deleting' // Server is being deleted
  | 'migrating' // Server is being migrated to different host
  | 'rebuilding' // Server OS is being reinstalled
  | 'unknown' // Status could not be determined

/**
 * Maps provider-specific status strings to our normalized ServerStatus.
 * Each provider implementation should use this for consistency.
 */
export const SERVER_STATUS_ACTIVE: readonly ServerStatus[] = ['running'] as const
export const SERVER_STATUS_TRANSITIONING: readonly ServerStatus[] = [
  'initializing',
  'starting',
  'stopping',
  'migrating',
  'rebuilding',
] as const
export const SERVER_STATUS_INACTIVE: readonly ServerStatus[] = ['off', 'deleting'] as const

// =============================================================================
// Server Types
// =============================================================================

/**
 * Represents a provisioned server instance.
 * Provider-agnostic representation of server details.
 */
export interface Server {
  /** Provider-specific unique identifier */
  readonly id: string
  /** Human-readable server name (must be unique per provider account) */
  readonly name: string
  /** Public IPv4 address (null if not yet assigned) */
  readonly ipv4: string | null
  /** Public IPv6 address (null if not available or assigned) */
  readonly ipv6: string | null
  /** Current server status */
  readonly status: ServerStatus
  /** Server type/size identifier (e.g., 'cx21', 'basic-1c-2gb') */
  readonly serverType: string
  /** Datacenter/region location identifier */
  readonly location: string
  /** ISO timestamp of server creation */
  readonly createdAt: string
  /** Provider-specific labels/tags for organization */
  readonly labels: Record<string, string>
}

/**
 * Configuration for creating a new server.
 * Contains all required parameters for server provisioning.
 */
export interface CreateServerConfig {
  /** Server name (must be unique, lowercase alphanumeric with hyphens) */
  readonly name: string
  /** Server type/size (provider-specific, e.g., 'cx21' for Hetzner) */
  readonly serverType: string
  /** Datacenter location (provider-specific, e.g., 'nbg1' for Hetzner) */
  readonly location: string
  /** Base OS image (provider-specific, e.g., 'docker-ce' for Hetzner) */
  readonly image: string
  /** SSH key IDs to install on the server for root access */
  readonly sshKeyIds: readonly string[]
  /** Optional labels/tags for organization and filtering */
  readonly labels?: Record<string, string>
  /** Whether to start the server immediately after creation (default: true) */
  readonly startAfterCreate?: boolean
  /** Optional user data script to run on first boot */
  readonly userData?: string
}

/**
 * Configuration for an SSH key.
 */
export interface SSHKey {
  /** Provider-specific unique identifier */
  readonly id: string
  /** Human-readable key name */
  readonly name: string
  /** SSH public key in OpenSSH format */
  readonly publicKey: string
  /** Fingerprint for identification */
  readonly fingerprint: string
  /** Labels/tags attached to the key */
  readonly labels: Record<string, string>
}

/**
 * Configuration for creating/registering an SSH key.
 */
export interface CreateSSHKeyConfig {
  /** Human-readable key name */
  readonly name: string
  /** SSH public key in OpenSSH format */
  readonly publicKey: string
  /** Optional labels/tags */
  readonly labels?: Record<string, string>
}

// =============================================================================
// Error Types
// =============================================================================

/**
 * Error codes for provider operations.
 * Using a discriminated union for exhaustive error handling.
 */
export type ProviderErrorCode =
  | 'AUTHENTICATION_FAILED' // Invalid or expired API token
  | 'AUTHORIZATION_FAILED' // Token lacks required permissions
  | 'RESOURCE_NOT_FOUND' // Server/SSH key does not exist
  | 'RESOURCE_ALREADY_EXISTS' // Name collision
  | 'RESOURCE_LIMIT_EXCEEDED' // Account quota reached
  | 'INVALID_INPUT' // Validation failed
  | 'RATE_LIMITED' // Too many API requests
  | 'PROVIDER_ERROR' // Provider-side error
  | 'NETWORK_ERROR' // Connection/timeout issues
  | 'TIMEOUT' // Operation timed out
  | 'UNKNOWN_ERROR' // Catch-all for unexpected errors

/**
 * Structured error from provider operations.
 * Contains enough context for actionable error messages.
 */
export interface ProviderError {
  /** Categorized error code for programmatic handling */
  readonly code: ProviderErrorCode
  /** Human-readable error message */
  readonly message: string
  /** Provider name for context */
  readonly provider: string
  /** Original error from provider API (if available) */
  readonly cause?: unknown
  /** HTTP status code (if applicable) */
  readonly statusCode?: number
  /** Retry-After header value in seconds (if rate limited) */
  readonly retryAfter?: number
}

/**
 * Type guard for ProviderError.
 */
export const isProviderError = (error: unknown): error is ProviderError => {
  if (typeof error !== 'object' || error === null) return false
  const err = error as Record<string, unknown>
  return (
    typeof err.code === 'string' &&
    typeof err.message === 'string' &&
    typeof err.provider === 'string'
  )
}

/**
 * Factory function to create a ProviderError.
 */
export const createProviderError = (
  provider: string,
  code: ProviderErrorCode,
  message: string,
  options?: {
    cause?: unknown
    statusCode?: number
    retryAfter?: number
  }
): ProviderError => ({
  code,
  message,
  provider,
  ...options,
})

// =============================================================================
// Result Type for Operations
// =============================================================================

/**
 * Result type for provider operations.
 * Enables explicit error handling without exceptions.
 */
export type ProviderResult<T> =
  | { readonly success: true; readonly data: T }
  | { readonly success: false; readonly error: ProviderError }

/**
 * Helper to create a successful result.
 */
export const ok = <T>(data: T): ProviderResult<T> => ({
  success: true,
  data,
})

/**
 * Helper to create a failed result.
 */
export const err = <T>(error: ProviderError): ProviderResult<T> => ({
  success: false,
  error,
})

/**
 * Type guard for successful result.
 */
export const isOk = <T>(result: ProviderResult<T>): result is { success: true; data: T } =>
  result.success === true

/**
 * Type guard for failed result.
 */
export const isErr = <T>(
  result: ProviderResult<T>
): result is { success: false; error: ProviderError } => result.success === false

/**
 * Unwrap a result, throwing if it's an error.
 * Use sparingly - prefer pattern matching on the result.
 */
export const unwrap = <T>(result: ProviderResult<T>): T => {
  if (result.success === true) {
    return result.data
  }
  const { error } = result
  throw new Error(`Provider error [${error.code}]: ${error.message}`)
}

// =============================================================================
// Provider Interface
// =============================================================================

/**
 * Options for listing servers.
 */
export interface ListServersOptions {
  /** Filter by label key-value pairs */
  readonly labels?: Record<string, string>
  /** Filter by server status */
  readonly status?: ServerStatus
  /** Maximum number of results (provider may have its own limits) */
  readonly limit?: number
  /** Pagination cursor/offset (provider-specific) */
  readonly cursor?: string
}

/**
 * Options for listing SSH keys.
 */
export interface ListSSHKeysOptions {
  /** Filter by label key-value pairs */
  readonly labels?: Record<string, string>
  /** Maximum number of results (provider may have its own limits) */
  readonly limit?: number
}

/**
 * Paginated result for list operations.
 */
export interface PaginatedResult<T> {
  /** Items in this page */
  readonly items: readonly T[]
  /** Cursor for next page (null if no more pages) */
  readonly nextCursor: string | null
  /** Total count if available (some providers don't return this) */
  readonly totalCount?: number
}

/**
 * Options for waiting on server readiness.
 */
export interface WaitOptions {
  /** Maximum time to wait in milliseconds (default: 300000 = 5 minutes) */
  readonly timeoutMs?: number
  /** Polling interval in milliseconds (default: 5000 = 5 seconds) */
  readonly pollIntervalMs?: number
  /** Callback for status updates during wait */
  readonly onStatusChange?: (status: ServerStatus) => void
}

/**
 * Abstract cloud provider interface.
 *
 * Implementations must handle:
 * - Authentication via API tokens
 * - Proper error mapping to ProviderError
 * - Rate limiting and retries
 * - Status normalization to ServerStatus
 *
 * All methods return ProviderResult for explicit error handling.
 */
export interface CloudProvider {
  /** Provider name for logging and errors (e.g., 'hetzner', 'digitalocean') */
  readonly name: string

  // ---------------------------------------------------------------------------
  // Server Operations
  // ---------------------------------------------------------------------------

  /**
   * Create a new server with the given configuration.
   *
   * @param config - Server configuration
   * @returns The created server (may still be initializing)
   */
  createServer(config: CreateServerConfig): Promise<ProviderResult<Server>>

  /**
   * Get a server by its unique ID.
   *
   * @param serverId - Provider-specific server ID
   * @returns The server if found, or error with RESOURCE_NOT_FOUND
   */
  getServer(serverId: string): Promise<ProviderResult<Server>>

  /**
   * Get a server by its name.
   * Names should be unique per account, but some providers don't enforce this.
   *
   * @param name - Server name
   * @returns The server if found, null if not found
   */
  getServerByName(name: string): Promise<ProviderResult<Server | null>>

  /**
   * List servers with optional filtering.
   *
   * @param options - Filter and pagination options
   * @returns Paginated list of servers
   */
  listServers(options?: ListServersOptions): Promise<ProviderResult<PaginatedResult<Server>>>

  /**
   * Delete a server by its ID.
   * This is a destructive, non-reversible operation.
   *
   * @param serverId - Provider-specific server ID
   * @returns void on success
   */
  deleteServer(serverId: string): Promise<ProviderResult<void>>

  /**
   * Wait for a server to reach 'running' status.
   * Useful after createServer to ensure the server is ready for SSH.
   *
   * @param serverId - Provider-specific server ID
   * @param options - Timeout and polling options
   * @returns void when server is running, error on timeout
   */
  waitForServerReady(serverId: string, options?: WaitOptions): Promise<ProviderResult<void>>

  // ---------------------------------------------------------------------------
  // SSH Key Operations
  // ---------------------------------------------------------------------------

  /**
   * Create or register an SSH key.
   * If a key with the same name exists, behavior is provider-specific
   * (may return existing key or error).
   *
   * @param config - SSH key configuration
   * @returns The created/existing SSH key
   */
  createSSHKey(config: CreateSSHKeyConfig): Promise<ProviderResult<SSHKey>>

  /**
   * Get an SSH key by its ID.
   *
   * @param keyId - Provider-specific key ID
   * @returns The SSH key if found
   */
  getSSHKey(keyId: string): Promise<ProviderResult<SSHKey>>

  /**
   * Get an SSH key by its name.
   *
   * @param name - Key name
   * @returns The SSH key if found, null if not found
   */
  getSSHKeyByName(name: string): Promise<ProviderResult<SSHKey | null>>

  /**
   * List SSH keys with optional filtering.
   *
   * @param options - Filter options (labels, limit)
   * @returns List of SSH keys
   */
  listSSHKeys(options?: ListSSHKeysOptions): Promise<ProviderResult<readonly SSHKey[]>>

  /**
   * Delete an SSH key by its ID.
   *
   * @param keyId - Provider-specific key ID
   * @returns void on success
   */
  deleteSSHKey(keyId: string): Promise<ProviderResult<void>>
}

// =============================================================================
// Provider Factory Type
// =============================================================================

/**
 * Factory function signature for creating provider instances.
 * Each provider implementation exports a function matching this signature.
 *
 * @example
 * ```ts
 * // In hetzner.ts
 * export const createHetznerProvider: CreateProvider = (token) => ({
 *   name: 'hetzner',
 *   createServer: async (config) => { ... },
 *   // ... other methods
 * })
 * ```
 */
export type CreateProvider = (apiToken: string) => CloudProvider

// =============================================================================
// Legacy Types (Deprecated - for backwards compatibility)
// =============================================================================

/**
 * @deprecated Use CreateServerConfig instead
 */
export interface CreateServerOptions {
  name: string
  serverType: string
  location: string
  image: string
  sshKeyIds: number[]
}

/**
 * @deprecated Use Server instead. This is kept for backward compatibility
 * with the existing hetzner.ts implementation.
 */
export interface LegacyServer {
  id: number
  name: string
  ip: string
  status: string
}

/**
 * @deprecated Use CloudProvider instead. This is kept for backward compatibility
 * with the existing hetzner.ts implementation.
 */
export interface Provider {
  createSSHKey: (name: string, publicKey: string) => Promise<number>
  getSSHKeyByName: (name: string) => Promise<number | null>
  createServer: (options: CreateServerOptions) => Promise<LegacyServer>
  getServerByName: (name: string) => Promise<LegacyServer | null>
  waitForServer: (serverId: number, timeoutMs?: number) => Promise<void>
  deleteServer: (serverId: number) => Promise<void>
}
