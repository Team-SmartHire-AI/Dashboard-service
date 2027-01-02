import { ERROR_CODES } from "../../shared/constants/error-codes.constants";
import { DashboardMessage } from "../../shared/messages/dashboard.messages";
import type { ErrorRequestHandler } from "express";
import { DashboardError } from "../../shared/errors/app.error";
import { ApiResponse } from "../../shared/responses/api-response";
export const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);
  const failure =
    error instanceof DashboardError
      ? error
      : new DashboardError(500, ERROR_CODES.INTERNAL_ERROR, DashboardMessage.UNAVAILABLE);
  res.status(failure.status).json(ApiResponse.error(failure.message, failure.code));
};
