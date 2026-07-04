const express = require("express");
const { balance, deposit, withdraw } = require("../controllers/walletController");
const { authenticate } = require("../middleware/authMiddleware");

const router = express.Router();

router.use(authenticate);
router.get("/:walletId", balance);
router.post("/deposit", deposit);
router.post("/withdraw", withdraw);

module.exports = router;