const express = require("express");
const { createBuy, createSell, cancel, openOrders, orderBook, orderDetails } = require("../controllers/orderController");
const { authenticate } = require("../middleware/authMiddleware");

const router = express.Router();

router.use(authenticate);
router.get("/open", openOrders);
router.get("/book", orderBook);
router.get("/:orderId", orderDetails);
router.post("/buy", createBuy);
router.post("/sell", createSell);
router.delete("/:orderId", cancel);
router.patch("/:orderId/cancel", cancel);

module.exports = router;