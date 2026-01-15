/**
 * Deploy Command Unit Tests
 *
 * Tests the deploy command's functionality including:
 * - Configuration validation
 * - SSH connection and file operations
 * - Docker file generation and upload
 * - Code sync via rsync
 * - Post-deploy tasks (migrations, seeding, optimization, queue restart)
 * - Docker image cleanup
 * - Output values for GitHub Actions
 * - Error handling and cleanup
 */

import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from 'vitest'

// =============================================================================
// Mocks - Must be defined before imports that use them
// =============================================================================

// Mock @actions/core
vi.mock('@actions/core', () => ({
  getInput: vi.fn(),
  setOutput: vi.fn(),
}))

// Mock the logger
vi.mock('../src/utils/logger', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
    success: vi.fn(),
    step: vi.fn(),
    maskSecret: vi.fn(),
  },
}))

// Create mock SSH client instance
const mockSSHClient = {
  connect: vi.fn(),
  exec: vi.fn(),
  execRaw: vi.fn(),
  writeFile: vi.fn(),
  rsync: vi.fn(),
  disconnect: vi.fn(),
  isConnected: vi.fn(),
}

// Mock SSH client factory
vi.mock('../src/ssh/client', () => ({
  createSSHClient: vi.fn(() => mockSSHClient),
}))

// Create mock Docker generator instance
const mockGenerator = {
  generateDockerCompose: vi.fn(),
  generateDockerfile: vi.fn(),
  generateCaddyfile: vi.fn(),
  generateAll: vi.fn(),
  getTemplateData: vi.fn(),
}

// Mock docker generator factory
vi.mock('../src/docker/generator', () => ({
  createDockerGenerator: vi.fn(() => mockGenerator),
}))

// Mock config parser
vi.mock('../src/config/parser', () => ({
  validateSecrets: vi.fn(),
}))

// =============================================================================
// Import after mocks are set up
// =============================================================================

import { deploy } from '../src/commands/deploy'
import { createSSHClient } from '../src/ssh/client'
import { createDockerGenerator } from '../src/docker/generator'
import { validateSecrets } from '../src/config/parser'
import { logger } from '../src/utils/logger'
import * as core from '@actions/core'
import type { DeployBoxConfig } from '../src/config/schema'

// =============================================================================
// Type definitions for mocked modules
// =============================================================================

type MockedLogger = {
  debug: Mock
  info: Mock
  warning: Mock
  error: Mock
  success: Mock
  step: Mock
  maskSecret: Mock
}

const mockLogger = logger as unknown as MockedLogger
const mockCore = core as {
  getInput: Mock
  setOutput: Mock
}

// =============================================================================
// Test Fixtures
// =============================================================================

const validConfig: DeployBoxConfig = {
  provider: 'hetzner',
  server: { type: 'cax11', location: 'nbg1', image: 'docker-ce' },
  stack: { php: '8.5', database: 'postgres', cache: 'valkey' },
  domain: 'example.com',
  ssl: 'letsencrypt',
  deploy: {
    branch: 'main',
    migrations: true,
    queue_restart: true,
    scheduler: true,
    seed: false,
    optimize: true,
  },
}

const configWithoutDomain: DeployBoxConfig = {
  ...validConfig,
  domain: undefined,
}

const configWithSeedEnabled: DeployBoxConfig = {
  ...validConfig,
  deploy: {
    ...validConfig.deploy,
    seed: true,
  },
}

const configWithAllDisabled: DeployBoxConfig = {
  ...validConfig,
  deploy: {
    branch: 'main',
    migrations: false,
    queue_restart: false,
    scheduler: false,
    seed: false,
    optimize: false,
  },
}

const TEST_SERVER_IP = '192.168.1.100'
const TEST_SSH_KEY = '-----BEGIN OPENSSH PRIVATE KEY-----\ntest-key\n-----END OPENSSH PRIVATE KEY-----'

// =============================================================================
// Helper Functions
// =============================================================================

