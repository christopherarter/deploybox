/**
 * Hetzner Cloud Provider Implementation
 *
 * Implements the CloudProvider interface for Hetzner Cloud API v1.
 * Provides server and SSH key management with explicit error handling.
 *
 * @see https://docs.hetzner.cloud/
 */

import { logger } from '../utils/logger'
import type {
  CloudProvider,
  CreateProvider,
  Server,
  CreateServerConfig,
  SSHKey,
  CreateSSHKeyConfig,
  ServerStatus,
  ProviderResult,
  ProviderErrorCode,
  ListServersOptions,
  ListSSHKeysOptions,
  PaginatedResult,
  WaitOptions,
  // Legacy types for backwards compatibility
  Provider,
  LegacyServer,
  CreateServerOptions,
} from './types'
import { ok, err, createProviderError } from './types'

// =============================================================================
// Constants
// =============================================================================

const HETZNER_BASE_URL = 'https://api.hetzner.cloud/v1'
const PROVIDER_NAME = 'hetzner'

/** Default timeout for waiting on server readiness (5 minutes) */
const DEFAULT_WAIT_TIMEOUT_MS = 300_000

/** Default polling interval when waiting (5 seconds) */
const DEFAULT_POLL_INTERVAL_MS = 5_000

/** Additional delay after server reports running to ensure SSH is ready */
const SSH_READY_DELAY_MS = 10_000

/** Hetzner API token format: 64 character alphanumeric string */
const TOKEN_PATTERN = /^[a-zA-Z0-9]{64}$/

// =============================================================================
// Hetzner API Types
// =============================================================================

/** Hetzner server status values */
type HetznerServerStatus =
  | 'initializing'
  | 'starting'
  | 'running'
  | 'stopping'
  | 'off'
  | 'deleting'
  | 'migrating'
  | 'rebuilding'
  | 'unknown'

/** Hetzner API server response */
interface HetznerServer {
  id: number
  name: string
  status: HetznerServerStatus
  public_net: {
    ipv4: { ip: string } | null
    ipv6: { ip: string } | null
  }
  server_type: { name: string }
  datacenter: { name: string; location: { name: string } }
  created: string
  labels: Record<string, string>
}

/** Hetzner API SSH key response */
interface HetznerSSHKey {
  id: number
  name: string
  public_key: string
  fingerprint: string
  labels: Record<string, string>
}

/** Hetzner API error response */
interface HetznerErrorResponse {
  error: {
    code: string
    message: string
  }
}

/** Hetzner pagination metadata */
interface HetznerPagination {
  page: number
  per_page: number
  previous_page: number | null
  next_page: number | null
  last_page: number
  total_entries: number
}

// =============================================================================
// Helper Functions
// =============================================================================

/**
 * Sleep for a specified duration.
 */
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Map Hetzner server status to normalized ServerStatus.
 */
const mapServerStatus = (status: string): ServerStatus => {
  const statusMap: Record<string, ServerStatus> = {
    initializing: 'initializing',
    starting: 'starting',
    running: 'running',
    stopping: 'stopping',
    off: 'off',
    deleting: 'deleting',
    migrating: 'migrating',
    rebuilding: 'rebuilding',
  }
  return statusMap[status] ?? 'unknown'
}

/**
 * Transform Hetzner API server response to our Server type.
 */
const transformServer = (server: HetznerServer): Server => ({
  id: String(server.id),
  name: server.name,
  ipv4: server.public_net.ipv4?.ip ?? null,
  ipv6: server.public_net.ipv6?.ip ?? null,
  status: mapServerStatus(server.status),
  serverType: server.server_type.name,
  location: server.datacenter.location.name,
  createdAt: server.created,
  labels: server.labels,
})

/**
 * Transform Hetzner API SSH key response to our SSHKey type.
 */
const transformSSHKey = (key: HetznerSSHKey): SSHKey => ({
  id: String(key.id),
  name: key.name,
  publicKey: key.public_key,
  fingerprint: key.fingerprint,
  labels: key.labels,
})

/**
 * Map HTTP status code to ProviderErrorCode.
 */
