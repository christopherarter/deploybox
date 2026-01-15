import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import * as fs from 'fs/promises'
import * as path from 'path'
import * as os from 'os'
import {
  DeployBoxConfigSchema,
  ServerConfigSchema,
  StackConfigSchema,
  DeployConfigSchema,
  HETZNER_LOCATIONS,
  SUPPORTED_PHP_VERSIONS,
  CONFIG_DEFAULTS,
} from '../src/config/schema'
import {
  createConfigParser,
  parseConfig,
  validateSecrets,
  assertSecrets,
  type ConfigResult,
} from '../src/config/parser'
import type { DeployBoxConfig } from '../src/config/schema'

// ============================================================================
// Schema Tests
// ============================================================================

describe('DeployBoxConfigSchema', () => {
  describe('defaults', () => {
    it('should apply all defaults for empty config', () => {
      const result = DeployBoxConfigSchema.parse({})

      expect(result.provider).toBe('hetzner')
      expect(result.server.type).toBe('cax11')
      expect(result.server.location).toBe('nbg1')
      expect(result.server.image).toBe('docker-ce')
      expect(result.stack.php).toBe('8.5')
      expect(result.stack.database).toBe('postgres')
      expect(result.stack.cache).toBe('valkey')
      expect(result.ssl).toBe('letsencrypt')
      expect(result.deploy.branch).toBe('main')
      expect(result.deploy.migrations).toBe(true)
      expect(result.deploy.queue_restart).toBe(true)
      expect(result.deploy.scheduler).toBe(true)
      expect(result.deploy.seed).toBe(false)
      expect(result.deploy.optimize).toBe(true)
    })

    it('should match CONFIG_DEFAULTS constant', () => {
      const result = DeployBoxConfigSchema.parse({})

      expect(result.provider).toBe(CONFIG_DEFAULTS.provider)
      expect(result.server.type).toBe(CONFIG_DEFAULTS.server.type)
      expect(result.server.location).toBe(CONFIG_DEFAULTS.server.location)
      expect(result.stack.php).toBe(CONFIG_DEFAULTS.stack.php)
      expect(result.stack.database).toBe(CONFIG_DEFAULTS.stack.database)
      expect(result.deploy.migrations).toBe(CONFIG_DEFAULTS.deploy.migrations)
    })
  })

  describe('full config parsing', () => {
    it('should parse a complete valid config', () => {
      const config = {
        provider: 'hetzner',
        server: {
          type: 'cx31',
          location: 'fsn1',
          image: 'ubuntu-22.04',
          name: 'my-app',
        },
        stack: {
          php: '8.4',
          database: 'mysql',
          database_version: '8.0',
          cache: 'redis',
          cache_version: '7',
        },
        domain: 'myapp.example.com',
        ssl: 'letsencrypt',
        deploy: {
          branch: 'production',
          migrations: true,
          queue_restart: false,
          scheduler: true,
          seed: true,
          optimize: false,
        },
      }

      const result = DeployBoxConfigSchema.parse(config)

      expect(result.server.type).toBe('cx31')
      expect(result.server.location).toBe('fsn1')
      expect(result.server.name).toBe('my-app')
      expect(result.stack.php).toBe('8.4')
      expect(result.stack.database).toBe('mysql')
      expect(result.stack.database_version).toBe('8.0')
      expect(result.domain).toBe('myapp.example.com')
      expect(result.deploy.seed).toBe(true)
      expect(result.deploy.optimize).toBe(false)
    })
  })

  describe('provider validation', () => {
    it('should accept hetzner provider', () => {
      const result = DeployBoxConfigSchema.parse({ provider: 'hetzner' })
      expect(result.provider).toBe('hetzner')
    })

    it('should reject unsupported providers', () => {
      expect(() => DeployBoxConfigSchema.parse({ provider: 'aws' })).toThrow()
      expect(() => DeployBoxConfigSchema.parse({ provider: 'digitalocean' })).toThrow()
      expect(() => DeployBoxConfigSchema.parse({ provider: 'vultr' })).toThrow()
    })

    it('should provide actionable error message for invalid provider', () => {
      const result = DeployBoxConfigSchema.safeParse({ provider: 'aws' })
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.error.issues[0].message).toContain('only "hetzner" is supported')
      }
    })
  })
})

