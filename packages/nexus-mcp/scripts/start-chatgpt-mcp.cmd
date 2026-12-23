@echo off
title AI Nexus - ChatGPT Web MCP Launcher
node "%~dp0start-chatgpt-mcp.mjs" %*
if errorlevel 1 (
  echo.
  pause
)
