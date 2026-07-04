const AppError = require("../utils/AppError");
const { verifyToken } = require("../utils/jwt");

function authenticate(req, res, next) {
  const authorizationHeader = req.headers.authorization || "";
  const [scheme, token] = authorizationHeader.split(" ");

  if (scheme !== "Bearer" || !token) {
    return next(new AppError(401, "Missing or invalid authorization token"));
  }

  try {
    req.user = verifyToken(token);
    return next();
  } catch (error) {
    return next(new AppError(401, "Invalid or expired token"));
  }
}

function requireRole(...roles) {
  return function roleGuard(req, res, next) {
    if (!req.user) {
      return next(new AppError(401, "Unauthorized"));
    }

    if (!roles.includes(req.user.role)) {
      return next(new AppError(403, "Forbidden"));
    }

    return next();
  };
}

function requireSelfOrAdmin(paramKey = "userId") {
  return function ownershipGuard(req, res, next) {
    if (!req.user) {
      return next(new AppError(401, "Unauthorized"));
    }

    if (req.user.role === "ADMIN") {
      return next();
    }

    const targetId = Number(req.params[paramKey] || req.body[paramKey] || req.query[paramKey]);
    if (Number(req.user.id) !== targetId) {
      return next(new AppError(403, "You can only access your own resources"));
    }

    return next();
  };
}

module.exports = {
  authenticate,
  requireRole,
  requireSelfOrAdmin,
};