# POS System (PKR) - Advanced Portfolio Version

Browser-based POS with Python backend + SQLite, role auth, returns, discounts, user management, audit log, and end-of-day reporting.

## Features
- Admin and cashier login with hashed passwords (PBKDF2)
- Product and inventory management (barcode + stock)
- Barcode scanner mode with focus lock and beep feedback
- Discounted checkout:
  - `none`
  - `percent`
  - `fixed`
- Return system:
  - load sale by invoice
  - partial item returns
  - refund calculations with discount and tax share
- User management (admin):
  - create user
  - role + active status update
  - reset password
  - delete user
- Audit log (admin): tracks key operations
- End-of-day report system (admin):
  - date-wise sales and returns
  - summary metrics
  - close day with notes
- Thermal receipt printing (sales + returns)

## Default Accounts
- Admin: `admin / admin123`
- Cashier: `cashier / cashier123`

## Run
1. Start server:
   ```bash
   python server.py
   ```
2. Open:
   ```
   http://127.0.0.1:8000
   ```

## Data Storage
- All business data is saved in `pos.db` (SQLite).
- Browser stores only session token in `localStorage` (`pos_api_token_v1`).

## Core API Endpoints
- `POST /api/login`
- `POST /api/logout`
- `GET /api/session`
- `GET /api/products`
- `POST /api/products` (admin)
- `PATCH /api/products/{id}/stock` (admin)
- `DELETE /api/products/{id}` (admin)
- `GET /api/settings`
- `PATCH /api/settings` (admin)
- `POST /api/sales`
- `GET /api/sales/{invoice}`
- `POST /api/returns`
- `GET /api/returns`
- `GET /api/users` (admin)
- `POST /api/users` (admin)
- `PATCH /api/users/{id}` (admin)
- `PATCH /api/users/{id}/password` (admin)
- `DELETE /api/users/{id}` (admin)
- `GET /api/audit` (admin)
- `GET /api/reports/end-of-day` (admin)
- `POST /api/reports/end-of-day/close` (admin)
