/**
 * Provision Command
 *
 * Provisions a new VPS server for Laravel deployment with:
 * - Label-based idempotency (safe to re-run)
 * - Transactional provisioning with automatic rollback on failure
 * - Proper SSH key generation in OpenSSH format
 */
import type { DeployBoxConfig } from '../config/schema';
/**
 * Provision a VPS server for Laravel deployment.
 *
 * This command is idempotent - it's safe to run multiple times.
 * If resources already exist (identified by labels), it will return
 * the existing server details without creating duplicates.
 *
 * On failure, any partially created resources are automatically cleaned up.
 */
export declare function provision(config: DeployBoxConfig): Promise<void>;
//# sourceMappingURL=provision.d.ts.map