const express = require('express');
const router = express.Router();
const { entities, gastronomia, oficinas } = require('../data/mockData');
const { saveBooking } = require('../data/store');
const cards = require('../data/cards');
const inicio = require('../data/inicio');
const supabase = require('../data/supabase');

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

// Endereço do site Raposa I (experiências e reservas), definido em RAPOSA_URL.
router.get('/config', (req, res) => {
  const bruto = (process.env.RAPOSA_URL || '').trim().replace(/\/+$/, '');
  const valido = /^https?:\/\/[^\s"'<>]+$/i.test(bruto);
  res.set('Cache-Control', 'public, max-age=60');
  res.json({ raposaUrl: valido ? bruto : '' });
});

router.get('/inicio', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    res.json(await inicio.obter());
  } catch (err) {
    console.error('Erro ao carregar conteúdo inicial:', err);
    res.json(inicio.PADRAO);
  }
});

router.post('/bookings', async (req, res) => {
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

// ===== Chat do agendamento (visitante) =====
// O visitante entra com o número do agendamento + o contato que informou ao agendar.
// As mensagens ficam na tabela mensagens_agendamento (as mesmas que o gestor vê no painel).

const FALHAS_MAX = 8;
const JANELA_MS = 15 * 60 * 1000;
const falhas = new Map();

function bloqueado(ip) {
  const f = falhas.get(ip);
  if (!f || Date.now() - f.inicio > JANELA_MS) return false;
  return f.qtd >= FALHAS_MAX;
}

function registrarFalha(ip) {
  const f = falhas.get(ip);
  if (!f || Date.now() - f.inicio > JANELA_MS) falhas.set(ip, { inicio: Date.now(), qtd: 1 });
  else f.qtd += 1;
}

// Telefones comparam só os dígitos; e-mails/outros comparam sem maiúsculas e espaços.
function normalizarContato(valor) {
  const t = String(valor || '').trim().toLowerCase();
  const digitos = t.replace(/\D/g, '');
  return digitos.length >= 8 && !t.includes('@') ? digitos : t.replace(/\s+/g, '');
}

// Devolve { agendamento } se id + contato conferem; caso contrário já responde ao cliente.
async function autenticarAgendamento(req, res) {
  if (!supabase.enabled()) {
    res.status(503).json({ message: 'O chat do agendamento exige o Supabase configurado.' });
    return null;
  }
  if (bloqueado(req.ip)) {
    res.status(429).json({ message: 'Muitas tentativas. Aguarde alguns minutos e tente de novo.' });
    return null;
  }
  const body = req.body || {};
  const bruto = String(body.id || '').trim().replace(/^#/, '');
  const contato = normalizarContato(body.contato);
  if (!/^\d{1,15}$/.test(bruto) || !contato) {
    registrarFalha(req.ip);
    res.status(400).json({ message: 'Informe o número do agendamento e o contato usado ao agendar.' });
    return null;
  }
  try {
    const rows = await supabase.request(`bookings?id=eq.${Number(bruto)}&select=*&limit=1`);
    const ag = rows && rows[0];
    if (!ag || normalizarContato(ag.contato) !== contato) {
      registrarFalha(req.ip);
      res.status(404).json({ message: 'Não encontramos um agendamento com esse número e contato.' });
      return null;
    }
    return ag;
  } catch (err) {
    console.error('Erro ao consultar agendamento:', err);
    res.status(500).json({ message: 'Não foi possível consultar o agendamento agora.' });
    return null;
  }
}

function resumoAgendamento(ag) {
  return { id: ag.id, nome: ag.nome, data: ag.data_desejada, pessoas: ag.pessoas, experiencia: ag.experiencia };
}

async function mensagensDoAgendamento(id) {
  return (
    (await supabase.request(
      `mensagens_agendamento?agendamento_id=eq.${id}&select=id,remetente,mensagem,criado_em&order=criado_em.asc&limit=500`
    )) || []
  );
}

router.post('/bookings/acompanhar', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const ag = await autenticarAgendamento(req, res);
  if (!ag) return;
  try {
    res.json({ agendamento: resumoAgendamento(ag), mensagens: await mensagensDoAgendamento(ag.id) });
  } catch (err) {
    console.error('Erro ao carregar mensagens do agendamento:', err);
    res.status(500).json({ message: 'Não foi possível carregar as mensagens.' });
  }
});

// Lista os agendamentos que o visitante guardou no navegador (id + contato de cada um).
router.post('/bookings/meus', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!supabase.enabled()) {
    return res.status(503).json({ message: 'O chat do agendamento exige o Supabase configurado.' });
  }
  if (bloqueado(req.ip)) {
    return res.status(429).json({ message: 'Muitas tentativas. Aguarde alguns minutos e tente de novo.' });
  }
  const itens = Array.isArray((req.body || {}).itens) ? req.body.itens.slice(0, 20) : [];
  const pedidos = new Map();
  for (const it of itens) {
    const id = String((it && it.id) || '').trim();
    const contato = normalizarContato(it && it.contato);
    if (/^\d{1,15}$/.test(id) && contato) pedidos.set(Number(id), contato);
  }
  if (pedidos.size === 0) return res.json({ agendamentos: [] });
  try {
    const rows = await supabase.request(
      `bookings?id=in.(${[...pedidos.keys()].join(',')})&select=*&order=created_at.desc`
    );
    const validos = [];
    let errou = false;
    for (const ag of rows || []) {
      if (normalizarContato(ag.contato) === pedidos.get(ag.id)) validos.push(resumoAgendamento(ag));
      else errou = true;
    }
    if (errou) registrarFalha(req.ip);
    res.json({ agendamentos: validos });
  } catch (err) {
    console.error('Erro ao listar agendamentos do visitante:', err);
    res.status(500).json({ message: 'Não foi possível carregar seus agendamentos.' });
  }
});

router.post('/bookings/mensagem', async (req, res) => {
  const ag = await autenticarAgendamento(req, res);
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
    console.error('Erro ao enviar mensagem do agendamento:', err);
    res.status(500).json({ message: 'Não foi possível enviar a mensagem.' });
  }
});

module.exports = router;
