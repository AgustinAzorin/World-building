-- En Supabase todo lo que esté en "public" se expone por su API (PostgREST) con la clave anónima.
-- RLS activado y sin políticas = la API pública no ve nada. El servidor se conecta con el rol
-- dueño de las tablas, que no queda sujeto a RLS.
ALTER TABLE profiles            ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions            ENABLE ROW LEVEL SECURITY;
ALTER TABLE login_attempts      ENABLE ROW LEVEL SECURITY;
ALTER TABLE characters          ENABLE ROW LEVEL SECURITY;
ALTER TABLE character_art       ENABLE ROW LEVEL SECURITY;
ALTER TABLE character_portraits ENABLE ROW LEVEL SECURITY;
ALTER TABLE settings            ENABLE ROW LEVEL SECURITY;
ALTER TABLE schema_migrations   ENABLE ROW LEVEL SECURITY;
