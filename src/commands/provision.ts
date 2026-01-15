/**
 * Provision Command
 *
 * Provisions a new VPS server for Laravel deployment with:
 * - Label-based idempotency (safe to re-run)
 * - Transactional provisioning with automatic rollback on failure
 * - Proper SSH key generation in OpenSSH format
 */

import * as core from '@actions/core'
import { generateKeyPairSync } from 'crypto'
import * as sshpk from 'sshpk'
import { createHetznerProvider } from '../providers/hetzner'
import { createSSHClient } from '../ssh/client'
import { validateSecrets } from '../config/parser'
import { generateSetupScript } from '../docker/setup'
import { logger } from '../utils/logger'
import type { DeployBoxConfig } from '../config/schema'
import type { CloudProvider, Server, SSHKey } from '../providers/types'

// =============================================================================
// Types
// =============================================================================

/** Resources created during provisioning, tracked for rollback */
interface ProvisionedResources {
  sshKeyId?: string
  serverId?: string
}

/** Result of the provision operation */
interface ProvisionResult {
  server: Server
  privateKey: string
}

/** Labels applied to all DeployBox-managed resources */
type DeployBoxLabels = Record<string, string> & {
  deploybox: 'true'
  'deploybox-app': string
  'deploybox-created': string
}

// =============================================================================
// Constants
// =============================================================================

const TOTAL_STEPS = 7
const SSH_CONNECT_RETRY_DELAY_MS = 5_000
const SSH_CONNECT_MAX_RETRIES = 12 // 60 seconds total

// =============================================================================
// Helper Functions
// =============================================================================

/**
 * Derive a unique app name from configuration.
 * Used for resource naming and label-based identification.
 */
function getAppName(config: DeployBoxConfig): string {
  if (config.server.name) {
    return config.server.name
  }
  if (config.domain) {
    return config.domain.replace(/\./g, '-')
  }
  // Fallback to timestamp-based name
  return `deploybox-${Date.now()}`
}

/**
 * Create standardized labels for DeployBox resources.
 * All resources get these labels for identification and cleanup.
 */
function createDeployBoxLabels(appName: string): DeployBoxLabels {
  return {
    deploybox: 'true',
    'deploybox-app': appName,
    'deploybox-created': formatTimestampForLabel(new Date()),
  }
}

/**
 * Format a timestamp for use in Hetzner labels.
 * Hetzner label values must match [a-zA-Z0-9][a-zA-Z0-9._-]{0,63}.
 * ISO 8601 timestamps contain colons which are invalid, so we replace them with hyphens.
 * Output format: 2026-01-15T20-15-24Z (readable ISO-like format without colons)
 */
function formatTimestampForLabel(date: Date): string {
  const iso = date.toISOString()
  // Remove milliseconds and replace colons with hyphens
  // 2026-01-15T20:15:24.943Z -> 2026-01-15T20-15-24Z
  return iso.replace(/:\d{2}\.\d{3}Z$/, 'Z').replace(/:/g, '-')
}

/**
 * Generate an SSH key pair with the public key in OpenSSH format.
 * Uses 4096-bit RSA for strong security and broad compatibility.
 */
