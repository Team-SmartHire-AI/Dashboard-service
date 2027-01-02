import { generateKeyPairSync, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import { jwtVerify } from "jose";
import { test, expect, vi } from "vitest";
import { CandidateDashboard } from "../../src/application/use-cases/candidate-dashboard.use-case";
import type { Stored } from "../../src/domain/repositories/dashboard.repository";
import { IdentityReader, ActivityReader } from "../../src/infrastructure/clients/dashboard.client";
import type { Snapshot } from "../../src/domain/entities/dashboard.entity";

test("live identity precedes parallel reads, cached access and account denial", async () => {
  const id = randomUUID();
  const bearer = "Bearer " + randomUUID();
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  let active = true;
  let accounts = 0;
  const calls: string[] = [];
  let release!: () => void;
  const both = new Promise<void>((resolve) => {
    release = resolve;
  });
  const upstream = createServer(async (req, res) => {
    if (req.url === "/api/v1/candidate/me") {
      accounts++;
      if (!active || req.headers.authorization !== bearer) {
        res.writeHead(403).end();
        return;
      }
      res.end(
        JSON.stringify({
          success: true,
          data: { user: { id, name: "Candidate", role: "CANDIDATE", status: "ACTIVE" } }
        })
      );
      return;
    }
    const jobs = req.url === "/api/v1/me/recruitment";
    const audience = jobs ? "recruitment-service" : "interview-service";
    try {
      const { payload } = await jwtVerify(req.headers.authorization!.slice(7), publicKey, {
        issuer: "smarthire-dashboard-service",
        subject: id,
        audience,
        typ: "dashboard+jwt",
        algorithms: ["EdDSA"]
      });
      expect(payload.exp! - payload.iat!).toBe(30);
    } catch {
      res.writeHead(401).end();
      return;
    }
    calls.push(audience);
    if (calls.length === 2) release();
    await both;
    res.end(
      JSON.stringify({
        success: true,
        data: { candidate_id: id, ...(jobs ? { jobs: [], applications: [] } : { interviews: [] }) }
      })
    );
  });
  upstream.listen(0, "127.0.0.1");
  await once(upstream, "listening");
  const address = upstream.address();
  if (!address || typeof address === "string") throw Error();
  const origin = "http://127.0.0.1:" + address.port;
  const config = {
    IDENTITY_SERVICE_URL: origin,
    RECRUITER_SERVICE_URL: origin,
    INTERVIEW_SERVICE_URL: origin,
    DASHBOARD_TIMEOUT_MS: 1500,
    DASHBOARD_TOKEN_TTL_SECONDS: 30,
    DASHBOARD_PRIVATE_KEY: privateKey.export({ format: "der", type: "pkcs8" }).toString("base64")
  };
  let saved: Stored | null = null;
  const model = {
    find: vi.fn(async () => saved),
    save: async (_id: string, data: Snapshot) => {
      saved = { data, observed: {}, fresh: true, revision: 1 };
      return true;
    }
  };
  const dashboard = new CandidateDashboard(
    new IdentityReader(config),
    new ActivityReader(config),
    model
  );
  try {
    const first = await dashboard.load(bearer, randomUUID());
    expect(first).toMatchObject({ jobs: [], applications: [], interviews: [] });
    expect(await dashboard.load(bearer, randomUUID())).toEqual(first);
    active = false;
    await expect(dashboard.load(bearer, randomUUID())).rejects.toMatchObject({ status: 403 });
    expect(accounts).toBe(3);
    expect(calls).toHaveLength(2);
    expect(model.find).toHaveBeenCalledTimes(2);
  } finally {
    release();
    upstream.close();
    upstream.closeAllConnections();
  }
});

test("partial responses stay available without replacing the complete projection", async () => {
  const save = vi.fn();
  const dashboard = new CandidateDashboard(
    {
      current: async () => ({
        id: randomUUID(),
        name: "Candidate",
        role: "CANDIDATE",
        status: "ACTIVE"
      })
    },
    { load: async () => ({ jobs: [], applications: [], interviews: null }) },
    { find: async () => null, save }
  );
  expect((await dashboard.load("Bearer " + randomUUID(), randomUUID())).interviews).toBeNull();
  expect(save).toHaveBeenCalledTimes(1);
});

test("only recent failed sections are restored and labeled", async () => {
  const at = Date.now() - 500;
  const dashboard = new CandidateDashboard(
    {
      current: async () => ({
        id: randomUUID(),
        name: "Candidate",
        role: "CANDIDATE",
        status: "ACTIVE"
      })
    },
    { load: async () => ({ jobs: [], applications: null, interviews: null }) },
    {
      find: async () => ({
        data: { jobs: [], applications: [], interviews: [] },
        observed: { interviews: at, applications: at - 60000 },
        revision: 1,
        fresh: false
      }),
      save: async () => true
    },
    30000
  );
  expect(await dashboard.load("Bearer " + randomUUID(), randomUUID())).toMatchObject({
    jobs: [],
    applications: null,
    interviews: [],
    stale: { interviews: new Date(at).toISOString() }
  });
});
