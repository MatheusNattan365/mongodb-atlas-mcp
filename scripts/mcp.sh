#!/usr/bin/env bash
# Run the MCP server inside Docker and pipe stdio for Cursor/Claude.
set -euo pipefail
SERVICE="mcp"

# Ensure container is built and running (detached) for dependencies
docker compose up -d --build ${SERVICE}

# Exec the node process with stdio attached (no TTY)
docker compose exec -T ${SERVICE} node dist/index.js
