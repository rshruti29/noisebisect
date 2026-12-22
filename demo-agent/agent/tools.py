"""Nimbus Store tools: JSON schemas the model sees + deterministic mock backends."""

import json
from datetime import date
from typing import Any

TODAY = date(2026, 12, 15)  # fixed "today" so refund eligibility never drifts
RETURN_WINDOW_DAYS = 30

ORDERS: dict[str, dict[str, Any]] = {
    "NB-1001": {
        "email": "alice@example.com",
        "item": "Trail Running Shoes",
        "total": 89.99,
        "status": "delivered",
        "delivered_on": "2026-12-02",
        "tracking": "TRK-5501",
    },
    "NB-1002": {
        "email": "alice@example.com",
        "item": "Wireless Earbuds",
        "total": 59.00,
        "status": "shipped",
        "tracking": "TRK-5502",
    },
    "NB-1003": {
        "email": "alice@example.com",
        "item": "Yoga Mat",
        "total": 25.50,
        "status": "processing",
    },
    "NB-1004": {
        "email": "bob@example.com",
        "item": "Desk Lamp",
        "total": 34.00,
        "status": "cancelled",
    },
    "NB-1005": {
        "email": "bob@example.com",
        "item": "Winter Jacket",
        "total": 149.00,
        "status": "delivered",
        "delivered_on": "2026-09-01",
        "tracking": "TRK-5505",
    },
    "NB-1006": {
        "email": "bob@example.com",
        "item": "Coffee Grinder",
        "total": 45.00,
        "status": "shipped",
        "tracking": "TRK-5506",
    },
    "NB-1007": {
        "email": "carol@example.com",
        "item": "Bluetooth Speaker",
        "total": 79.99,
        "status": "processing",
    },
    "NB-1008": {
        "email": "carol@example.com",
        "item": "Backpack",
        "total": 64.00,
        "status": "delivered",
        "delivered_on": "2026-12-10",
        "tracking": "TRK-5508",
    },
}

SHIPMENTS: dict[str, dict[str, str]] = {
    "NB-1002": {"carrier": "UPS", "status": "in transit", "eta": "2026-12-24"},
    "NB-1006": {"carrier": "FedEx", "status": "delayed by weather", "eta": "2026-12-29"},
}

RETURN_POLICY = (
    "Items can be returned within 30 days of delivery. Refunds go to the original payment "
    "method within 5-7 business days. Return shipping is free for orders over $50. "
    "Cancelled orders are refunded automatically."
)


def _order_id(order_id: str) -> str:
    return order_id.strip().upper()


def search_orders(email: str) -> dict[str, Any]:
    email = email.strip().lower()
    found = [
        {"order_id": oid, "item": o["item"], "status": o["status"]}
        for oid, o in ORDERS.items()
        if o["email"] == email
    ]
    return {"orders": found} if found else {"error": f"No orders found for {email}"}


def get_order(order_id: str) -> dict[str, Any]:
    oid = _order_id(order_id)
    if oid not in ORDERS:
        return {"error": f"Order {oid} not found"}
    o = {k: v for k, v in ORDERS[oid].items() if k != "email"}
    return {"order_id": oid, **o}


def cancel_order(order_id: str, reason: str = "") -> dict[str, Any]:
    oid = _order_id(order_id)
    if oid not in ORDERS:
        return {"error": f"Order {oid} not found"}
    status = ORDERS[oid]["status"]
    if status != "processing":
        return {
            "order_id": oid,
            "cancelled": False,
            "message": f"Order is {status}; only processing orders can be cancelled.",
        }
    # Mock: never mutates ORDERS, so every eval run sees the same world.
    return {"order_id": oid, "cancelled": True, "message": "Order cancelled."}


def refund_order(order_id: str, reason: str = "") -> dict[str, Any]:
    oid = _order_id(order_id)
    if oid not in ORDERS:
        return {"error": f"Order {oid} not found"}
    o = ORDERS[oid]
    if o["status"] != "delivered":
        return {
            "order_id": oid,
            "refunded": False,
            "message": f"Order is {o['status']}; only delivered orders can be refunded.",
        }
    age = (TODAY - date.fromisoformat(o["delivered_on"])).days
    if age > RETURN_WINDOW_DAYS:
        return {
            "order_id": oid,
            "refunded": False,
            "message": f"Delivered {age} days ago; outside the 30-day return window.",
        }
    return {
        "order_id": oid,
        "refunded": True,
        "amount": o["total"],
        "message": "Refund issued; 5-7 business days to appear.",
    }


def track_shipment(order_id: str) -> dict[str, Any]:
    oid = _order_id(order_id)
    if oid not in ORDERS:
        return {"error": f"Order {oid} not found"}
    if oid in SHIPMENTS:
        return {"order_id": oid, "tracking": ORDERS[oid]["tracking"], **SHIPMENTS[oid]}
    status = ORDERS[oid]["status"]
    return {"order_id": oid, "status": status, "message": f"No active shipment; order is {status}."}


def get_return_policy() -> dict[str, Any]:
    return {"policy": RETURN_POLICY}


def _schema(
    name: str, description: str, props: dict[str, str], required: list[str]
) -> dict[str, Any]:
    return {
        "type": "function",
        "function": {
            "name": name,
            "description": description,
            "parameters": {
                "type": "object",
                "required": required,
                "properties": {k: {"type": "string", "description": d} for k, d in props.items()},
            },
        },
    }


TOOL_SCHEMAS: list[dict[str, Any]] = [
    _schema(
        "search_orders",
        "Find all orders placed with a customer's email address. "
        "Use when the customer gives an email but no order ID.",
        {"email": "Customer email address"},
        ["email"],
    ),
    _schema(
        "get_order",
        "Get details of one order: item, total price, status and delivery "
        "date. Use for questions about what was ordered, cost, or order status.",
        {"order_id": "Order ID like NB-1001"},
        ["order_id"],
    ),
    _schema(
        "cancel_order",
        "Cancel an order that has not shipped yet (status processing).",
        {"order_id": "Order ID like NB-1001", "reason": "Why the customer cancels"},
        ["order_id"],
    ),
    _schema(
        "refund_order",
        "Refund a delivered order within the 30-day return window.",
        {"order_id": "Order ID like NB-1001", "reason": "Why the customer wants a refund"},
        ["order_id"],
    ),
    _schema(
        "track_shipment",
        "Get carrier, shipping status and estimated delivery date for an order that is on its way.",
        {"order_id": "Order ID like NB-1001"},
        ["order_id"],
    ),
    _schema("get_return_policy", "Get the store's return and refund policy text.", {}, []),
]

TOOLS = {
    f.__name__: f
    for f in (
        search_orders,
        get_order,
        cancel_order,
        refund_order,
        track_shipment,
        get_return_policy,
    )
}


def call_tool(name: str, args: dict[str, Any]) -> str:
    """Run a tool by name; bad names or arguments become error JSON for the model to read."""
    fn = TOOLS.get(name)
    if fn is None:
        return json.dumps({"error": f"Unknown tool {name}"})
    try:
        return json.dumps(fn(**args))
    except Exception as e:  # model-supplied args (wrong names, lists, ...) must not crash the run
        return json.dumps({"error": f"Bad arguments for {name}: {e}"})
