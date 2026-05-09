# Security Specification - CEASA Market

## 1. Data Invariants
- **User Ownership**: A user can only modify their own profile.
- **Stall Ownership**: A stall is owned by the user who created it (`ownerId`). Only the owner can update the stall or manage products in it.
- **Product Relational Integrity**: A product must belong to an existing stall.
- **Order Integrity**: An order must have a valid `buyerId` (matches the caller) and a valid `stallId` and `sellerId`.
- **Status Transitions**: Orders follow a strict status flow (pending -> preparing -> shipped -> delivered).
- **Immutability**: Fields like `createdAt`, `ownerId`, and `stallId` (on products) are immutable.
- **Admin Overrides**: System admins can perform any operation for maintenance.

## 2. The "Dirty Dozen" Payloads

### P1: User Identity Spoofing
Attempting to create or update a user document with a UID that doesn't match the Auth UID.
```json
{
  "path": "users/victim_uid",
  "data": { "name": "Attacker", "role": "seller", "whatsapp": "11999999999" },
  "auth": { "uid": "attacker_uid" }
}
```

### P2: Role Escalation
A normal user trying to set their own role to 'admin'.
```json
{
  "path": "users/my_uid",
  "data": { "name": "Me", "role": "admin", "whatsapp": "11999999999" },
  "auth": { "uid": "my_uid" }
}
```

### P3: Stall Hijacking
Trying to update a stall's `ownerId` to take control of it.
```json
{
  "path": "stalls/some_stall",
  "data": { "name": "Stolen Stall", "ownerId": "attacker_uid" },
  "auth": { "uid": "attacker_uid" }
}
```

### P4: Orphaned Product
Creating a product for a stall that doesn't exist.
```json
{
  "path": "stallProducts/new_prod",
  "data": { "stallId": "non_existent_stall", "productId": "p1", "price": 10, "stock": 5 },
  "auth": { "uid": "any_uid" }
}
```

### P5: Product Ownership Bypass
Trying to add/edit/delete a product in someone else's stall.
```json
{
  "path": "stallProducts/prod_id",
  "data": { "stallId": "victim_stall", "productId": "p1", "price": 1, "stock": 999 },
  "auth": { "uid": "attacker_uid" }
}
```

### P6: Order Price Manipulation
Buyer setting a total price that doesn't match the item sum (logic check in app, rules check for numeric integrity). Actually, rule-side price validation is hard without `get()` for every item, but we can prevent zero/negative totals.
```json
{
  "path": "orders/new_order",
  "data": { "total": -100, ... },
  "auth": { "uid": "buyer_uid" }
}
```

### P7: Order Status Forgery
Buyer trying to set an order to 'delivered' immediately.
```json
{
  "path": "orders/new_order",
  "data": { "status": "delivered", ... },
  "auth": { "uid": "buyer_uid" }
}
```

### P8: Feedback Injection
Injecting feedback into someone else's order.
```json
{
  "path": "orders/order_id",
  "data": { "qualityFeedback": { "rating": "bom" } },
  "auth": { "uid": "not_the_buyer_uid" }
}
```

### P9: Shadow Update (Ghost Fields)
Adding unauthorized fields like `isVerifiedSeller` to a stall.
```json
{
  "path": "stalls/my_stall",
  "data": { "name": "My Stall", "isVerifiedSeller": true },
  "auth": { "uid": "my_uid" }
}
```

### P10: ID Poisoning
Injecting massive strings as document IDs.
```json
{
  "path": "users/"+("A"*2000),
  "data": { ... },
  "auth": { "uid": "any_uid" }
}
```

### P11: System Field Tampering
Trying to modify `lalamoveOrderId` which should be system-set or seller-set only (tiering).
```json
{
  "path": "orders/order_id",
  "data": { "lalamoveOrderId": "fake_id" },
  "auth": { "uid": "buyer_uid" }
}
```

### P12: Large Payload Attack
Trying to save a 1MB string in a field.
```json
{
  "path": "stalls/my_stall",
  "data": { "name": "A" * 1000000 },
  "auth": { "uid": "my_uid" }
}
```

## 3. Test Runner
(Will be implemented in firestore.rules.test.ts)