function generateSSHKeyPair(appName: string): { publicKey: string; privateKey: string } {
  const { publicKey: pemPublicKey, privateKey } = generateKeyPairSync('rsa', {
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

  // Convert PEM to OpenSSH format using sshpk
  const key = sshpk.parseKey(pemPublicKey, 'pem')
  key.comment = `deploybox-${appName}`
  const opensshPublic = key.toString('ssh')

  return {
    publicKey: opensshPublic,
    privateKey,
  }
}

/**
 * Wait for a short delay (used between retry attempts).
 */
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

// =============================================================================
// Resource Discovery
// =============================================================================

/**
 * Find existing SSH key by DeployBox labels.
 * Returns the first key matching the app name, or null if none found.
 */
async function findExistingSSHKey(
  provider: CloudProvider,
  appName: string
): Promise<SSHKey | null> {
  const result = await provider.listSSHKeys({
    labels: {
      deploybox: 'true',
      'deploybox-app': appName,
    },
  })

  if (!result.success) {
    throw new Error(`Failed to list SSH keys: ${result.error.message}`)
  }

  return result.data.length > 0 ? result.data[0] : null
}

/**
 * Find existing server by DeployBox labels.
 * Returns the first server matching the app name, or null if none found.
 */
async function findExistingServer(
  provider: CloudProvider,
  appName: string
): Promise<Server | null> {
  const result = await provider.listServers({
    labels: {
      deploybox: 'true',
      'deploybox-app': appName,
    },
  })

  if (!result.success) {
    throw new Error(`Failed to list servers: ${result.error.message}`)
  }

  return result.data.items.length > 0 ? result.data.items[0] : null
}

// =============================================================================
// Rollback Logic
// =============================================================================

/**
 * Clean up partially created resources on failure.
 * Deletes resources in reverse order of creation (server first, then SSH key).
 */
async function rollback(
  provider: CloudProvider,
  resources: ProvisionedResources,
  appName: string
): Promise<void> {
  logger.warning('Rolling back provisioned resources due to failure...')

  // Delete server first (depends on SSH key)
  if (resources.serverId) {
    logger.info(`Deleting server ${resources.serverId}...`)
    const result = await provider.deleteServer(resources.serverId)
    if (!result.success) {
      logger.error(`Failed to delete server ${resources.serverId}: ${result.error.message}`)
    } else {
      logger.info(`Server ${resources.serverId} deleted`)
    }
  }

  // Delete SSH key
  if (resources.sshKeyId) {
    logger.info(`Deleting SSH key ${resources.sshKeyId}...`)
    const result = await provider.deleteSSHKey(resources.sshKeyId)
    if (!result.success) {
      logger.error(`Failed to delete SSH key ${resources.sshKeyId}: ${result.error.message}`)
    } else {
      logger.info(`SSH key ${resources.sshKeyId} deleted`)
    }
  }

  logger.info(`Rollback complete for app '${appName}'`)
}

// =============================================================================
// SSH Connection with Retry
// =============================================================================

/**
 * Wait for SSH to become available with retries.
 * Newly provisioned servers may take time to have SSH ready.
 */
async function waitForSSH(
  host: string,
  privateKey: string,
  maxRetries: number = SSH_CONNECT_MAX_RETRIES
): Promise<ReturnType<typeof createSSHClient>> {
  const ssh = createSSHClient()
  let lastError: Error | undefined

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      logger.debug(`SSH connection attempt ${attempt}/${maxRetries}...`)
      await ssh.connect({
        host,
        username: 'root',
        privateKey,
      })
      logger.debug('SSH connection established')
      return ssh
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error))
      logger.debug(`SSH connection failed: ${lastError.message}`)

      if (attempt < maxRetries) {
        await sleep(SSH_CONNECT_RETRY_DELAY_MS)
      }
    }
  }

  throw new Error(`Failed to establish SSH connection after ${maxRetries} attempts: ${lastError?.message}`)
}

// =============================================================================
// Main Provision Logic
// =============================================================================

/**
 * Provision a new server with transactional semantics.
 * Creates SSH key and server, with automatic rollback on failure.
 */
