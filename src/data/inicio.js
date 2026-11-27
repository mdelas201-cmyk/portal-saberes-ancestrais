// Conteúdo editável da seção inicial do portal. A persistência é feita no Supabase.
const supabase = require('./supabase');

const PADRAO = {
  id: 'principal',
  titulo: 'História e Território',
  texto1: 'Localizada no município de Normandia, em Roraima, na região da Raposa Serra do Sol, a Comunidade Indígena Raposa I é lar para o povo Macuxi, um dos povos tradicionais que habita o solo brasileiro há gerações. A comunidade preserva seu modo de vida ancestral, mantendo vivos rituais sagrados fundamentais, como a tradicional dança Parixara e os rituais de defumação.',
  texto2: 'Pioneira no turismo de base comunitária na região, a comunidade abriu suas portas a partir de 2019 com o apoio de órgãos oficiais como a FUNAI e o DETUR-RR, unindo a geração de renda alternativa à conservação de sua sociobiodiversidade e práticas seculares.',
  fotos: [
    { url: 'https://images.unsplash.com/photo-1509316975850-ff9c5deb0cd9?auto=format&fit=crop&w=900&q=80', legenda: 'Lavrado, serras e memória viva do povo Macuxi.' },
    { url: 'https://images.unsplash.com/photo-1448375240586-882707db888b?auto=format&fit=crop&w=900&q=80', legenda: 'Trilhas e conservação da sociobiodiversidade local.' },
    { url: 'https://images.unsplash.com/photo-1518495973542-4542c06a5843?auto=format&fit=crop&w=900&q=80', legenda: 'Respeito às águas, matas e ciclos da natureza.' },
  ],
};

function normalizar(row) {
  return {
    id: 'principal',
    titulo: row.titulo || PADRAO.titulo,
    texto1: row.texto_1 || '',
    texto2: row.texto_2 || '',
    fotos: Array.isArray(row.fotos) && row.fotos.length ? row.fotos : PADRAO.fotos,
  };
}

async function obter() {
  if (!supabase.enabled()) return PADRAO;
  const rows = await supabase.request('conteudo_inicio?id=eq.principal&select=*&limit=1');
  return rows && rows[0] ? normalizar(rows[0]) : PADRAO;
}

async function salvar(dados) {
  if (!supabase.enabled()) {
    const e = new Error('Configure o Supabase para salvar o conteúdo da página inicial.');
    e.status = 503;
    throw e;
  }
  const rows = await supabase.request('conteudo_inicio?on_conflict=id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify({
      id: 'principal',
      titulo: dados.titulo,
      texto_1: dados.texto1,
      texto_2: dados.texto2,
      fotos: dados.fotos,
      updated_at: new Date().toISOString(),
    }),
  });
  return rows && rows[0] ? normalizar(rows[0]) : dados;
}

module.exports = { PADRAO, obter, salvar };
