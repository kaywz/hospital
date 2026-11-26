const express = require("express");
const fs = require("fs");
const path = require("path");
const cors = require("cors");

const app = express();

app.use(express.json());
app.use(cors());

app.use(express.static(path.join(__dirname, "../frontend")));

const DB_FILE = path.join(__dirname, "../backend/db.json");

function readDB() {
  if (!fs.existsSync(DB_FILE)) {
    return {
      usuarios: [],
      pacientes: [],
      triagens: [],
      consultas: []
    };
  }

  return JSON.parse(fs.readFileSync(DB_FILE));
}

function writeDB(data) {
  fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
}

// LOGIN
app.post("/login", (req, res) => {
  const db = readDB();

  const user = db.usuarios.find(u =>
    u.usuario === req.body.usuario &&
    u.senha === req.body.senha
  );

  if (!user) {
    return res.status(401).json({
      erro: "Login inválido"
    });
  }

  res.json(user);
});

// ATENDIMENTO
app.post("/atendimento", (req, res) => {
  const db = readDB();

  const paciente = {
    id: Date.now(),
    nome: req.body.nome,
    cpf: req.body.cpf,
    tipo: req.body.tipo,
    status: "triagem",
    createdAt: new Date()
  };

  db.pacientes.push(paciente);
  writeDB(db);

  res.json(paciente);
});

app.get("/atendimento", (req, res) => {
  const db = readDB();
  res.json(db.pacientes.filter(paciente => paciente.status === "triagem"));
});

app.delete("/atendimento/:id", (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id)) {
    return res.status(400).json({ erro: "Identificador do paciente inválido." });
  }

  const db = readDB();
  const indice = db.pacientes.findIndex(
    paciente => Number(paciente.id) === id && paciente.status === "triagem"
  );
  if (indice === -1) {
    return res.status(404).json({ erro: "Paciente aguardando triagem não encontrado." });
  }

  const removido = db.pacientes.splice(indice, 1)[0];
  writeDB(db);
  res.json({
    mensagem: "Paciente removido da fila de triagem.",
    paciente: removido
  });
});

// TRIAGEM
app.post("/triagem", (req, res) => {
  const db = readDB();

  let risco = req.body.risco;

  if (req.body.temperatura >= 39) {
    risco = "vermelho";
  } else if (req.body.temperatura >= 38) {
    risco = "amarelo";
  } else if (!risco) {
    risco = "verde";
  }

  const triagem = {
    id: Date.now(),
    nome: req.body.nome,
    idade: req.body.idade,
    sintoma: req.body.sintoma,
    chegada: req.body.chegada,
    inicio: req.body.inicio,
    dor: req.body.dor,
    temperatura: req.body.temperatura,
    pressao: req.body.pressao,
    frequencia: req.body.frequencia,
    respiratoria: req.body.respiratoria,
    saturacao: req.body.saturacao,
    alergia: req.body.alergia,
    medicamentos: req.body.medicamentos,
    condicoes: req.body.condicoes,
    gestacao: req.body.gestacao,
    observacao: req.body.observacao,
    sinais: req.body.sinais,
    risco,
    responsavel_nome: req.body.responsavel_nome,
    responsavel_parentesco: req.body.responsavel_parentesco,
    responsavel_telefone: req.body.responsavel_telefone,
    status: "aguardando_medico",
    createdAt: new Date()
  };

  db.triagens.push(triagem);
  writeDB(db);

  res.json(triagem);
});

// LISTAR TRIAGENS
app.get("/triagens", (req, res) => {
  const db = readDB();
  res.json(db.triagens);
});

