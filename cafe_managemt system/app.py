import os
import sqlite3
from datetime import datetime
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_NAME = os.path.join(BASE_DIR, "cafe.db")

DEFAULT_PRODUCT_IMAGES = {
    "Classic Cappuccino": "/static/images/products/classic-cappuccino.jpg",
    "Cafe Latte": "/static/images/products/cafe-latte.jpg",
    "Iced Americano": "/static/images/products/iced-americano.jpg",
    "Hazelnut Cold Coffee": "/static/images/products/hazelnut-cold-coffee.jpg",
    "Masala Chai": "/static/images/products/masala-chai.jpg",
    "Peach Iced Tea": "/static/images/products/peach-iced-tea.jpg",
    "Classic Hot Chocolate": "/static/images/products/classic-hot-chocolate.jpg",
    "Crispy Veg Burger": "/static/images/products/crispy-veg-burger.jpg",
    "Smoked Chicken Burger": "/static/images/products/smoked-chicken-burger.jpg",
    "Club Grilled Sandwich": "/static/images/products/club-grilled-sandwich.jpg",
    "Peri-Peri Fries": "/static/images/products/peri-peri-fries.jpg",
    "Margherita Woodfire Pizza": "/static/images/products/margherita-woodfire-pizza.jpg",
    "Farmhouse Supreme Pizza": "/static/images/products/farmhouse-supreme-pizza.jpg",
    "Creamy Alfredo Penne": "/static/images/products/creamy-alfredo-penne.jpg",
    "Butter Croissant": "/static/images/products/butter-croissant.jpg",
    "Tiramisu Cup": "/static/images/products/tiramisu-cup.jpg",
}

CATEGORY_FALLBACK_IMAGES = {
    "Coffee": "/static/images/products/classic-cappuccino.jpg",
    "Beverages": "/static/images/products/masala-chai.jpg",
    "Snacks & Burgers": "/static/images/products/crispy-veg-burger.jpg",
    "Pizza & Mains": "/static/images/products/margherita-woodfire-pizza.jpg",
    "Desserts": "/static/images/products/tiramisu-cup.jpg",
}

DEFAULT_MENU = [
    # Coffee & Espresso
    ("Classic Cappuccino", "Coffee", 110.0, 1, 1, 5, "Rich espresso topped with velvety steamed milk foam"),
    ("Cafe Latte", "Coffee", 120.0, 1, 1, 5, "Smooth double-shot espresso with silky micro-foam"),
    ("Iced Americano", "Coffee", 95.0, 1, 1, 3, "Chilled double espresso over crystal ice"),
    ("Hazelnut Cold Coffee", "Coffee", 150.0, 1, 1, 5, "Blended roasted coffee with hazelnut syrup and cream"),
    # Beverages
    ("Masala Chai", "Beverages", 45.0, 1, 1, 4, "Freshly brewed Assam tea infused with ginger & cardamom"),
    ("Peach Iced Tea", "Beverages", 90.0, 1, 1, 3, "Refreshing black tea shaken with ripe peach nectar"),
    ("Classic Hot Chocolate", "Beverages", 130.0, 1, 1, 5, "70% dark Belgian cocoa steamed with whole milk"),
    # Snacks & Burgers
    ("Crispy Veg Burger", "Snacks & Burgers", 140.0, 1, 1, 10, "Herb-crusted patty, cheddar, lettuce & house burger sauce"),
    ("Smoked Chicken Burger", "Snacks & Burgers", 180.0, 0, 1, 12, "Grilled spiced chicken breast with caramelized onions"),
    ("Club Grilled Sandwich", "Snacks & Burgers", 135.0, 1, 1, 8, "Triple-decker toasted sourdough with pesto & veggies"),
    ("Peri-Peri Fries", "Snacks & Burgers", 110.0, 1, 1, 7, "Golden crisp fries tossed in smoky peri-peri spice"),
    # Pizza & Mains
    ("Margherita Woodfire Pizza", "Pizza & Mains", 220.0, 1, 1, 14, "San Marzano tomato sauce, fresh mozzarella & sweet basil"),
    ("Farmhouse Supreme Pizza", "Pizza & Mains", 280.0, 1, 1, 15, "Bell peppers, mushrooms, olives, sweet corn & mozzarella"),
    ("Creamy Alfredo Penne", "Pizza & Mains", 240.0, 1, 1, 12, "Penne tossed in roasted garlic parmesan cream sauce"),
    # Bakery & Desserts
    ("Butter Croissant", "Desserts", 95.0, 1, 1, 3, "Flaky French-style laminated pastry baked fresh"),
    ("Tiramisu Cup", "Desserts", 165.0, 1, 1, 4, "Espresso-soaked savoiardi layered with mascarpone cream"),
]

