export const errorHandler = (err, req, res, next) => {
  let status = err.statusCode || 500;
  let message = err.message;

  if (err.name === "CastError") {
    status = 400;
    message = "Invalid ID";
  } else if (err.name === "ValidationError") {
    status = 400;
    message = Object.values(err.errors).map(e => e.message).join(", ");
  } else if (err.name === "VersionError") {
    status = 409;
    message = "Someone else just changed this. Please try again.";
  } else if (err.code === 11000) {
    status = 409;
    message = "Duplicate value";
  }

  if (status === 500) {
    console.error(err);
    message = "Internal server error";
  }

  res.status(status).json({ success: false, message });
};