async function provisionWithRollback(
  provider: CloudProvider,
  config: DeployBoxConfig,
  appName: string,
  labels: DeployBoxLabels
): Promise<ProvisionResult> {
  const resources: ProvisionedResources = {}

  try {
    // Step 1: Generate SSH key pair
    logger.step(1, TOTAL_STEPS, 'Generating SSH key pair...')
    const { publicKey, privateKey } = generateSSHKeyPair(appName)
    logger.maskSecret(privateKey)

    // Step 2: Create SSH key in provider
    logger.step(2, TOTAL_STEPS, 'Registering SSH key with Hetzner...')
    const sshKeyResult = await provider.createSSHKey({
      name: `${appName}-key`,
      publicKey,
      labels,
    })

    if (!sshKeyResult.success) {
      throw new Error(`Failed to create SSH key: ${sshKeyResult.error.message}`)
    }

    resources.sshKeyId = sshKeyResult.data.id
    logger.info(`SSH key created with ID: ${resources.sshKeyId}`)

    // Step 3: Create server
    logger.step(3, TOTAL_STEPS, `Creating server '${appName}'...`)
    const serverResult = await provider.createServer({
      name: appName,
      serverType: config.server.type,
      location: config.server.location,
      image: config.server.image,
      sshKeyIds: [resources.sshKeyId],
      labels,
    })

    if (!serverResult.success) {
      throw new Error(`Failed to create server: ${serverResult.error.message}`)
    }

    resources.serverId = serverResult.data.id
    const server = serverResult.data
    logger.info(`Server created with ID: ${server.id}`)

    // Step 4: Wait for server to be ready
    logger.step(4, TOTAL_STEPS, 'Waiting for server to be ready...')
    const waitResult = await provider.waitForServerReady(server.id, {
      onStatusChange: (status) => logger.debug(`Server status: ${status}`),
    })

    if (!waitResult.success) {
      throw new Error(`Server did not become ready: ${waitResult.error.message}`)
    }

    // Refresh server data to get IP address
    const refreshResult = await provider.getServer(server.id)
    if (!refreshResult.success) {
      throw new Error(`Failed to get server details: ${refreshResult.error.message}`)
    }

    const readyServer = refreshResult.data
    if (!readyServer.ipv4) {
      throw new Error('Server does not have an IPv4 address assigned')
    }

    logger.info(`Server is ready with IP: ${readyServer.ipv4}`)

    // Step 5: Configure server via SSH
    logger.step(5, TOTAL_STEPS, 'Connecting via SSH...')
    const ssh = await waitForSSH(readyServer.ipv4, privateKey)

    try {
      logger.step(6, TOTAL_STEPS, 'Configuring server...')
      const setupScript = generateSetupScript(config)
      const result = await ssh.execRaw(setupScript)

      if (result.code !== 0) {
        logger.error(`Setup script failed with exit code ${result.code}`)
        if (result.stderr) {
          logger.error(`STDERR: ${result.stderr}`)
        }
        throw new Error(`Server setup failed with exit code ${result.code}`)
      }

      logger.debug(`Setup output: ${result.stdout}`)
    } finally {
      ssh.disconnect()
    }

    return {
      server: readyServer,
      privateKey,
    }
  } catch (error) {
    // Rollback on any failure
    await rollback(provider, resources, appName)
    throw error
  }
}

/**
 * Handle case where resources already exist.
 * Returns existing server details if both SSH key and server are present.
 */
function handleExistingResources(
  existingServer: Server,
  existingSSHKey: SSHKey,
  appName: string
): void {
  logger.info(`Found existing DeployBox resources for '${appName}'`)
  logger.info(`  SSH Key: ${existingSSHKey.name} (ID: ${existingSSHKey.id})`)
  logger.info(`  Server: ${existingServer.name} (ID: ${existingServer.id})`)
  logger.info(`  Server IP: ${existingServer.ipv4}`)
  logger.info('')

  if (!existingServer.ipv4) {
    throw new Error(
      'Existing server does not have an IPv4 address. ' +
      'This may indicate the server is still initializing. ' +
      'Wait a few minutes and try again.'
    )
  }

  // Output the existing server details
  core.setOutput('server_ip', existingServer.ipv4)
  core.setOutput('server_id', existingServer.id)

  logger.success('Server already provisioned!')
  logger.info('')
  logger.info('The server was previously provisioned. If you need to re-provision:')
  logger.info('1. Delete the existing server from Hetzner Cloud Console')
  logger.info('2. Delete the SSH key from Hetzner Cloud Console')
  logger.info('3. Run provision again')
  logger.info('')
  logger.warning(
    'Note: The original SSH private key was only displayed during initial provisioning. ' +
    'If you lost it, you must delete and re-provision.'
  )
}

// =============================================================================
// Main Entry Point
// =============================================================================

/**
 * Provision a VPS server for Laravel deployment.
 *
 * This command is idempotent - it's safe to run multiple times.
 * If resources already exist (identified by labels), it will return
 * the existing server details without creating duplicates.
 *
 * On failure, any partially created resources are automatically cleaned up.
 */
