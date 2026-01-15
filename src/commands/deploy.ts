import * as core from '@actions/core'
import * as path from 'path'
import { createSSHClient, type SSHClient } from '../ssh/client'
import { validateSecrets } from '../config/parser'
import { createDockerGenerator } from '../docker/generator'
import { logger } from '../utils/logger'
import type { DeployBoxConfig } from '../config/schema'

// =============================================================================
// Constants
// =============================================================================

const TOTAL_STEPS = 8
const APP_PATH = '/home/deploy/app'

// =============================================================================
// Timing Utilities
// =============================================================================

/**
 * Format duration in milliseconds to human-readable string
 */
function formatDuration(ms: number): string {
  const seconds = Math.floor(ms / 1000)
  const minutes = Math.floor(seconds / 60)
  const remainingSeconds = seconds % 60

  if (minutes > 0) {
    return `${minutes}m ${remainingSeconds}s`
  }
  return `${seconds}s`
}

// =============================================================================
// Main Deploy Function
// =============================================================================

export async function deploy(config: DeployBoxConfig): Promise<void> {
  const startTime = Date.now()

  validateSecrets(config, 'deploy')

  const serverIp = core.getInput('server_ip') || process.env.SERVER_IP
  const sshPrivateKey = core.getInput('ssh_private_key') || process.env.SSH_PRIVATE_KEY

  if (!serverIp || !sshPrivateKey) {
    throw new Error('server_ip and ssh_private_key are required for deployment')
  }

  // Defense-in-depth: mask SSH key again in case it wasn't masked earlier
  // (e.g., when running outside of the main action entrypoint)
  logger.maskSecret(sshPrivateKey)

  logger.info(`Starting deployment to ${serverIp}`)
  if (config.domain) {
    logger.info(`Domain: ${config.domain}`)
  }
  logger.info('')

  // Step 1: Connect to server
  logger.step(1, TOTAL_STEPS, 'Connecting to server...')
  const ssh = createSSHClient()
  await ssh.connect({
    host: serverIp,
    username: 'deploy',
    privateKey: sshPrivateKey,
  })

  try {
    // Step 2: Generate Docker files
    logger.step(2, TOTAL_STEPS, 'Generating Docker configuration...')
    const generator = createDockerGenerator(config)
    const dockerCompose = generator.generateDockerCompose()
    const dockerfile = generator.generateDockerfile()
    const caddyfile = generator.generateCaddyfile()

    // Step 3: Sync application code
    logger.step(3, TOTAL_STEPS, 'Syncing application code...')
    await syncCode(ssh, APP_PATH)

    // Step 4: Write Docker files to server
    logger.step(4, TOTAL_STEPS, 'Writing Docker configuration...')
    await ssh.writeFile(path.join(APP_PATH, 'docker-compose.yml'), dockerCompose)
    await ssh.writeFile(path.join(APP_PATH, 'Dockerfile'), dockerfile)
    await ssh.writeFile(path.join(APP_PATH, 'Caddyfile'), caddyfile)
    logger.debug('Uploaded: docker-compose.yml, Dockerfile, Caddyfile')

    // Step 5: Build Docker images
    logger.step(5, TOTAL_STEPS, 'Building Docker images...')
    const buildStartTime = Date.now()
    await ssh.exec(`cd ${APP_PATH} && docker compose build --no-cache`)
    logger.debug(`Docker build completed in ${formatDuration(Date.now() - buildStartTime)}`)

    // Step 6: Start services with health check waiting
    logger.step(6, TOTAL_STEPS, 'Starting services (waiting for health checks)...')
    await ssh.exec(`cd ${APP_PATH} && docker compose up -d --wait`)
    logger.debug('All containers are healthy')

    // Step 7: Run post-deploy tasks
    logger.step(7, TOTAL_STEPS, 'Running post-deploy tasks...')
    await runPostDeployTasks(ssh, config, APP_PATH)

    // Step 8: Cleanup old Docker images
    logger.step(8, TOTAL_STEPS, 'Cleaning up old Docker images...')
    await cleanupDockerImages(ssh)

    // Calculate deployment duration
    const duration = Date.now() - startTime

    // Output results
    const deployUrl = config.domain ? `https://${config.domain}` : `http://${serverIp}`
    core.setOutput('server_ip', serverIp)
    core.setOutput('deploy_url', deployUrl)
    core.setOutput('deploy_duration', Math.floor(duration / 1000))

    logger.info('')
    logger.success(`Deployment completed successfully in ${formatDuration(duration)}`)
    logger.info('')
    logger.info(`Application URL: ${deployUrl}`)
    logger.info(`Server IP: ${serverIp}`)
  } catch (error) {
    const duration = Date.now() - startTime
    logger.error(`Deployment failed after ${formatDuration(duration)}`)
    throw error
  } finally {
    ssh.disconnect()
  }
}

// =============================================================================
// Helper Functions
// =============================================================================

async function syncCode(ssh: SSHClient, appPath: string): Promise<void> {
  // Ensure app directory exists
  await ssh.exec(`mkdir -p ${appPath}`)

  // Use rsync to sync code
  // In GitHub Actions, we use the checked-out code
  const workspacePath = process.env.GITHUB_WORKSPACE || process.cwd()

  await ssh.rsync(workspacePath, appPath, {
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
  })
}

/**
 * Clean up dangling Docker images to reclaim disk space.
 * This removes images that are no longer tagged (orphaned by new builds).
 * Safe to run - only removes unused images, not containers or volumes.
 */
async function cleanupDockerImages(ssh: SSHClient): Promise<void> {
  try {
    const result = await ssh.execRaw('docker image prune -f')
    if (result.code === 0 && result.stdout.trim()) {
      // Parse the reclaimed space from docker prune output
      const reclaimedMatch = result.stdout.match(/Total reclaimed space:\s*(.+)/i)
      if (reclaimedMatch && reclaimedMatch[1] !== '0B') {
        logger.info(`  Reclaimed ${reclaimedMatch[1]} of disk space`)
      } else {
        logger.debug('No unused images to clean up')
      }
    }
  } catch {
    // Image cleanup is not critical - log and continue
    logger.debug('Docker image cleanup skipped (non-critical)')
  }
}

async function runPostDeployTasks(
  ssh: SSHClient,
  config: DeployBoxConfig,
  appPath: string
): Promise<void> {
  const tasks: Array<{ name: string; command: string; enabled: boolean }> = [
    {
      name: 'Installing Composer dependencies',
      command: 'docker compose exec -T app composer install --no-dev --optimize-autoloader',
      enabled: true,
    },
    {
      name: 'Running database migrations',
      command: 'docker compose exec -T app php artisan migrate --force',
      enabled: config.deploy.migrations,
    },
    {
      name: 'Seeding database',
      command: 'docker compose exec -T app php artisan db:seed --force',
      enabled: config.deploy.seed,
    },
    {
      name: 'Optimizing application',
      command:
        'docker compose exec -T app php artisan config:cache && ' +
        'docker compose exec -T app php artisan route:cache && ' +
        'docker compose exec -T app php artisan view:cache',
      enabled: config.deploy.optimize,
    },
    {
      name: 'Restarting queue workers',
      command: 'docker compose restart queue',
      enabled: config.deploy.queue_restart,
    },
  ]

  for (const task of tasks) {
    if (task.enabled) {
      logger.info(`  ${task.name}...`)
      await ssh.exec(`cd ${appPath} && ${task.command}`)
    }
  }
}
