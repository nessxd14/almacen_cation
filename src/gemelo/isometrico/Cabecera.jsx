import { useEffect, useRef } from "react";
import { ArrowLeft, Ellipsis, PanelLeft, PanelLeftClose } from "lucide-react";
import { Boton } from "../ui";
import { BotonActividad } from "../ActividadSesion";
import Menu from "./Menu";
import "./gemelo.css";

export default function Cabecera({ pantalla, selector, usuario, tienda, busqueda, acciones, opciones, nota }) {
  const buscador = useRef(null);
  useEffect(() => {
    function buscar(e) {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      if (e.target?.closest?.("input,textarea,select,[contenteditable]") || document.querySelector("dialog[open]")) return;
      e.preventDefault();
      buscador.current?.querySelector("input")?.focus();
    }
    document.addEventListener("keydown", buscar);
    return () => document.removeEventListener("keydown", buscar);
  }, []);
  const iniciales = usuario?.nombre?.trim().split(/\s+/).slice(0, 2).map(p => p[0]).join("").toUpperCase();
  const etiqueta = pantalla.activa ? "Mostrar de nuevo el menú lateral de Almacén" : "Ocultar el menú lateral de Almacén";
  return <>
    <header className="gd-cabecera">
      <div className="gd-marca">
        <svg width="34" height="36" viewBox="0 0 34 36" aria-hidden="true">
          <path fill="#578aff" d="M1 9 17 0l16 9-16 9Z"/>
          <path fill="#214bcd" d="M1 12 16 21v15L1 27Z"/>
          <path fill="#205cf8" d="M19 21 33 12v6l-9 5v4l9-5v5L19 36Z"/>
        </svg>CATION
      </div>
      {selector}
      <div className="gd-busqueda" ref={buscador}>{busqueda}</div>
      {iniciales && <span className="gd-avatar" title={usuario.nombre}>{iniciales}</span>}
    </header>
    <div className="gd-titulo">
      <h1>Gemelo digital<span className="sr-only"> · {tienda ? "Tienda" : "Almacén"}</span></h1>
      <span className="gd-nota">{nota}</span>
      <div className="gd-acciones">{acciones}
        <Menu etiqueta="Más opciones del gemelo" titulo={<Ellipsis size={19} />}>
          {opciones}
          <BotonActividad />
          {pantalla.disponible && <Boton title={etiqueta} aria-label={etiqueta} onClick={pantalla.alternar}>
            {pantalla.activa ? <PanelLeft size={16} /> : <PanelLeftClose size={16} />}{pantalla.textoMenu}
          </Boton>}
          {pantalla.activa && <Boton onClick={pantalla.volver}><ArrowLeft size={16} />Almacén</Boton>}
        </Menu>
      </div>
    </div>
  </>;
}
