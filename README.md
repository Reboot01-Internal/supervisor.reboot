# Supervisor Reboot

Internal supervisor management platform for Reboot01.

## Tech Stack

- **Backend**: Go (API on port 4500)
- **Frontend**: React + TypeScript (Vite)
- **Database**: SQLite

## Project Structure

```
backend/       # Go API server
frontend/      # React frontend (Vite + TypeScript)
deploy.sh      # Deployment script
```

## Getting Started

### Backend

```bash
cd backend
go run cmd/api/main.go
```

### Frontend

```bash
cd frontend
npm install
npm run dev
```

## Deployment

Deployments are automated via GitHub Actions on push to `main`. The workflow SSHs into the server and runs `deploy.sh`.

The app is available at: https://taskflow.reboot01.com

### Supervisor stipend IBANs

The API applies migration 032 on startup. Verified admins can save one IBAN per supervisor across months. Open the HR stipend report in the browser and admin account that hold earlier entries, review them and choose Save. Existing database values take precedence, including intentional clears. CPR edits remain browser-local. Download also saves the selected recipients’ details. Approval alone does not change IBANs.

The API generates a private AES-256 key on first use at `<DB_PATH>.iban-key` (default `./data/app.db.iban-key`). Set `STIPEND_KEY_FILE` before first use to choose a separate persistent path in a protected, writable directory. Keep the same key across instances and deployments. Back it up securely and separately from database backups. Restoring the database without its matching key makes saved IBANs unreadable.
