/**
 * Hetzner Cloud Provider E2E Tests
 *
 * These tests run against the real Hetzner API and create/delete actual resources.
 * They are NOT run automatically - use `npm run test:e2e` to run them explicitly.
 *
 * Requirements:
 * - HETZNER_TOKEN environment variable with a valid API token
 * - Run with: HETZNER_TOKEN=your-token npm run test:e2e
 *
 * These tests use the smallest server type (cax11) and clean up after themselves.
 * Typical runtime: ~30-60 seconds for the full server lifecycle test.
 */

import { describe, it, expect, beforeEach, afterAll } from 'vitest'
import { createHetznerProvider, validateHetznerToken } from '../src/providers/hetzner'
import type { CloudProvider } from '../src/providers/types'

// =============================================================================
// Test Utilities
// =============================================================================

/**
 * Generate a unique name for test resources to avoid conflicts.
 */
const generateTestName = (prefix: string): string =>
  `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

/**
 * Resources created during tests that need cleanup.
 */
const createdResources: {
  servers: string[]
  sshKeys: string[]
} = {
  servers: [],
  sshKeys: [],
}

// =============================================================================
// E2E Tests
// =============================================================================

describe('Hetzner E2E Tests', () => {
  let provider: CloudProvider

  beforeEach(() => {
    const token = process.env.HETZNER_TOKEN
    if (!token) {
      throw new Error(
        'HETZNER_TOKEN environment variable is required.\n' +
          'Run with: HETZNER_TOKEN=your-token npm run test:e2e'
      )
    }
    provider = createHetznerProvider(token)
  })

  afterAll(async () => {
    // Cleanup all created resources
    const token = process.env.HETZNER_TOKEN
    if (!token) return

    const provider = createHetznerProvider(token)

    // Delete servers first (they may depend on SSH keys)
    for (const serverId of createdResources.servers) {
      try {
        await provider.deleteServer(serverId)
        console.log(`Cleaned up server: ${serverId}`)
      } catch (error) {
        console.error(`Failed to cleanup server ${serverId}:`, error)
      }
    }

    // Wait a bit for servers to be deleted before deleting SSH keys
    if (createdResources.servers.length > 0) {
      await new Promise((resolve) => setTimeout(resolve, 5000))
    }

    // Delete SSH keys
    for (const keyId of createdResources.sshKeys) {
      try {
        await provider.deleteSSHKey(keyId)
        console.log(`Cleaned up SSH key: ${keyId}`)
      } catch (error) {
        console.error(`Failed to cleanup SSH key ${keyId}:`, error)
      }
    }
  })

  describe('Token validation', () => {
    it('should validate a valid token', async () => {
      const result = await validateHetznerToken(process.env.HETZNER_TOKEN!)
      expect(result.success).toBe(true)
    })
  })

  describe('SSH Key operations', () => {
    it('should create and retrieve an SSH key', async () => {
      const keyName = generateTestName('deploybox-test-key')
      const publicKey =
        'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAICeWOW3Tc3NxJoQ23kJIWd6dDf5i4P4ucoAhEKMjq8be test@deploybox'

      const createResult = await provider.createSSHKey({
        name: keyName,
        publicKey,
        labels: { purpose: 'e2e-test' },
      })

      if (!createResult.success) {
        console.error('SSH key creation failed:', createResult.error)
      }
      expect(createResult.success).toBe(true)
      if (createResult.success) {
        createdResources.sshKeys.push(createResult.data.id)
        expect(createResult.data.name).toBe(keyName)
        expect(createResult.data.fingerprint).toBeDefined()

        // Get by ID
        const getResult = await provider.getSSHKey(createResult.data.id)
        expect(getResult.success).toBe(true)
        if (getResult.success) {
          expect(getResult.data.id).toBe(createResult.data.id)
          expect(getResult.data.name).toBe(keyName)
        }

        // Get by name
        const getByNameResult = await provider.getSSHKeyByName(keyName)
        expect(getByNameResult.success).toBe(true)
        if (getByNameResult.success) {
          expect(getByNameResult.data).not.toBeNull()
          expect(getByNameResult.data?.name).toBe(keyName)
        }
      }
    })

    it('should return null for non-existent SSH key by name', async () => {
      const result = await provider.getSSHKeyByName('non-existent-key-' + Date.now())
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.data).toBeNull()
      }
    })

    it('should list SSH keys', async () => {
      const result = await provider.listSSHKeys()
      expect(result.success).toBe(true)
      if (result.success) {
        expect(Array.isArray(result.data)).toBe(true)
      }
    })

    it('should return existing key when creating duplicate', async () => {
      const keyName = generateTestName('deploybox-test-dup')
      const publicKey =
        'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIAnpzmzhgqsOH2sRYinAwmo4r2XR6kC6f12ECvVYvT4F test2@deploybox'

      const firstCreate = await provider.createSSHKey({ name: keyName, publicKey })
      if (!firstCreate.success) {
        console.error('First SSH key creation failed:', firstCreate.error)
      }
      expect(firstCreate.success).toBe(true)
      if (firstCreate.success) {
        createdResources.sshKeys.push(firstCreate.data.id)

        // Second create should return existing key
        const secondCreate = await provider.createSSHKey({ name: keyName, publicKey })
        expect(secondCreate.success).toBe(true)
        if (secondCreate.success) {
          expect(secondCreate.data.id).toBe(firstCreate.data.id)
        }
      }
    })
  })

  describe('Server operations', () => {
    it('should list servers', async () => {
      const result = await provider.listServers()
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.data.items).toBeDefined()
        expect(Array.isArray(result.data.items)).toBe(true)
      }
    })

    it('should return null for non-existent server by name', async () => {
      const result = await provider.getServerByName('non-existent-server-' + Date.now())
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.data).toBeNull()
      }
    })

    it('should return error for non-existent server by ID', async () => {
      const result = await provider.getServer('999999999')
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.error.code).toBe('RESOURCE_NOT_FOUND')
      }
    })

    // Full server lifecycle test - creates and deletes a real server
    it('should create, wait for, and delete a server', async () => {
      console.log('\n📋 Starting server lifecycle test...\n')

      // First, create an SSH key for the server
      const keyName = generateTestName('deploybox-server-test-key')
      const publicKey =
        'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIPofscVJHBPca6Z+wuGSWl7UUxl6daMKI8WzkKhNR5Kr test3@deploybox'

      console.log('1. Creating SSH key...')
      const keyResult = await provider.createSSHKey({ name: keyName, publicKey })
      expect(keyResult.success).toBe(true)
      if (!keyResult.success) {
        console.error('   Failed:', keyResult.error.message)
        return
      }
      console.log(`   ✓ SSH key created (ID: ${keyResult.data.id})\n`)

      createdResources.sshKeys.push(keyResult.data.id)

      // Create server with smallest ARM type (most cost-effective)
      const serverName = generateTestName('deploybox-test-server')
      console.log('2. Creating server (cax11 in fsn1)...')
      const createResult = await provider.createServer({
        name: serverName,
        serverType: 'cax11',
        location: 'fsn1',
        image: 'docker-ce',
        sshKeyIds: [keyResult.data.id],
        labels: { purpose: 'e2e-test' },
      })

      if (!createResult.success) {
        console.error('   ✗ Server creation failed:', createResult.error)
      }
      expect(createResult.success).toBe(true)
      if (!createResult.success) {
        return
      }
      console.log(`   ✓ Server created (ID: ${createResult.data.id})\n`)

      createdResources.servers.push(createResult.data.id)
      expect(createResult.data.name).toBe(serverName)
      expect(createResult.data.status).toMatch(/^(initializing|starting|running)$/)

      // Wait for server to be ready
      console.log('3. Waiting for server to be ready...')
      const startWait = Date.now()
      const waitResult = await provider.waitForServerReady(createResult.data.id, {
        timeoutMs: 180000, // 3 minutes
        pollIntervalMs: 3000,
        onStatusChange: (status) => console.log(`   Status: ${status}`),
      })

      expect(waitResult.success).toBe(true)
      if (!waitResult.success) {
        console.error('   Failed:', waitResult.error.message)
        return
      }
      const waitTime = ((Date.now() - startWait) / 1000).toFixed(1)
      console.log(`   ✓ Server ready (took ${waitTime}s)\n`)

      // Verify server is running
      console.log('4. Verifying server details...')
      const getResult = await provider.getServer(createResult.data.id)
      expect(getResult.success).toBe(true)
      if (getResult.success) {
        expect(getResult.data.status).toBe('running')
        expect(getResult.data.ipv4).not.toBeNull()
        console.log(`   Name: ${getResult.data.name}`)
        console.log(`   IPv4: ${getResult.data.ipv4}`)
        console.log(`   Status: ${getResult.data.status}`)
        console.log(`   Location: ${getResult.data.location}\n`)
      }

      // Delete server
      console.log('5. Deleting server...')
      const deleteResult = await provider.deleteServer(createResult.data.id)
      expect(deleteResult.success).toBe(true)
      console.log('   ✓ Server deleted\n')

      // Remove from cleanup list since we just deleted it
      const serverIndex = createdResources.servers.indexOf(createResult.data.id)
      if (serverIndex > -1) {
        createdResources.servers.splice(serverIndex, 1)
      }

      console.log('✅ Server lifecycle test complete!\n')
    })
  })

  describe('Error handling', () => {
    it('should handle invalid server ID format', async () => {
      const result = await provider.getServer('invalid')
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.error.code).toBe('INVALID_INPUT')
      }
    })

    it('should handle invalid SSH key ID format', async () => {
      const result = await provider.deleteSSHKey('invalid')
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.error.code).toBe('INVALID_INPUT')
      }
    })
  })
})
