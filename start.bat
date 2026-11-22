@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js is not installed. Get it from https://nodejs.org & pause & exit /b 1)
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=18)?0:1)" || (echo Node.js 22.18 or newer is needed. Get it from https://nodejs.org & pause & exit /b 1)
echo Checking dependencies...
call npm install --no-audit --no-fund || (pause & exit /b 1)
call npm run dev
pause
