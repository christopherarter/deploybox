import type { DeployBoxConfig } from '../config/schema';
/**
 * Generate the server setup script that runs on first provision
 * Installs Docker, configures firewall, creates deploy user, etc.
 *
 * @param _config - Configuration options (reserved for future customization)
 */
export declare function generateSetupScript(_config: DeployBoxConfig): string;
//# sourceMappingURL=setup.d.ts.map