import { describe, expect, it } from "vitest";
import {
  calcularDescuento, decidirVacante, descuentoHermanos, descuentoMatricula, descuentoPension,
  documentosObligatorios, evaluarConfirmacion, generarEstadoCuenta,
  tipoMatriculaPorFecha, totalEstadoCuenta, totalPensiones,
} from "../src/lib/rules";

describe("RN-03 plazos de matrícula", () => {
  it("regular del 01/12/2026 al 20/01/2027", () => {
    expect(tipoMatriculaPorFecha("2026-12-01")).toBe("REGULAR");
    expect(tipoMatriculaPorFecha("2027-01-20")).toBe("REGULAR");
  });
  it("extemporánea del 21 al 30/01/2027", () => {
    expect(tipoMatriculaPorFecha("2027-01-21")).toBe("EXTEMPORANEA");
    expect(tipoMatriculaPorFecha("2027-01-30")).toBe("EXTEMPORANEA");
  });
  it("fuera de plazo antes y después", () => {
    expect(tipoMatriculaPorFecha("2026-11-30")).toBeNull();
    expect(tipoMatriculaPorFecha("2027-01-31")).toBeNull();
  });
});

describe("REQ-06 aforo y reserva Ley N.° 32289", () => {
  const aula = (regulares: number, reservadas: number) => ({ aforo: 20, reserva: 2, regulares, reservadas });
  it("admite hasta 18 regulares", () => {
    expect(decidirVacante(aula(17, 0), false)).toEqual({ ok: true, vacanteReservada: false });
    expect(decidirVacante(aula(18, 0), false).ok).toBe(false);
  });
  it("las 2 vacantes reservadas solo las usa quien las solicita", () => {
    expect(decidirVacante(aula(18, 0), true)).toEqual({ ok: true, vacanteReservada: true });
    expect(decidirVacante(aula(18, 2), true).ok).toBe(false);
  });
  it("impide el estudiante número 21", () => {
    expect(decidirVacante(aula(18, 2), false).ok).toBe(false);
    expect(decidirVacante(aula(17, 3), false).ok).toBe(false);
  });
});

describe("REQ-05 checklist configurable", () => {
  it("antiguo: solo documentos base", () => {
    expect(documentosObligatorios({ condicion: "ANTIGUO", procedeOtraIe: false, solicitaVacanteReservada: false })).toEqual(["DNI", "PARTIDA_NACIMIENTO", "FICHA_SIAGIE"]);
  });
  it("nuevo de otra I.E. con vacante reservada exige todos", () => {
    expect(documentosObligatorios({ condicion: "NUEVO", procedeOtraIe: true, solicitaVacanteReservada: true })).toHaveLength(7);
  });
  it("bloquea antiguo con deuda 2026 y fuera de plazo", () => {
    const r = evaluarConfirmacion({
      condicion: "ANTIGUO", procedeOtraIe: false, solicitaVacanteReservada: false, fecha: "2026-11-07",
      documentosPresentes: { DNI: true, PARTIDA_NACIMIENTO: true, FICHA_SIAGIE: true }, deuda2026: 100,
      ocupacion: { aforo: 20, reserva: 2, regulares: 0, reservadas: 0 },
    });
    expect(r.bloqueos.map((b) => b.codigo).sort()).toEqual(["DEUDA_2026", "FUERA_DE_PLAZO"]);
  });
});

describe("REQ-07 estado de cuenta", () => {
  const items = generarEstadoCuenta("REGULAR");
  it("matrícula, 10 cuotas y Pack de Módulos", () => {
    expect(items).toHaveLength(12);
    expect(items.filter((i) => i.concepto === "CUOTA")).toHaveLength(10);
  });
  it("cuotas 1–9 vencen fin de mes de marzo a noviembre y la 10 el 17/12/2027", () => {
    const c = items.filter((i) => i.concepto === "CUOTA").map((i) => i.vencimiento);
    expect(c[0]).toBe("2027-03-31");
    expect(c[1]).toBe("2027-04-30");
    expect(c[8]).toBe("2027-11-30");
    expect(c[9]).toBe("2027-12-17");
  });
  it("Pack de Módulos vence el 01/03/2027", () => {
    expect(items.find((i) => i.concepto === "PACK_MODULOS")).toMatchObject({ vencimiento: "2027-03-01", montoBase: 450 });
  });
  it("montos: pensiones 2,800 y matrícula 280 aparte", () => {
    expect(totalPensiones(items)).toBe(2800);
    expect(totalEstadoCuenta(items)).toBe(2800 + 280 + 450);
  });
});

describe("REQ-09 descuentos no acumulables", () => {
  it("matrícula: 50 % hasta el 10/12/2026 y S/ 50 hasta el 10/01/2027", () => {
    expect(descuentoMatricula("2026-12-05")).toMatchObject({ monto: 140, porcentaje: 50 });
    expect(descuentoMatricula("2026-12-20")).toMatchObject({ monto: 50, porcentaje: null });
    expect(descuentoMatricula("2027-01-11").monto).toBe(0);
  });

  it("pensión: S/ 20 para antiguo matriculado hasta el 10/12/2026 y S/ 10 para el resto", () => {
    expect(descuentoPension("2027-03-05", "ANTIGUO", "2026-12-05").monto).toBe(20);
    expect(descuentoPension("2027-03-05", "ANTIGUO", "2026-12-15").monto).toBe(10);
    expect(descuentoPension("2027-03-05", "NUEVO", "2026-12-05").monto).toBe(10);
    expect(descuentoPension("2027-03-15", "ANTIGUO", "2026-12-05").monto).toBe(0);
  });

  it("hermanos: 20 % con 2 y 50 % con 3 o más", () => {
    expect(descuentoHermanos(2, 280).monto).toBe(56);
    expect(descuentoHermanos(3, 280).monto).toBe(140);
    expect(descuentoHermanos(1, 280).monto).toBe(0);
  });

  it("aplica el mayor beneficio y no la suma", () => {
    const r = calcularDescuento({
      concepto: "CUOTA", montoBase: 280, fechaPago: "2027-03-05",
      fechaMatricula: "2026-12-05", condicion: "ANTIGUO", hermanos: 3,
    });
    expect(r.tipo).toBe("HERMANOS");
    expect(r.monto).toBe(140);
    const s = calcularDescuento({
      concepto: "CUOTA", montoBase: 280, fechaPago: "2027-03-05",
      fechaMatricula: "2026-12-05", condicion: "ANTIGUO", hermanos: 2,
    });
    expect(s.tipo).toBe("HERMANOS");
    expect(s.monto).toBe(56);
  });
});
