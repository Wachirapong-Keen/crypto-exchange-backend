# Crypto Exchange Backend

แบ็กเอนด์สำหรับกระดานเทรดคริปโตขนาดย่อม สร้างด้วย Node.js, Express, Prisma ORM และ MySQL

## ภาพรวม

โปรเจกต์นี้จำลอง flow ของ exchange แบบง่ายในสไตล์แพลตฟอร์มเทรด เช่น Binance โดยรองรับ:

- สมัครสมาชิกและจัดการโปรไฟล์ผู้ใช้
- กระเป๋าเงินที่แยกยอดคงเหลือปกติและยอดที่ล็อกไว้
- คำสั่งซื้อและขายคริปโต
- ประวัติการเทรด
- ประวัติธุรกรรมทางการเงิน เช่น ฝาก ถอน ซื้อ และขาย
- การ query ความสัมพันธ์ด้วย Prisma ในลักษณะคล้าย Eloquent include
- ระบบยืนยันตัวตนด้วย JWT และการเข้ารหัสรหัสผ่านด้วย bcrypt

## Tech Stack

- Node.js
- Express 5
- Prisma ORM
- MySQL
- CommonJS JavaScript
- bcrypt
- jsonwebtoken
- Socket.IO

## โครงสร้างโปรเจกต์

```text
prisma/
  schema.prisma
  seed.js
src/
  app.js
  lib/
    prisma.js
  controllers/
  routes/
  services/
  utils/
```

ER Diagram อยู่ที่: [docs/ER-Diagram.png](docs/ER-Diagram.png)

## โมเดลฐานข้อมูล

ใน Prisma schema มีโมเดลหลักดังนี้:

- User
- Wallet
- Currency
- Order
- Trade
- Transaction

ความสัมพันธ์หลักที่ใช้งานในโปรเจกต์:

- User มี Wallet ได้หลายรายการ
- User มี Order ได้หลายรายการ
- User มี Transaction ได้หลายรายการ
- Wallet เป็นของ User และ Currency
- Order เป็นของ User และผูกกับคู่สกุลเงิน พร้อม Trade ได้หลายรายการ
- Trade ผูกกับ Buy Order และ Sell Order

## สิ่งที่พัฒนาแล้ว

### ชั้น Model / Service

สร้าง service function ที่เรียก Prisma ได้แบบ reusable ได้แก่:

- `getUserWithWallets()`
- `getUserOrders()`
- `getWalletWithCurrency()`
- `getOrderWithTrades()`
- `getTransactionHistory()`

ฟังก์ชันเหล่านี้ใช้ Prisma `include`, nested relations และ relation query อย่างถูกต้อง

### ชั้น Controller

มี controller ที่ใช้งานได้แล้ว:

- UserController
  - registerUser
  - getUserProfile
- WalletController
  - getWalletBalance
  - depositFunds
  - withdrawFunds
- OrderController
  - createBuyOrder
  - createSellOrder
  - cancelOrder
  - getOpenOrders
- TradeController
  - getTradeHistory

### ชั้น Routes

เพิ่ม REST routes ภายใต้:

- `/api/users`
- `/api/wallets`
- `/api/orders`
- `/api/trades`
- `/api/users/login` สำหรับล็อกอินและรับ JWT
- `/api/users/me` สำหรับดูข้อมูลผู้ใช้ที่ล็อกอินอยู่

ทุก route ของ wallet, order และ trade ต้องส่ง header

```text
Authorization: Bearer <token>
```

### WebSocket / Socket.IO

มีช่องทาง real-time สำหรับ:

- `market` ฟีดตลาดรวม
- `symbol:BTC`, `symbol:ETH` และสัญลักษณ์อื่น ๆ สำหรับ stream ตามคู่เหรียญ
- `user:<id>` สำหรับอัปเดตเฉพาะผู้ใช้

Event หลักที่ broadcast:

- `trade.new`
- `trade.book.update`
- `order.status`
- `wallet.balance.updated`

### Logic กระเป๋าเงินและยอดล็อก

Wallet ตอนนี้มี field สำคัญ 2 ค่า:

- `balance` สำหรับยอดที่ใช้ได้
- `locked_balance` สำหรับยอดที่กันไว้กับออเดอร์ที่ยังเปิดอยู่

กติกาที่ทำไว้แล้ว:

- สร้าง SELL order จะล็อกคริปโตจาก `balance` ไป `locked_balance`
- สร้าง BUY order จะล็อกมูลค่า fiat ตามราคา * จำนวน จาก `balance` ไป `locked_balance`
- ยกเลิก order จะปลดเงินที่ล็อกกลับไปที่ `balance`

ทุกการเปลี่ยนยอดใช้ Prisma `$transaction()` เพื่อลดปัญหา race condition

### Seed Data

seed script สร้างข้อมูลตัวอย่างดังนี้:

