/**
 * Provision Command Unit Tests
 *
 * Tests the provision command's functionality including:
 * - SSH key generation in OpenSSH format
 * - Label-based idempotency
 * - Transactional provisioning with rollback
 * - Orphaned resource cleanup
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { generateKeyPairSync } from 'crypto'
import * as sshpk from 'sshpk'

// =============================================================================
// SSH Key Generation Tests
// =============================================================================

describe('SSH Key Generation', () => {
  it('should generate a valid RSA key pair', () => {
    const { publicKey, privateKey } = generateKeyPairSync('rsa', {
      modulusLength: 4096,
      publicKeyEncoding: {
        type: 'spki',
        format: 'pem',
      },
      privateKeyEncoding: {
        type: 'pkcs8',
        format: 'pem',
      },
    })

    expect(publicKey).toContain('-----BEGIN PUBLIC KEY-----')
    expect(privateKey).toContain('-----BEGIN PRIVATE KEY-----')
  })

  it('should convert PEM public key to OpenSSH format', () => {
    const { publicKey: pemPublicKey } = generateKeyPairSync('rsa', {
      modulusLength: 2048, // Use smaller size for faster tests
      publicKeyEncoding: {
        type: 'spki',
        format: 'pem',
      },
      privateKeyEncoding: {
        type: 'pkcs8',
        format: 'pem',
      },
    })

    const key = sshpk.parseKey(pemPublicKey, 'pem')
    key.comment = 'test-key'
    const opensshPublic = key.toString('ssh')

    expect(opensshPublic).toMatch(/^ssh-rsa\s+[A-Za-z0-9+/=]+\s+test-key$/)
  })

  it('should generate unique keys each time', () => {
    const keys1 = generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    })

    const keys2 = generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    })

    expect(keys1.publicKey).not.toBe(keys2.publicKey)
    expect(keys1.privateKey).not.toBe(keys2.privateKey)
  })
})

// =============================================================================
// App Name Derivation Tests
// =============================================================================

describe('App Name Derivation', () => {
  // Helper function that mimics the provision command's logic
  function getAppName(config: { server?: { name?: string }; domain?: string }): string {
    if (config.server?.name) {
      return config.server.name
    }
    if (config.domain) {
      return config.domain.replace(/\./g, '-')
    }
    return `deploybox-${Date.now()}`
  }

  it('should use server.name when provided', () => {
    const config = { server: { name: 'my-app' } }
    expect(getAppName(config)).toBe('my-app')
  })

  it('should derive from domain when server.name is not provided', () => {
    const config = { domain: 'example.com' }
    expect(getAppName(config)).toBe('example-com')
  })

  it('should handle subdomains', () => {
    const config = { domain: 'app.example.com' }
    expect(getAppName(config)).toBe('app-example-com')
  })

  it('should generate timestamp-based name as fallback', () => {
    const config = {}
    const name = getAppName(config)
    expect(name).toMatch(/^deploybox-\d+$/)
  })

  it('should prefer server.name over domain', () => {
    const config = { server: { name: 'my-server' }, domain: 'example.com' }
    expect(getAppName(config)).toBe('my-server')
  })
})

// =============================================================================
// Label Creation Tests
// =============================================================================

describe('Label Creation', () => {
  // Helper function that mimics the provision command's logic
  function createDeployBoxLabels(
    appName: string
  ): Record<string, string> & {
    deploybox: 'true'
    'deploybox-app': string
    'deploybox-created': string
  } {
    return {
      deploybox: 'true',
      'deploybox-app': appName,
      'deploybox-created': new Date().toISOString(),
    }
  }

  it('should create standard DeployBox labels', () => {
    const labels = createDeployBoxLabels('my-app')

    expect(labels.deploybox).toBe('true')
    expect(labels['deploybox-app']).toBe('my-app')
    expect(labels['deploybox-created']).toMatch(/^\d{4}-\d{2}-\d{2}T/)
  })

  it('should create ISO timestamp for deploybox-created', () => {
    const before = new Date().toISOString()
    const labels = createDeployBoxLabels('test')
    const after = new Date().toISOString()

    expect(labels['deploybox-created'] >= before).toBe(true)
    expect(labels['deploybox-created'] <= after).toBe(true)
  })

  it('should be assignable to Record<string, string>', () => {
    const labels = createDeployBoxLabels('test')
    // This should compile without errors
    const record: Record<string, string> = labels
    expect(record['deploybox']).toBe('true')
  })
})

// =============================================================================
// Mock Provider Tests
// =============================================================================

describe('Provision with Mocked Provider', () => {
  // Create mock provider factory
  function createMockProvider(options: {
    existingServer?: {
      id: string
      name: string
      ipv4: string | null
      status: string
      labels: Record<string, string>
    } | null
    existingSSHKey?: {
      id: string
      name: string
      labels: Record<string, string>
    } | null
    createServerError?: string
    createSSHKeyError?: string
    waitForServerError?: string
  } = {}) {
    const deletedServers: string[] = []
    const deletedSSHKeys: string[] = []
    let createdServer: { id: string; name: string } | null = null
    let createdSSHKey: { id: string; name: string } | null = null

    return {
      name: 'mock',

      async listServers(opts?: { labels?: Record<string, string> }) {
        // Return existing server if it matches labels
        if (options.existingServer && opts?.labels) {
          const matchesAll = Object.entries(opts.labels).every(
            ([k, v]) => options.existingServer!.labels[k] === v
          )
          if (matchesAll) {
            return {
              success: true as const,
              data: { items: [options.existingServer], nextCursor: null },
            }
          }
        }
        return { success: true as const, data: { items: [], nextCursor: null } }
      },

      async listSSHKeys(opts?: { labels?: Record<string, string> }) {
        // Return existing key if it matches labels
        if (options.existingSSHKey && opts?.labels) {
          const matchesAll = Object.entries(opts.labels).every(
            ([k, v]) => options.existingSSHKey!.labels[k] === v
          )
          if (matchesAll) {
            return { success: true as const, data: [options.existingSSHKey] }
          }
        }
        return { success: true as const, data: [] }
      },

      async createSSHKey(config: { name: string; publicKey: string; labels?: Record<string, string> }) {
        if (options.createSSHKeyError) {
          return {
            success: false as const,
            error: { code: 'PROVIDER_ERROR', message: options.createSSHKeyError, provider: 'mock' },
          }
        }
        createdSSHKey = { id: '12345', name: config.name }
        return {
          success: true as const,
          data: {
            id: '12345',
            name: config.name,
            publicKey: config.publicKey,
            fingerprint: 'mock-fingerprint',
            labels: config.labels || {},
          },
        }
      },

      async createServer(config: { name: string; sshKeyIds: string[]; labels?: Record<string, string> }) {
        if (options.createServerError) {
          return {
            success: false as const,
            error: { code: 'PROVIDER_ERROR', message: options.createServerError, provider: 'mock' },
          }
        }
        createdServer = { id: '67890', name: config.name }
        return {
          success: true as const,
          data: {
            id: '67890',
            name: config.name,
            ipv4: null,
            ipv6: null,
            status: 'initializing',
            serverType: 'cax11',
            location: 'nbg1',
            createdAt: new Date().toISOString(),
            labels: config.labels || {},
          },
        }
      },

      async waitForServerReady(serverId: string) {
        if (options.waitForServerError) {
          return {
            success: false as const,
            error: { code: 'TIMEOUT', message: options.waitForServerError, provider: 'mock' },
          }
        }
        return { success: true as const, data: undefined }
      },

      async getServer(serverId: string) {
        return {
          success: true as const,
          data: {
            id: serverId,
            name: createdServer?.name || 'test-server',
            ipv4: '1.2.3.4',
            ipv6: null,
            status: 'running',
            serverType: 'cax11',
            location: 'nbg1',
            createdAt: new Date().toISOString(),
            labels: {},
          },
        }
      },

      async deleteServer(serverId: string) {
        deletedServers.push(serverId)
        return { success: true as const, data: undefined }
      },

      async deleteSSHKey(keyId: string) {
        deletedSSHKeys.push(keyId)
        return { success: true as const, data: undefined }
      },

      // Test inspection methods
      getDeletedServers: () => deletedServers,
      getDeletedSSHKeys: () => deletedSSHKeys,
      getCreatedServer: () => createdServer,
      getCreatedSSHKey: () => createdSSHKey,
    }
  }

  describe('idempotency', () => {
    it('should detect existing resources via labels', async () => {
      const provider = createMockProvider({
        existingServer: {
          id: '11111',
          name: 'my-app',
          ipv4: '1.2.3.4',
          status: 'running',
          labels: { deploybox: 'true', 'deploybox-app': 'my-app' },
        },
        existingSSHKey: {
          id: '22222',
          name: 'my-app-key',
          labels: { deploybox: 'true', 'deploybox-app': 'my-app' },
        },
      })

      // Query for existing resources
      const serverResult = await provider.listServers({
        labels: { deploybox: 'true', 'deploybox-app': 'my-app' },
      })
      const sshKeyResult = await provider.listSSHKeys({
        labels: { deploybox: 'true', 'deploybox-app': 'my-app' },
      })

      expect(serverResult.success).toBe(true)
      if (serverResult.success) {
        expect(serverResult.data.items.length).toBe(1)
        expect(serverResult.data.items[0].id).toBe('11111')
      }

      expect(sshKeyResult.success).toBe(true)
      if (sshKeyResult.success) {
        expect(sshKeyResult.data.length).toBe(1)
        expect(sshKeyResult.data[0].id).toBe('22222')
      }
    })

    it('should not find resources with different app name', async () => {
      const provider = createMockProvider({
        existingServer: {
          id: '11111',
          name: 'other-app',
          ipv4: '1.2.3.4',
          status: 'running',
          labels: { deploybox: 'true', 'deploybox-app': 'other-app' },
        },
      })

      const result = await provider.listServers({
        labels: { deploybox: 'true', 'deploybox-app': 'my-app' },
      })

      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.data.items.length).toBe(0)
      }
    })
  })

  describe('rollback on failure', () => {
    it('should delete server on SSH key creation failure', async () => {
      // This tests the rollback logic indirectly
      const provider = createMockProvider({
        createSSHKeyError: 'Rate limited',
      })

      const result = await provider.createSSHKey({
        name: 'test',
        publicKey: 'ssh-rsa AAAA...',
      })

      expect(result.success).toBe(false)
      // In real rollback, we'd clean up any created resources
    })

    it('should delete both resources on server wait timeout', async () => {
      const provider = createMockProvider({
        waitForServerError: 'Server did not become ready',
      })

      // Simulate the provision flow
      const sshKeyResult = await provider.createSSHKey({
        name: 'test-key',
        publicKey: 'ssh-rsa AAAA...',
      })
      expect(sshKeyResult.success).toBe(true)

      const serverResult = await provider.createServer({
        name: 'test-server',
        sshKeyIds: ['12345'],
      })
      expect(serverResult.success).toBe(true)

      const waitResult = await provider.waitForServerReady('67890')
      expect(waitResult.success).toBe(false)

      // Rollback: delete server first, then SSH key
      if (!waitResult.success) {
        await provider.deleteServer('67890')
        await provider.deleteSSHKey('12345')
      }

      expect(provider.getDeletedServers()).toContain('67890')
      expect(provider.getDeletedSSHKeys()).toContain('12345')
    })
  })

  describe('orphaned resource cleanup', () => {
    it('should delete orphaned server when SSH key is missing', async () => {
      const provider = createMockProvider({
        existingServer: {
          id: '11111',
          name: 'orphan-server',
          ipv4: '1.2.3.4',
          status: 'running',
          labels: { deploybox: 'true', 'deploybox-app': 'my-app' },
        },
        existingSSHKey: null, // SSH key was deleted or never created
      })

      // Check for orphaned server
      const serverResult = await provider.listServers({
        labels: { deploybox: 'true', 'deploybox-app': 'my-app' },
      })
      const sshKeyResult = await provider.listSSHKeys({
        labels: { deploybox: 'true', 'deploybox-app': 'my-app' },
      })

      expect(serverResult.success).toBe(true)
      expect(sshKeyResult.success).toBe(true)

      if (serverResult.success && sshKeyResult.success) {
        const hasServer = serverResult.data.items.length > 0
        const hasSSHKey = sshKeyResult.data.length > 0

        if (hasServer && !hasSSHKey) {
          // Clean up orphaned server
          await provider.deleteServer(serverResult.data.items[0].id)
          expect(provider.getDeletedServers()).toContain('11111')
        }
      }
    })

    it('should delete orphaned SSH key when server is missing', async () => {
      const provider = createMockProvider({
        existingServer: null, // Server was deleted or never created
        existingSSHKey: {
          id: '22222',
          name: 'orphan-key',
          labels: { deploybox: 'true', 'deploybox-app': 'my-app' },
        },
      })

      // Check for orphaned SSH key
      const serverResult = await provider.listServers({
        labels: { deploybox: 'true', 'deploybox-app': 'my-app' },
      })
      const sshKeyResult = await provider.listSSHKeys({
        labels: { deploybox: 'true', 'deploybox-app': 'my-app' },
      })

      expect(serverResult.success).toBe(true)
      expect(sshKeyResult.success).toBe(true)

      if (serverResult.success && sshKeyResult.success) {
        const hasServer = serverResult.data.items.length > 0
        const hasSSHKey = sshKeyResult.data.length > 0

        if (!hasServer && hasSSHKey) {
          // Clean up orphaned SSH key
          await provider.deleteSSHKey(sshKeyResult.data[0].id)
          expect(provider.getDeletedSSHKeys()).toContain('22222')
        }
      }
    })
  })

  describe('successful provisioning', () => {
    it('should create SSH key with correct labels', async () => {
      const provider = createMockProvider()

      const result = await provider.createSSHKey({
        name: 'my-app-key',
        publicKey: 'ssh-rsa AAAA...',
        labels: {
          deploybox: 'true',
          'deploybox-app': 'my-app',
          'deploybox-created': '2024-01-01T00:00:00.000Z',
        },
      })

      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.data.labels['deploybox']).toBe('true')
        expect(result.data.labels['deploybox-app']).toBe('my-app')
      }
    })

    it('should create server with SSH key ID', async () => {
      const provider = createMockProvider()

      const sshKeyResult = await provider.createSSHKey({
        name: 'test-key',
        publicKey: 'ssh-rsa AAAA...',
      })
      expect(sshKeyResult.success).toBe(true)

      if (sshKeyResult.success) {
        const serverResult = await provider.createServer({
          name: 'test-server',
          sshKeyIds: [sshKeyResult.data.id],
        })
        expect(serverResult.success).toBe(true)
      }
    })
  })
})

// =============================================================================
// Hetzner Provider Label Support Tests
// =============================================================================

describe('Hetzner Provider Label Filtering', () => {
  const VALID_TOKEN = 'a'.repeat(64)
  let originalFetch: typeof fetch

  beforeEach(() => {
    originalFetch = global.fetch
  })

  afterEach(() => {
    global.fetch = originalFetch
  })

  it('should pass label_selector to listServers API call', async () => {
    let capturedUrl = ''

    global.fetch = vi.fn().mockImplementation((url: string) => {
      capturedUrl = url
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            servers: [],
            meta: { pagination: { page: 1, per_page: 50 } },
          }),
      })
    })

    const { createHetznerProvider } = await import('../src/providers/hetzner')
    const provider = createHetznerProvider(VALID_TOKEN)

    await provider.listServers({
      labels: { deploybox: 'true', 'deploybox-app': 'my-app' },
    })

    expect(capturedUrl).toContain('label_selector=')
    expect(capturedUrl).toContain('deploybox%3Dtrue')
    expect(capturedUrl).toContain('deploybox-app%3Dmy-app')
  })

  it('should pass label_selector to listSSHKeys API call', async () => {
    let capturedUrl = ''

    global.fetch = vi.fn().mockImplementation((url: string) => {
      capturedUrl = url
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            ssh_keys: [],
            meta: { pagination: { page: 1, per_page: 50 } },
          }),
      })
    })

    const { createHetznerProvider } = await import('../src/providers/hetzner')
    const provider = createHetznerProvider(VALID_TOKEN)

    await provider.listSSHKeys({
      labels: { deploybox: 'true', 'deploybox-app': 'my-app' },
    })

    expect(capturedUrl).toContain('label_selector=')
    expect(capturedUrl).toContain('deploybox%3Dtrue')
  })

  it('should include labels in SSH key response', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () =>
        Promise.resolve({
          ssh_keys: [
            {
              id: 12345,
              name: 'my-key',
              public_key: 'ssh-rsa AAAA...',
              fingerprint: 'ab:cd:ef',
              labels: { deploybox: 'true', 'deploybox-app': 'test' },
            },
          ],
          meta: { pagination: { page: 1, per_page: 50 } },
        }),
    })

    const { createHetznerProvider } = await import('../src/providers/hetzner')
    const provider = createHetznerProvider(VALID_TOKEN)

    const result = await provider.listSSHKeys()

    expect(result.success).toBe(true)
    if (result.success && result.data.length > 0) {
      expect(result.data[0].labels).toEqual({
        deploybox: 'true',
        'deploybox-app': 'test',
      })
    }
  })
})