function setupDefaultMocks(): void {
  // Setup @actions/core mocks
  mockCore.getInput.mockImplementation((name: string) => {
    if (name === 'server_ip') return TEST_SERVER_IP
    if (name === 'ssh_private_key') return TEST_SSH_KEY
    return ''
  })

  // Setup SSH client mocks
  mockSSHClient.connect.mockResolvedValue(undefined)
  mockSSHClient.exec.mockResolvedValue('')
  mockSSHClient.execRaw.mockResolvedValue({ code: 0, stdout: '', stderr: '' })
  mockSSHClient.writeFile.mockResolvedValue(undefined)
  mockSSHClient.rsync.mockResolvedValue(undefined)
  mockSSHClient.isConnected.mockReturnValue(true)

  // Setup Docker generator mocks
  mockGenerator.generateDockerCompose.mockReturnValue('version: "3.8"\nservices: {}')
  mockGenerator.generateDockerfile.mockReturnValue('FROM php:8.5')
  mockGenerator.generateCaddyfile.mockReturnValue(':80 {\n  respond "Hello"\n}')

  // Setup validateSecrets mock
  ;(validateSecrets as Mock).mockReturnValue({ valid: true })
}

function resetAllMocks(): void {
  vi.clearAllMocks()
  mockSSHClient.connect.mockReset()
  mockSSHClient.exec.mockReset()
  mockSSHClient.execRaw.mockReset()
  mockSSHClient.writeFile.mockReset()
  mockSSHClient.rsync.mockReset()
  mockSSHClient.disconnect.mockReset()
  mockSSHClient.isConnected.mockReset()
  mockGenerator.generateDockerCompose.mockReset()
  mockGenerator.generateDockerfile.mockReset()
  mockGenerator.generateCaddyfile.mockReset()
}

// =============================================================================
// Tests
// =============================================================================