// PAINEL DE CHAMADAS DA TV
app.get("/tv/chamada", (req, res) => {
  const db = readDB();
  const chamadasRegistradas = [
    ...db.pacientes
      .filter(paciente => paciente.status === "triagem")
      .map(paciente => ({ ...paciente, localTipo: "ATENDIMENTO" })),
    ...db.triagens.map(triagem => ({ ...triagem, localTipo: "TRIAGEM" }))
  ].sort((a, b) =>
    (Date.parse(b.createdAt) || Number(b.id) || 0) -
    (Date.parse(a.createdAt) || Number(a.id) || 0)
  );
  const historicoAnterior = chamadasRegistradas.slice(0, 5).map(chamada => ({
    id: chamada.id,
    paciente: chamada.nome || chamada.paciente,
    localTipo: chamada.localTipo,
    localNumero: "--"
  }));
  let historico = db.historicoChamadasTV || historicoAnterior;
  let chamada = db.chamadaTV || historico[0] || null;

  if (chamada && (!chamada.localNumero || chamada.localNumero === "--")) {
    chamada = {
      ...chamada,
      localNumero: String(Math.floor(Math.random() * 10) + 1)
    };
    db.chamadaTV = chamada;
    db.historicoChamadasTV = [
      chamada,
      ...historico.filter(item => item.id !== chamada.id)
    ].slice(0, 5);
    historico = db.historicoChamadasTV;
    writeDB(db);
  }

  res.json({
    chamada,
    historico
  });
});

app.post("/tv/chamada", (req, res) => {
  const paciente = String(req.body.paciente || "").trim();
  if (!paciente) {
    return res.status(400).json({ erro: "Selecione um paciente para chamar na TV." });
  }

  const db = readDB();
  const chamada = {
    id: Date.now(),
    paciente,
    pacienteId: req.body.pacienteId || null,
    localTipo: "TRIAGEM",
    localNumero: String(Math.floor(Math.random() * 10) + 1),
    chamadaEm: new Date().toISOString()
  };

  db.chamadaTV = chamada;
  db.historicoChamadasTV = [chamada, ...(db.historicoChamadasTV || [])].slice(0, 5);
  writeDB(db);

  res.json({ chamada, historico: db.historicoChamadasTV });
});

app.get("/lista-medicacoes", (req, res) => {
  const db = readDB();
  const medicamentosDisponiveis = (db.estoque || [])
    .filter(item => Number.isInteger(item.quantidade) && item.quantidade > 0)
    .map(({ id, nome, quantidade, unidade }) => ({
      id,
      nome,
      quantidade,
      unidade
    }));
  res.json(medicamentosDisponiveis);
});

// CONSULTA
app.post("/consulta", (req, res) => {
  const db = readDB();
  db.estoque = db.estoque || [];
  db.historicoEntradas = db.historicoEntradas || [];

  const medicacaoId = req.body.medicacaoId;
  const nomeMedicacao = String(req.body.medicacao || "").trim();
  const medicamento = medicacaoId
    ? db.estoque.find(item => Number(item.id) === Number(medicacaoId))
    : nomeMedicacao
      ? db.estoque.find(item => item.nome.toLowerCase() === nomeMedicacao.toLowerCase())
      : null;

  if ((medicacaoId || nomeMedicacao) && !medicamento) {
    return res.status(400).json({ erro: "Medicamento não encontrado no almoxarifado." });
  }
  if (medicamento && (!Number.isInteger(medicamento.quantidade) || medicamento.quantidade < 1)) {
    return res.status(409).json({ erro: "Medicamento sem estoque disponível." });
  }

  const consulta = {
    id: Date.now(),
    paciente: req.body.paciente,
    diagnostico: req.body.diagnostico,
    medicacao: medicamento ? medicamento.nome : "",
    obs: req.body.obs,
    createdAt: new Date().toISOString()
  };

  if (medicamento) {
    medicamento.quantidade -= 1;
    db.historicoEntradas.unshift({
      id: Date.now(),
      tipo: "saida",
      nome: medicamento.nome,
      qtd: -1,
      unidade: medicamento.unidade,
      hora: new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
      responsavel: "Consulta médica",
      createdAt: new Date().toISOString()
    });
    db.historicoEntradas = db.historicoEntradas.slice(0, 15);
  }

  db.consultas.push(consulta);
  writeDB(db);

  res.status(201).json({ ...consulta, estoque: medicamento || null });
});

// MEDICAÇÕES
app.get("/medicacoes", (req, res) => {
  const db = readDB();
  res.json(db.consultas);
});

