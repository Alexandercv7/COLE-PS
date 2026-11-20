import { describe, expect, it } from "vitest";
import { cifrarSecreto, descifrarSecreto } from "../src/lib/secretos";

describe("cifrado de API Keys", () => {
  it("cifra y descifra sin exponer el valor", async () => {
    const cifrado = await cifrarSecreto("sk-demo-1234567890", "secreto-de-pruebas");
    expect(cifrado).not.toContain("sk-demo");
    await expect(descifrarSecreto(cifrado, "secreto-de-pruebas")).resolves.toBe("sk-demo-1234567890");
  });

  it("no descifra con otro secreto", async () => {
    const cifrado = await cifrarSecreto("sk-demo-1234567890", "secreto-de-pruebas");
    await expect(descifrarSecreto(cifrado, "otro-secreto")).rejects.toThrow();
  });
});