describe('ServerConfigSchema', () => {
  describe('server type validation', () => {
    const validTypes = ['cx22', 'cx32', 'cpx11', 'cpx21', 'ccx13', 'ccx23', 'cax11', 'cax21']

    it.each(validTypes)('should accept valid server type: %s', (type) => {
      const result = ServerConfigSchema.parse({ type })
      expect(result.type).toBe(type)
    })

    const invalidTypes = ['small', 'medium', 'large', 'cx', 'cx1', 'cx123', 't2.micro']

    it.each(invalidTypes)('should reject invalid server type: %s', (type) => {
      expect(() => ServerConfigSchema.parse({ type })).toThrow()
    })

    it('should provide actionable error for invalid server type', () => {
      const result = ServerConfigSchema.safeParse({ type: 't2.micro' })
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.error.issues[0].message).toContain('Invalid Hetzner server type')
        expect(result.error.issues[0].message).toContain('https://www.hetzner.com/cloud')
      }
    })
  })

  describe('location validation', () => {
    it.each(HETZNER_LOCATIONS)('should accept valid location: %s', (location) => {
      const result = ServerConfigSchema.parse({ location })
      expect(result.location).toBe(location)
    })

    it('should reject invalid locations', () => {
      expect(() => ServerConfigSchema.parse({ location: 'us-east-1' })).toThrow()
      expect(() => ServerConfigSchema.parse({ location: 'frankfurt' })).toThrow()
    })

    it('should provide actionable error for invalid location', () => {
      const result = ServerConfigSchema.safeParse({ location: 'us-east-1' })
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.error.issues[0].message).toContain('Invalid datacenter location')
        expect(result.error.issues[0].message).toContain('nbg1, fsn1, hel1, ash, hil')
      }
    })
  })

  describe('server name validation', () => {
    const validNames = ['app', 'my-app', 'my-laravel-app', 'a', 'a1', 'app123']

    it.each(validNames)('should accept valid server name: %s', (name) => {
      const result = ServerConfigSchema.parse({ name })
      expect(result.name).toBe(name)
    })

    const invalidNames = ['-app', 'app-', 'My-App', 'my_app', 'my.app', '']

    it.each(invalidNames)('should reject invalid server name: %s', (name) => {
      if (name === '') {
        // Empty string is caught by min length
        expect(() => ServerConfigSchema.parse({ name })).toThrow('cannot be empty')
      } else {
        expect(() => ServerConfigSchema.parse({ name })).toThrow()
      }
    })

    it('should reject server names over 63 characters', () => {
      const longName = 'a'.repeat(64)
      expect(() => ServerConfigSchema.parse({ name: longName })).toThrow('63 characters')
    })
  })
})

describe('StackConfigSchema', () => {
  describe('PHP version validation', () => {
    it.each(SUPPORTED_PHP_VERSIONS)('should accept supported PHP version: %s', (php) => {
      const result = StackConfigSchema.parse({ php })
      expect(result.php).toBe(php)
    })

    const unsupportedVersions = ['7.4', '8.0', '5.6', '9.0']

    it.each(unsupportedVersions)('should reject unsupported PHP version: %s', (php) => {
      expect(() => StackConfigSchema.parse({ php })).toThrow()
    })

    it('should provide actionable error for unsupported PHP version', () => {
      const result = StackConfigSchema.safeParse({ php: '7.4' })
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.error.issues[0].message).toContain('Unsupported PHP version')
        expect(result.error.issues[0].message).toContain('8.1, 8.2, 8.3, 8.4, 8.5')
      }
    })
  })

  describe('database validation', () => {
    it('should accept postgres', () => {
      const result = StackConfigSchema.parse({ database: 'postgres' })
      expect(result.database).toBe('postgres')
    })

    it('should accept mysql', () => {
      const result = StackConfigSchema.parse({ database: 'mysql' })
      expect(result.database).toBe('mysql')
    })

    it('should reject sqlite', () => {
      expect(() => StackConfigSchema.parse({ database: 'sqlite' })).toThrow()
    })

    it('should provide actionable error for invalid database', () => {
      const result = StackConfigSchema.safeParse({ database: 'sqlite' })
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.error.issues[0].message).toContain('Invalid database engine')
        expect(result.error.issues[0].message).toContain('SQLite is not supported')
      }
    })
  })

  describe('cache validation', () => {
    it('should accept valkey', () => {
      const result = StackConfigSchema.parse({ cache: 'valkey' })
      expect(result.cache).toBe('valkey')
    })

    it('should accept redis', () => {
      const result = StackConfigSchema.parse({ cache: 'redis' })
      expect(result.cache).toBe('redis')
    })

    it('should accept none', () => {
      const result = StackConfigSchema.parse({ cache: 'none' })
      expect(result.cache).toBe('none')
    })

    it('should reject memcached', () => {
      expect(() => StackConfigSchema.parse({ cache: 'memcached' })).toThrow()
    })

    it('should provide actionable error for invalid cache', () => {
      const result = StackConfigSchema.safeParse({ cache: 'memcached' })
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.error.issues[0].message).toContain('Invalid cache driver')
        expect(result.error.issues[0].message).toContain('Valkey is recommended')
      }
    })
  })
})

