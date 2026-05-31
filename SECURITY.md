# Security Policy

## Supported Versions

| Version | Supported |
|---|---|
| 1.x | ✅ |

## Reporting a Vulnerability

If you discover a security vulnerability, please report it responsibly:

1. **Do NOT open a public GitHub issue**
2. Email the maintainer directly or use GitHub's private vulnerability reporting
3. Include a description of the vulnerability and steps to reproduce
4. You should receive a response within 7 days

## Security Measures

- SSH passwords are encrypted at rest using AES-256-GCM
- The `data/` directory (containing secrets) is gitignored
- API authentication via Bearer token (`CC_TOKEN` environment variable)
- Route parameters validated with regex to prevent command injection
- `claudeDir` paths validated for path traversal
- Token comparison uses SHA-256 hashing + `crypto.timingSafeEqual` for constant-time comparison regardless of input length

## Best Practices

- Always set `CC_TOKEN` in production environments
- Use `CC_ORIGIN` to restrict CORS to trusted origins
- Use a reverse proxy with TLS for HTTPS in production
- Restrict network access to the web server port
- Review SSH key permissions on remote machines
