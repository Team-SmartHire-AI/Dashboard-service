import { API_ROUTES } from "./shared/constants/routes.constants";
import express from "express";
import type { CandidateDashboard } from "./application/use-cases/candidate-dashboard.use-case";
import { DashboardController } from "./presentation/controllers/dashboard.controller";
import { createDashboardRoutes } from "./presentation/routes/dashboard.routes";
import { errorHandler } from "./presentation/middlewares/error.middleware";
export function createApp(
  dashboard: Pick<CandidateDashboard, "load">,
  ready: () => Promise<{ broker: boolean; database: boolean }>,
  brokerReady: () => boolean
) {
  const app = express();
  app.disable("x-powered-by");
  app.get(API_ROUTES.HEALTH, (_req, res) => {
    res.json({ status: "UP", service: "dashboard-service" });
  });
  app.get(API_ROUTES.READY, async (_req, res) => {
    const dependencies = await ready();
    res.status(dependencies.database ? 200 : 503).json({
      ready: dependencies.database,
      degraded: !dependencies.broker || !dependencies.database,
      ...dependencies
    });
  });
  app.use(
    API_ROUTES.DASHBOARD,
    createDashboardRoutes(new DashboardController(dashboard, brokerReady))
  );
  app.use(errorHandler);
  return app;
}
