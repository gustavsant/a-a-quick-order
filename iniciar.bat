@echo off
chcp 65001 >nul
title Quick Order - servidor do restaurante
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  O Node.js nao esta instalado.
  echo  Baixe a versao LTS em https://nodejs.org , instale e abra este arquivo de novo.
  echo.
  pause
  exit /b 1
)

node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)"
if errorlevel 1 (
  echo.
  echo  Este sistema precisa do Node.js 22.13 ou mais novo.
  for /f %%v in ('node -v') do echo  Versao instalada: %%v
  echo  Baixe a versao LTS em https://nodejs.org , instale e abra este arquivo de novo.
  echo.
  pause
  exit /b 1
)

if exist "dist\server.mjs" goto iniciar

echo.
echo  Primeira execucao: instalando e preparando o sistema (precisa de internet)...
echo.
if not exist "node_modules" (
  call npm install --no-audit --no-fund || goto erro
)
call npm run build || goto erro

:iniciar
rem Para rodar outro restaurante no mesmo computador, copie a pasta inteira e troque a porta abaixo.
if "%PORT%"=="" set PORT=3000
node dist\server.mjs --port %PORT% --open
echo.
echo  O servidor foi encerrado.
pause
exit /b 0

:erro
echo.
echo  Algo deu errado na instalacao. Confira a mensagem acima.
pause
exit /b 1
