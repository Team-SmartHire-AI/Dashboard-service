import { createPrivateKey, randomUUID } from "node:crypto";
import { SignJWT } from "jose";

export class DashboardSigner {
  private readonly key;
  constructor(
    encoded: string,
    private readonly ttlSeconds: number
  ) {
    this.key = createPrivateKey({
      key: Buffer.from(encoded, "base64"),
      format: "der",
      type: "pkcs8"
    });
  }

  async bearer(id: string, audience: "recruitment-service" | "interview-service") {
    const issuedAt = Math.floor(Date.now() / 1000);
    const token = await new SignJWT({
      role: "CANDIDATE",
      status: "ACTIVE",
      scope: "dashboard:read"
    })
      .setProtectedHeader({ alg: "EdDSA", typ: "dashboard+jwt" })
      .setIssuer("smarthire-dashboard-service")
      .setAudience(audience)
      .setSubject(id)
      .setJti(randomUUID())
      .setIssuedAt(issuedAt)
      .setExpirationTime(issuedAt + this.ttlSeconds)
      .sign(this.key);
    return "Bearer " + token;
  }
}