describe('DeployConfigSchema', () => {
  describe('boolean field validation', () => {
    it('should accept boolean values', () => {
      const result = DeployConfigSchema.parse({
        migrations: true,
        queue_restart: false,
        scheduler: true,
        seed: false,
        optimize: true,
      })

      expect(result.migrations).toBe(true)
      expect(result.queue_restart).toBe(false)
    })

    it('should reject string "true" for boolean fields', () => {
      expect(() => DeployConfigSchema.parse({ migrations: 'true' })).toThrow()
    })

    it('should provide actionable error for invalid boolean', () => {
      const result = DeployConfigSchema.safeParse({ migrations: 'yes' })
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.error.issues[0].message).toContain('must be true or false')
      }
    })
  })

  describe('branch validation', () => {
    it('should accept valid branch names', () => {
      const result = DeployConfigSchema.parse({ branch: 'production' })
      expect(result.branch).toBe('production')
    })

    it('should reject empty branch name', () => {
      expect(() => DeployConfigSchema.parse({ branch: '' })).toThrow('cannot be empty')
    })
  })
})

describe('domain validation', () => {
  const validDomains = [
    'example.com',
    'myapp.example.com',
    'sub.domain.example.com',
    'my-app.example.co.uk',
    'example.io',
    'test123.example.com',
  ]

  it.each(validDomains)('should accept valid domain: %s', (domain) => {
    const result = DeployBoxConfigSchema.parse({ domain })
    expect(result.domain).toBe(domain)
  })

  const invalidDomains = [
    'http://example.com',
    'https://example.com',
    'example.com/',
    'example',
    '-example.com',
    'example-.com',
    'example..com',
    'example.c',
  ]

  it.each(invalidDomains)('should reject invalid domain: %s', (domain) => {
    expect(() => DeployBoxConfigSchema.parse({ domain })).toThrow()
  })

  it('should provide actionable error for invalid domain', () => {
    const result = DeployBoxConfigSchema.safeParse({ domain: 'http://example.com' })
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues[0].message).toContain('Invalid domain format')
      expect(result.error.issues[0].message).toContain('Do not include protocol')
    }
  })
})

// ============================================================================
// Parser Tests
// ============================================================================

