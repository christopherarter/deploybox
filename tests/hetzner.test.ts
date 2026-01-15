/**
 * Hetzner Cloud Provider Unit Tests
 *
 * These are unit tests with mocked fetch calls. They test the provider
 * interface, error handling, and response transformation without making
 * real API calls.
 *
 * For E2E tests against the real Hetzner API, see hetzner.e2e.test.ts
 * Run E2E tests with: npm run test:e2e
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  createHetznerProvider,
  validateHetznerToken,
  createLegacyHetznerProvider,
} from '../src/providers/hetzner'
import type { CloudProvider } from '../src/providers/types'

// =============================================================================
// Test Utilities
// =============================================================================

/**
 * Valid token format (64 alphanumeric characters).
 */
const VALID_TOKEN_FORMAT = 'a'.repeat(64)

// =============================================================================
// Unit Tests (Mocked)
// =============================================================================

describe('createHetznerProvider', () => {
  describe('factory function', () => {
    it('should throw error for empty token', () => {
      expect(() => createHetznerProvider('')).toThrow('Hetzner API token is required')
    })

    it('should throw error for whitespace-only token', () => {
      expect(() => createHetznerProvider('   ')).toThrow('Hetzner API token is required')
    })

    it('should create provider with valid token format', () => {
      const provider = createHetznerProvider(VALID_TOKEN_FORMAT)
      expect(provider).toBeDefined()
      expect(provider.name).toBe('hetzner')
    })

    it('should create provider with non-standard token format but warn', () => {
      // This should not throw, just warn
      const provider = createHetznerProvider('short-token')
      expect(provider).toBeDefined()
      expect(provider.name).toBe('hetzner')
    })
  })

  describe('provider interface', () => {
    let provider: CloudProvider

    beforeEach(() => {
      provider = createHetznerProvider(VALID_TOKEN_FORMAT)
    })

    it('should have name property', () => {
      expect(provider.name).toBe('hetzner')
    })

    it('should have all server methods', () => {
      expect(typeof provider.createServer).toBe('function')
      expect(typeof provider.getServer).toBe('function')
      expect(typeof provider.getServerByName).toBe('function')
      expect(typeof provider.listServers).toBe('function')
      expect(typeof provider.deleteServer).toBe('function')
      expect(typeof provider.waitForServerReady).toBe('function')
    })

    it('should have all SSH key methods', () => {
      expect(typeof provider.createSSHKey).toBe('function')
      expect(typeof provider.getSSHKey).toBe('function')
      expect(typeof provider.getSSHKeyByName).toBe('function')
      expect(typeof provider.listSSHKeys).toBe('function')
      expect(typeof provider.deleteSSHKey).toBe('function')
    })
  })
})

describe('validateHetznerToken', () => {
  it('should return error for empty token', async () => {
    const result = await validateHetznerToken('')
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.code).toBe('AUTHENTICATION_FAILED')
      expect(result.error.message).toContain('required but was empty')
    }
  })

  it('should return error for invalid token format', async () => {
    const result = await validateHetznerToken('short-token')
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.code).toBe('AUTHENTICATION_FAILED')
      expect(result.error.message).toContain('format is invalid')
    }
  })
})

