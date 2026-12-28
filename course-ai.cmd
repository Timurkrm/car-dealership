@echo off
setlocal
cd /d "%~dp0.tools\local-ai" || goto :missing
if not exist "bin\llama-server.exe" goto :missing
if not exist "verified-Qwen3VL-2B-Instruct-Q4_K_M.gguf" goto :missing
if not exist "verified-mmproj-Qwen3VL-2B-Instruct-F16.gguf" goto :missing
echo Local Qwen3-VL on http://127.0.0.1:18089/health
echo Leave this window open. Press Ctrl+C to stop.
bin\llama-server.exe -m verified-Qwen3VL-2B-Instruct-Q4_K_M.gguf --mmproj verified-mmproj-Qwen3VL-2B-Instruct-F16.gguf --alias Qwen3-VL-2B-Instruct-Q4_K_M --host 127.0.0.1 --port 18089 -ngl 99 -c 4096 -np 1 -b 256 -ub 128 --threads 4 --no-webui --log-disable
if errorlevel 1 pause
exit /b
:missing
echo See coursework\README.md for model setup.
pause
exit /b 1
