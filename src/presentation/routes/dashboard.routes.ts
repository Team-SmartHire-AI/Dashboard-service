import { API_ROUTES } from "../../shared/constants/routes.constants";
import { Router } from "express";
import type { DashboardController } from "../controllers/dashboard.controller";
export function createDashboardRoutes(controller: DashboardController) {
  return Router().get(API_ROUTES.ROOT, controller.get);
}