describe('deploy', () => {
  beforeEach(() => {
    resetAllMocks()
    setupDefaultMocks()
    // Reset environment variables
    delete process.env.SERVER_IP
    delete process.env.SSH_PRIVATE_KEY
    delete process.env.GITHUB_WORKSPACE
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  // ===========================================================================
  // Configuration Validation
  // ===========================================================================

  describe('configuration validation', () => {
    it('should call validateSecrets with config and deploy command', async () => {
      await deploy(validConfig)

      expect(validateSecrets).toHaveBeenCalledWith(validConfig, 'deploy')
    })

    it('should call validateSecrets before any other operations', async () => {
      await deploy(validConfig)

      const validateCall = (validateSecrets as Mock).mock.invocationCallOrder[0]
      const sshConnectCall = mockSSHClient.connect.mock.invocationCallOrder[0]

      expect(validateCall).toBeLessThan(sshConnectCall)
    })
  })

  // ===========================================================================
  // Required Inputs
  // ===========================================================================

  describe('required inputs', () => {
    it('should throw error when server_ip is missing', async () => {
      mockCore.getInput.mockImplementation((name: string) => {
        if (name === 'server_ip') return ''
        if (name === 'ssh_private_key') return TEST_SSH_KEY
        return ''
      })

      await expect(deploy(validConfig)).rejects.toThrow(
        'server_ip and ssh_private_key are required for deployment'
      )
    })

    it('should throw error when ssh_private_key is missing', async () => {
      mockCore.getInput.mockImplementation((name: string) => {
        if (name === 'server_ip') return TEST_SERVER_IP
        if (name === 'ssh_private_key') return ''
        return ''
      })

      await expect(deploy(validConfig)).rejects.toThrow(
        'server_ip and ssh_private_key are required for deployment'
      )
    })

    it('should throw error when both server_ip and ssh_private_key are missing', async () => {
      mockCore.getInput.mockReturnValue('')

      await expect(deploy(validConfig)).rejects.toThrow(
        'server_ip and ssh_private_key are required for deployment'
      )
    })

    it('should fall back to environment variables for server_ip', async () => {
      mockCore.getInput.mockImplementation((name: string) => {
        if (name === 'ssh_private_key') return TEST_SSH_KEY
        return ''
      })
      process.env.SERVER_IP = '10.0.0.1'

      await deploy(validConfig)

      expect(mockSSHClient.connect).toHaveBeenCalledWith(
        expect.objectContaining({ host: '10.0.0.1' })
      )
    })

    it('should fall back to environment variables for ssh_private_key', async () => {
      mockCore.getInput.mockImplementation((name: string) => {
        if (name === 'server_ip') return TEST_SERVER_IP
        return ''
      })
      process.env.SSH_PRIVATE_KEY = 'env-key-content'

      await deploy(validConfig)

      expect(mockSSHClient.connect).toHaveBeenCalledWith(
        expect.objectContaining({ privateKey: 'env-key-content' })
      )
    })
  })

  // ===========================================================================
  // SSH Connection
  // ===========================================================================

  describe('SSH connection', () => {
    it('should create SSH client via factory', async () => {
      await deploy(validConfig)

      expect(createSSHClient).toHaveBeenCalled()
    })

    it('should connect with correct credentials', async () => {
      await deploy(validConfig)

      expect(mockSSHClient.connect).toHaveBeenCalledWith({
        host: TEST_SERVER_IP,
        username: 'deploy',
        privateKey: TEST_SSH_KEY,
      })
    })

    it('should log connection step', async () => {
      await deploy(validConfig)

      expect(mockLogger.step).toHaveBeenCalledWith(1, 8, 'Connecting to server...')
    })
  })

  // ===========================================================================
  // Docker File Generation
  // ===========================================================================

  describe('Docker file generation', () => {
    it('should create Docker generator with config', async () => {
      await deploy(validConfig)

      expect(createDockerGenerator).toHaveBeenCalledWith(validConfig)
    })

    it('should generate docker-compose.yml', async () => {
      await deploy(validConfig)

      expect(mockGenerator.generateDockerCompose).toHaveBeenCalled()
    })

    it('should generate Dockerfile', async () => {
      await deploy(validConfig)

      expect(mockGenerator.generateDockerfile).toHaveBeenCalled()
    })

    it('should generate Caddyfile', async () => {
      await deploy(validConfig)

      expect(mockGenerator.generateCaddyfile).toHaveBeenCalled()
    })

    it('should log Docker configuration step', async () => {
      await deploy(validConfig)

      expect(mockLogger.step).toHaveBeenCalledWith(2, 8, 'Generating Docker configuration...')
    })
  })

  // ===========================================================================
  // Code Sync
  // ===========================================================================

  describe('code sync', () => {
    it('should create app directory before rsync', async () => {
      await deploy(validConfig)

      expect(mockSSHClient.exec).toHaveBeenCalledWith('mkdir -p /home/deploy/app')
    })

    it('should call rsync with correct excludes', async () => {
      await deploy(validConfig)

      expect(mockSSHClient.rsync).toHaveBeenCalledWith(
        expect.any(String),
        '/home/deploy/app',
        {
          exclude: [
            'node_modules',
            'vendor',
            '.git',
            '.env',
            'storage/logs/*',
            'storage/framework/cache/*',
            'storage/framework/sessions/*',
            'storage/framework/views/*',
          ],
        }
      )
    })

    it('should use GITHUB_WORKSPACE when available', async () => {
      process.env.GITHUB_WORKSPACE = '/github/workspace'

      await deploy(validConfig)

      expect(mockSSHClient.rsync).toHaveBeenCalledWith(
        '/github/workspace',
        '/home/deploy/app',
        expect.any(Object)
      )
    })

    it('should log code sync step', async () => {
      await deploy(validConfig)

      expect(mockLogger.step).toHaveBeenCalledWith(3, 8, 'Syncing application code...')
    })
  })

  // ===========================================================================
  // File Uploads
  // ===========================================================================

  describe('file uploads', () => {
    it('should upload docker-compose.yml to correct path', async () => {
      const composeContent = 'version: "3.8"\nservices: {}'
      mockGenerator.generateDockerCompose.mockReturnValue(composeContent)

      await deploy(validConfig)

      expect(mockSSHClient.writeFile).toHaveBeenCalledWith(
        '/home/deploy/app/docker-compose.yml',
        composeContent
      )
    })

    it('should upload Dockerfile to correct path', async () => {
      const dockerfileContent = 'FROM php:8.5\nWORKDIR /app'
      mockGenerator.generateDockerfile.mockReturnValue(dockerfileContent)

      await deploy(validConfig)

      expect(mockSSHClient.writeFile).toHaveBeenCalledWith(
        '/home/deploy/app/Dockerfile',
        dockerfileContent
      )
    })

    it('should upload Caddyfile to correct path', async () => {
      const caddyfileContent = ':80 {\n  respond "OK"\n}'
      mockGenerator.generateCaddyfile.mockReturnValue(caddyfileContent)

      await deploy(validConfig)

      expect(mockSSHClient.writeFile).toHaveBeenCalledWith(
        '/home/deploy/app/Caddyfile',
        caddyfileContent
      )
    })

    it('should upload all three Docker files', async () => {
      await deploy(validConfig)

      // Filter writeFile calls for our expected files
      const writeFileCalls = mockSSHClient.writeFile.mock.calls.map(
        (call: [string, string]) => call[0]
      )
      expect(writeFileCalls).toContain('/home/deploy/app/docker-compose.yml')
      expect(writeFileCalls).toContain('/home/deploy/app/Dockerfile')
      expect(writeFileCalls).toContain('/home/deploy/app/Caddyfile')
    })

    it('should log writing Docker configuration step', async () => {
      await deploy(validConfig)

      expect(mockLogger.step).toHaveBeenCalledWith(4, 8, 'Writing Docker configuration...')
    })
  })

  // ===========================================================================
  // Docker Build
  // ===========================================================================

  describe('Docker build', () => {
    it('should run docker compose build with --no-cache', async () => {
      await deploy(validConfig)

      expect(mockSSHClient.exec).toHaveBeenCalledWith(
        'cd /home/deploy/app && docker compose build --no-cache'
      )
    })

    it('should log building Docker images step', async () => {
      await deploy(validConfig)

      expect(mockLogger.step).toHaveBeenCalledWith(5, 8, 'Building Docker images...')
    })
  })

  // ===========================================================================
  // Service Start
  // ===========================================================================

  describe('service start with health checks', () => {
    it('should run docker compose up with --wait flag', async () => {
      await deploy(validConfig)

      expect(mockSSHClient.exec).toHaveBeenCalledWith(
        'cd /home/deploy/app && docker compose up -d --wait'
      )
    })

    it('should log starting services step', async () => {
      await deploy(validConfig)

      expect(mockLogger.step).toHaveBeenCalledWith(
        6,
        8,
        'Starting services (waiting for health checks)...'
      )
    })
  })

  // ===========================================================================
  // Post-Deploy Tasks
  // ===========================================================================

  describe('post-deploy tasks', () => {
    it('should run composer install', async () => {
      await deploy(validConfig)

      expect(mockSSHClient.exec).toHaveBeenCalledWith(
        expect.stringContaining(
          'docker compose exec -T app composer install --no-dev --optimize-autoloader'
        )
      )
    })

    it('should run migrations when enabled', async () => {
      await deploy(validConfig)

      expect(mockSSHClient.exec).toHaveBeenCalledWith(
        expect.stringContaining('docker compose exec -T app php artisan migrate --force')
      )
    })

    it('should skip migrations when disabled', async () => {
      const configNoMigrations = {
        ...validConfig,
        deploy: { ...validConfig.deploy, migrations: false },
      }

      await deploy(configNoMigrations)

      const execCalls = mockSSHClient.exec.mock.calls
        .map((call: [string]) => call[0])
        .filter((cmd: string) => cmd.includes('artisan migrate'))

      expect(execCalls).toHaveLength(0)
    })

    it('should run seeding when enabled', async () => {
      await deploy(configWithSeedEnabled)

      expect(mockSSHClient.exec).toHaveBeenCalledWith(
        expect.stringContaining('docker compose exec -T app php artisan db:seed --force')
      )
    })

    it('should skip seeding when disabled', async () => {
      await deploy(validConfig)

      const execCalls = mockSSHClient.exec.mock.calls
        .map((call: [string]) => call[0])
        .filter((cmd: string) => cmd.includes('artisan db:seed'))

      expect(execCalls).toHaveLength(0)
    })

    it('should run optimization when enabled', async () => {
      await deploy(validConfig)

      expect(mockSSHClient.exec).toHaveBeenCalledWith(
        expect.stringContaining('php artisan config:cache')
      )
      expect(mockSSHClient.exec).toHaveBeenCalledWith(
        expect.stringContaining('php artisan route:cache')
      )
      expect(mockSSHClient.exec).toHaveBeenCalledWith(
        expect.stringContaining('php artisan view:cache')
      )
    })

    it('should skip optimization when disabled', async () => {
      const configNoOptimize = {
        ...validConfig,
        deploy: { ...validConfig.deploy, optimize: false },
      }

      await deploy(configNoOptimize)

      const execCalls = mockSSHClient.exec.mock.calls
        .map((call: [string]) => call[0])
        .filter((cmd: string) => cmd.includes('config:cache'))

      expect(execCalls).toHaveLength(0)
    })

    it('should restart queue workers when enabled', async () => {
      await deploy(validConfig)

      expect(mockSSHClient.exec).toHaveBeenCalledWith(
        expect.stringContaining('docker compose restart queue')
      )
    })

    it('should skip queue restart when disabled', async () => {
      const configNoQueueRestart = {
        ...validConfig,
        deploy: { ...validConfig.deploy, queue_restart: false },
      }

      await deploy(configNoQueueRestart)

      const execCalls = mockSSHClient.exec.mock.calls
        .map((call: [string]) => call[0])
        .filter((cmd: string) => cmd.includes('restart queue'))

      expect(execCalls).toHaveLength(0)
    })

    it('should skip all optional tasks when all disabled', async () => {
      await deploy(configWithAllDisabled)

      const execCalls = mockSSHClient.exec.mock.calls.map((call: [string]) => call[0])

      // Should still run composer install (always enabled)
      expect(execCalls.some((cmd: string) => cmd.includes('composer install'))).toBe(true)

      // Should not run other tasks
      expect(execCalls.some((cmd: string) => cmd.includes('artisan migrate'))).toBe(false)
      expect(execCalls.some((cmd: string) => cmd.includes('artisan db:seed'))).toBe(false)
      expect(execCalls.some((cmd: string) => cmd.includes('config:cache'))).toBe(false)
      expect(execCalls.some((cmd: string) => cmd.includes('restart queue'))).toBe(false)
    })

    it('should log post-deploy tasks step', async () => {
      await deploy(validConfig)

      expect(mockLogger.step).toHaveBeenCalledWith(7, 8, 'Running post-deploy tasks...')
    })
  })

  // ===========================================================================
  // Docker Image Cleanup
  // ===========================================================================

  describe('Docker image cleanup', () => {
    it('should run docker image prune', async () => {
      await deploy(validConfig)

      expect(mockSSHClient.execRaw).toHaveBeenCalledWith('docker image prune -f')
    })

    it('should log cleanup step', async () => {
      await deploy(validConfig)

      expect(mockLogger.step).toHaveBeenCalledWith(8, 8, 'Cleaning up old Docker images...')
    })

    it('should log reclaimed space when available', async () => {
      mockSSHClient.execRaw.mockResolvedValue({
        code: 0,
        stdout: 'Deleted Images:\nabcd1234\nTotal reclaimed space: 512MB',
        stderr: '',
      })

      await deploy(validConfig)

      expect(mockLogger.info).toHaveBeenCalledWith('  Reclaimed 512MB of disk space')
    })

    it('should handle zero reclaimed space', async () => {
      mockSSHClient.execRaw.mockResolvedValue({
        code: 0,
        stdout: 'Total reclaimed space: 0B',
        stderr: '',
      })

      await deploy(validConfig)

      expect(mockLogger.debug).toHaveBeenCalledWith('No unused images to clean up')
    })

    it('should not fail deployment if cleanup fails', async () => {
      mockSSHClient.execRaw.mockRejectedValue(new Error('Cleanup failed'))

      await expect(deploy(validConfig)).resolves.not.toThrow()
      expect(mockLogger.debug).toHaveBeenCalledWith(
        'Docker image cleanup skipped (non-critical)'
      )
    })
  })

  // ===========================================================================
  // Output Values
  // ===========================================================================

  describe('output values', () => {
    it('should set server_ip output', async () => {
      await deploy(validConfig)

      expect(mockCore.setOutput).toHaveBeenCalledWith('server_ip', TEST_SERVER_IP)
    })

    it('should set deploy_url with https when domain is configured', async () => {
      await deploy(validConfig)

      expect(mockCore.setOutput).toHaveBeenCalledWith('deploy_url', 'https://example.com')
    })

    it('should set deploy_url with http and IP when no domain', async () => {
      await deploy(configWithoutDomain)

      expect(mockCore.setOutput).toHaveBeenCalledWith(
        'deploy_url',
        `http://${TEST_SERVER_IP}`
      )
    })

    it('should set deploy_duration in seconds', async () => {
      await deploy(validConfig)

      expect(mockCore.setOutput).toHaveBeenCalledWith(
        'deploy_duration',
        expect.any(Number)
      )
    })
  })

  // ===========================================================================
  // Error Handling
  // ===========================================================================

  describe('error handling', () => {
    it('should log error with duration when deployment fails', async () => {
      mockSSHClient.exec.mockRejectedValueOnce(new Error('Build failed'))

      await expect(deploy(validConfig)).rejects.toThrow('Build failed')

      expect(mockLogger.error).toHaveBeenCalledWith(
        expect.stringMatching(/Deployment failed after \d+s/)
      )
    })

    it('should rethrow the original error', async () => {
      const originalError = new Error('Connection refused')
      mockSSHClient.connect.mockRejectedValue(originalError)

      await expect(deploy(validConfig)).rejects.toThrow('Connection refused')
    })

    it('should handle SSH exec failures', async () => {
      mockSSHClient.exec
        .mockResolvedValueOnce('') // mkdir
        .mockResolvedValueOnce('') // other commands
        .mockRejectedValueOnce(new Error('Command failed with exit code 1'))

      await expect(deploy(validConfig)).rejects.toThrow('Command failed')
    })

    it('should handle rsync failures', async () => {
      mockSSHClient.rsync.mockRejectedValue(new Error('rsync failed'))

      await expect(deploy(validConfig)).rejects.toThrow('rsync failed')
    })

    it('should handle writeFile failures', async () => {
      mockSSHClient.writeFile.mockRejectedValue(new Error('Write failed'))

      await expect(deploy(validConfig)).rejects.toThrow('Write failed')
    })
  })

  // ===========================================================================
  // SSH Disconnect (Finally Block)
  // ===========================================================================

  describe('SSH disconnect', () => {
    it('should disconnect SSH on successful deployment', async () => {
      await deploy(validConfig)

      expect(mockSSHClient.disconnect).toHaveBeenCalled()
    })

    it('should disconnect SSH even when deployment fails', async () => {
      mockSSHClient.exec.mockRejectedValue(new Error('Deploy error'))

      await expect(deploy(validConfig)).rejects.toThrow()

      expect(mockSSHClient.disconnect).toHaveBeenCalled()
    })

    it('should disconnect SSH even when Docker build fails', async () => {
      mockSSHClient.exec.mockImplementation((cmd: string) => {
        if (cmd.includes('docker compose build')) {
          throw new Error('Build failed')
        }
        return Promise.resolve('')
      })

      await expect(deploy(validConfig)).rejects.toThrow('Build failed')

      expect(mockSSHClient.disconnect).toHaveBeenCalled()
    })

    it('should disconnect after error logging', async () => {
      mockSSHClient.exec.mockRejectedValue(new Error('Test error'))

      await expect(deploy(validConfig)).rejects.toThrow()

      // Verify disconnect was called
      expect(mockSSHClient.disconnect).toHaveBeenCalled()
    })
  })

  // ===========================================================================
  // Logging
  // ===========================================================================

  describe('logging', () => {
    it('should log deployment start with server IP', async () => {
      await deploy(validConfig)

      expect(mockLogger.info).toHaveBeenCalledWith(
        `Starting deployment to ${TEST_SERVER_IP}`
      )
    })

    it('should log domain when configured', async () => {
      await deploy(validConfig)

      expect(mockLogger.info).toHaveBeenCalledWith('Domain: example.com')
    })

    it('should not log domain when not configured', async () => {
      await deploy(configWithoutDomain)

      const domainLogCalls = mockLogger.info.mock.calls.filter(
        (call: string[]) => typeof call[0] === 'string' && call[0].startsWith('Domain:')
      )

      expect(domainLogCalls).toHaveLength(0)
    })

    it('should log success message with duration', async () => {
      await deploy(validConfig)

      expect(mockLogger.success).toHaveBeenCalledWith(
        expect.stringMatching(/Deployment completed successfully in \d+s/)
      )
    })

    it('should log application URL', async () => {
      await deploy(validConfig)

      expect(mockLogger.info).toHaveBeenCalledWith('Application URL: https://example.com')
    })

    it('should log server IP at the end', async () => {
      await deploy(validConfig)

      expect(mockLogger.info).toHaveBeenCalledWith(`Server IP: ${TEST_SERVER_IP}`)
    })

    it('should log all 8 deployment steps', async () => {
      await deploy(validConfig)

      expect(mockLogger.step).toHaveBeenCalledTimes(8)
      expect(mockLogger.step).toHaveBeenNthCalledWith(1, 1, 8, 'Connecting to server...')
      expect(mockLogger.step).toHaveBeenNthCalledWith(
        2,
        2,
        8,
        'Generating Docker configuration...'
      )
      expect(mockLogger.step).toHaveBeenNthCalledWith(3, 3, 8, 'Syncing application code...')
      expect(mockLogger.step).toHaveBeenNthCalledWith(
        4,
        4,
        8,
        'Writing Docker configuration...'
      )
      expect(mockLogger.step).toHaveBeenNthCalledWith(5, 5, 8, 'Building Docker images...')
      expect(mockLogger.step).toHaveBeenNthCalledWith(
        6,
        6,
        8,
        'Starting services (waiting for health checks)...'
      )
      expect(mockLogger.step).toHaveBeenNthCalledWith(7, 7, 8, 'Running post-deploy tasks...')
      expect(mockLogger.step).toHaveBeenNthCalledWith(
        8,
        8,
        8,
        'Cleaning up old Docker images...'
      )
    })
  })

  // ===========================================================================
  // Integration-style Tests (with mocks)
  // ===========================================================================

  describe('deployment workflow', () => {
    it('should execute steps in correct order', async () => {
      const callOrder: string[] = []

      mockSSHClient.connect.mockImplementation(() => {
        callOrder.push('connect')
        return Promise.resolve()
      })
      mockSSHClient.rsync.mockImplementation(() => {
        callOrder.push('rsync')
        return Promise.resolve()
      })
      mockSSHClient.writeFile.mockImplementation(() => {
        callOrder.push('writeFile')
        return Promise.resolve()
      })
      mockSSHClient.exec.mockImplementation((cmd: string) => {
        if (cmd.includes('mkdir')) callOrder.push('mkdir')
        else if (cmd.includes('docker compose build')) callOrder.push('build')
        else if (cmd.includes('docker compose up')) callOrder.push('up')
        else if (cmd.includes('composer install')) callOrder.push('composer')
        else if (cmd.includes('migrate')) callOrder.push('migrate')
        else if (cmd.includes('config:cache')) callOrder.push('optimize')
        else if (cmd.includes('restart queue')) callOrder.push('queue')
        return Promise.resolve('')
      })
      mockSSHClient.execRaw.mockImplementation(() => {
        callOrder.push('prune')
        return Promise.resolve({ code: 0, stdout: '', stderr: '' })
      })
      mockSSHClient.disconnect.mockImplementation(() => {
        callOrder.push('disconnect')
      })

      await deploy(validConfig)

      expect(callOrder).toEqual([
        'connect',
        'mkdir',
        'rsync',
        'writeFile', // docker-compose.yml
        'writeFile', // Dockerfile
        'writeFile', // Caddyfile
        'build',
        'up',
        'composer',
        'migrate',
        'optimize',
        'queue',
        'prune',
        'disconnect',
      ])
    })

    it('should handle complete deployment with all options', async () => {
      const fullConfig: DeployBoxConfig = {
        ...validConfig,
        deploy: {
          branch: 'main',
          migrations: true,
          queue_restart: true,
          scheduler: true,
          seed: true,
          optimize: true,
        },
      }

      await deploy(fullConfig)

      // Verify all post-deploy tasks were executed
      const execCalls = mockSSHClient.exec.mock.calls.map((call: [string]) => call[0])

      expect(execCalls.some((cmd: string) => cmd.includes('composer install'))).toBe(true)
      expect(execCalls.some((cmd: string) => cmd.includes('artisan migrate'))).toBe(true)
      expect(execCalls.some((cmd: string) => cmd.includes('artisan db:seed'))).toBe(true)
      expect(execCalls.some((cmd: string) => cmd.includes('config:cache'))).toBe(true)
      expect(execCalls.some((cmd: string) => cmd.includes('restart queue'))).toBe(true)
    })
  })
})