- ผู้ใช้ 3 คน
- สกุลเงิน 5 ตัว: BTC, ETH, XRP, DOGE, THB
- wallet ของผู้ใช้แต่ละคน
- ยอดเงินตัวอย่างพร้อมยอดที่ถูกล็อก
- sample BUY และ SELL order
- sample trade
- sample transaction

## API Endpoints

### Users

- `POST /api/users/register`
- `POST /api/users/login`
- `GET /api/users/me`
- `GET /api/users/:userId`
- `GET /api/users/:userId/transactions`

### Wallets

- `GET /api/wallets/:walletId`
- `POST /api/wallets/deposit`
- `POST /api/wallets/withdraw`

### Orders

- `GET /api/orders/open`
- `POST /api/orders/buy`
- `POST /api/orders/sell`
- `PATCH /api/orders/:orderId/cancel`

### Trades

- `GET /api/trades`

## WebSocket Events

### Global Market Feed

ผู้ใช้สามารถเข้าร่วม room `market` เพื่อรับการเปลี่ยนแปลงของ order book และ trade ใหม่แบบเรียลไทม์

### Per-Symbol Stream

สามารถ subscribe room แบบ `symbol:BTC` หรือ `symbol:ETH` เพื่อรับ event เฉพาะเหรียญนั้น ๆ

### User-Specific Updates

เมื่อผู้ใช้ login ผ่าน JWT แล้ว socket จะถูกผูกเข้ากับ room `user:<id>` เพื่อรับการเปลี่ยนแปลงของ order, trade และ balance ของตัวเอง

## ตัวอย่าง Request

### สมัครสมาชิก

```json
{
  "name": "Alice",
  "email": "alice@example.com",
  "password": "password123"
}
```

### ฝากเงิน

```json
{
  "userId": 1,
  "walletId": 1,
  "amount": "1000",
  "externalAddress": "bank-transfer"
}
```

### สร้าง Buy Order

```json
{
  "userId": 1,
  "cryptoCurrencyId": 2,
  "fiatCurrencyId": 1,
  "price": "3500000",
  "amount": "0.5"
}
```

### สร้าง Sell Order

```json
{
  "userId": 2,
  "cryptoCurrencyId": 2,
  "fiatCurrencyId": 1,
  "price": "3550000",
  "amount": "0.25"
}
```

## วิธีติดตั้งและใช้งาน

### ติดตั้ง dependencies

```bash
npm install
```

### ตั้งค่า environment

สร้างไฟล์ `.env` แล้วใส่ค่า:

```bash
DATABASE_URL="mysql://USER:PASSWORD@localhost:3306/crypto_test"
PORT=3000
JWT_SECRET="your-super-secret-key"
JWT_EXPIRES_IN="7d"
```

### รัน migration

```bash
npx prisma migrate dev
```

### ใส่ข้อมูลตัวอย่าง

```bash
npm run seed
```

### เริ่มรันเซิร์ฟเวอร์

```bash
npm start
```

เมื่อ server ขึ้นแล้ว ให้เปิด

```text
http://localhost:3000/health
```

ผลลัพธ์ที่ควรเห็นคือ JSON ประมาณนี้:

```json
{
  "success": true,
  "message": "Crypto exchange API is running"
}
```

## Scripts

- `npm start` - เริ่ม API server
- `npm run dev` - เริ่ม API server
- `npm run seed` - รัน Prisma seed
- `npm run validate` - รัน smoke test, E2E, error handling, และ WebSocket validation
- `npm test` - alias ของ `npm run validate`

## สิ่งที่ทำไปแล้ว

สรุปงานที่พัฒนาแล้วในโปรเจกต์นี้:

- สร้างโครง Express app พร้อม middleware และ route หลัก
- แยก controller, service, route ออกจากกันชัดเจน
- ทำ Prisma service layer ที่ query ความสัมพันธ์ได้ครบ
- สร้าง logic ล็อกและปลดล็อกเงินใน wallet
- ทำการอัปเดตยอดด้วย Prisma transaction
- เตรียม seed data ที่ใช้ทดสอบ flow ของ exchange ได้จริง
- เพิ่ม authentication layer ด้วย JWT
- เพิ่ม role support สำหรับ USER และ ADMIN
- จำกัดสิทธิ์ให้ผู้ใช้เข้าถึงเฉพาะ wallet, order และ transaction ของตัวเอง
- เพิ่ม Socket.IO real-time feed สำหรับ market, symbol, และ user-specific updates

## หมายเหตุ

- การเข้ารหัสรหัสผ่านใช้ bcrypt ทั้งใน seed และตอนสมัครสมาชิก
- ต้องตั้งค่า JWT_SECRET ใน environment ก่อนเรียกใช้ login และ protected routes
- ระบบมี matching engine แบบง่ายแล้วสำหรับจับคู่ BUY/SELL order ตามราคาและเวลา
- ข้อมูล trade ตอนนี้แสดงผ่าน seed และ query ประวัติ trade เป็นหลัก