@echo off
rem StrongGym no computador: liga o WampServer (Apache + MySQL + PHP) se for preciso e abre o site.
rem Sem acentos de proposito: o cmd.exe baralha as linhas de um .bat com caracteres de varios bytes.
setlocal
title StrongGym

set "SITE=http://localhost/stronggym/"
set "HEALTH=http://127.0.0.1/stronggym/backend/api/index.php/health"
set "WAMP=C:\wamp64"
set "PROJETO=%~dp0."
set "CURL=%SystemRoot%\System32\curl.exe"

if not exist "%WAMP%\wampmanager.exe" goto semwamp

rem O Apache procura o site em %WAMP%\www\stronggym: se faltar, cria um atalho (junction) para esta pasta.
if not exist "%WAMP%\www\stronggym" mklink /J "%WAMP%\www\stronggym" "%PROJETO%" >nul || goto semligacao
if not exist "%WAMP%\www\stronggym\backend\api\index.php" goto pastaerrada

"%CURL%" -sf -o nul --max-time 5 "%HEALTH%" && goto abrir

echo A ligar o WampServer. Se o Windows perguntar se queres permitir o programa, escolhe Sim.
start "" "%WAMP%\wampmanager.exe"
echo A esperar pelo Apache e pelo MySQL...
for /l %%i in (1,1,45) do (
  "%CURL%" -sf -o nul --max-time 3 "%HEALTH%" && goto abrir
  ping -n 3 127.0.0.1 >nul
)

echo.
echo O servidor nao ficou pronto. Resposta dele (vazia se o Apache estiver desligado):
chcp 65001 >nul
"%CURL%" -s --max-time 5 "%HEALTH%"
echo.
echo.
echo Olha para o W do WampServer junto das horas:
echo   - verde: abre %SITE% no navegador;
echo   - laranja ou vermelho: clica nele e escolhe Restart All Services.
goto fim

:semwamp
echo WampServer em falta em %WAMP%.
echo Instala o WampServer ou usa o site online: https://almeida394.github.io/stronggym/
goto fim

:semligacao
echo Falhou a criacao de %WAMP%\www\stronggym.
echo Confirma que podes escrever em %WAMP%\www, ou copia o projeto para essa pasta.
goto fim

:pastaerrada
echo A pasta %WAMP%\www\stronggym existe, mas falta nela o projeto StrongGym.
echo Muda o nome dessa pasta e abre este ficheiro outra vez.
goto fim

:abrir
echo A abrir %SITE%
start "" "%SITE%"
exit /b 0

:fim
echo.
pause
exit /b 1