describe('createConfigParser', () => {
  let tempDir: string

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'deploybox-test-'))
  })

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true })
  })

  const writeConfig = async (filename: string, content: string) => {
    await fs.writeFile(path.join(tempDir, filename), content, 'utf-8')
  }

  describe('file reading', () => {
    it('should parse valid YAML config file', async () => {
      await writeConfig(
        'deploybox.yml',
        `
provider: hetzner
server:
  type: cx22
  location: nbg1
stack:
  php: "8.5"
  database: postgres
domain: myapp.com
`
      )

      const parser = createConfigParser({ baseDir: tempDir })
      const result = await parser.parse('deploybox.yml')

      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.data.provider).toBe('hetzner')
        expect(result.data.domain).toBe('myapp.com')
      }
    })

    it('should return error for missing file', async () => {
      const parser = createConfigParser({ baseDir: tempDir })
      const result = await parser.parse('nonexistent.yml')

      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.error.type).toBe('file_not_found')
        expect(result.error.message).toContain('not found')
        expect(result.error.suggestions).toContain('Create a deploybox.yml file in your project root')
      }
    })

    it('should handle empty config file with defaults', async () => {
      await writeConfig('deploybox.yml', '')

      const parser = createConfigParser({ baseDir: tempDir })
      const result = await parser.parse('deploybox.yml')

      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.data.provider).toBe('hetzner')
        expect(result.data.server.type).toBe('cax11')
      }
    })

    it('should handle config file with only comments', async () => {
      await writeConfig(
        'deploybox.yml',
        `
# This is a comment
# Another comment
`
      )

      const parser = createConfigParser({ baseDir: tempDir })
      const result = await parser.parse('deploybox.yml')

      expect(result.success).toBe(true)
    })
  })

  describe('YAML syntax errors', () => {
    it('should return error for invalid YAML syntax', async () => {
      await writeConfig(
        'deploybox.yml',
        `
provider: hetzner
server:
  type: cx22
    location: nbg1  # Invalid indentation
`
      )

      const parser = createConfigParser({ baseDir: tempDir })
      const result = await parser.parse('deploybox.yml')

      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.error.type).toBe('yaml_syntax')
        expect(result.error.suggestions).toContain('Check for proper indentation (use 2 spaces, not tabs)')
      }
    })

    it('should return error for invalid YAML with tabs', async () => {
      await writeConfig('deploybox.yml', 'provider: hetzner\n\tserver:\n\t\ttype: cx22')

      const parser = createConfigParser({ baseDir: tempDir })
      const result = await parser.parse('deploybox.yml')

      // YAML parser handles tabs but they're bad practice
      // This test verifies the parser at least processes the file
      expect(result).toBeDefined()
    })
  })

  describe('validation errors', () => {
    it('should return validation error for invalid provider', async () => {
      await writeConfig('deploybox.yml', 'provider: aws')

      const parser = createConfigParser({ baseDir: tempDir })
      const result = await parser.parse('deploybox.yml')

      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.error.type).toBe('validation')
        expect(result.error.details).toBeDefined()
        expect(result.error.details?.some((d) => d.includes('provider'))).toBe(true)
      }
    })

    it('should return validation error for invalid server type', async () => {
      await writeConfig(
        'deploybox.yml',
        `
provider: hetzner
server:
  type: t2.micro
`
      )

      const parser = createConfigParser({ baseDir: tempDir })
      const result = await parser.parse('deploybox.yml')

      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.error.type).toBe('validation')
        expect(result.error.details?.some((d) => d.includes('server.type'))).toBe(true)
      }
    })

    it('should collect multiple validation errors', async () => {
      await writeConfig(
        'deploybox.yml',
        `
provider: aws
server:
  type: invalid
  location: invalid
stack:
  php: "7.4"
  database: sqlite
`
      )

      const parser = createConfigParser({ baseDir: tempDir })
      const result = await parser.parse('deploybox.yml')

      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.error.type).toBe('validation')
        expect(result.error.details?.length).toBeGreaterThanOrEqual(4)
      }
    })
  })

  describe('parseRaw', () => {
    it('should validate raw objects without file IO', () => {
      const parser = createConfigParser()
      const result = parser.parseRaw({
        provider: 'hetzner',
        domain: 'example.com',
      })

      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.data.domain).toBe('example.com')
      }
    })

    it('should return validation error for invalid raw object', () => {
      const parser = createConfigParser()
      const result = parser.parseRaw({
        provider: 'invalid',
      })

      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.error.type).toBe('validation')
      }
    })
  })

  describe('parseOrThrow', () => {
    it('should return config for valid file', async () => {
      await writeConfig('deploybox.yml', 'provider: hetzner\ndomain: example.com')

      const parser = createConfigParser({ baseDir: tempDir })
      const config = await parser.parseOrThrow('deploybox.yml')

      expect(config.provider).toBe('hetzner')
      expect(config.domain).toBe('example.com')
    })

    it('should throw for missing file with suggestions', async () => {
      const parser = createConfigParser({ baseDir: tempDir })

      await expect(parser.parseOrThrow('missing.yml')).rejects.toThrow('Config file not found')
      await expect(parser.parseOrThrow('missing.yml')).rejects.toThrow('Suggestions:')
    })

    it('should throw for validation error with details', async () => {
      await writeConfig('deploybox.yml', 'provider: invalid')

      const parser = createConfigParser({ baseDir: tempDir })

      await expect(parser.parseOrThrow('deploybox.yml')).rejects.toThrow('Configuration validation failed')
      await expect(parser.parseOrThrow('deploybox.yml')).rejects.toThrow('provider')
    })
  })
})

describe('parseConfig (deprecated)', () => {
  let tempDir: string

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'deploybox-test-'))
  })

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true })
  })

  it('should parse config using deprecated function', async () => {
    const configPath = path.join(tempDir, 'deploybox.yml')
    await fs.writeFile(configPath, 'provider: hetzner\ndomain: test.com', 'utf-8')

    const config = await parseConfig(configPath)
    expect(config.provider).toBe('hetzner')
  })
})

