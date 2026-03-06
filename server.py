import datetime as dt
import hashlib
import hmac
import json
import mimetypes
import secrets
import sqlite3
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "pos.db"
HOST = "127.0.0.1"
PORT = 8000
SESSION_HOURS = 12
DB_LOCK = threading.Lock()


def now_utc_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).isoformat()


def now_local_iso() -> str:
    return dt.datetime.now().isoformat(timespec="seconds")


def hash_password(password: str, iterations: int = 210_000) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
    return f"pbkdf2_sha256${iterations}${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        algo, rounds, salt_hex, digest_hex = stored_hash.split("$", 3)
    except ValueError:
        return False
    if algo != "pbkdf2_sha256":
        return False
    test = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        bytes.fromhex(salt_hex),
        int(rounds),
    )
    return hmac.compare_digest(test, bytes.fromhex(digest_hex))


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def ensure_column(conn: sqlite3.Connection, table: str, column: str, ddl: str) -> None:
    cols = {row["name"] for row in conn.execute(f"PRAGMA table_info({table})")}
    if column not in cols:
        conn.execute(f"ALTER TABLE {table} ADD COLUMN {column} {ddl}")


def init_db() -> None:
    with DB_LOCK:
        with get_conn() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS users (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    username TEXT NOT NULL UNIQUE,
                    password_hash TEXT NOT NULL,
                    role TEXT NOT NULL CHECK (role IN ('admin','cashier')),
                    is_active INTEGER NOT NULL DEFAULT 1,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS sessions (
                    token TEXT PRIMARY KEY,
                    user_id INTEGER NOT NULL,
                    expires_at TEXT NOT NULL,
                    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS settings (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS products (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    name TEXT NOT NULL,
                    category TEXT NOT NULL,
                    barcode TEXT NOT NULL UNIQUE,
                    price REAL NOT NULL,
                    stock INTEGER NOT NULL
                );

                CREATE TABLE IF NOT EXISTS sales (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    invoice TEXT NOT NULL UNIQUE,
                    date TEXT NOT NULL,
                    cashier TEXT NOT NULL,
                    subtotal REAL NOT NULL,
                    discount_type TEXT NOT NULL DEFAULT 'none',
                    discount_value REAL NOT NULL DEFAULT 0,
                    discount_amount REAL NOT NULL DEFAULT 0,
                    tax_rate REAL NOT NULL,
                    tax REAL NOT NULL,
                    total REAL NOT NULL,
                    cash REAL NOT NULL,
                    change_amount REAL NOT NULL
                );

                CREATE TABLE IF NOT EXISTS sale_items (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    sale_id INTEGER NOT NULL,
                    product_id INTEGER,
                    name TEXT NOT NULL,
                    barcode TEXT NOT NULL,
                    qty INTEGER NOT NULL,
                    unit_price REAL NOT NULL,
                    line_total REAL NOT NULL,
                    FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS returns (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    return_invoice TEXT NOT NULL UNIQUE,
                    sale_id INTEGER NOT NULL,
                    original_invoice TEXT NOT NULL,
                    date TEXT NOT NULL,
                    cashier TEXT NOT NULL,
                    reason TEXT NOT NULL,
                    raw_subtotal REAL NOT NULL,
                    discount_amount REAL NOT NULL,
                    subtotal REAL NOT NULL,
                    tax_rate REAL NOT NULL,
                    tax REAL NOT NULL,
                    total_refund REAL NOT NULL,
                    FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE RESTRICT
                );

                CREATE TABLE IF NOT EXISTS return_items (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    return_id INTEGER NOT NULL,
                    sale_item_id INTEGER NOT NULL,
                    product_id INTEGER,
                    name TEXT NOT NULL,
                    barcode TEXT NOT NULL,
                    qty INTEGER NOT NULL,
                    unit_price REAL NOT NULL,
                    line_total REAL NOT NULL,
                    FOREIGN KEY (return_id) REFERENCES returns(id) ON DELETE CASCADE,
                    FOREIGN KEY (sale_item_id) REFERENCES sale_items(id) ON DELETE RESTRICT
                );

                CREATE TABLE IF NOT EXISTS audit_log (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    created_at TEXT NOT NULL,
                    actor_username TEXT,
                    actor_role TEXT,
                    action TEXT NOT NULL,
                    target_type TEXT,
                    target_id TEXT,
                    details TEXT
                );

                CREATE TABLE IF NOT EXISTS day_closures (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    report_date TEXT NOT NULL UNIQUE,
                    closed_by TEXT NOT NULL,
                    closed_at TEXT NOT NULL,
                    notes TEXT,
                    snapshot_json TEXT NOT NULL
                );
                """
            )

            ensure_column(conn, "users", "is_active", "INTEGER NOT NULL DEFAULT 1")
            ensure_column(conn, "users", "created_at", "TEXT NOT NULL DEFAULT ''")
            ensure_column(conn, "sales", "discount_type", "TEXT NOT NULL DEFAULT 'none'")
            ensure_column(conn, "sales", "discount_value", "REAL NOT NULL DEFAULT 0")
            ensure_column(conn, "sales", "discount_amount", "REAL NOT NULL DEFAULT 0")

            conn.execute(
                "UPDATE users SET created_at = ? WHERE created_at IS NULL OR created_at = ''",
                (now_local_iso(),),
            )
            conn.execute("UPDATE users SET is_active = 1 WHERE is_active IS NULL")


def seed_data() -> None:
    with DB_LOCK:
        with get_conn() as conn:
            if conn.execute("SELECT COUNT(*) AS n FROM users").fetchone()["n"] == 0:
                created = now_local_iso()
                conn.execute(
                    "INSERT INTO users (username, password_hash, role, is_active, created_at) VALUES (?, ?, ?, 1, ?)",
                    ("admin", hash_password("admin123"), "admin", created),
                )
                conn.execute(
                    "INSERT INTO users (username, password_hash, role, is_active, created_at) VALUES (?, ?, ?, 1, ?)",
                    ("cashier", hash_password("cashier123"), "cashier", created),
                )

            conn.execute("INSERT OR IGNORE INTO settings (key, value) VALUES ('taxRate', '5')")

            if conn.execute("SELECT COUNT(*) AS n FROM products").fetchone()["n"] == 0:
                conn.executemany(
                    "INSERT INTO products (name, category, barcode, price, stock) VALUES (?, ?, ?, ?, ?)",
                    [
                        ("Tea 250ml", "Beverages", "890100200001", 120.0, 45),
                        ("Mineral Water 500ml", "Beverages", "890100200002", 80.0, 60),
                        ("Chicken Roll", "Food", "890100200003", 250.0, 24),
                        ("Shampoo 180ml", "Personal Care", "890100200004", 540.0, 18),
                        ("Chocolate Bar", "Snacks", "890100200005", 95.0, 75),
                    ],
                )


def read_tax(conn: sqlite3.Connection) -> float:
    row = conn.execute("SELECT value FROM settings WHERE key='taxRate'").fetchone()
    try:
        return max(0.0, float(row["value"])) if row else 0.0
    except ValueError:
        return 0.0


def make_ref(prefix: str) -> str:
    return f"{prefix}-{dt.datetime.now().strftime('%Y%m%d%H%M%S')}-{secrets.randbelow(900)+100}"


def row_product(row: sqlite3.Row) -> dict:
    return {
        "id": int(row["id"]),
        "name": row["name"],
        "category": row["category"],
        "barcode": row["barcode"],
        "price": float(row["price"]),
        "stock": int(row["stock"]),
    }


def row_user(row: sqlite3.Row) -> dict:
    return {
        "id": int(row["id"]),
        "username": row["username"],
        "role": row["role"],
        "isActive": bool(row["is_active"]),
        "createdAt": row["created_at"],
    }


def log_audit(conn: sqlite3.Connection, actor: dict | None, action: str, target_type: str = "", target_id: str = "", details: dict | None = None) -> None:
    conn.execute(
        "INSERT INTO audit_log (created_at, actor_username, actor_role, action, target_type, target_id, details) VALUES (?, ?, ?, ?, ?, ?, ?)",
        (
            now_local_iso(),
            actor.get("username") if actor else None,
            actor.get("role") if actor else None,
            action,
            target_type,
            target_id,
            json.dumps(details or {}, separators=(",", ":")),
        ),
    )


def discount_info(raw_subtotal: float, discount_type: str, discount_value: float) -> tuple[str, float, float]:
    kind = str(discount_type or "none").strip().lower()
    val = max(0.0, float(discount_value or 0))
    if kind not in {"none", "percent", "fixed"}:
        raise ValueError("Discount type must be none, percent, or fixed.")
    if kind == "none":
        return "none", 0.0, 0.0
    if kind == "percent":
        if val > 100:
            raise ValueError("Percent discount cannot exceed 100.")
        return "percent", val, raw_subtotal * val / 100
    return "fixed", val, min(val, raw_subtotal)


def active_admin_count(conn: sqlite3.Connection, exclude_id: int | None = None) -> int:
    if exclude_id is None:
        q = conn.execute("SELECT COUNT(*) AS n FROM users WHERE role='admin' AND is_active=1").fetchone()
    else:
        q = conn.execute(
            "SELECT COUNT(*) AS n FROM users WHERE role='admin' AND is_active=1 AND id!=?",
            (exclude_id,),
        ).fetchone()
    return int(q["n"])


def date_text(value: str | None) -> str:
    if not value:
        return dt.date.today().isoformat()
    try:
        return dt.date.fromisoformat(value).isoformat()
    except ValueError as exc:
        raise ValueError("Date must be YYYY-MM-DD.") from exc


def report_for_date(conn: sqlite3.Connection, report_date: str, limit: int = 500) -> dict:
    lim = min(max(limit, 1), 1000)
    s = conn.execute(
        "SELECT COALESCE(SUM(subtotal),0) gross, COALESCE(SUM(discount_amount),0) discounts, COALESCE(SUM(tax),0) tax, COALESCE(SUM(total),0) total, COUNT(*) c FROM sales WHERE date(date)=?",
        (report_date,),
    ).fetchone()
    r = conn.execute(
        "SELECT COALESCE(SUM(raw_subtotal),0) raw_subtotal, COALESCE(SUM(discount_amount),0) discounts, COALESCE(SUM(tax),0) tax, COALESCE(SUM(total_refund),0) total, COUNT(*) c FROM returns WHERE date(date)=?",
        (report_date,),
    ).fetchone()
    sales_rows = conn.execute(
        "SELECT s.invoice,s.date,s.cashier,s.subtotal,s.discount_amount,s.tax,s.total,COALESCE(SUM(si.qty),0) item_count FROM sales s LEFT JOIN sale_items si ON si.sale_id=s.id WHERE date(s.date)=? GROUP BY s.id ORDER BY s.id DESC LIMIT ?",
        (report_date, lim),
    ).fetchall()
    ret_rows = conn.execute(
        "SELECT r.return_invoice,r.original_invoice,r.date,r.cashier,r.reason,r.raw_subtotal,r.discount_amount,r.tax,r.total_refund,COALESCE(SUM(ri.qty),0) item_count FROM returns r LEFT JOIN return_items ri ON ri.return_id=r.id WHERE date(r.date)=? GROUP BY r.id ORDER BY r.id DESC LIMIT ?",
        (report_date, lim),
    ).fetchall()
    closure = conn.execute(
        "SELECT report_date,closed_by,closed_at,notes FROM day_closures WHERE report_date=?",
        (report_date,),
    ).fetchone()

    gross = float(s["gross"])
    discounts = float(s["discounts"])
    sales_total = float(s["total"])
    refunds = float(r["total"])

    return {
        "date": report_date,
        "summary": {
            "grossSales": gross,
            "discounts": discounts,
            "netSalesBeforeTax": gross - discounts,
            "salesTax": float(s["tax"]),
            "salesTotal": sales_total,
            "salesCount": int(s["c"]),
            "returnsRawSubtotal": float(r["raw_subtotal"]),
            "returnsDiscounts": float(r["discounts"]),
            "returnsTax": float(r["tax"]),
            "returnsTotalRefund": refunds,
            "returnCount": int(r["c"]),
            "netRevenue": sales_total - refunds,
        },
        "sales": [
            {
                "invoice": row["invoice"],
                "date": row["date"],
                "cashier": row["cashier"],
                "subtotal": float(row["subtotal"]),
                "discountAmount": float(row["discount_amount"]),
                "tax": float(row["tax"]),
                "total": float(row["total"]),
                "itemCount": int(row["item_count"]),
            }
            for row in sales_rows
        ],
        "returns": [
            {
                "returnInvoice": row["return_invoice"],
                "originalInvoice": row["original_invoice"],
                "date": row["date"],
                "cashier": row["cashier"],
                "reason": row["reason"],
                "rawSubtotal": float(row["raw_subtotal"]),
                "discountAmount": float(row["discount_amount"]),
                "tax": float(row["tax"]),
                "totalRefund": float(row["total_refund"]),
                "itemCount": int(row["item_count"]),
            }
            for row in ret_rows
        ],
        "closure": {
            "date": closure["report_date"],
            "closedBy": closure["closed_by"],
            "closedAt": closure["closed_at"],
            "notes": closure["notes"] or "",
        } if closure else None,
    }



class PosHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def do_GET(self) -> None:
        self.route("GET")

    def do_POST(self) -> None:
        self.route("POST")

    def do_PATCH(self) -> None:
        self.route("PATCH")

    def do_DELETE(self) -> None:
        self.route("DELETE")

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def route(self, method: str) -> None:
        parsed = urlparse(self.path)
        path = parsed.path
        if path.startswith("/api/"):
            self.handle_api(method, path, parse_qs(parsed.query))
            return
        self.serve_static(path)

    def handle_api(self, method: str, path: str, query: dict) -> None:
        try:
            parts = [p for p in path.strip("/").split("/") if p]

            if method == "POST" and parts == ["api", "login"]:
                self.api_login()
                return

            if method == "POST" and parts == ["api", "logout"]:
                actor, token = self.require_auth()
                if actor:
                    self.api_logout(actor, token)
                return

            if method == "GET" and parts == ["api", "session"]:
                actor, _ = self.require_auth()
                if actor:
                    self.send_json(200, {"user": actor})
                return

            if parts[:2] == ["api", "products"]:
                actor, _ = self.require_auth()
                if not actor:
                    return
                if method == "GET" and len(parts) == 2:
                    self.api_products_list()
                    return
                if method == "POST" and len(parts) == 2:
                    self.require_admin(actor)
                    self.api_products_create(actor)
                    return
                if method == "PATCH" and len(parts) == 4 and parts[3] == "stock":
                    self.require_admin(actor)
                    self.api_products_stock(actor, int(parts[2]))
                    return
                if method == "DELETE" and len(parts) == 3:
                    self.require_admin(actor)
                    self.api_products_delete(actor, int(parts[2]))
                    return

            if parts[:2] == ["api", "settings"]:
                actor, _ = self.require_auth()
                if not actor:
                    return
                if method == "GET" and len(parts) == 2:
                    self.api_settings_get()
                    return
                if method == "PATCH" and len(parts) == 2:
                    self.require_admin(actor)
                    self.api_settings_patch(actor)
                    return

            if parts == ["api", "dashboard"] and method == "GET":
                actor, _ = self.require_auth()
                if not actor:
                    return
                self.api_dashboard(int((query.get("limit") or [12])[0]))
                return

            if parts[:2] == ["api", "sales"]:
                actor, _ = self.require_auth()
                if not actor:
                    return
                if method == "POST" and len(parts) == 2:
                    self.api_sales_create(actor)
                    return
                if method == "GET" and len(parts) == 3:
                    self.api_sale_get(unquote(parts[2]))
                    return

            if parts[:2] == ["api", "returns"]:
                actor, _ = self.require_auth()
                if not actor:
                    return
                if method == "POST" and len(parts) == 2:
                    self.api_return_create(actor)
                    return
                if method == "GET" and len(parts) == 2:
                    self.api_returns_list(int((query.get("limit") or [30])[0]))
                    return

            if parts[:2] == ["api", "users"]:
                actor, _ = self.require_auth()
                if not actor:
                    return
                self.require_admin(actor)
                if method == "GET" and len(parts) == 2:
                    self.api_users_list()
                    return
                if method == "POST" and len(parts) == 2:
                    self.api_users_create(actor)
                    return
                if method == "PATCH" and len(parts) == 3:
                    self.api_users_patch(actor, int(parts[2]))
                    return
                if method == "PATCH" and len(parts) == 4 and parts[3] == "password":
                    self.api_users_password(actor, int(parts[2]))
                    return
                if method == "DELETE" and len(parts) == 3:
                    self.api_users_delete(actor, int(parts[2]))
                    return

            if parts == ["api", "audit"] and method == "GET":
                actor, _ = self.require_auth()
                if not actor:
                    return
                self.require_admin(actor)
                self.api_audit(int((query.get("limit") or [50])[0]))
                return

            if parts[:3] == ["api", "reports", "end-of-day"]:
                actor, _ = self.require_auth()
                if not actor:
                    return
                self.require_admin(actor)
                if method == "GET" and len(parts) == 3:
                    self.api_eod_get(date_text((query.get("date") or [None])[0]))
                    return
                if method == "POST" and len(parts) == 4 and parts[3] == "close":
                    self.api_eod_close(actor)
                    return

            self.send_json(404, {"error": "API route not found."})
        except ValueError as exc:
            self.send_json(400, {"error": str(exc)})
        except PermissionError as exc:
            self.send_json(403, {"error": str(exc)})
        except sqlite3.IntegrityError as exc:
            self.send_json(409, {"error": f"Database conflict: {exc}"})
        except Exception:
            self.send_json(500, {"error": "Unexpected server error."})

    def require_admin(self, actor: dict) -> None:
        if actor.get("role") != "admin":
            raise PermissionError("Admin access required.")

    def api_login(self) -> None:
        body = self.read_json()
        username = str(body.get("username", "")).strip().lower()
        password = str(body.get("password", ""))
        if not username or not password:
            raise ValueError("Username and password are required.")

        with DB_LOCK:
            with get_conn() as conn:
                row = conn.execute(
                    "SELECT id, username, role, password_hash, is_active FROM users WHERE lower(username)=?",
                    (username,),
                ).fetchone()
                if not row or not verify_password(password, row["password_hash"]):
                    self.send_json(401, {"error": "Invalid username or password."})
                    return
                if int(row["is_active"]) != 1:
                    self.send_json(403, {"error": "User account is inactive."})
                    return

                token = secrets.token_urlsafe(32)
                expires = (dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=SESSION_HOURS)).isoformat()
                conn.execute("INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)", (token, row["id"], expires))
                actor = {"id": int(row["id"]), "username": row["username"], "role": row["role"]}
                log_audit(conn, actor, "auth.login", "user", str(row["id"]), {})

        self.send_json(200, {"token": token, "user": actor})

    def api_logout(self, actor: dict, token: str) -> None:
        with DB_LOCK:
            with get_conn() as conn:
                conn.execute("DELETE FROM sessions WHERE token=?", (token,))
                log_audit(conn, actor, "auth.logout", "user", str(actor["id"]), {})
        self.send_json(200, {"ok": True})

    def api_products_list(self) -> None:
        with DB_LOCK:
            with get_conn() as conn:
                rows = conn.execute("SELECT id,name,category,barcode,price,stock FROM products ORDER BY id DESC").fetchall()
        self.send_json(200, {"products": [row_product(r) for r in rows]})

    def api_products_create(self, actor: dict) -> None:
        body = self.read_json()
        name = str(body.get("name", "")).strip()
        category = str(body.get("category", "")).strip()
        barcode = str(body.get("barcode", "")).strip()
        price = float(body.get("price", 0))
        stock = int(body.get("stock", -1))
        if not name or not category or not barcode:
            raise ValueError("Name, category, and barcode are required.")
        if price <= 0:
            raise ValueError("Price must be greater than 0.")
        if stock < 0:
            raise ValueError("Stock cannot be negative.")
        with DB_LOCK:
            with get_conn() as conn:
                cur = conn.execute(
                    "INSERT INTO products (name,category,barcode,price,stock) VALUES (?, ?, ?, ?, ?)",
                    (name, category, barcode, price, stock),
                )
                pid = int(cur.lastrowid)
                row = conn.execute("SELECT id,name,category,barcode,price,stock FROM products WHERE id=?", (pid,)).fetchone()
                log_audit(conn, actor, "product.create", "product", str(pid), {"name": name, "barcode": barcode})
        self.send_json(201, {"product": row_product(row)})

    def api_products_stock(self, actor: dict, product_id: int) -> None:
        body = self.read_json()
        stock = int(body.get("stock", -1))
        if stock < 0:
            raise ValueError("Stock must be non-negative.")
        with DB_LOCK:
            with get_conn() as conn:
                old = conn.execute("SELECT id,name,stock FROM products WHERE id=?", (product_id,)).fetchone()
                if not old:
                    self.send_json(404, {"error": "Product not found."})
                    return
                conn.execute("UPDATE products SET stock=? WHERE id=?", (stock, product_id))
                row = conn.execute("SELECT id,name,category,barcode,price,stock FROM products WHERE id=?", (product_id,)).fetchone()
                log_audit(conn, actor, "product.update_stock", "product", str(product_id), {"oldStock": int(old["stock"]), "newStock": stock})
        self.send_json(200, {"product": row_product(row)})

    def api_products_delete(self, actor: dict, product_id: int) -> None:
        with DB_LOCK:
            with get_conn() as conn:
                row = conn.execute("SELECT id,name,barcode FROM products WHERE id=?", (product_id,)).fetchone()
                if not row:
                    self.send_json(404, {"error": "Product not found."})
                    return
                conn.execute("DELETE FROM products WHERE id=?", (product_id,))
                log_audit(conn, actor, "product.delete", "product", str(product_id), {"name": row["name"]})
        self.send_json(200, {"ok": True})

    def api_settings_get(self) -> None:
        with DB_LOCK:
            with get_conn() as conn:
                tax = read_tax(conn)
        self.send_json(200, {"taxRate": tax})

    def api_settings_patch(self, actor: dict) -> None:
        body = self.read_json()
        tax = max(0.0, float(body.get("taxRate", 0)))
        with DB_LOCK:
            with get_conn() as conn:
                old = read_tax(conn)
                conn.execute(
                    "INSERT INTO settings (key,value) VALUES ('taxRate',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                    (str(tax),),
                )
                log_audit(conn, actor, "settings.update_tax", "settings", "taxRate", {"old": old, "new": tax})
        self.send_json(200, {"taxRate": tax})

    def api_dashboard(self, limit: int) -> None:
        lim = min(max(limit, 1), 100)
        with DB_LOCK:
            with get_conn() as conn:
                sales = conn.execute("SELECT COALESCE(SUM(total),0) rev, COUNT(*) c FROM sales WHERE date(date)=date('now','localtime')").fetchone()
                returns = conn.execute("SELECT COALESCE(SUM(total_refund),0) amt, COUNT(*) c FROM returns WHERE date(date)=date('now','localtime')").fetchone()
                rows = conn.execute(
                    "SELECT s.invoice,s.date,s.cashier,s.total,COALESCE(SUM(si.qty),0) item_count FROM sales s LEFT JOIN sale_items si ON si.sale_id=s.id GROUP BY s.id ORDER BY s.id DESC LIMIT ?",
                    (lim,),
                ).fetchall()
        rev = float(sales["rev"])
        tx = int(sales["c"])
        self.send_json(
            200,
            {
                "todayRevenue": rev,
                "todayTransactions": tx,
                "avgTicket": rev / tx if tx else 0.0,
                "todayReturns": float(returns["amt"]),
                "todayReturnCount": int(returns["c"]),
                "todayNetRevenue": rev - float(returns["amt"]),
                "sales": [
                    {
                        "invoice": row["invoice"],
                        "date": row["date"],
                        "cashier": row["cashier"],
                        "total": float(row["total"]),
                        "itemCount": int(row["item_count"]),
                    }
                    for row in rows
                ],
            },
        )


    def api_sale_get(self, invoice: str) -> None:
        if not invoice:
            raise ValueError("Invoice is required.")
        with DB_LOCK:
            with get_conn() as conn:
                sale = conn.execute(
                    "SELECT id,invoice,date,cashier,subtotal,discount_type,discount_value,discount_amount,tax_rate,tax,total FROM sales WHERE invoice=?",
                    (invoice,),
                ).fetchone()
                if not sale:
                    self.send_json(404, {"error": "Sale not found."})
                    return
                items = conn.execute(
                    "SELECT id,product_id,name,barcode,qty,unit_price,line_total FROM sale_items WHERE sale_id=? ORDER BY id ASC",
                    (sale["id"],),
                ).fetchall()
                returns = conn.execute(
                    "SELECT ri.sale_item_id, COALESCE(SUM(ri.qty),0) returned_qty FROM return_items ri JOIN returns r ON r.id=ri.return_id WHERE r.sale_id=? GROUP BY ri.sale_item_id",
                    (sale["id"],),
                ).fetchall()
        returned = {int(row["sale_item_id"]): int(row["returned_qty"]) for row in returns}
        self.send_json(
            200,
            {
                "sale": {
                    "id": int(sale["id"]),
                    "invoice": sale["invoice"],
                    "date": sale["date"],
                    "cashier": sale["cashier"],
                    "subtotal": float(sale["subtotal"]),
                    "discountType": sale["discount_type"],
                    "discountValue": float(sale["discount_value"]),
                    "discountAmount": float(sale["discount_amount"]),
                    "netSubtotal": float(sale["subtotal"]) - float(sale["discount_amount"]),
                    "taxRate": float(sale["tax_rate"]),
                    "tax": float(sale["tax"]),
                    "total": float(sale["total"]),
                    "items": [
                        {
                            "saleItemId": int(item["id"]),
                            "productId": int(item["product_id"]) if item["product_id"] is not None else None,
                            "name": item["name"],
                            "barcode": item["barcode"],
                            "soldQty": int(item["qty"]),
                            "returnedQty": returned.get(int(item["id"]), 0),
                            "remainingQty": int(item["qty"]) - returned.get(int(item["id"]), 0),
                            "unitPrice": float(item["unit_price"]),
                            "lineTotal": float(item["line_total"]),
                        }
                        for item in items
                    ],
                }
            },
        )

    def api_sales_create(self, actor: dict) -> None:
        body = self.read_json()
        cart = body.get("cart", [])
        cash = float(body.get("cash", 0))
        if not isinstance(cart, list) or not cart:
            raise ValueError("Cart is empty.")

        with DB_LOCK:
            with get_conn() as conn:
                conn.execute("BEGIN")
                try:
                    tax_rate = read_tax(conn)
                    lines = []
                    raw_subtotal = 0.0
                    for line in cart:
                        pid = int(line.get("productId", 0))
                        qty = int(line.get("qty", 0))
                        if pid <= 0 or qty <= 0:
                            raise ValueError("Invalid cart item.")
                        p = conn.execute("SELECT id,name,barcode,price,stock FROM products WHERE id=?", (pid,)).fetchone()
                        if not p:
                            raise ValueError("A product in cart no longer exists.")
                        if int(p["stock"]) < qty:
                            raise ValueError(f"Insufficient stock for {p['name']}.")
                        line_total = float(p["price"]) * qty
                        raw_subtotal += line_total
                        lines.append(
                            {
                                "productId": int(p["id"]),
                                "name": p["name"],
                                "barcode": p["barcode"],
                                "qty": qty,
                                "unitPrice": float(p["price"]),
                                "lineTotal": line_total,
                            }
                        )

                    dtype, dvalue, damount = discount_info(
                        raw_subtotal,
                        str(body.get("discountType", "none")),
                        float(body.get("discountValue", 0)),
                    )

                    net_subtotal = raw_subtotal - damount
                    tax = net_subtotal * tax_rate / 100
                    total = net_subtotal + tax
                    if cash < total:
                        raise ValueError("Cash received must be >= total.")

                    for line in lines:
                        conn.execute("UPDATE products SET stock=stock-? WHERE id=?", (line["qty"], line["productId"]))

                    invoice = make_ref("INV")
                    sale_date = now_local_iso()
                    change = cash - total
                    cur = conn.execute(
                        "INSERT INTO sales (invoice,date,cashier,subtotal,discount_type,discount_value,discount_amount,tax_rate,tax,total,cash,change_amount) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                        (invoice, sale_date, actor["username"], raw_subtotal, dtype, dvalue, damount, tax_rate, tax, total, cash, change),
                    )
                    sale_id = int(cur.lastrowid)
                    conn.executemany(
                        "INSERT INTO sale_items (sale_id,product_id,name,barcode,qty,unit_price,line_total) VALUES (?, ?, ?, ?, ?, ?, ?)",
                        [
                            (sale_id, line["productId"], line["name"], line["barcode"], line["qty"], line["unitPrice"], line["lineTotal"])
                            for line in lines
                        ],
                    )
                    log_audit(
                        conn,
                        actor,
                        "sale.create",
                        "sale",
                        invoice,
                        {
                            "subtotal": raw_subtotal,
                            "discountType": dtype,
                            "discountValue": dvalue,
                            "discountAmount": damount,
                            "total": total,
                            "items": len(lines),
                        },
                    )
                    conn.execute("COMMIT")
                except Exception:
                    conn.execute("ROLLBACK")
                    raise

        self.send_json(
            201,
            {
                "sale": {
                    "invoice": invoice,
                    "date": sale_date,
                    "cashier": actor["username"],
                    "items": lines,
                    "subtotal": raw_subtotal,
                    "discountType": dtype,
                    "discountValue": dvalue,
                    "discountAmount": damount,
                    "netSubtotal": net_subtotal,
                    "taxRate": tax_rate,
                    "tax": tax,
                    "total": total,
                    "cash": cash,
                    "change": change,
                }
            },
        )

    def api_return_create(self, actor: dict) -> None:
        body = self.read_json()
        invoice = str(body.get("invoice", "")).strip()
        reason = str(body.get("reason", "")).strip() or "No reason provided"
        items = body.get("items", [])
        if not invoice:
            raise ValueError("Original invoice is required.")
        if not isinstance(items, list) or not items:
            raise ValueError("Return items are required.")

        with DB_LOCK:
            with get_conn() as conn:
                conn.execute("BEGIN")
                try:
                    sale = conn.execute(
                        "SELECT id,invoice,subtotal,discount_amount,tax_rate FROM sales WHERE invoice=?",
                        (invoice,),
                    ).fetchone()
                    if not sale:
                        raise ValueError("Original sale not found.")

                    sale_items = conn.execute(
                        "SELECT id,product_id,name,barcode,qty,unit_price,line_total FROM sale_items WHERE sale_id=?",
                        (sale["id"],),
                    ).fetchall()
                    item_map = {int(row["id"]): row for row in sale_items}

                    ret_rows = conn.execute(
                        "SELECT ri.sale_item_id,COALESCE(SUM(ri.qty),0) qty FROM return_items ri JOIN returns r ON r.id=ri.return_id WHERE r.sale_id=? GROUP BY ri.sale_item_id",
                        (sale["id"],),
                    ).fetchall()
                    returned = {int(row["sale_item_id"]): int(row["qty"]) for row in ret_rows}

                    lines = []
                    raw_subtotal = 0.0
                    for item in items:
                        sale_item_id = int(item.get("saleItemId", 0))
                        qty = int(item.get("qty", 0))
                        if sale_item_id <= 0 or qty <= 0:
                            raise ValueError("Invalid return item.")
                        src = item_map.get(sale_item_id)
                        if not src:
                            raise ValueError("A return item does not belong to this sale.")

                        remaining = int(src["qty"]) - returned.get(sale_item_id, 0)
                        if qty > remaining:
                            raise ValueError(f"Return qty exceeds remaining for {src['name']}.")

                        line_total = float(src["unit_price"]) * qty
                        raw_subtotal += line_total
                        lines.append(
                            {
                                "saleItemId": sale_item_id,
                                "productId": int(src["product_id"]) if src["product_id"] is not None else None,
                                "name": src["name"],
                                "barcode": src["barcode"],
                                "qty": qty,
                                "unitPrice": float(src["unit_price"]),
                                "lineTotal": line_total,
                            }
                        )

                    if raw_subtotal <= 0:
                        raise ValueError("No return quantity entered.")

                    sale_sub = float(sale["subtotal"])
                    sale_disc = float(sale["discount_amount"])
                    ratio = sale_disc / sale_sub if sale_sub > 0 else 0
                    discount_amount = raw_subtotal * ratio
                    net_subtotal = raw_subtotal - discount_amount
                    tax_rate = float(sale["tax_rate"])
                    tax = net_subtotal * tax_rate / 100
                    total_refund = net_subtotal + tax

                    return_invoice = make_ref("RET")
                    return_date = now_local_iso()
                    cur = conn.execute(
                        "INSERT INTO returns (return_invoice,sale_id,original_invoice,date,cashier,reason,raw_subtotal,discount_amount,subtotal,tax_rate,tax,total_refund) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                        (
                            return_invoice,
                            int(sale["id"]),
                            invoice,
                            return_date,
                            actor["username"],
                            reason,
                            raw_subtotal,
                            discount_amount,
                            net_subtotal,
                            tax_rate,
                            tax,
                            total_refund,
                        ),
                    )
                    return_id = int(cur.lastrowid)
                    conn.executemany(
                        "INSERT INTO return_items (return_id,sale_item_id,product_id,name,barcode,qty,unit_price,line_total) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                        [
                            (
                                return_id,
                                line["saleItemId"],
                                line["productId"],
                                line["name"],
                                line["barcode"],
                                line["qty"],
                                line["unitPrice"],
                                line["lineTotal"],
                            )
                            for line in lines
                        ],
                    )
                    for line in lines:
                        if line["productId"] is not None:
                            conn.execute("UPDATE products SET stock=stock+? WHERE id=?", (line["qty"], line["productId"]))
                    log_audit(
                        conn,
                        actor,
                        "return.create",
                        "return",
                        return_invoice,
                        {"originalInvoice": invoice, "refund": total_refund, "items": len(lines)},
                    )
                    conn.execute("COMMIT")
                except Exception:
                    conn.execute("ROLLBACK")
                    raise

        self.send_json(
            201,
            {
                "return": {
                    "returnInvoice": return_invoice,
                    "originalInvoice": invoice,
                    "date": return_date,
                    "cashier": actor["username"],
                    "reason": reason,
                    "items": lines,
                    "rawSubtotal": raw_subtotal,
                    "discountAmount": discount_amount,
                    "netSubtotal": net_subtotal,
                    "taxRate": tax_rate,
                    "tax": tax,
                    "totalRefund": total_refund,
                }
            },
        )

    def api_returns_list(self, limit: int) -> None:
        lim = min(max(limit, 1), 100)
        with DB_LOCK:
            with get_conn() as conn:
                rows = conn.execute(
                    "SELECT r.return_invoice,r.original_invoice,r.date,r.cashier,r.reason,r.total_refund,COALESCE(SUM(ri.qty),0) item_count FROM returns r LEFT JOIN return_items ri ON ri.return_id=r.id GROUP BY r.id ORDER BY r.id DESC LIMIT ?",
                    (lim,),
                ).fetchall()
        self.send_json(
            200,
            {
                "returns": [
                    {
                        "returnInvoice": row["return_invoice"],
                        "originalInvoice": row["original_invoice"],
                        "date": row["date"],
                        "cashier": row["cashier"],
                        "reason": row["reason"],
                        "totalRefund": float(row["total_refund"]),
                        "itemCount": int(row["item_count"]),
                    }
                    for row in rows
                ]
            },
        )


    def api_users_list(self) -> None:
        with DB_LOCK:
            with get_conn() as conn:
                rows = conn.execute("SELECT id,username,role,is_active,created_at FROM users ORDER BY id ASC").fetchall()
        self.send_json(200, {"users": [row_user(row) for row in rows]})

    def api_users_create(self, actor: dict) -> None:
        body = self.read_json()
        username = str(body.get("username", "")).strip().lower()
        password = str(body.get("password", ""))
        role = str(body.get("role", "cashier")).strip().lower()
        if len(username) < 3:
            raise ValueError("Username must be at least 3 characters.")
        if len(password) < 6:
            raise ValueError("Password must be at least 6 characters.")
        if role not in {"admin", "cashier"}:
            raise ValueError("Role must be admin or cashier.")
        with DB_LOCK:
            with get_conn() as conn:
                cur = conn.execute(
                    "INSERT INTO users (username,password_hash,role,is_active,created_at) VALUES (?, ?, ?, 1, ?)",
                    (username, hash_password(password), role, now_local_iso()),
                )
                uid = int(cur.lastrowid)
                row = conn.execute("SELECT id,username,role,is_active,created_at FROM users WHERE id=?", (uid,)).fetchone()
                log_audit(conn, actor, "user.create", "user", str(uid), {"username": username, "role": role})
        self.send_json(201, {"user": row_user(row)})

    def api_users_patch(self, actor: dict, user_id: int) -> None:
        body = self.read_json()
        with DB_LOCK:
            with get_conn() as conn:
                cur = conn.execute("SELECT id,username,role,is_active,created_at FROM users WHERE id=?", (user_id,)).fetchone()
                if not cur:
                    self.send_json(404, {"error": "User not found."})
                    return

                role = str(body.get("role", cur["role"])).strip().lower()
                is_active = 1 if bool(body.get("isActive", bool(cur["is_active"]))) else 0
                if role not in {"admin", "cashier"}:
                    raise ValueError("Role must be admin or cashier.")
                if int(cur["id"]) == int(actor["id"]) and is_active != 1:
                    raise ValueError("You cannot deactivate your own account.")

                removing_admin = cur["role"] == "admin" and (role != "admin" or is_active != 1)
                if removing_admin and active_admin_count(conn, user_id) <= 0:
                    raise ValueError("At least one active admin account is required.")

                conn.execute("UPDATE users SET role=?, is_active=? WHERE id=?", (role, is_active, user_id))
                if is_active != 1:
                    conn.execute("DELETE FROM sessions WHERE user_id=?", (user_id,))
                row = conn.execute("SELECT id,username,role,is_active,created_at FROM users WHERE id=?", (user_id,)).fetchone()
                log_audit(
                    conn,
                    actor,
                    "user.update",
                    "user",
                    str(user_id),
                    {
                        "username": cur["username"],
                        "oldRole": cur["role"],
                        "newRole": role,
                        "oldActive": bool(cur["is_active"]),
                        "newActive": bool(is_active),
                    },
                )
        self.send_json(200, {"user": row_user(row)})

    def api_users_password(self, actor: dict, user_id: int) -> None:
        body = self.read_json()
        password = str(body.get("password", ""))
        if len(password) < 6:
            raise ValueError("Password must be at least 6 characters.")
        with DB_LOCK:
            with get_conn() as conn:
                row = conn.execute("SELECT id,username FROM users WHERE id=?", (user_id,)).fetchone()
                if not row:
                    self.send_json(404, {"error": "User not found."})
                    return
                conn.execute("UPDATE users SET password_hash=? WHERE id=?", (hash_password(password), user_id))
                conn.execute("DELETE FROM sessions WHERE user_id=?", (user_id,))
                log_audit(conn, actor, "user.reset_password", "user", str(user_id), {"username": row["username"]})
        self.send_json(200, {"ok": True})

    def api_users_delete(self, actor: dict, user_id: int) -> None:
        if int(user_id) == int(actor["id"]):
            raise ValueError("You cannot delete your own account.")
        with DB_LOCK:
            with get_conn() as conn:
                row = conn.execute("SELECT id,username,role,is_active FROM users WHERE id=?", (user_id,)).fetchone()
                if not row:
                    self.send_json(404, {"error": "User not found."})
                    return
                if row["role"] == "admin" and bool(row["is_active"]) and active_admin_count(conn, user_id) <= 0:
                    raise ValueError("At least one active admin account is required.")
                conn.execute("DELETE FROM users WHERE id=?", (user_id,))
                log_audit(conn, actor, "user.delete", "user", str(user_id), {"username": row["username"], "role": row["role"]})
        self.send_json(200, {"ok": True})

    def api_audit(self, limit: int) -> None:
        lim = min(max(limit, 1), 300)
        with DB_LOCK:
            with get_conn() as conn:
                rows = conn.execute(
                    "SELECT id,created_at,actor_username,actor_role,action,target_type,target_id,details FROM audit_log ORDER BY id DESC LIMIT ?",
                    (lim,),
                ).fetchall()
        logs = []
        for row in rows:
            try:
                details = json.loads(row["details"]) if row["details"] else {}
            except json.JSONDecodeError:
                details = {"raw": row["details"]}
            logs.append(
                {
                    "id": int(row["id"]),
                    "createdAt": row["created_at"],
                    "actorUsername": row["actor_username"] or "system",
                    "actorRole": row["actor_role"] or "system",
                    "action": row["action"],
                    "targetType": row["target_type"] or "",
                    "targetId": row["target_id"] or "",
                    "details": details,
                }
            )
        self.send_json(200, {"logs": logs})

    def api_eod_get(self, report_date: str) -> None:
        with DB_LOCK:
            with get_conn() as conn:
                report = report_for_date(conn, report_date)
        self.send_json(200, {"report": report})

    def api_eod_close(self, actor: dict) -> None:
        body = self.read_json()
        report_date = date_text(body.get("date"))
        notes = str(body.get("notes", "")).strip()
        with DB_LOCK:
            with get_conn() as conn:
                report = report_for_date(conn, report_date)
                conn.execute(
                    "INSERT INTO day_closures (report_date,closed_by,closed_at,notes,snapshot_json) VALUES (?, ?, ?, ?, ?) ON CONFLICT(report_date) DO UPDATE SET closed_by=excluded.closed_by, closed_at=excluded.closed_at, notes=excluded.notes, snapshot_json=excluded.snapshot_json",
                    (report_date, actor["username"], now_local_iso(), notes, json.dumps(report, separators=(",", ":"))),
                )
                log_audit(
                    conn,
                    actor,
                    "report.close_day",
                    "report",
                    report_date,
                    {
                        "salesTotal": report["summary"]["salesTotal"],
                        "returnsTotal": report["summary"]["returnsTotalRefund"],
                        "netRevenue": report["summary"]["netRevenue"],
                    },
                )
        self.send_json(200, {"ok": True})

    def require_auth(self) -> tuple[dict | None, str | None]:
        token = self.bearer_token()
        if not token:
            self.send_json(401, {"error": "Authorization token is required."})
            return None, None
        with DB_LOCK:
            with get_conn() as conn:
                conn.execute("DELETE FROM sessions WHERE expires_at<=?", (now_utc_iso(),))
                row = conn.execute(
                    "SELECT u.id,u.username,u.role,u.is_active FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires_at>?",
                    (token, now_utc_iso()),
                ).fetchone()
        if not row:
            self.send_json(401, {"error": "Invalid or expired session."})
            return None, None
        if int(row["is_active"]) != 1:
            self.send_json(401, {"error": "User account is inactive."})
            return None, None
        return {"id": int(row["id"]), "username": row["username"], "role": row["role"]}, token

    def bearer_token(self) -> str | None:
        header = self.headers.get("Authorization", "")
        if not header.startswith("Bearer "):
            return None
        token = header.split(" ", 1)[1].strip()
        return token or None

    def read_json(self) -> dict:
        length = int(self.headers.get("Content-Length", "0"))
        raw = self.rfile.read(length) if length > 0 else b"{}"
        try:
            data = json.loads(raw.decode("utf-8"))
        except json.JSONDecodeError as exc:
            raise ValueError("Invalid JSON body.") from exc
        if not isinstance(data, dict):
            raise ValueError("JSON body must be an object.")
        return data

    def send_json(self, status: int, payload: dict) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def serve_static(self, path: str) -> None:
        request_path = "/index.html" if path in {"", "/"} else path
        file_path = (BASE_DIR / request_path.lstrip("/")).resolve()
        if not str(file_path).startswith(str(BASE_DIR.resolve())):
            self.send_json(403, {"error": "Forbidden."})
            return
        if not file_path.exists() or not file_path.is_file():
            self.send_json(404, {"error": "File not found."})
            return
        content = file_path.read_bytes()
        ctype = mimetypes.guess_type(str(file_path))[0] or "application/octet-stream"
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)

    def log_message(self, format_str: str, *args) -> None:
        return


def run() -> None:
    init_db()
    seed_data()
    server = ThreadingHTTPServer((HOST, PORT), PosHandler)
    print(f"POS server running at http://{HOST}:{PORT}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    run()
