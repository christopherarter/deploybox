import * as core from '@actions/core'
import { provision } from './commands/provision'
import { deploy } from './commands/deploy'
import { parseConfig } from './config/parser'
import { logger } from './utils/logger'

/**
 * Mask all sensitive inputs before any logging occurs.
 * This is critical for security - secrets must be masked FIRST,
 * before any code that might accidentally log them.
 *
 * Works with both GitHub Actions and Gitea Actions (same API).
 */
function maskSecrets(): void {
  // Get all potentially sensitive inputs
  const sensitiveInputs = [
    core.getInput('hetzner_token'),
    core.getInput('ssh_private_key'),
    core.getInput('app_key'),
    core.getInput('db_password'),
  ]

  // Also check environment variables (alternative input method)
  const sensitiveEnvVars = [
    process.env.HETZNER_TOKEN,
    process.env.SSH_PRIVATE_KEY,
    process.env.APP_KEY,
    process.env.DB_PASSWORD,
  ]

  // Mask all non-empty secrets using both core.setSecret and logger.maskSecret
  for (const secret of [...sensitiveInputs, ...sensitiveEnvVars]) {
    if (secret && secret.trim().length > 0) {
      // core.setSecret registers with the runner to mask in all output
      core.setSecret(secret)
      // logger.maskSecret adds defense-in-depth with our own sanitization
      logger.maskSecret(secret)
    }
  }
}

async function run(): Promise<void> {
  // CRITICAL: Mask all secrets BEFORE any logging or processing
  maskSecrets()

  try {
    const command = core.getInput('command', { required: true })
    const configPath = core.getInput('config_path') || 'deploybox.yml'

    logger.info(`DeployBox v0.1.0 - ${command}`)
    logger.info(`Loading config from: ${configPath}`)

    const config = await parseConfig(configPath)

    switch (command) {
      case 'provision':
        await provision(config)
        break

      case 'deploy':
        await deploy(config)
        break

      default:
        throw new Error(`Unknown command: ${command}. Use 'provision' or 'deploy'.`)
    }

    logger.success('DeployBox completed successfully!')
  } catch (error) {
    if (error instanceof Error) {
      core.setFailed(error.message)
      logger.error(error.message)
    } else {
      core.setFailed('An unexpected error occurred')
      logger.error('An unexpected error occurred')
    }
  }
}

void run()
