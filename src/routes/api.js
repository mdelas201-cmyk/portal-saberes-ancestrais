const express = require('express');
const router = express.Router();
const { entities, gastronomia, oficinas } = require('../data/mockData');
const { saveBooking } = require('../data/store');
const cards = require('../data/cards');
const inicio = require('../data/inicio');
const supabase = require('../data/supabase');
const auth = require('../auth');

// Se o gestor já editou a categoria, devolve os cards do banco; senão, os padrões.
async function responder(res, categoria, padrao) {
  res.set('Cache-Control', 'no-store');
  try {
    const doBanco = await cards.listCards(categoria);
    return res.json(doBanco.length > 0 ? doBanco : padrao);
  } catch (err) {
    console.error('Erro ao listar cards:', err);
    return res.json(padrao);
  }
}

router.get('/entities', (req, res) => {
  const { category } = req.query;
  const padrao =
    category && category !== 'todos'
      ? entities.filter((e) => e.cat === category)
      : entities;
  return responder(res, 'entidades', padrao);
});

router.get('/gastronomia', (req, res) => responder(res, 'gastronomia', gastronomia));

router.get('/oficinas', (req, res) => responder(res, 'oficinas', oficinas));

router.get('/inicio', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    res.json(await inicio.obter());
  } catch (err) {
    console.error('Erro ao carregar conteúdo inicial:', err);
    res.json(inicio.PADRAO);
  }
});

router.post('/bookings', auth.requireUser, async (req, res) => {
  const { nome, contato, data, pessoas, experiencia, restricoes } = req.body || {};

  if (!nome || !contato || !data) {
    return res
      .status(400)
      .json({ message: 'Informe nome, contato e data desejada.' });
  }

  try {
    const agendamento = await saveBooking({
      nome: String(nome).trim().slice(0, 120),
      contato: String(contato).trim().slice(0, 120),
      data: String(data).slice(0, 10),
      pessoas: Math.min(Math.max(Number(pessoas) || 1, 1), 100),
      experiencia: String(experiencia || '').slice(0, 80),
      restricoes: String(restricoes || '').slice(0, 500),
      usuarioId: idDaConta(req),
    });

    res.status(201).json({
      message: 'Agendamento pré-registrado com sucesso!',
      agendamento,
    });
  } catch (err) {
    console.error('Erro ao salvar agendamento:', err);
    res
      .status(500)
      .json({ message: 'Não foi possível registrar o agendamento agora.' });
  }
});

// ===== Chat do agendamento (visitante logado) =====
// Cada pedido fica ligado à conta de quem o criou (bookings.usuario_id), então o visitante
// vê seus agendamentos e conversas sem precisar guardar número nem contato.
// As mensagens ficam em mensagens_agendamento (as mesmas que o gestor vê em /admin.html).

function exigirSupabase(res) {
  if (supabase.enabled()) return true;
  res.status(503).json({ message: 'O chat do agendamento exige o Supabase configurado.' });
  return false;
}

function resumoAgendamento(ag) {
  return { id: ag.id, nome: ag.nome, data: ag.data_desejada, pessoas: ag.pessoas, experiencia: ag.experiencia };
}

// Id da conta (no Supabase é um uuid); só aceita caracteres seguros para ir na consulta.
function idDaConta(req) {
  const id = String((req.user && req.user.id) || '');
  return /^[0-9A-Za-z-]{1,64}$/.test(id) ? id : null;
}

function erroColuna(err) {
  return err && (err.code === '42703' || err.code === 'PGRST204' || /usuario_id/.test(err.message || ''));
}

function respostaErro(res, err, msg) {
  console.error(msg, err);
  if (erroColuna(err)) {
    return res.status(500).json({ message: 'O banco ainda precisa ser atualizado (coluna usuario_id em bookings).' });
  }
  return res.status(500).json({ message: msg });
}

// Lê o agendamento e confirma que pertence à conta logada.
async function agendamentoDoUsuario(req, res) {
  if (!exigirSupabase(res)) return null;
  const id = String(req.params.id || '');
  const conta = idDaConta(req);
  if (!/^\d{1,15}$/.test(id) || !conta) {
    res.status(404).json({ message: 'Agendamento não encontrado.' });
    return null;
  }
  try {
    const rows = await supabase.request(
      `bookings?id=eq.${Number(id)}&usuario_id=eq.${encodeURIComponent(conta)}&select=*&limit=1`
    );
    if (!rows || !rows[0]) {
      res.status(404).json({ message: 'Agendamento não encontrado.' });
      return null;
    }
    return rows[0];
  } catch (err) {
    respostaErro(res, err, 'Não foi possível consultar o agendamento agora.');
    return null;
  }
}

router.get('/bookings/meus', auth.requireUser, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!exigirSupabase(res)) return;
  const conta = idDaConta(req);
  if (!conta) return res.json({ agendamentos: [] }); // gestor não tem pedidos próprios
  try {
    const rows = await supabase.request(
      `bookings?usuario_id=eq.${encodeURIComponent(conta)}&select=*&order=created_at.desc&limit=100`
    );
    res.json({ agendamentos: (rows || []).map(resumoAgendamento) });
  } catch (err) {
    respostaErro(res, err, 'Não foi possível carregar seus agendamentos.');
  }
});

router.get('/bookings/:id/messages', auth.requireUser, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const ag = await agendamentoDoUsuario(req, res);
  if (!ag) return;
  try {
    const mensagens =
      (await supabase.request(
        `mensagens_agendamento?agendamento_id=eq.${ag.id}&select=id,remetente,mensagem,criado_em&order=criado_em.asc&limit=500`
      )) || [];
    res.json({ agendamento: resumoAgendamento(ag), mensagens });
  } catch (err) {
    respostaErro(res, err, 'Não foi possível carregar as mensagens.');
  }
});

router.post('/bookings/:id/messages', auth.requireUser, async (req, res) => {
  const ag = await agendamentoDoUsuario(req, res);
  if (!ag) return;
  const mensagem = String((req.body || {}).mensagem || '').trim();
  if (!mensagem) return res.status(400).json({ message: 'A mensagem não pode estar vazia.' });
  if (mensagem.length > 1000) {
    return res.status(400).json({ message: 'A mensagem pode ter no máximo 1000 caracteres.' });
  }
  try {
    const rows = await supabase.request('mensagens_agendamento', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ agendamento_id: ag.id, remetente: 'usuario', mensagem }),
    });
    res.status(201).json(rows[0]);
  } catch (err) {
    respostaErro(res, err, 'Não foi possível enviar a mensagem.');
  }
});

module.exports = router;