DEFAULT_TABLES = [
    ("T1", "Window 2-Seater", 2),
    ("T2", "Window 2-Seater", 2),
    ("T3", "Center Booth", 4),
    ("T4", "Center Booth", 4),
    ("T5", "Family Table", 6),
    ("T6", "Lounge Corner", 4),
    ("P1", "Patio Garden 1", 2),
    ("P2", "Patio Garden 2", 4),
]

VALID_ORDER_TYPES = {"Dine-In", "Takeaway", "Delivery"}
VALID_PAYMENT_METHODS = {"Cash", "UPI", "Card", "Pending"}
VALID_KITCHEN_STATUSES = {"Pending", "Preparing", "Ready", "Served", "Cancelled"}


def get_db():
    conn = sqlite3.connect(DB_NAME)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def _table_columns(conn, table_name):
    rows = conn.execute(f"PRAGMA table_info({table_name})").fetchall()
    return {row["name"] for row in rows}


def init_db():
    conn = get_db()
    try:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS orders (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                customer_name TEXT,
                phone TEXT,
                total REAL,
                order_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)

        conn.execute("""
            CREATE TABLE IF NOT EXISTS order_items (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                order_id INTEGER,
                product_name TEXT,
                price REAL,
                quantity INTEGER,
                subtotal REAL,
                FOREIGN KEY(order_id) REFERENCES orders(id)
            )
        """)

        # Non-destructive migrations for existing cafe.db files
        order_cols = _table_columns(conn, "orders")
        order_migrations = [
            ("invoice_no", "TEXT"),
            ("order_type", "TEXT DEFAULT 'Dine-In'"),
            ("table_id", "INTEGER"),
            ("table_label", "TEXT DEFAULT ''"),
            ("subtotal", "REAL DEFAULT 0"),
            ("discount_percent", "REAL DEFAULT 0"),
            ("discount_amount", "REAL DEFAULT 0"),
            ("tax_percent", "REAL DEFAULT 5"),
            ("tax_amount", "REAL DEFAULT 0"),
            ("payment_method", "TEXT DEFAULT 'Cash'"),
            ("payment_status", "TEXT DEFAULT 'Paid'"),
            ("kitchen_status", "TEXT DEFAULT 'Served'"),
            ("notes", "TEXT DEFAULT ''"),
            ("upi_ref", "TEXT DEFAULT ''"),
        ]
        for col_name, col_def in order_migrations:
            if col_name not in order_cols:
                conn.execute(f"ALTER TABLE orders ADD COLUMN {col_name} {col_def}")

        item_cols = _table_columns(conn, "order_items")
        if "notes" not in item_cols:
            conn.execute("ALTER TABLE order_items ADD COLUMN notes TEXT DEFAULT ''")

        # Backfill legacy rows safely
        conn.execute("""
            UPDATE orders
            SET
                subtotal = CASE WHEN subtotal IS NULL OR subtotal = 0 THEN total ELSE subtotal END,
                invoice_no = COALESCE(NULLIF(invoice_no, ''), 'INV-' || printf('%04d', id)),
                order_type = COALESCE(NULLIF(order_type, ''), 'Dine-In'),
                payment_method = COALESCE(NULLIF(payment_method, ''), 'Cash'),
                payment_status = COALESCE(NULLIF(payment_status, ''), 'Paid'),
                kitchen_status = COALESCE(NULLIF(kitchen_status, ''), 'Served'),
                tax_percent = COALESCE(tax_percent, 0)
        """)

        # Menu items table
        conn.execute("""
            CREATE TABLE IF NOT EXISTS menu_items (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                category TEXT NOT NULL DEFAULT 'Coffee',
                price REAL NOT NULL,
                is_veg INTEGER NOT NULL DEFAULT 1,
                available INTEGER NOT NULL DEFAULT 1,
                prep_mins INTEGER NOT NULL DEFAULT 5,
                description TEXT DEFAULT '',
                image_url TEXT DEFAULT ''
            )
        """)

        menu_cols = _table_columns(conn, "menu_items")
        if "image_url" not in menu_cols:
            conn.execute("ALTER TABLE menu_items ADD COLUMN image_url TEXT DEFAULT ''")

        menu_count = conn.execute("SELECT COUNT(*) FROM menu_items").fetchone()[0]
        if menu_count == 0:
            conn.executemany(
                """
                INSERT INTO menu_items (name, category, price, is_veg, available, prep_mins, description, image_url)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                [
                    (*row, DEFAULT_PRODUCT_IMAGES.get(row[0], CATEGORY_FALLBACK_IMAGES.get(row[1], "")))
                    for row in DEFAULT_MENU
                ],
            )
        else:
            existing_menu = conn.execute("SELECT id, name, category, image_url FROM menu_items").fetchall()
            for m in existing_menu:
                if not m["image_url"]:
                    img = DEFAULT_PRODUCT_IMAGES.get(
                        m["name"],
                        CATEGORY_FALLBACK_IMAGES.get(m["category"], "/static/images/products/classic-cappuccino.jpg"),
                    )
                    conn.execute("UPDATE menu_items SET image_url = ? WHERE id = ?", (img, m["id"]))

        # Cafe tables floor plan
        conn.execute("""
            CREATE TABLE IF NOT EXISTS cafe_tables (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                code TEXT NOT NULL UNIQUE,
                label TEXT NOT NULL,
                capacity INTEGER NOT NULL DEFAULT 4,
                status TEXT NOT NULL DEFAULT 'Available',
                current_order_id INTEGER
            )
        """)

        table_count = conn.execute("SELECT COUNT(*) FROM cafe_tables").fetchone()[0]
        if table_count == 0:
            conn.executemany(
                "INSERT INTO cafe_tables (code, label, capacity) VALUES (?, ?, ?)",
                DEFAULT_TABLES,
            )

        conn.commit()
    finally:
        conn.close()


# Ensure schema is ready even if imported under WSGI
init_db()


@app.route("/")
def home():
    return render_template("index.html")


# --- Menu / Products API ---
@app.route("/api/products")
@app.route("/api/menu")
def get_menu():
    show_all = request.args.get("all", "0") == "1"
    conn = get_db()
    try:
        query = "SELECT * FROM menu_items"
        if not show_all:
            query += " WHERE available = 1"
        query += " ORDER BY category, name"
        rows = conn.execute(query).fetchall()
        return jsonify([dict(r) for r in rows])
    finally:
        conn.close()


@app.route("/api/menu", methods=["POST"])
def add_menu_item():
    data = request.get_json(silent=True) or {}
    name = str(data.get("name", "")).strip()
    category = str(data.get("category", "Coffee")).strip() or "Coffee"
    description = str(data.get("description", "")).strip()
    image_url = str(data.get("image_url", "")).strip() or CATEGORY_FALLBACK_IMAGES.get(
        category, "/static/images/products/classic-cappuccino.jpg"
    )
    is_veg = 1 if data.get("is_veg", True) else 0

    try:
        price = round(float(data.get("price", 0)), 2)
        prep_mins = int(data.get("prep_mins", 5))
    except (TypeError, ValueError):
        return jsonify({"error": "Invalid price or preparation time"}), 400

    if not name or price <= 0 or prep_mins < 1:
        return jsonify({"error": "Provide a valid item name, positive price, and prep time"}), 400

    conn = get_db()
    try:
        cur = conn.execute(
            """
            INSERT INTO menu_items (name, category, price, is_veg, available, prep_mins, description, image_url)
            VALUES (?, ?, ?, ?, 1, ?, ?, ?)
            """,
            (name, category, price, is_veg, prep_mins, description, image_url),
        )
        conn.commit()
        item = conn.execute("SELECT * FROM menu_items WHERE id = ?", (cur.lastrowid,)).fetchone()
        return jsonify(dict(item)), 201
    finally:
        conn.close()


@app.route("/api/menu/<int:item_id>", methods=["PATCH"])
def update_menu_item(item_id):
    data = request.get_json(silent=True) or {}
    conn = get_db()
    try:
        existing = conn.execute("SELECT * FROM menu_items WHERE id = ?", (item_id,)).fetchone()
        if not existing:
            return jsonify({"error": "Menu item not found"}), 404

        name = str(data.get("name", existing["name"])).strip()
        category = str(data.get("category", existing["category"])).strip()
        description = str(data.get("description", existing["description"])).strip()
        image_url = str(data.get("image_url", existing["image_url"] or "")).strip() or CATEGORY_FALLBACK_IMAGES.get(
            category, "/static/images/products/classic-cappuccino.jpg"
        )
        is_veg = 1 if data.get("is_veg", bool(existing["is_veg"])) else 0
        available = 1 if data.get("available", bool(existing["available"])) else 0

        try:
            price = round(float(data.get("price", existing["price"])), 2)
            prep_mins = int(data.get("prep_mins", existing["prep_mins"]))
        except (TypeError, ValueError):
            return jsonify({"error": "Invalid numeric values"}), 400

        if not name or price <= 0 or prep_mins < 1:
            return jsonify({"error": "Invalid item fields"}), 400

        conn.execute(
            """
            UPDATE menu_items
            SET name = ?, category = ?, price = ?, is_veg = ?, available = ?, prep_mins = ?, description = ?, image_url = ?
            WHERE id = ?
            """,
            (name, category, price, is_veg, available, prep_mins, description, image_url, item_id),
        )
        conn.commit()
        updated = conn.execute("SELECT * FROM menu_items WHERE id = ?", (item_id,)).fetchone()
        return jsonify(dict(updated))
    finally:
        conn.close()


@app.route("/api/menu/<int:item_id>", methods=["DELETE"])
def delete_menu_item(item_id):
    conn = get_db()
    try:
        cur = conn.execute("DELETE FROM menu_items WHERE id = ?", (item_id,))
        conn.commit()
        if cur.rowcount == 0:
            return jsonify({"error": "Menu item not found"}), 404
        return jsonify({"message": "Item removed"})
    finally:
        conn.close()


# --- Tables API ---
@app.route("/api/tables")
def get_tables():
    conn = get_db()
    try:
        rows = conn.execute("""
            SELECT t.*, o.invoice_no, o.customer_name, o.total AS order_total,
                   o.payment_status, o.kitchen_status, o.order_date
            FROM cafe_tables t
            LEFT JOIN orders o ON t.current_order_id = o.id
            ORDER BY t.id
        """).fetchall()
        return jsonify([dict(r) for r in rows])
    finally:
        conn.close()


@app.route("/api/tables/<int:table_id>/free", methods=["POST"])
def free_table(table_id):
    conn = get_db()
    try:
        table = conn.execute("SELECT * FROM cafe_tables WHERE id = ?", (table_id,)).fetchone()
        if not table:
            return jsonify({"error": "Table not found"}), 404
        if table["current_order_id"]:
            order = conn.execute(
                "SELECT payment_status FROM orders WHERE id = ?", (table["current_order_id"],)
            ).fetchone()
            if order and order["payment_status"] == "Unpaid":
                return jsonify({"error": "Settle the unpaid bill before clearing this table"}), 400
        conn.execute(
            "UPDATE cafe_tables SET status = 'Available', current_order_id = NULL WHERE id = ?",
            (table_id,),
        )
        conn.commit()
        return jsonify({"message": f"Table {table['code']} is now available"})
    finally:
        conn.close()


# --- Orders & Billing API ---
@app.route("/api/orders", methods=["POST"])
def save_order():
    data = request.get_json(silent=True) or {}

    customer = str(data.get("customer", "")).strip() or "Walk-in Guest"
    phone = str(data.get("phone", "")).strip()
    order_type = str(data.get("order_type", "Dine-In")).strip()
    payment_method = str(data.get("payment_method", "Cash")).strip()
    notes = str(data.get("notes", "")).strip()
    upi_ref = str(data.get("upi_ref", "")).strip()
    table_id = data.get("table_id")
    cart = data.get("cart", [])
    apply_gst = bool(data.get("apply_gst", True))

    try:
        discount_percent = float(data.get("discount_percent", 0) or 0)
    except (TypeError, ValueError):
        return jsonify({"error": "Invalid discount percentage"}), 400

    if discount_percent < 0 or discount_percent > 50:
        return jsonify({"error": "Discount must be between 0% and 50%"}), 400

    if order_type not in VALID_ORDER_TYPES:
        return jsonify({"error": "Invalid order type"}), 400

    if payment_method not in VALID_PAYMENT_METHODS:
        return jsonify({"error": "Invalid payment method"}), 400

    if not cart or not isinstance(cart, list):
        return jsonify({"error": "Add at least one menu item to place an order"}), 400

    if order_type == "Delivery" and not phone:
        return jsonify({"error": "Phone number is required for Delivery orders"}), 400

    conn = get_db()
    cursor = conn.cursor()

    try:
        table_label = ""
        if order_type == "Dine-In" and table_id is not None and str(table_id).strip() != "":
            table_id = int(table_id)
            table = cursor.execute("SELECT * FROM cafe_tables WHERE id = ?", (table_id,)).fetchone()
            if not table:
                raise ValueError("Selected table does not exist")
            if table["status"] != "Available":
                raise ValueError(f"Table {table['code']} is currently occupied")
            table_label = table["code"]
        else:
            table_id = None

        subtotal = 0.0
        resolved_items = []

        for item in cart:
            item_id = item.get("id")
            quantity = item.get("quantity")
            item_note = str(item.get("notes", "")).strip()

            if type(quantity) is not int or quantity < 1:
                raise ValueError("Invalid item quantity")

            product = cursor.execute(
                "SELECT * FROM menu_items WHERE id = ?", (item_id,)
            ).fetchone()
            if product is None:
                raise ValueError("One or more selected menu items no longer exist")
            if not product["available"]:
                raise ValueError(f"{product['name']} is currently out of stock")

            line_subtotal = round(float(product["price"]) * quantity, 2)
            subtotal += line_subtotal
            resolved_items.append(
                (product["name"], float(product["price"]), quantity, line_subtotal, item_note)
            )

        subtotal = round(subtotal, 2)
        discount_amount = round(subtotal * (discount_percent / 100.0), 2)
        taxable_amount = max(0.0, subtotal - discount_amount)
        tax_percent = 5.0 if apply_gst else 0.0
        tax_amount = round(taxable_amount * (tax_percent / 100.0), 2)
        grand_total = round(taxable_amount + tax_amount, 2)

        payment_status = "Unpaid" if payment_method == "Pending" else "Paid"
        kitchen_status = "Pending"
        local_ts = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

        cursor.execute(
            """
            INSERT INTO orders (
                customer_name, phone, total, order_date,
                order_type, table_id, table_label,
                subtotal, discount_percent, discount_amount,
                tax_percent, tax_amount,
                payment_method, payment_status, kitchen_status, notes, upi_ref
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                customer,
                phone,
                grand_total,
                local_ts,
                order_type,
                table_id,
                table_label,
                subtotal,
                discount_percent,
                discount_amount,
                tax_percent,
                tax_amount,
                payment_method,
                payment_status,
                kitchen_status,
                notes,
                upi_ref if payment_method == "UPI" else "",
            ),
        )

        order_id = cursor.lastrowid
        invoice_no = f"INV-{datetime.now().strftime('%Y%m%d')}-{order_id:04d}"
        cursor.execute("UPDATE orders SET invoice_no = ? WHERE id = ?", (invoice_no, order_id))

        for name, price, qty, line_sub, item_note in resolved_items:
            cursor.execute(
                """
                INSERT INTO order_items (order_id, product_name, price, quantity, subtotal, notes)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (order_id, name, price, qty, line_sub, item_note),
            )

        if table_id is not None:
            table_status = "Occupied" if payment_status == "Unpaid" else "Occupied"
            cursor.execute(
                "UPDATE cafe_tables SET status = ?, current_order_id = ? WHERE id = ?",
                (table_status, order_id, table_id),
            )

        conn.commit()
        return jsonify({
            "message": "Order placed successfully",
            "order_id": order_id,
            "invoice_no": invoice_no,
            "total": grand_total,
        }), 201

    except (ValueError, TypeError) as e:
        conn.rollback()
        return jsonify({"error": str(e)}), 400
    except Exception:
        conn.rollback()
        return jsonify({"error": "Database error while saving order"}), 500
    finally:
        conn.close()


@app.route("/api/orders")
def get_orders():
    q = request.args.get("q", "").strip().lower()
    order_type = request.args.get("order_type", "").strip()
    payment_status = request.args.get("payment_status", "").strip()
    kitchen_status = request.args.get("kitchen_status", "").strip()

    conn = get_db()
    try:
        clauses = []
        params = []

        if order_type:
            clauses.append("order_type = ?")
            params.append(order_type)
        if payment_status:
            clauses.append("payment_status = ?")
            params.append(payment_status)
        if kitchen_status:
            clauses.append("kitchen_status = ?")
            params.append(kitchen_status)
        if q:
            clauses.append(
                "(LOWER(customer_name) LIKE ? OR LOWER(COALESCE(invoice_no, '')) LIKE ? OR COALESCE(phone, '') LIKE ? OR LOWER(COALESCE(table_label, '')) LIKE ?)"
            )
            like_q = f"%{q}%"
            params.extend([like_q, like_q, like_q, like_q])

        sql = "SELECT * FROM orders"
        if clauses:
            sql += " WHERE " + " AND ".join(clauses)
        sql += " ORDER BY id DESC LIMIT 200"

        orders = [dict(r) for r in conn.execute(sql, params).fetchall()]
        if orders:
            ids = [o["id"] for o in orders]
            placeholders = ",".join("?" for _ in ids)
            items = conn.execute(
                f"SELECT * FROM order_items WHERE order_id IN ({placeholders}) ORDER BY id",
                ids,
            ).fetchall()
            by_order = {}
            for it in items:
                by_order.setdefault(it["order_id"], []).append(dict(it))
            for o in orders:
                o["items"] = by_order.get(o["id"], [])
        return jsonify(orders)
    finally:
        conn.close()


@app.route("/api/orders/<int:order_id>")
def get_order_detail(order_id):
    conn = get_db()
    try:
        order = conn.execute("SELECT * FROM orders WHERE id = ?", (order_id,)).fetchone()
        if not order:
            return jsonify({"error": "Order not found"}), 404
        items = conn.execute(
            "SELECT * FROM order_items WHERE order_id = ? ORDER BY id", (order_id,)
        ).fetchall()
        result = dict(order)
        result["items"] = [dict(it) for it in items]
        return jsonify(result)
    finally:
        conn.close()


@app.route("/api/orders/<int:order_id>/kitchen", methods=["PATCH"])
def update_kitchen_status(order_id):
    data = request.get_json(silent=True) or {}
    new_status = str(data.get("kitchen_status", "")).strip()
    if new_status not in VALID_KITCHEN_STATUSES:
        return jsonify({"error": "Invalid kitchen status"}), 400

    conn = get_db()
    try:
        order = conn.execute("SELECT * FROM orders WHERE id = ?", (order_id,)).fetchone()
        if not order:
            return jsonify({"error": "Order not found"}), 404

        conn.execute(
            "UPDATE orders SET kitchen_status = ? WHERE id = ?", (new_status, order_id)
        )

        # If cancelled, also mark unpaid orders refunded/cancelled and free table
        if new_status == "Cancelled":
            if order["payment_status"] == "Paid":
                conn.execute(
                    "UPDATE orders SET payment_status = 'Refunded' WHERE id = ?", (order_id,)
                )
            if order["table_id"]:
                conn.execute(
                    "UPDATE cafe_tables SET status = 'Available', current_order_id = NULL WHERE id = ? AND current_order_id = ?",
                    (order["table_id"], order_id),
                )
        elif new_status == "Served" and order["table_id"] and order["payment_status"] == "Paid":
            conn.execute(
                "UPDATE cafe_tables SET status = 'Available', current_order_id = NULL WHERE id = ? AND current_order_id = ?",
                (order["table_id"], order_id),
            )

        conn.commit()
        return jsonify({"message": f"Order #{order_id} marked {new_status}", "kitchen_status": new_status})
    finally:
        conn.close()


@app.route("/api/orders/<int:order_id>/settle", methods=["PATCH"])
def settle_order(order_id):
    data = request.get_json(silent=True) or {}
    payment_method = str(data.get("payment_method", "Cash")).strip()
    release_table = bool(data.get("release_table", True))
    upi_ref = str(data.get("upi_ref", "")).strip()

    if payment_method not in {"Cash", "UPI", "Card"}:
        return jsonify({"error": "Choose Cash, UPI, or Card to settle payment"}), 400

    conn = get_db()
    try:
        order = conn.execute("SELECT * FROM orders WHERE id = ?", (order_id,)).fetchone()
        if not order:
            return jsonify({"error": "Order not found"}), 404

        conn.execute(
            "UPDATE orders SET payment_method = ?, payment_status = 'Paid', upi_ref = ? WHERE id = ?",
            (payment_method, upi_ref if payment_method == "UPI" else "", order_id),
        )
        if release_table and order["table_id"]:
            conn.execute(
                "UPDATE cafe_tables SET status = 'Available', current_order_id = NULL WHERE id = ? AND current_order_id = ?",
                (order["table_id"], order_id),
            )
        conn.commit()
        return jsonify({"message": f"Invoice {order['invoice_no']} settled via {payment_method}"})
    finally:
        conn.close()


# --- Dashboard Statistics API ---
@app.route("/api/stats")
def get_stats():
    conn = get_db()
    try:
        today_str = datetime.now().strftime("%Y-%m-%d")
        all_stats = conn.execute("""
            SELECT
                COUNT(*) AS total_orders,
                COALESCE(SUM(CASE WHEN kitchen_status != 'Cancelled' THEN total ELSE 0 END), 0) AS revenue
            FROM orders
        """).fetchone()

        today_stats = conn.execute("""
            SELECT
                COUNT(*) AS today_orders,
                COALESCE(SUM(CASE WHEN kitchen_status != 'Cancelled' THEN total ELSE 0 END), 0) AS today_revenue
            FROM orders
            WHERE date(order_date) = ?
        """, (today_str,)).fetchone()

        active_kitchen = conn.execute("""
            SELECT COUNT(*) AS cnt FROM orders
            WHERE kitchen_status IN ('Pending', 'Preparing', 'Ready')
        """).fetchone()["cnt"]

        occupied_tables = conn.execute("""
            SELECT COUNT(*) AS cnt FROM cafe_tables
            WHERE status != 'Available'
        """).fetchone()["cnt"]

        total_tables = conn.execute("SELECT COUNT(*) AS cnt FROM cafe_tables").fetchone()["cnt"]

        unpaid_total = conn.execute("""
            SELECT COALESCE(SUM(total), 0) AS unpaid FROM orders
            WHERE payment_status = 'Unpaid' AND kitchen_status != 'Cancelled'
        """).fetchone()["unpaid"]

        valid_orders = conn.execute(
            "SELECT COUNT(*) FROM orders WHERE kitchen_status != 'Cancelled'"
        ).fetchone()[0]
        avg_order = round((all_stats["revenue"] / valid_orders), 2) if valid_orders else 0.0

        return jsonify({
            "total_orders": all_stats["total_orders"],
            "revenue": round(all_stats["revenue"], 2),
            "today_orders": today_stats["today_orders"],
            "today_revenue": round(today_stats["today_revenue"], 2),
            "active_kitchen": active_kitchen,
            "occupied_tables": occupied_tables,
            "total_tables": total_tables,
            "unpaid_total": round(unpaid_total, 2),
            "avg_order_value": avg_order,
        })
    finally:
        conn.close()


if __name__ == "__main__":
    init_db()
    app.run(debug=True)
