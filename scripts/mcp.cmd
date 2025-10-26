@echo off
set SERVICE=mcp
call docker compose up -d --build %SERVICE%
docker compose exec -T %SERVICE% node dist/index.js
