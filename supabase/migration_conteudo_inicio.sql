-- Execute no Supabase: SQL Editor > New query > cole e clique em Run.
-- Cria o armazenamento do texto e das fotos editáveis da seção Início.
create table if not exists public.conteudo_inicio (
  id text primary key check (id = 'principal'),
  titulo text not null,
  texto_1 text not null,
  texto_2 text not null,
  fotos jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.conteudo_inicio enable row level security;
