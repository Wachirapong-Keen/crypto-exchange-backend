const express = require("express");
const http = require("http");
const userRoutes = require("./routes/userRoutes");
const walletRoutes = require("./routes/walletRoutes");
const orderRoutes = require("./routes/orderRoutes");
const tradeRoutes = require("./routes/tradeRoutes");
const AppError = require("./utils/AppError");
const initializeSocket = require("./socket");

const app = express();
const server = http.createServer(app);

app.use(express.json());

app.get("/health", (req, res) => {
	res.json({ success: true, message: "Crypto exchange API is running" });
});

app.use("/api/users", userRoutes);
app.use("/api/wallets", walletRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/trades", tradeRoutes);

app.use((req, res, next) => {
	next(new AppError(404, `Route not found: ${req.originalUrl}`));
});

app.use((error, req, res, next) => {
	const statusCode = error.statusCode || 500;
	res.status(statusCode).json({
		success: false,
		message: error.message || "Internal Server Error",
	});
});

const port = process.env.PORT || 3000;

if (require.main === module) {
	initializeSocket(server);
	server.listen(port, () => {
		console.log(`Server listening on port ${port}`);
		console.log(`Health check: http://localhost:${port}/health`);
	});
}

module.exports = app;
