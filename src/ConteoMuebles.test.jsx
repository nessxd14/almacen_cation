// @vitest-environment happy-dom
import { it, expect, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
vi.mock('./supabaseClient',()=>({supabase:{rpc:vi.fn(async()=>({data:[{asignacion_id:1,producto_id:2,nombre:'Lapiz',mueble:'A',codigo:'A-1-1',cantidad:0,total_sistema:-3,antiguo:true,contado_en:'2026-12-01',anterior_cantidad:4,actor_nombre:'Rita',movimientos_posteriores:true}]}))}}));
import { supabase } from './supabaseClient';
import ConteoMuebles from './ConteoMuebles';
import { resumenConteos } from './gemelo/tienda/prioridadConteo';
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
it('suma cero y excluye vacios de la cobertura',()=>{expect(resumenConteos([{cantidad:0},{cantidad:null}])).toEqual({suma:0,contados:1,total:2});});
it('muestra recuento, antiguo, movimiento y sistema firmado a 360px',async()=>{const el=document.createElement('div');el.style.width='360px';document.body.append(el);const root=createRoot(el);await act(async()=>root.render(<ConteoMuebles/>));expect(el.textContent).toContain('RECONTADO');expect(el.textContent).toContain('(antes 4)');expect(el.textContent).toContain('Antiguo');expect(el.textContent).toContain('Hubo movimientos');expect(el.textContent).toContain('sistema: -3');await act(async()=>root.unmount());el.remove();});

async function pintar(props={}) {
 const el=document.createElement('div'),root=createRoot(el);
 await act(async()=>root.render(<ConteoMuebles {...props}/>));
 return {el, cerrar:async()=>act(async()=>root.unmount())};
}
it('ubica sin duplicar nombre y muestra cobertura parcial con cero',async()=>{
 supabase.rpc.mockResolvedValueOnce({data:[{asignacion_id:1,producto_id:2,nombre:'Lapiz',mueble:'B',codigo:'B-5-1',cantidad:0,contado_en:'2026-12-01',actor_nombre:'Rita'},{asignacion_id:2,producto_id:2,nombre:'Lapiz',mueble:'Mueble C',codigo:'C-1-1',cantidad:null}]});
 const {el,cerrar}=await pintar({productoId:2,mostrarSistema:false});
 for(const t of ['D\u00f3nde est\u00e1 en la Tienda','Mueble B \u00b7 posici\u00f3n B-5-1','Mueble C \u00b7 posici\u00f3n C-1-1','0 \u00b7 contado','Sin contar','Suma parcial','1 de 2 lugares','El ajuste requiere todos los lugares vigentes'])expect(el.textContent).toContain(t);
 expect(el.textContent).not.toContain('Lapiz');expect(el.textContent).not.toContain('Total Tienda');await cerrar();
});
it('distingue carga, error y producto sin ubicaciones',async()=>{
 let resolver;supabase.rpc.mockReturnValueOnce(new Promise(r=>{resolver=r;}));
 const {el,cerrar}=await pintar();expect(el.textContent).toContain('Cargando lugares');expect(el.textContent).not.toContain('ning\u00fan mueble');
 await act(async()=>resolver({error:{message:'No se pudo leer'}}));expect(el.textContent).toContain('No se pudo leer');expect(el.textContent).not.toContain('ning\u00fan mueble');await cerrar();
 supabase.rpc.mockResolvedValueOnce({data:[]});const vacio=await pintar();expect(vacio.el.textContent).toContain('Este producto no est\u00e1 ubicado en ning\u00fan mueble');await vacio.cerrar();
});

it('el buscador de la secci?n filtra productos y deja la ficha sin buscador',async()=>{
 const {el,cerrar}=await pintar({buscable:true});
 const input=el.querySelector('input[type="search"]');
 await act(async()=>{Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(input,'inexistente');input.dispatchEvent(new Event('input',{bubbles:true}));});
 expect(el.textContent).toContain('Sin coincidencias.');expect(el.querySelector('article')).toBeNull();
 await cerrar();
 const ficha=await pintar({productoId:2});expect(ficha.el.querySelector('input[type="search"]')).toBeNull();await ficha.cerrar();
});

it('ofrece confirmar cifras del servidor y comunica el ajuste',async()=>{
 supabase.rpc.mockResolvedValueOnce({data:[{asignacion_id:1,producto_id:2,nombre:'Lapiz',mueble:'A',codigo:'A-1',cantidad:0,puede_contar:true}]});
 const {el,cerrar}=await pintar({editable:true});
 supabase.rpc.mockResolvedValueOnce({data:{estado:'CONFIRMAR',sistema:8,contado:0,revision:17}});
 await act(async()=>[...el.querySelectorAll('button')].find(b=>b.textContent==='Revisar total contado').click());
 expect(el.textContent).toContain('El sistema dice 8 y contaste 0.');
 expect(el.textContent).toContain('No actualizar');
 supabase.rpc.mockResolvedValueOnce({data:{estado:'CONFIRMADO',contado:0}});
 await act(async()=>[...el.querySelectorAll('button')].find(b=>b.textContent==='Confirmar').click());
 expect(supabase.rpc).toHaveBeenCalledWith('tienda_conteo_mueble_revisar',{p_producto:2,p_revision:17});
 expect(el.textContent).toContain('Stock actualizado a 0');await cerrar();
});