// ALTA DO PACIENTE
app.post("/liberar", (req, res) => {
  const db = readDB();
  const hasTriagemId =
    req.body.triagemId !== undefined &&
    req.body.triagemId !== null &&
    req.body.triagemId !== "";
  const triagemId = Number(req.body.triagemId);
  const triagem = hasTriagemId && Number.isFinite(triagemId)
    ? db.triagens.find(item => Number(item.id) === triagemId)
    : db.triagens
        .slice()
        .reverse()
        .find(item =>
          item.nome === req.body.paciente &&
          item.status !== "liberado" &&
          item.status !== "internado"
        );

  if (!triagem || triagem.status === "liberado" || triagem.status === "internado") {
    return res.status(404).json({ erro: "Ficha ativa do paciente não encontrada." });
  }

  triagem.status = "liberado";
  triagem.liberadoEm = new Date().toISOString();
  writeDB(db);

  res.json({ mensagem: "Paciente liberado.", triagem });
});

app.get("/estoque", (req, res) => {
  const db = readDB();
  db.estoque = db.estoque || [];
  res.json(db.estoque);
});

app.post("/estoque", (req, res) => {
  const nome = String(req.body.nome || "").trim();
  const quantidade = Number(req.body.quantidade);
  const unidade = String(req.body.unidade || "unidades").trim();
  const categoria = String(req.body.categoria || "Geral").trim();

  if (!nome) return res.status(400).json({ erro: "Informe o nome do medicamento." });
  if (!Number.isInteger(quantidade) || quantidade <= 0) {
    return res.status(400).json({ erro: "Informe uma quantidade válida." });
  }

  const db = readDB();
  db.estoque = db.estoque || [];
  db.historicoEntradas = db.historicoEntradas || [];
  let medicamento = db.estoque.find(item => item.nome.toLowerCase() === nome.toLowerCase());

  if (medicamento) {
    medicamento.quantidade += quantidade;
    medicamento.unidade = unidade;
    medicamento.categoria = categoria;
  } else {
    medicamento = { id: Date.now(), nome, quantidade, unidade, categoria };
    db.estoque.push(medicamento);
  }

  db.historicoEntradas.unshift({
    id: Date.now(),
    tipo: "entrada",
    nome,
    qtd: quantidade,
    unidade,
    hora: new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
    responsavel: String(req.body.responsavel || "Almoxarifado"),
    createdAt: new Date().toISOString()
  });
  db.historicoEntradas = db.historicoEntradas.slice(0, 15);
  writeDB(db);

  res.status(201).json({ mensagem: "Medicamento registrado no estoque!", medicamento });
});

app.patch("/estoque/:id", (req, res) => {
  const id = Number(req.params.id);
  const ajuste = Number(req.body.quantidade);
  if (!Number.isInteger(ajuste)) return res.status(400).json({ erro: "Quantidade inválida." });

  const db = readDB();
  db.estoque = db.estoque || [];
  db.historicoEntradas = db.historicoEntradas || [];
  const medicamento = db.estoque.find(item => Number(item.id) === id);
  if (!medicamento) return res.status(404).json({ erro: "Medicamento não encontrado." });

  const novoTotal = medicamento.quantidade + ajuste;
  if (novoTotal < 0) return res.status(400).json({ erro: "O estoque não pode ficar negativo." });
  medicamento.quantidade = novoTotal;

  db.historicoEntradas.unshift({
    id: Date.now(),
    tipo: ajuste >= 0 ? "reposicao" : "saida",
    nome: medicamento.nome,
    qtd: ajuste,
    unidade: medicamento.unidade,
    hora: new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
    responsavel: String(req.body.responsavel || "Almoxarifado"),
    createdAt: new Date().toISOString()
  });
  db.historicoEntradas = db.historicoEntradas.slice(0, 15);
  writeDB(db);

  res.json({ mensagem: "Estoque atualizado.", medicamento });
});

app.delete("/estoque/:id", (req, res) => {
  const db = readDB();
  db.estoque = db.estoque || [];
  const indice = db.estoque.findIndex(item => Number(item.id) === Number(req.params.id));
  if (indice === -1) return res.status(404).json({ erro: "Medicamento não encontrado." });
  const removido = db.estoque.splice(indice, 1)[0];
  writeDB(db);
  res.json({ mensagem: "Medicamento removido.", medicamento: removido });
});

app.get("/estoque/historico", (req, res) => {
  const db = readDB();
  res.json(db.historicoEntradas || []);
});

// START
module.exports = app;