const express = require("express");
const { history } = require("../controllers/tradeController");
const { authenticate } = require("../middleware/authMiddleware");

const router = express.Router();

router.use(authenticate);
router.get("/", history);
router.get("/:userId", history);

module.exports = router;