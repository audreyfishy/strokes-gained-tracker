#!/bin/bash

# SG Tracker v2 - Start All Services
# Backend and Frontend startup script with combined terminal output
#
# Usage:
#   ./start-all.sh              # Start services with log monitoring (foreground)
#   ./start-all.sh --background # Start services in background mode

set -e

# Load nvm if available (for Node.js version management)
export NVM_DIR="$HOME/.nvm"
if [ -s "$NVM_DIR/nvm.sh" ]; then
    source "$NVM_DIR/nvm.sh"
fi

# Verify Node.js version (Vite requires Node.js 18+)
NODE_VERSION=$(node -v 2>/dev/null | cut -d'v' -f2 | cut -d'.' -f1)
if [ -z "$NODE_VERSION" ] || [ "$NODE_VERSION" -lt 18 ]; then
    echo "Error: Node.js 18 or higher is required (current: $(node -v 2>/dev/null || echo 'not found'))"
    echo "Please install Node.js 18+ or use nvm: nvm install 18 && nvm use 18"
    exit 1
fi

# Color codes for output
GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m' # No Color

# Parse arguments
BACKGROUND=false
if [ "$1" = "--background" ] || [ "$1" = "-b" ]; then
    BACKGROUND=true
fi

# Project paths
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$SCRIPT_DIR/backend"
FRONTEND_DIR="$SCRIPT_DIR/frontend"

echo -e "${GREEN}========================================${NC}"
if [ "$BACKGROUND" = true ]; then
    echo -e "${GREEN}  SG Tracker v2 - Starting Services (Background)${NC}"
else
    echo -e "${GREEN}  SG Tracker v2 - Starting All Services${NC}"
fi
echo -e "${GREEN}========================================${NC}"
echo ""

# Check if backend directory exists
if [ ! -d "$BACKEND_DIR" ]; then
    echo -e "${RED}Error: Backend directory not found at $BACKEND_DIR${NC}"
    exit 1
fi

# Check if frontend directory exists
if [ ! -d "$FRONTEND_DIR" ]; then
    echo -e "${RED}Error: Frontend directory not found at $FRONTEND_DIR${NC}"
    exit 1
fi

# Check if backend venv exists
if [ ! -d "$BACKEND_DIR/venv" ]; then
    echo -e "${RED}Error: Backend virtual environment not found${NC}"
    echo -e "${YELLOW}Please create venv first: cd backend && python3 -m venv venv${NC}"
    exit 1
fi

# Check if ports are already in use
if lsof -Pi :8000 -sTCP:LISTEN -t >/dev/null 2>&1; then
    echo -e "${YELLOW}Warning: Port 8000 is already in use${NC}"
    echo -e "${YELLOW}Killing existing backend process...${NC}"
    kill -9 $(lsof -ti:8000) 2>/dev/null || true
    sleep 1
fi

if lsof -Pi :5173 -sTCP:LISTEN -t >/dev/null 2>&1; then
    echo -e "${YELLOW}Warning: Port 5173 is already in use${NC}"
    echo -e "${YELLOW}Killing existing frontend process...${NC}"
    kill -9 $(lsof -ti:5173) 2>/dev/null || true
    sleep 1
fi

if lsof -Pi :5174 -sTCP:LISTEN -t >/dev/null 2>&1; then
    echo -e "${YELLOW}Warning: Port 5174 is already in use${NC}"
    echo -e "${YELLOW}Killing existing frontend process...${NC}"
    kill -9 $(lsof -ti:5174) 2>/dev/null || true
    sleep 1
fi

# Log files
BACKEND_LOG="/tmp/sg_backend.log"
FRONTEND_LOG="/tmp/sg_frontend.log"

# Clear old logs
> "$BACKEND_LOG"
> "$FRONTEND_LOG"