describe('error mapping', () => {
  let provider: CloudProvider
  let originalFetch: typeof fetch

  beforeEach(() => {
    provider = createHetznerProvider(VALID_TOKEN_FORMAT)
    originalFetch = global.fetch
  })

  afterEach(() => {
    global.fetch = originalFetch
  })

  it('should map 401 to AUTHENTICATION_FAILED', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      headers: new Headers(),
      json: () => Promise.resolve({ error: { code: 'unauthorized', message: 'Invalid token' } }),
    })

    const result = await provider.getServer('12345')
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.code).toBe('AUTHENTICATION_FAILED')
      expect(result.error.statusCode).toBe(401)
    }
  })

  it('should map 403 to AUTHORIZATION_FAILED', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      headers: new Headers(),
      json: () => Promise.resolve({ error: { code: 'forbidden', message: 'Access denied' } }),
    })

    const result = await provider.getServer('12345')
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.code).toBe('AUTHORIZATION_FAILED')
      expect(result.error.statusCode).toBe(403)
    }
  })

  it('should map 404 to RESOURCE_NOT_FOUND', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
      headers: new Headers(),
      json: () => Promise.resolve({ error: { code: 'not_found', message: 'Server not found' } }),
    })

    const result = await provider.getServer('12345')
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.code).toBe('RESOURCE_NOT_FOUND')
      expect(result.error.statusCode).toBe(404)
    }
  })

  it('should map 409 to RESOURCE_ALREADY_EXISTS', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 409,
      headers: new Headers(),
      json: () => Promise.resolve({ error: { code: 'conflict', message: 'Already exists' } }),
    })

    const result = await provider.createSSHKey({ name: 'test', publicKey: 'ssh-rsa AAAA...' })
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.code).toBe('RESOURCE_ALREADY_EXISTS')
      expect(result.error.statusCode).toBe(409)
    }
  })

  it('should map 429 to RATE_LIMITED with retryAfter', async () => {
    const headers = new Headers()
    headers.set('Retry-After', '60')

    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 429,
      headers,
      json: () =>
        Promise.resolve({ error: { code: 'rate_limit_exceeded', message: 'Too many requests' } }),
    })

    const result = await provider.listServers()
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.code).toBe('RATE_LIMITED')
      expect(result.error.statusCode).toBe(429)
      expect(result.error.retryAfter).toBe(60)
    }
  })

  it('should map 500+ to PROVIDER_ERROR', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 503,
      headers: new Headers(),
      json: () =>
        Promise.resolve({ error: { code: 'service_unavailable', message: 'Try again later' } }),
    })

    const result = await provider.listServers()
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.code).toBe('PROVIDER_ERROR')
      expect(result.error.statusCode).toBe(503)
    }
  })

  it('should map network errors to NETWORK_ERROR', async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error('getaddrinfo ENOTFOUND'))

    const result = await provider.listServers()
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.code).toBe('NETWORK_ERROR')
      expect(result.error.message).toContain('Network request failed')
    }
  })
})

describe('input validation', () => {
  let provider: CloudProvider

  beforeEach(() => {
    provider = createHetznerProvider(VALID_TOKEN_FORMAT)
  })

  it('should return error for non-numeric server ID', async () => {
    const result = await provider.getServer('not-a-number')
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.code).toBe('INVALID_INPUT')
      expect(result.error.message).toContain('Invalid server ID')
    }
  })

  it('should return error for non-numeric SSH key ID', async () => {
    const result = await provider.getSSHKey('not-a-number')
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.code).toBe('INVALID_INPUT')
      expect(result.error.message).toContain('Invalid SSH key ID')
    }
  })
})