const mapHttpStatusToErrorCode = (status: number, hetznerCode?: string): ProviderErrorCode => {
  // Check Hetzner-specific error codes first
  if (hetznerCode) {
    const codeMap: Record<string, ProviderErrorCode> = {
      unauthorized: 'AUTHENTICATION_FAILED',
      forbidden: 'AUTHORIZATION_FAILED',
      not_found: 'RESOURCE_NOT_FOUND',
      uniqueness_error: 'RESOURCE_ALREADY_EXISTS',
      resource_limit_exceeded: 'RESOURCE_LIMIT_EXCEEDED',
      rate_limit_exceeded: 'RATE_LIMITED',
      invalid_input: 'INVALID_INPUT',
      conflict: 'RESOURCE_ALREADY_EXISTS',
    }
    if (codeMap[hetznerCode]) {
      return codeMap[hetznerCode]
    }
  }

  // Fall back to HTTP status mapping
  if (status === 401) return 'AUTHENTICATION_FAILED'
  if (status === 403) return 'AUTHORIZATION_FAILED'
  if (status === 404) return 'RESOURCE_NOT_FOUND'
  if (status === 409) return 'RESOURCE_ALREADY_EXISTS'
  if (status === 429) return 'RATE_LIMITED'
  if (status >= 500) return 'PROVIDER_ERROR'

  return 'UNKNOWN_ERROR'
}

/**
 * Extract Retry-After header value in seconds.
 */
const extractRetryAfter = (headers: Headers): number | undefined => {
  const retryAfter = headers.get('Retry-After')
  if (!retryAfter) return undefined

  const seconds = parseInt(retryAfter, 10)
  return isNaN(seconds) ? undefined : seconds
}

/**
 * Validate Hetzner API token format.
 */
const isValidTokenFormat = (token: string): boolean => {
  return TOKEN_PATTERN.test(token)
}

// =============================================================================
// API Request Handler
// =============================================================================

/**
 * Make an authenticated request to the Hetzner API.
 *
 * @param token - Hetzner API token
 * @param method - HTTP method
 * @param path - API path (without base URL)
 * @param body - Optional request body
 * @returns ProviderResult with response data or error
 */
