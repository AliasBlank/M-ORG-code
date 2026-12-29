@echo off
setlocal
cd /d "%~dp0"

if not exist ".env" (
  copy .env.example .env >nul
  echo Created .env from .env.example. Edit .env to add an LLM API key if desired.
)

if not exist ".venv" (
  echo Creating Python virtual environment...
  python -m venv .venv
)

call .venv\Scripts\activate.bat
pip install -q -r requirements.txt

if not exist "frontend\dist" (
  echo Building React frontend (first run)...
  pushd frontend
  call npm install
  call npm run build
  popd
)

echo Starting M-ORG at http://localhost:8000
uvicorn backend.main:app --host 0.0.0.0 --port 8000
