import { createPrivateKey, randomUUID } from "node:crypto";
import { SignJWT } from "jose";

export class DashboardSigner {
  private readonly key;
  constructor(encoded: string) {
    this.key = createPrivateKey({
      key: Buffer.from(encoded, "base64"),
      format: "der",
      type: "pkcs8"
    });
  }

  async bearer(id: string, audience: "recruitment-service" | "interview-service") {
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
      .setIssuedAt()
      .setExpirationTime("5s")
      .sign(this.key);
    return "Bearer " + token;
  }
}