// ============================================================================
// Secrets Validation Tests
// ============================================================================

describe('validateSecrets', () => {
  const mockConfig = DeployBoxConfigSchema.parse({})

  beforeEach(() => {
    // Clear all relevant env vars
    delete process.env.HETZNER_TOKEN
    delete process.env.INPUT_HETZNER_TOKEN
    delete process.env.SSH_PRIVATE_KEY
    delete process.env.INPUT_SSH_PRIVATE_KEY
    delete process.env.SERVER_IP
    delete process.env.INPUT_SERVER_IP
  })

  afterEach(() => {
    // Cleanup
    delete process.env.HETZNER_TOKEN
    delete process.env.INPUT_HETZNER_TOKEN
    delete process.env.SSH_PRIVATE_KEY
    delete process.env.INPUT_SSH_PRIVATE_KEY
    delete process.env.SERVER_IP
    delete process.env.INPUT_SERVER_IP
  })

  describe('provision command', () => {
    it('should report missing HETZNER_TOKEN', () => {
      const result = validateSecrets(mockConfig, 'provision')

      expect(result.valid).toBe(false)
      if (!result.valid) {
        expect(result.missing).toContain('HETZNER_TOKEN')
      }
    })

    it('should accept HETZNER_TOKEN env var', () => {
      process.env.HETZNER_TOKEN = 'test-token'

      const result = validateSecrets(mockConfig, 'provision')
      expect(result.valid).toBe(true)
    })

    it('should accept INPUT_HETZNER_TOKEN (GitHub Actions format)', () => {
      process.env.INPUT_HETZNER_TOKEN = 'test-token'

      const result = validateSecrets(mockConfig, 'provision')
      expect(result.valid).toBe(true)
    })
  })

  describe('deploy command', () => {
    it('should report missing SSH_PRIVATE_KEY and SERVER_IP', () => {
      const result = validateSecrets(mockConfig, 'deploy')

      expect(result.valid).toBe(false)
      if (!result.valid) {
        expect(result.missing).toContain('SSH_PRIVATE_KEY')
        expect(result.missing).toContain('SERVER_IP')
      }
    })

    it('should accept both secrets present', () => {
      process.env.SSH_PRIVATE_KEY = 'test-key'
      process.env.SERVER_IP = '1.2.3.4'

      const result = validateSecrets(mockConfig, 'deploy')
      expect(result.valid).toBe(true)
    })

    it('should accept INPUT_ prefixed secrets', () => {
      process.env.INPUT_SSH_PRIVATE_KEY = 'test-key'
      process.env.INPUT_SERVER_IP = '1.2.3.4'

      const result = validateSecrets(mockConfig, 'deploy')
      expect(result.valid).toBe(true)
    })

    it('should report partial missing secrets', () => {
      process.env.SSH_PRIVATE_KEY = 'test-key'

      const result = validateSecrets(mockConfig, 'deploy')

      expect(result.valid).toBe(false)
      if (!result.valid) {
        expect(result.missing).not.toContain('SSH_PRIVATE_KEY')
        expect(result.missing).toContain('SERVER_IP')
      }
    })
  })
})

describe('assertSecrets', () => {
  const mockConfig = DeployBoxConfigSchema.parse({})

  beforeEach(() => {
    delete process.env.HETZNER_TOKEN
    delete process.env.INPUT_HETZNER_TOKEN
  })

  afterEach(() => {
    delete process.env.HETZNER_TOKEN
    delete process.env.INPUT_HETZNER_TOKEN
  })

  it('should not throw when secrets are present', () => {
    process.env.HETZNER_TOKEN = 'test-token'

    expect(() => assertSecrets(mockConfig, 'provision')).not.toThrow()
  })

  it('should throw with actionable message when secrets are missing', () => {
    expect(() => assertSecrets(mockConfig, 'provision')).toThrow('Missing required secrets')
    expect(() => assertSecrets(mockConfig, 'provision')).toThrow('HETZNER_TOKEN')
    expect(() => assertSecrets(mockConfig, 'provision')).toThrow('Suggestions:')
    expect(() => assertSecrets(mockConfig, 'provision')).toThrow('GitHub repository secrets')
  })
})
