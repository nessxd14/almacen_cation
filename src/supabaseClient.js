import { createClient } from '@supabase/supabase-js';
import { fetchConAvisoCatalogo } from './lib/catalogoEscrituras';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    'Faltan las variables de entorno VITE_SUPABASE_URL y/o VITE_SUPABASE_ANON_KEY. Configuralas en .env (ver .env.example).'
  );
}

// Successful catalog writes trigger a local catalog sync (lib/catalogoEscrituras.js).
export const supabase = createClient(supabaseUrl, supabaseAnonKey, { global: { fetch: fetchConAvisoCatalogo() } });