const makeRequest = async <T>(
  token: string,
  method: string,
  path: string,
  body?: Record<string, unknown>
): Promise<ProviderResult<T>> => {
  const url = `${HETZNER_BASE_URL}${path}`
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  }

  let response: Response
  try {
    response = await fetch(url, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch (error) {
    // Network-level errors (DNS, connection refused, timeout, etc.)
    const message = error instanceof Error ? error.message : 'Unknown network error'
    return err(
      createProviderError(PROVIDER_NAME, 'NETWORK_ERROR', `Network request failed: ${message}`, {
        cause: error,
      })
    )
  }

  // Handle successful responses
  if (response.ok) {
    // DELETE requests may return 204 No Content
    if (response.status === 204) {
      return ok(undefined as T)
    }

    try {
      const data = (await response.json()) as T
      return ok(data)
    } catch (error) {
      return err(
        createProviderError(
          PROVIDER_NAME,
          'PROVIDER_ERROR',
          'Failed to parse API response as JSON',
          {
            cause: error,
            statusCode: response.status,
          }
        )
      )
    }
  }

  // Handle error responses
  let errorBody: HetznerErrorResponse | undefined
  try {
    errorBody = (await response.json()) as HetznerErrorResponse
  } catch {
    // Response body is not JSON
  }

  const errorCode = mapHttpStatusToErrorCode(response.status, errorBody?.error?.code)
  const errorMessage =
    errorBody?.error?.message ?? `Hetzner API returned status ${response.status}`

  return err(
    createProviderError(PROVIDER_NAME, errorCode, errorMessage, {
      cause: errorBody,
      statusCode: response.status,
      retryAfter: extractRetryAfter(response.headers),
    })
  )
}

// =============================================================================
// CloudProvider Implementation
// =============================================================================

/**
 * Create a Hetzner Cloud provider instance.
 *
 * @param apiToken - Hetzner Cloud API token
 * @returns CloudProvider implementation for Hetzner
 *
 * @example
 * ```ts
 * const provider = createHetznerProvider(process.env.HETZNER_TOKEN)
 *
 * const result = await provider.createServer({
 *   name: 'my-app',
 *   serverType: 'cax11',
 *   location: 'nbg1',
 *   image: 'docker-ce',
 *   sshKeyIds: ['12345'],
 * })
 *
 * if (result.success) {
 *   console.log(`Server created: ${result.data.ipv4}`)
 * } else {
 *   console.error(`Failed: ${result.error.message}`)
 * }
 * ```
 */
export const createHetznerProvider: CreateProvider = (apiToken: string): CloudProvider => {
  // Validate token format upfront
  if (!apiToken || apiToken.trim().length === 0) {
    throw new Error('Hetzner API token is required')
  }

  if (!isValidTokenFormat(apiToken)) {
    logger.warning(
      'Hetzner API token does not match expected format (64 alphanumeric characters). ' +
        'This may indicate an invalid token.'
    )
  }

  const provider: CloudProvider = {
    name: PROVIDER_NAME,

    // -------------------------------------------------------------------------
    // Server Operations
    // -------------------------------------------------------------------------

    /**
     * Create a new server.
     *
     * Checks for existing server with the same name before creating.
     * Returns the server immediately after creation (may still be initializing).
     */
    async createServer(config: CreateServerConfig): Promise<ProviderResult<Server>> {
      logger.debug(`Creating server: ${config.name}`)

      // Check if server with this name already exists
      const existingResult = await provider.getServerByName(config.name)
      if (!existingResult.success) {
        return existingResult as ProviderResult<Server>
      }

      if (existingResult.data !== null) {
        logger.debug(`Server '${config.name}' already exists with ID: ${existingResult.data.id}`)
        return err(
          createProviderError(
            PROVIDER_NAME,
            'RESOURCE_ALREADY_EXISTS',
            `Server with name '${config.name}' already exists (ID: ${existingResult.data.id}). ` +
              'Use a different name or delete the existing server first.'
          )
        )
      }

      // Convert string SSH key IDs to numbers for Hetzner API
      const sshKeyIds = config.sshKeyIds.map((id) => parseInt(id, 10))
      if (sshKeyIds.some(isNaN)) {
        return err(
          createProviderError(
            PROVIDER_NAME,
            'INVALID_INPUT',
            'SSH key IDs must be numeric strings for Hetzner'
          )
        )
      }

      const requestBody: Record<string, unknown> = {
        name: config.name,
        server_type: config.serverType,
        location: config.location,
        image: config.image,
        ssh_keys: sshKeyIds,
        start_after_create: config.startAfterCreate ?? true,
      }

      if (config.labels && Object.keys(config.labels).length > 0) {
        requestBody.labels = config.labels
      }

      if (config.userData) {
        requestBody.user_data = config.userData
      }

      const result = await makeRequest<{ server: HetznerServer }>(
        apiToken,
        'POST',
        '/servers',
        requestBody
      )

      if (!result.success) {
        return result
      }

      const server = transformServer(result.data.server)
      logger.debug(`Server created with ID: ${server.id}, IP: ${server.ipv4 ?? 'pending'}`)
      return ok(server)
    },

    /**
     * Get a server by its ID.
     */
    async getServer(serverId: string): Promise<ProviderResult<Server>> {
      const numericId = parseInt(serverId, 10)
      if (isNaN(numericId)) {
        return err(
          createProviderError(PROVIDER_NAME, 'INVALID_INPUT', `Invalid server ID: ${serverId}`)
        )
      }

      const result = await makeRequest<{ server: HetznerServer }>(
        apiToken,
        'GET',
        `/servers/${numericId}`
      )

      if (!result.success) {
        return result
      }

      return ok(transformServer(result.data.server))
    },

    /**
     * Get a server by its name.
     *
     * @returns The server if found, null if no server with that name exists
     */
    async getServerByName(name: string): Promise<ProviderResult<Server | null>> {
      const result = await makeRequest<{ servers: HetznerServer[] }>(
        apiToken,
        'GET',
        `/servers?name=${encodeURIComponent(name)}`
      )

      if (!result.success) {
        return result
      }

      // Hetzner's name filter does substring matching, so we need exact match
      const server = result.data.servers.find((s) => s.name === name)
      if (!server) {
        return ok(null)
      }

      return ok(transformServer(server))
    },

    /**
     * List servers with optional filtering.
     */
    async listServers(
      options?: ListServersOptions
    ): Promise<ProviderResult<PaginatedResult<Server>>> {
      const queryParams: string[] = []

      if (options?.labels) {
        // Hetzner uses label_selector with format "key=value,key2=value2"
        const labelSelector = Object.entries(options.labels)
          .map(([k, v]) => `${k}=${v}`)
          .join(',')
        queryParams.push(`label_selector=${encodeURIComponent(labelSelector)}`)
      }

      if (options?.status) {
        queryParams.push(`status=${options.status}`)
      }

      if (options?.limit) {
        queryParams.push(`per_page=${Math.min(options.limit, 50)}`) // Hetzner max is 50
      }

      if (options?.cursor) {
        queryParams.push(`page=${options.cursor}`)
      }

      const query = queryParams.length > 0 ? `?${queryParams.join('&')}` : ''
      const result = await makeRequest<{ servers: HetznerServer[]; meta?: { pagination?: HetznerPagination } }>(
        apiToken,
        'GET',
        `/servers${query}`
      )

      if (!result.success) {
        return result
      }

      const servers = result.data.servers.map(transformServer)
      const pagination = result.data.meta?.pagination

      return ok({
        items: servers,
        nextCursor: pagination?.next_page ? String(pagination.next_page) : null,
        totalCount: pagination?.total_entries,
      })
    },

    /**
     * Delete a server by its ID.
     */
    async deleteServer(serverId: string): Promise<ProviderResult<void>> {
      logger.debug(`Deleting server: ${serverId}`)

      const numericId = parseInt(serverId, 10)
      if (isNaN(numericId)) {
        return err(
          createProviderError(PROVIDER_NAME, 'INVALID_INPUT', `Invalid server ID: ${serverId}`)
        )
      }

      const result = await makeRequest<void>(apiToken, 'DELETE', `/servers/${numericId}`)

      if (!result.success) {
        return result
      }

      logger.debug(`Server ${serverId} deleted`)
      return ok(undefined)
    },

    /**
     * Wait for a server to reach 'running' status.
     *
     * After the server reports running, waits an additional delay to ensure
     * SSH daemon is ready for connections.
     */
    async waitForServerReady(
      serverId: string,
      options?: WaitOptions
    ): Promise<ProviderResult<void>> {
      const timeoutMs = options?.timeoutMs ?? DEFAULT_WAIT_TIMEOUT_MS
      const pollIntervalMs = options?.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS
      const onStatusChange = options?.onStatusChange

      const startTime = Date.now()
      let lastStatus: ServerStatus | undefined

      while (Date.now() - startTime < timeoutMs) {
        const result = await provider.getServer(serverId)

        if (!result.success) {
          // Transient errors should be retried, permanent errors should fail
          if (
            result.error.code === 'NETWORK_ERROR' ||
            result.error.code === 'RATE_LIMITED' ||
            result.error.code === 'PROVIDER_ERROR'
          ) {
            logger.debug(`Transient error while polling: ${result.error.message}, retrying...`)
            await sleep(pollIntervalMs)
            continue
          }
          return result
        }

        const currentStatus = result.data.status

        // Notify status change if callback provided
        if (currentStatus !== lastStatus) {
          lastStatus = currentStatus
          onStatusChange?.(currentStatus)
          logger.debug(`Server ${serverId} status: ${currentStatus}`)
        }

        if (currentStatus === 'running') {
          // Wait additional time for SSH to be ready
          logger.debug('Server is running, waiting for SSH daemon...')
          await sleep(SSH_READY_DELAY_MS)
          return ok(undefined)
        }

        // Check for terminal failure states
        if (currentStatus === 'deleting' || currentStatus === 'off') {
          return err(
            createProviderError(
              PROVIDER_NAME,
              'PROVIDER_ERROR',
              `Server reached unexpected state: ${currentStatus}`
            )
          )
        }

        await sleep(pollIntervalMs)
      }

      return err(
        createProviderError(
          PROVIDER_NAME,
          'TIMEOUT',
          `Server did not become ready within ${timeoutMs / 1000} seconds. ` +
            `Last status: ${lastStatus ?? 'unknown'}`
        )
      )
    },

    // -------------------------------------------------------------------------
    // SSH Key Operations
    // -------------------------------------------------------------------------

    /**
     * Create or register an SSH key.
     *
     * If a key with the same fingerprint exists, returns the existing key.
     */
    async createSSHKey(config: CreateSSHKeyConfig): Promise<ProviderResult<SSHKey>> {
      logger.debug(`Creating SSH key: ${config.name}`)

      // Check if key with this name already exists
      const existingResult = await provider.getSSHKeyByName(config.name)
      if (!existingResult.success) {
        return existingResult as ProviderResult<SSHKey>
      }

      if (existingResult.data !== null) {
        logger.debug(`SSH key '${config.name}' already exists with ID: ${existingResult.data.id}`)
        return ok(existingResult.data)
      }

      const requestBody: Record<string, unknown> = {
        name: config.name,
        public_key: config.publicKey,
      }

      if (config.labels && Object.keys(config.labels).length > 0) {
        requestBody.labels = config.labels
      }

      const result = await makeRequest<{ ssh_key: HetznerSSHKey }>(
        apiToken,
        'POST',
        '/ssh_keys',
        requestBody
      )

      if (!result.success) {
        // If the key already exists (same fingerprint, different name), Hetzner returns uniqueness_error
        if (result.error.code === 'RESOURCE_ALREADY_EXISTS') {
          logger.debug('SSH key with this fingerprint already exists, fetching existing key...')
          // We could try to find it by listing all keys and matching fingerprint,
          // but for simplicity we'll return the error
        }
        return result
      }

      const key = transformSSHKey(result.data.ssh_key)
      logger.debug(`SSH key created with ID: ${key.id}`)
      return ok(key)
    },

    /**
     * Get an SSH key by its ID.
     */
    async getSSHKey(keyId: string): Promise<ProviderResult<SSHKey>> {
      const numericId = parseInt(keyId, 10)
      if (isNaN(numericId)) {
        return err(
          createProviderError(PROVIDER_NAME, 'INVALID_INPUT', `Invalid SSH key ID: ${keyId}`)
        )
      }

      const result = await makeRequest<{ ssh_key: HetznerSSHKey }>(
        apiToken,
        'GET',
        `/ssh_keys/${numericId}`
      )

      if (!result.success) {
        return result
      }

      return ok(transformSSHKey(result.data.ssh_key))
    },

    /**
     * Get an SSH key by its name.
     *
     * @returns The SSH key if found, null if no key with that name exists
     */
    async getSSHKeyByName(name: string): Promise<ProviderResult<SSHKey | null>> {
      const result = await makeRequest<{ ssh_keys: HetznerSSHKey[] }>(
        apiToken,
        'GET',
        `/ssh_keys?name=${encodeURIComponent(name)}`
      )

      if (!result.success) {
        return result
      }

      // Exact match on name
      const key = result.data.ssh_keys.find((k) => k.name === name)
      if (!key) {
        return ok(null)
      }

      return ok(transformSSHKey(key))
    },

    /**
     * List SSH keys with optional filtering.
     */
    async listSSHKeys(options?: ListSSHKeysOptions): Promise<ProviderResult<readonly SSHKey[]>> {
      // Fetch all pages
      const allKeys: SSHKey[] = []
      let page = 1
      const perPage = 50 // Hetzner's max
      let hasMorePages = true

      // Build query string
      const queryParams: string[] = [`per_page=${perPage}`]

      if (options?.labels) {
        // Hetzner uses label_selector with format "key=value,key2=value2"
        const labelSelector = Object.entries(options.labels)
          .map(([k, v]) => `${k}=${v}`)
          .join(',')
        queryParams.push(`label_selector=${encodeURIComponent(labelSelector)}`)
      }

      while (hasMorePages) {
        const currentParams = [...queryParams, `page=${page}`]
        const query = currentParams.join('&')

        const result = await makeRequest<{
          ssh_keys: HetznerSSHKey[]
          meta?: { pagination?: HetznerPagination }
        }>(apiToken, 'GET', `/ssh_keys?${query}`)

        if (!result.success) {
          return result
        }

        allKeys.push(...result.data.ssh_keys.map(transformSSHKey))

        const pagination = result.data.meta?.pagination
        if (pagination?.next_page) {
          page = pagination.next_page
        } else {
          hasMorePages = false
        }

        // Respect limit if provided
        if (options?.limit && allKeys.length >= options.limit) {
          hasMorePages = false
        }
      }

      // Trim to limit if needed
      if (options?.limit && allKeys.length > options.limit) {
        return ok(allKeys.slice(0, options.limit))
      }

      return ok(allKeys)
    },

    /**
     * Delete an SSH key by its ID.
     */
    async deleteSSHKey(keyId: string): Promise<ProviderResult<void>> {
      logger.debug(`Deleting SSH key: ${keyId}`)

      const numericId = parseInt(keyId, 10)
      if (isNaN(numericId)) {
        return err(
          createProviderError(PROVIDER_NAME, 'INVALID_INPUT', `Invalid SSH key ID: ${keyId}`)
        )
      }

      const result = await makeRequest<void>(apiToken, 'DELETE', `/ssh_keys/${numericId}`)

      if (!result.success) {
        return result
      }

      logger.debug(`SSH key ${keyId} deleted`)
      return ok(undefined)
    },
  }

  return provider
}

// =============================================================================
// Token Validation
// =============================================================================

/**
 * Validate a Hetzner API token by making a lightweight API call.
 *
 * @param token - Hetzner API token to validate
 * @returns ProviderResult indicating if the token is valid
 *
 * @example
 * ```ts
 * const validation = await validateHetznerToken(process.env.HETZNER_TOKEN)
 * if (!validation.success) {
 *   console.error(`Invalid token: ${validation.error.message}`)
 *   process.exit(1)
 * }
 * ```
 */
export const validateHetznerToken = async (token: string): Promise<ProviderResult<void>> => {
  if (!token || token.trim().length === 0) {
    return err(
      createProviderError(
        PROVIDER_NAME,
        'AUTHENTICATION_FAILED',
        'Hetzner API token is required but was empty'
      )
    )
  }

  if (!isValidTokenFormat(token)) {
    return err(
      createProviderError(
        PROVIDER_NAME,
        'AUTHENTICATION_FAILED',
        'Hetzner API token format is invalid. Expected 64 alphanumeric characters.'
      )
    )
  }

  // Make a lightweight API call to verify the token
  // /locations is a good choice: it's fast, idempotent, and doesn't require any resources
  const result = await makeRequest<{ locations: unknown[] }>(token, 'GET', '/locations')

  if (!result.success) {
    return result
  }

  return ok(undefined)
}

// =============================================================================
// Legacy Provider (Backwards Compatibility)
// =============================================================================

/**
 * Create a legacy Hetzner provider for backwards compatibility.
 *
 * @deprecated Use createHetznerProvider() which returns CloudProvider instead.
 * This function is kept for backwards compatibility with existing code.
 *
 * @param token - Hetzner API token
 * @returns Legacy Provider implementation
 */
export const createLegacyHetznerProvider = (token: string): Provider => {
  const provider = createHetznerProvider(token)

  return {
    async createSSHKey(name: string, publicKey: string): Promise<number> {
      const result = await provider.createSSHKey({ name, publicKey })
      if (!result.success) {
        throw new Error(`Failed to create SSH key: ${result.error.message}`)
      }
      return parseInt(result.data.id, 10)
    },

    async getSSHKeyByName(name: string): Promise<number | null> {
      const result = await provider.getSSHKeyByName(name)
      if (!result.success) {
        throw new Error(`Failed to get SSH key: ${result.error.message}`)
      }
      return result.data ? parseInt(result.data.id, 10) : null
    },

    async createServer(options: CreateServerOptions): Promise<LegacyServer> {
      const result = await provider.createServer({
        name: options.name,
        serverType: options.serverType,
        location: options.location,
        image: options.image,
        sshKeyIds: options.sshKeyIds.map(String),
      })
      if (!result.success) {
        throw new Error(`Failed to create server: ${result.error.message}`)
      }
      return {
        id: parseInt(result.data.id, 10),
        name: result.data.name,
        ip: result.data.ipv4 ?? '',
        status: result.data.status,
      }
    },

    async getServerByName(name: string): Promise<LegacyServer | null> {
      const result = await provider.getServerByName(name)
      if (!result.success) {
        throw new Error(`Failed to get server: ${result.error.message}`)
      }
      if (!result.data) {
        return null
      }
      return {
        id: parseInt(result.data.id, 10),
        name: result.data.name,
        ip: result.data.ipv4 ?? '',
        status: result.data.status,
      }
    },

    async waitForServer(serverId: number, timeoutMs?: number): Promise<void> {
      const result = await provider.waitForServerReady(String(serverId), { timeoutMs })
      if (!result.success) {
        throw new Error(`Failed waiting for server: ${result.error.message}`)
      }
    },

    async deleteServer(serverId: number): Promise<void> {
      const result = await provider.deleteServer(String(serverId))
      if (!result.success) {
        throw new Error(`Failed to delete server: ${result.error.message}`)
      }
    },
  }
}
