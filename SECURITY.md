# Security

Do not report vulnerabilities in public issues. Contact the repository owner privately once a security contact has been configured.

Before deploying publicly:
- Keep all secrets in environment variables; never commit `.env`.
- Use HTTPS and a strong session secret.
- Review OAuth permissions and restrict them to the features you enable.
- Add deployment-appropriate monitoring, abuse controls, backups, and resource limits.
- Treat submitted code and third-party execution/AI services as untrusted.
