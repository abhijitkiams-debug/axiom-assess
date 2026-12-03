# Security rules

- Never hardcode secrets, keys or credentials; use environment variables and
  keep .env.example current.
- Validate and sanitize external input; encode output.
- Authorization on the server, least privilege by default.
- Protect sensitive and personal data in storage, logs and exports.
- Review new dependencies for maintenance, license and known vulnerabilities.
- Security-sensitive changes (auth, permissions, data access, crypto) need
  explicit approval and a review entry in docs/SECURITY_REVIEW.md.
- Report suspected vulnerabilities as suspected until verified.