# Cleanup function
cleanup() {
    echo ""
    echo -e "${YELLOW}Shutting down services...${NC}"
    
    # Kill backend
    if [ ! -z "$BACKEND_PID" ] && kill -0 "$BACKEND_PID" 2>/dev/null; then
        kill "$BACKEND_PID" 2>/dev/null || true
    fi
    
    # Kill frontend
    if [ ! -z "$FRONTEND_PID" ] && kill -0 "$FRONTEND_PID" 2>/dev/null; then
        kill "$FRONTEND_PID" 2>/dev/null || true
    fi
    
    # Kill tail processes and their children
    if [ ! -z "$BACKEND_TAIL_PID" ] && kill -0 "$BACKEND_TAIL_PID" 2>/dev/null; then
        pkill -P "$BACKEND_TAIL_PID" || true
        kill "$BACKEND_TAIL_PID" 2>/dev/null || true
    fi
    if [ ! -z "$FRONTEND_TAIL_PID" ] && kill -0 "$FRONTEND_TAIL_PID" 2>/dev/null; then
        pkill -P "$FRONTEND_TAIL_PID" || true
        kill "$FRONTEND_TAIL_PID" 2>/dev/null || true
    fi
    
    echo -e "${GREEN}Services stopped${NC}"
    exit 0
}

# Set up trap for cleanup
trap cleanup SIGINT SIGTERM EXIT

# Start backend
echo -e "${BLUE}[1/2] Starting Backend Server...${NC}"
cd "$BACKEND_DIR"
source venv/bin/activate
if [ "$BACKGROUND" = true ]; then
    nohup uvicorn app.main:app --reload --host 0.0.0.0 --port 8000 > "$BACKEND_LOG" 2>&1 &
    BACKEND_PID=$!
    echo -e "${GREEN}✓ Backend started in background (PID: $BACKEND_PID)${NC}"
    echo -e "${GREEN}  Log: $BACKEND_LOG${NC}"
else
    uvicorn app.main:app --reload --host 0.0.0.0 --port 8000 > "$BACKEND_LOG" 2>&1 &
    BACKEND_PID=$!
    echo -e "${GREEN}✓ Backend started (PID: $BACKEND_PID)${NC}"
    echo -e "${GREEN}  Log: $BACKEND_LOG${NC}"
fi
echo ""

# Wait a bit for backend to initialize
sleep 2

# Start frontend
echo -e "${BLUE}[2/2] Starting Frontend Server...${NC}"
cd "$FRONTEND_DIR"
if [ "$BACKGROUND" = true ]; then
    nohup npm run dev > "$FRONTEND_LOG" 2>&1 &
    FRONTEND_PID=$!
    echo -e "${GREEN}✓ Frontend started in background (PID: $FRONTEND_PID)${NC}"
    echo -e "${GREEN}  Log: $FRONTEND_LOG${NC}"
else
    npm run dev > "$FRONTEND_LOG" 2>&1 &
    FRONTEND_PID=$!
    echo -e "${GREEN}✓ Frontend started (PID: $FRONTEND_PID)${NC}"
    echo -e "${GREEN}  Log: $FRONTEND_LOG${NC}"
fi
echo ""

if [ "$BACKGROUND" = true ]; then
    echo -e "${GREEN}========================================${NC}"
    echo -e "${GREEN}  Services Started in Background${NC}"
    echo -e "${GREEN}========================================${NC}"
    echo -e "${BLUE}Backend:${NC}  http://localhost:8000"
    echo -e "${YELLOW}Frontend:${NC} http://localhost:5173 (or 5174)"
    echo -e "${GREEN}========================================${NC}"
    echo ""
    echo -e "${YELLOW}Use './start-all.sh' to monitor logs${NC}"
    echo -e "${YELLOW}Use 'ps aux | grep -E \"(uvicorn|vite)\"' to check processes${NC}"
    # Don't call cleanup for background mode
    trap - SIGINT SIGTERM EXIT
    exit 0
fi

echo -e "${GREEN}========================================${NC}"
echo -e "${GREEN}  All Services Running${NC}"
echo -e "${GREEN}========================================${NC}"
echo -e "${BLUE}Backend:${NC}  http://localhost:8000"
echo -e "${YELLOW}Frontend:${NC} http://localhost:5173 (or 5174)"
echo -e "${GREEN}========================================${NC}"
echo ""
echo -e "${YELLOW}Displaying logs (Press Ctrl+C to stop all services)${NC}"
echo -e "${YELLOW}Or run './start-all.sh --background' for background mode${NC}"
echo ""

# Display logs with prefixes
(
    tail -f "$BACKEND_LOG" | while IFS= read -r line; do
        echo -e "${BLUE}[BACKEND]${NC} $line"
    done
) &
BACKEND_TAIL_PID=$!

(
    tail -f "$FRONTEND_LOG" | while IFS= read -r line; do
        echo -e "${YELLOW}[FRONTEND]${NC} $line"
    done
) &
FRONTEND_TAIL_PID=$!

# Wait for user interrupt
wait
