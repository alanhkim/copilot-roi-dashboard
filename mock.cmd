@echo off
if /I "%1"=="data" shift
node "%~dp0mock-data.js" %*