export async function provision(config: DeployBoxConfig): Promise<void> {
  // Validate required secrets
  validateSecrets(config, 'provision')

  // Get Hetzner token
  const hetznerToken = core.getInput('hetzner_token') || process.env.HETZNER_TOKEN
  if (!hetznerToken) {
    throw new Error(
      'Hetzner API token is required for provisioning.\n' +
      'Set it as HETZNER_TOKEN environment variable or hetzner_token input.'
    )
  }

  // Mask the token in logs
  logger.maskSecret(hetznerToken)

  // Create provider
  const provider = createHetznerProvider(hetznerToken)

  // Derive app name and create labels
  const appName = getAppName(config)
  const labels = createDeployBoxLabels(appName)

  logger.info(`Provisioning server for app: ${appName}`)
  logger.info(`Provider: ${provider.name}`)
  logger.info(`Server type: ${config.server.type}`)
  logger.info(`Location: ${config.server.location}`)
  logger.info('')

  // Check for existing resources (idempotency check)
  logger.debug('Checking for existing DeployBox resources...')
  const [existingSSHKey, existingServer] = await Promise.all([
    findExistingSSHKey(provider, appName),
    findExistingServer(provider, appName),
  ])

  // Handle existing resources
  if (existingServer && existingSSHKey) {
    handleExistingResources(existingServer, existingSSHKey, appName)
    return
  }

  // Handle partial state (orphaned resources)
  if (existingServer && !existingSSHKey) {
    logger.warning(
      `Found existing server '${existingServer.name}' but no matching SSH key. ` +
      'This may be an orphaned resource from a failed provision.'
    )
    logger.info('Cleaning up orphaned server before re-provisioning...')
    const deleteResult = await provider.deleteServer(existingServer.id)
    if (!deleteResult.success) {
      throw new Error(`Failed to delete orphaned server: ${deleteResult.error.message}`)
    }
    logger.info('Orphaned server deleted')
  }

  if (existingSSHKey && !existingServer) {
    logger.warning(
      `Found existing SSH key '${existingSSHKey.name}' but no matching server. ` +
      'This may be an orphaned resource from a failed provision.'
    )
    logger.info('Cleaning up orphaned SSH key before re-provisioning...')
    const deleteResult = await provider.deleteSSHKey(existingSSHKey.id)
    if (!deleteResult.success) {
      throw new Error(`Failed to delete orphaned SSH key: ${deleteResult.error.message}`)
    }
    logger.info('Orphaned SSH key deleted')
  }

  // Provision new resources
  const { server, privateKey } = await provisionWithRollback(provider, config, appName, labels)

  // Step 7: Output results
  logger.step(7, TOTAL_STEPS, 'Finalizing...')
  core.setOutput('server_ip', server.ipv4)
  core.setOutput('server_id', server.id)

  logger.success('Server provisioned successfully!')
  logger.info('')
  logger.info(`Server IP: ${server.ipv4}`)
  logger.info(`Server ID: ${server.id}`)
  logger.info(`App Name: ${appName}`)
  logger.info('')
  logger.info('Next steps:')
  logger.info('1. Save the SSH private key as a GitHub secret: SSH_PRIVATE_KEY')
  logger.info('2. Save the server IP as a GitHub variable: SERVER_IP')
  if (config.domain) {
    logger.info(`3. Configure DNS: Point ${config.domain} to ${server.ipv4}`)
  } else {
    logger.info('3. Configure DNS: Point your domain to the server IP')
  }
  logger.info('')

  // Output private key for user to save (masked in logs but shown in output)
  core.setSecret(privateKey)
  logger.info('SSH Private Key (save this as SSH_PRIVATE_KEY secret):')
  logger.info('---BEGIN PRIVATE KEY OUTPUT---')
  console.log(privateKey)
  logger.info('---END PRIVATE KEY OUTPUT---')
  logger.info('')
  logger.warning('IMPORTANT: Save this private key now! It will not be shown again.')
}
