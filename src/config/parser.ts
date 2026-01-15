import * as fs from 'fs/promises'
import * as path from 'path'
import { parse as parseYaml, YAMLParseError } from 'yaml'
import { ZodError } from 'zod'
import { DeployBoxConfigSchema, type DeployBoxConfig } from './schema'
import { logger } from '../utils/logger'

/** Result type for config parsing operations */
export type ConfigResult<T> =
  | { success: true; data: T }
  | { success: false; error: ConfigError }

/** Structured error with actionable suggestions */
export interface ConfigError {
  type: 'file_not_found' | 'yaml_syntax' | 'validation' | 'unknown'
  message: string
  suggestions: string[]
  details?: string[]
}

/** Options for config parser */
export interface ConfigParserOptions {
  /** Base directory to resolve relative paths from (defaults to cwd) */
  baseDir?: string
  /** Whether to log debug information */
  verbose?: boolean
}

/** Config parser interface */
export interface ConfigParser {
  /** Parse and validate config from a file path */
  parse(configPath: string): Promise<ConfigResult<DeployBoxConfig>>
  /** Parse and validate config from a raw object (useful for testing) */
  parseRaw(rawConfig: unknown): ConfigResult<DeployBoxConfig>
  /** Parse config, throwing on error (convenience method) */
  parseOrThrow(configPath: string): Promise<DeployBoxConfig>
}

/**
 * Format Zod validation errors into readable messages with path context
 */
function formatValidationErrors(error: ZodError): string[] {
  return error.issues.map((issue) => {
    const pathStr = issue.path.length > 0 ? issue.path.join('.') : '(root)'
    return `  ${pathStr}: ${issue.message}`
  })
}

/**
 * Get suggestions based on error type and context
 */
function getSuggestionsForError(
  errorType: ConfigError['type'],
  _context?: { path?: string; field?: string }
): string[] {
  switch (errorType) {
    case 'file_not_found':
      return [
        'Create a deploybox.yml file in your project root',
        'Copy from templates/deploybox.example.yml as a starting point',
        'See: https://github.com/christopherarter/deploybox#configuration',
      ]
    case 'yaml_syntax':
      return [
        'Check for proper indentation (use 2 spaces, not tabs)',
        'Ensure all strings with special characters are quoted',
        'Validate your YAML at https://yamlchecker.com',
      ]
    case 'validation':
      return [
        'Review the error messages above for specific field issues',
        'Check deploybox.example.yml for correct format',
        'See: https://github.com/christopherarter/deploybox#configuration',
      ]
    default:
      return ['Check the error message for details']
  }
}

/**
 * Create a config parser with the given options
 */
