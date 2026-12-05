import { useState } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { rutaInicial } from "./permisos";
import { guardarSesion, leerSesion, type Sesion } from "./api";
import Layout from "./Layout";
import Login from "./pages/Login";
import Estudiantes from "./pages/Estudiantes";
import EstudianteForm from "./pages/EstudianteForm";
import Aulas from "./pages/Aulas";
import Auditoria from "./pages/Auditoria";
import Migracion from "./pages/Migracion";
import Dashboard from "./pages/Dashboard";
import Pagos from "./pages/Pagos";
import Deudas from "./pages/Deudas";
import Asistente from "./pages/Asistente";
import Usuarios from "./pages/Usuarios";
import Estructura from "./pages/Estructura";
import CambiarClave from "./pages/CambiarClave";

export default function App() {
  const [sesion, setSesion] = useState(leerSesion());
  const entrar = (s: Sesion) => { guardarSesion(s); setSesion(s); };
  const salir = () => { guardarSesion(null); setSesion(null); };

  if (!sesion) return (
    <Routes>
      <Route path="/login" element={<Login onEntrar={entrar} />} />
      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  );
  if (sesion.debeCambiarClave) return <CambiarClave usuario={sesion.usuario} onListo={entrar} onSalir={salir} />;
  return (
    <Routes>
      <Route element={<Layout usuario={sesion.usuario} onSalir={salir} />}>
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/estudiantes" element={<Estudiantes usuario={sesion.usuario} />} />
        <Route path="/estudiantes/nuevo" element={<EstudianteForm usuario={sesion.usuario} />} />
        <Route path="/estudiantes/:id" element={<EstudianteForm usuario={sesion.usuario} />} />
        <Route path="/aulas" element={<Aulas />} />
        <Route path="/pagos" element={<Pagos usuario={sesion.usuario} />} />
        <Route path="/deudas" element={<Deudas />} />
        <Route path="/asistente" element={<Asistente usuario={sesion.usuario} />} />
        <Route path="/estructura" element={<Estructura />} />
        <Route path="/usuarios" element={<Usuarios usuario={sesion.usuario} />} />
        <Route path="/auditoria" element={<Auditoria />} />
        <Route path="/migracion" element={<Migracion />} />
        <Route path="*" element={<Navigate to={rutaInicial(sesion.usuario.rol)} replace />} />
      </Route>
    </Routes>
  );
}
