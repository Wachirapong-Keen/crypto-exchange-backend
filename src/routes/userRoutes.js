const express = require("express");
const { register, me, profile, history } = require("../controllers/userController");
const { authenticate, requireSelfOrAdmin } = require("../middleware/authMiddleware");
const { login } = require("../controllers/authController");

const router = express.Router();

router.post("/register", register);
router.post("/login", login);
router.use(authenticate);
router.get("/me", me);
router.get("/:userId", requireSelfOrAdmin("userId"), profile);
router.get("/:userId/transactions", requireSelfOrAdmin("userId"), history);

module.exports = router;