export function createConfigParser(options: ConfigParserOptions = {}): ConfigParser {
  const { baseDir = process.cwd(), verbose = false } = options

  const log = (message: string) => {
    if (verbose) {
      logger.debug(message)
    }
  }

  const parseRaw = (rawConfig: unknown): ConfigResult<DeployBoxConfig> => {
    const result = DeployBoxConfigSchema.safeParse(rawConfig)

    if (!result.success) {
      return {
        success: false,
        error: {
          type: 'validation',
          message: 'Configuration validation failed',
          suggestions: getSuggestionsForError('validation'),
          details: formatValidationErrors(result.error),
        },
      }
    }

    return { success: true, data: result.data }
  }

  const parse = async (configPath: string): Promise<ConfigResult<DeployBoxConfig>> => {
    const absolutePath = path.resolve(baseDir, configPath)
    log(`Reading config from: ${absolutePath}`)

    // Step 1: Read file
    let fileContent: string
    try {
      fileContent = await fs.readFile(absolutePath, 'utf-8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return {
          success: false,
          error: {
            type: 'file_not_found',
            message: `Config file not found: ${configPath}`,
            suggestions: getSuggestionsForError('file_not_found'),
          },
        }
      }
      return {
        success: false,
        error: {
          type: 'unknown',
          message: `Failed to read config file: ${(error as Error).message}`,
          suggestions: ['Check file permissions', 'Ensure the path is correct'],
        },
      }
    }

    // Step 2: Parse YAML
    let rawConfig: unknown
    try {
      rawConfig = parseYaml(fileContent)
    } catch (error) {
      const yamlError = error as YAMLParseError
      return {
        success: false,
        error: {
          type: 'yaml_syntax',
          message: `Invalid YAML syntax in ${configPath}`,
          suggestions: getSuggestionsForError('yaml_syntax'),
          details: [
            yamlError.message,
            yamlError.pos ? `at position ${yamlError.pos[0]}` : '',
          ].filter(Boolean),
        },
      }
    }

    // Handle empty file case
    if (rawConfig === null || rawConfig === undefined) {
      rawConfig = {}
    }

    // Step 3: Validate schema
    const validationResult = parseRaw(rawConfig)

    if (validationResult.success) {
      log('Config parsed successfully')
      log(`  Provider: ${validationResult.data.provider}`)
      log(`  Server type: ${validationResult.data.server.type}`)
      log(`  PHP version: ${validationResult.data.stack.php}`)
      log(`  Database: ${validationResult.data.stack.database}`)
    }

    return validationResult
  }

  const parseOrThrow = async (configPath: string): Promise<DeployBoxConfig> => {
    const result = await parse(configPath)

    if (!result.success) {
      const { error } = result
      const lines = [
        error.message,
        '',
        ...(error.details ?? []),
        '',
        'Suggestions:',
        ...error.suggestions.map((s) => `  - ${s}`),
      ]
      throw new Error(lines.join('\n'))
    }

    return result.data
  }

  return {
    parse,
    parseRaw,
    parseOrThrow,
  }
}

/**
 * Parse config from file path (convenience function using default options)
 * @deprecated Use createConfigParser() for more control
 */
export async function parseConfig(configPath: string): Promise<DeployBoxConfig> {
  const parser = createConfigParser({ verbose: true })
  return parser.parseOrThrow(configPath)
}

/**
 * Validate that required secrets are available for a given command
 */
export function validateSecrets(
  _config: DeployBoxConfig,
  command: 'provision' | 'deploy'
): { valid: true } | { valid: false; missing: string[] } {
  const missing: string[] = []

  if (command === 'provision') {
    if (!process.env.HETZNER_TOKEN && !process.env.INPUT_HETZNER_TOKEN) {
      missing.push('HETZNER_TOKEN')
    }
  }

  if (command === 'deploy') {
    if (!process.env.SSH_PRIVATE_KEY && !process.env.INPUT_SSH_PRIVATE_KEY) {
      missing.push('SSH_PRIVATE_KEY')
    }
    if (!process.env.SERVER_IP && !process.env.INPUT_SERVER_IP) {
      missing.push('SERVER_IP')
    }
  }

  if (missing.length > 0) {
    return { valid: false, missing }
  }

  return { valid: true }
}

/**
 * Assert that required secrets are available, throwing on missing
 */
export function assertSecrets(
  config: DeployBoxConfig,
  command: 'provision' | 'deploy'
): void {
  const result = validateSecrets(config, command)

  if (!result.valid) {
    const suggestions =
      command === 'provision'
        ? ['Add HETZNER_TOKEN to your GitHub repository secrets']
        : [
            'Add SSH_PRIVATE_KEY to your GitHub repository secrets',
            'Add SERVER_IP to your GitHub repository variables (from provision output)',
          ]

    throw new Error(
      [
        `Missing required secrets for "${command}" command:`,
        '',
        ...result.missing.map((s) => `  - ${s}`),
        '',
        'Suggestions:',
        ...suggestions.map((s) => `  - ${s}`),
        '',
        'See: https://github.com/christopherarter/deploybox#secrets',
      ].join('\n')
    )
  }
}
