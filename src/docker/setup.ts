import type { DeployBoxConfig } from '../config/schema'

/**
 * Generate the server setup script that runs on first provision
 * Installs Docker, configures firewall, creates deploy user, etc.
 *
 * @param _config - Configuration options (reserved for future customization)
 */
export function generateSetupScript(_config: DeployBoxConfig): string {
  return `
#!/bin/bash
set -e

echo "=== DeployBox Server Setup ==="
echo "Setting up server for Laravel deployment..."

# Update system packages
echo "[1/7] Updating system packages..."
apt-get update
DEBIAN_FRONTEND=noninteractive apt-get upgrade -y

# Install essential packages
echo "[2/7] Installing essential packages..."
DEBIAN_FRONTEND=noninteractive apt-get install -y \\
    curl \\
    wget \\
    git \\
    unzip \\
    htop \\
    ufw \\
    fail2ban \\
    rsync \\
    ca-certificates \\
    gnupg \\
    lsb-release

# Install Docker
echo "[3/7] Installing Docker..."
if ! command -v docker &> /dev/null; then
    curl -fsSL https://get.docker.com | sh
    systemctl enable docker
    systemctl start docker
fi

# Install Docker Compose plugin (if not already included)
echo "[4/7] Verifying Docker Compose..."
docker compose version || {
    apt-get install -y docker-compose-plugin
}

# Configure firewall
echo "[5/7] Configuring firewall..."
ufw default deny incoming
ufw default allow outgoing
ufw allow 22/tcp comment 'SSH'
ufw allow 80/tcp comment 'HTTP'
ufw allow 443/tcp comment 'HTTPS'
ufw --force enable

# Configure fail2ban for SSH protection
echo "[6/7] Configuring fail2ban..."
cat > /etc/fail2ban/jail.local << 'FAIL2BAN'
[sshd]
enabled = true
port = ssh
filter = sshd
logpath = /var/log/auth.log
maxretry = 5
bantime = 3600
findtime = 600
FAIL2BAN
systemctl enable fail2ban
systemctl restart fail2ban

# Create deploy user
echo "[7/7] Creating deploy user..."
if ! id "deploy" &>/dev/null; then
    useradd -m -s /bin/bash deploy
    usermod -aG docker deploy

    # Set up SSH directory for deploy user
    mkdir -p /home/deploy/.ssh
    cp /root/.ssh/authorized_keys /home/deploy/.ssh/ 2>/dev/null || true
    chown -R deploy:deploy /home/deploy/.ssh
    chmod 700 /home/deploy/.ssh
    chmod 600 /home/deploy/.ssh/authorized_keys 2>/dev/null || true
fi

# Create application directory
mkdir -p /home/deploy/app
chown -R deploy:deploy /home/deploy/app

# Enable Docker BuildKit for faster builds
echo 'export DOCKER_BUILDKIT=1' >> /home/deploy/.bashrc
echo 'export COMPOSE_DOCKER_CLI_BUILD=1' >> /home/deploy/.bashrc

# Set up log rotation for Docker
cat > /etc/docker/daemon.json << 'DOCKER_CONFIG'
{
    "log-driver": "json-file",
    "log-opts": {
        "max-size": "10m",
        "max-file": "3"
    }
}
DOCKER_CONFIG
systemctl restart docker

echo ""
echo "=== Server Setup Complete ==="
echo "Server is ready for Laravel deployment!"
echo ""
`.trim()
}
