-- RNF-05 / REQ-06: el aforo se protege en la base de datos.
-- Aforo 20 por aula; 2 vacantes reservadas (Ley N.° 32289) y el resto regulares.
-- Solo las matrículas CONFIRMADAS ocupan vacante. El bloqueo de la fila del aula
-- serializa confirmaciones simultáneas.
CREATE OR REPLACE FUNCTION validar_aforo_matricula() RETURNS trigger AS $$
DECLARE
  v_aforo integer;
  v_reserva integer;
  v_regulares integer;
  v_reservadas integer;
BEGIN
  IF NEW.estado <> 'CONFIRMADA' THEN
    RETURN NEW;
  END IF;

  SELECT aforo, reserva_ley_32289 INTO v_aforo, v_reserva
    FROM aulas WHERE id = NEW.aula_id FOR UPDATE;

  SELECT
    COUNT(*) FILTER (WHERE NOT vacante_reservada),
    COUNT(*) FILTER (WHERE vacante_reservada)
  INTO v_regulares, v_reservadas
  FROM matriculas
  WHERE aula_id = NEW.aula_id AND anio = NEW.anio AND estado = 'CONFIRMADA'
    AND id IS DISTINCT FROM NEW.id;

  IF v_regulares + v_reservadas >= v_aforo THEN
    RAISE EXCEPTION 'AFORO_COMPLETO: el aula alcanzó su aforo de %', v_aforo USING ERRCODE = 'P0001';
  END IF;
  IF NEW.vacante_reservada AND v_reservadas >= v_reserva THEN
    RAISE EXCEPTION 'AFORO_RESERVA_COMPLETA: las % vacantes reservadas están ocupadas', v_reserva USING ERRCODE = 'P0001';
  END IF;
  IF NOT NEW.vacante_reservada AND v_regulares >= v_aforo - v_reserva THEN
    RAISE EXCEPTION 'AFORO_REGULAR_COMPLETO: solo quedan vacantes reservadas (Ley N.° 32289)' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
DROP TRIGGER IF EXISTS trg_validar_aforo ON matriculas;
--> statement-breakpoint
CREATE TRIGGER trg_validar_aforo
  BEFORE INSERT OR UPDATE ON matriculas
  FOR EACH ROW EXECUTE FUNCTION validar_aforo_matricula();