describe('server response transformation', () => {
  let provider: CloudProvider
  let originalFetch: typeof fetch

  beforeEach(() => {
    provider = createHetznerProvider(VALID_TOKEN_FORMAT)
    originalFetch = global.fetch
  })

  afterEach(() => {
    global.fetch = originalFetch
  })

  it('should transform Hetzner server response to Server type', async () => {
    const hetznerResponse = {
      server: {
        id: 12345,
        name: 'my-server',
        status: 'running',
        public_net: {
          ipv4: { ip: '1.2.3.4' },
          ipv6: { ip: '2001:db8::1' },
        },
        server_type: { name: 'cax11' },
        datacenter: { name: 'fsn1-dc3', location: { name: 'fsn1' } },
        created: '2024-01-01T00:00:00+00:00',
        labels: { env: 'production' },
      },
    }

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve(hetznerResponse),
    })

    const result = await provider.getServer('12345')
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data).toEqual({
        id: '12345',
        name: 'my-server',
        status: 'running',
        ipv4: '1.2.3.4',
        ipv6: '2001:db8::1',
        serverType: 'cax11',
        location: 'fsn1',
        createdAt: '2024-01-01T00:00:00+00:00',
        labels: { env: 'production' },
      })
    }
  })

  it('should handle null IPv4/IPv6 addresses', async () => {
    const hetznerResponse = {
      server: {
        id: 12345,
        name: 'my-server',
        status: 'initializing',
        public_net: {
          ipv4: null,
          ipv6: null,
        },
        server_type: { name: 'cax11' },
        datacenter: { name: 'fsn1-dc3', location: { name: 'fsn1' } },
        created: '2024-01-01T00:00:00+00:00',
        labels: {},
      },
    }

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve(hetznerResponse),
    })

    const result = await provider.getServer('12345')
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.ipv4).toBeNull()
      expect(result.data.ipv6).toBeNull()
    }
  })

  it('should map unknown status to "unknown"', async () => {
    const hetznerResponse = {
      server: {
        id: 12345,
        name: 'my-server',
        status: 'some-new-status',
        public_net: { ipv4: { ip: '1.2.3.4' }, ipv6: null },
        server_type: { name: 'cax11' },
        datacenter: { name: 'fsn1-dc3', location: { name: 'fsn1' } },
        created: '2024-01-01T00:00:00+00:00',
        labels: {},
      },
    }

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve(hetznerResponse),
    })

    const result = await provider.getServer('12345')
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.status).toBe('unknown')
    }
  })
})

describe('createServer name check', () => {
  let provider: CloudProvider
  let originalFetch: typeof fetch

  beforeEach(() => {
    provider = createHetznerProvider(VALID_TOKEN_FORMAT)
    originalFetch = global.fetch
  })

  afterEach(() => {
    global.fetch = originalFetch
  })

  it('should check for existing server before creating', async () => {
    // Mock getServerByName to return existing server
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () =>
        Promise.resolve({
          servers: [
            {
              id: 99999,
              name: 'existing-server',
              status: 'running',
              public_net: { ipv4: { ip: '1.2.3.4' }, ipv6: null },
              server_type: { name: 'cax11' },
              datacenter: { name: 'fsn1-dc3', location: { name: 'fsn1' } },
              created: '2024-01-01T00:00:00+00:00',
              labels: {},
            },
          ],
        }),
    })

    const result = await provider.createServer({
      name: 'existing-server',
      serverType: 'cax11',
      location: 'fsn1',
      image: 'docker-ce',
      sshKeyIds: ['12345'],
    })

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.code).toBe('RESOURCE_ALREADY_EXISTS')
      expect(result.error.message).toContain('already exists')
      expect(result.error.message).toContain('99999')
    }
  })
})

describe('Legacy provider compatibility', () => {
  let originalFetch: typeof fetch

  beforeEach(() => {
    originalFetch = global.fetch
  })

  afterEach(() => {
    global.fetch = originalFetch
  })

  it('should create legacy provider', () => {
    const legacyProvider = createLegacyHetznerProvider(VALID_TOKEN_FORMAT)
    expect(typeof legacyProvider.createSSHKey).toBe('function')
    expect(typeof legacyProvider.getSSHKeyByName).toBe('function')
    expect(typeof legacyProvider.createServer).toBe('function')
    expect(typeof legacyProvider.getServerByName).toBe('function')
    expect(typeof legacyProvider.waitForServer).toBe('function')
    expect(typeof legacyProvider.deleteServer).toBe('function')
  })

  it('should throw errors from legacy provider methods', async () => {
    const legacyProvider = createLegacyHetznerProvider(VALID_TOKEN_FORMAT)

    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      headers: new Headers(),
      json: () => Promise.resolve({ error: { code: 'unauthorized', message: 'Invalid token' } }),
    })

    await expect(legacyProvider.getSSHKeyByName('test')).rejects.toThrow('Failed to get SSH key')
  })
})
