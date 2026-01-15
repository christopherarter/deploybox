/**
 * Hetzner Cloud Provider Implementation
 *
 * Implements the CloudProvider interface for Hetzner Cloud API v1.
 * Provides server and SSH key management with explicit error handling.
 *
 * @see https://docs.hetzner.cloud/
 */
import type { CreateProvider, ProviderResult, Provider } from './types';
/**
 * Create a Hetzner Cloud provider instance.
 *
 * @param apiToken - Hetzner Cloud API token
 * @returns CloudProvider implementation for Hetzner
 *
 * @example
 * ```ts
 * const provider = createHetznerProvider(process.env.HETZNER_TOKEN)
 *
 * const result = await provider.createServer({
 *   name: 'my-app',
 *   serverType: 'cax11',
 *   location: 'nbg1',
 *   image: 'docker-ce',
 *   sshKeyIds: ['12345'],
 * })
 *
 * if (result.success) {
 *   console.log(`Server created: ${result.data.ipv4}`)
 * } else {
 *   console.error(`Failed: ${result.error.message}`)
 * }
 * ```
 */
export declare const createHetznerProvider: CreateProvider;
/**
 * Validate a Hetzner API token by making a lightweight API call.
 *
 * @param token - Hetzner API token to validate
 * @returns ProviderResult indicating if the token is valid
 *
 * @example
 * ```ts
 * const validation = await validateHetznerToken(process.env.HETZNER_TOKEN)
 * if (!validation.success) {
 *   console.error(`Invalid token: ${validation.error.message}`)
 *   process.exit(1)
 * }
 * ```
 */
export declare const validateHetznerToken: (token: string) => Promise<ProviderResult<void>>;
/**
 * Create a legacy Hetzner provider for backwards compatibility.
 *
 * @deprecated Use createHetznerProvider() which returns CloudProvider instead.
 * This function is kept for backwards compatibility with existing code.
 *
 * @param token - Hetzner API token
 * @returns Legacy Provider implementation
 */
export declare const createLegacyHetznerProvider: (token: string) => Provider;
//# sourceMappingURL=hetzner.d.ts.map