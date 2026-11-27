const fs = require("fs");

const ACTIVE_INTAKE = new Set(["aguardando_triagem", "triagem"]);
const ACTIVE_TRIAGE = new Set(["aguardando_medico", "em_atendimento", undefined, null, ""]);
const FINAL_STATES = new Set(["liberado", "internado"]);

function readDatabase(file) {
  let db = {};
  if (fs.existsSync(file)) {
    const content = fs.readFileSync(file, "utf8").trim();
    if (content) db = JSON.parse(content);
  }
  db.usuarios = Array.isArray(db.usuarios) ? db.usuarios : [];
  db.pacientes = Array.isArray(db.pacientes) ? db.pacientes : [];
  db.triagens = Array.isArray(db.triagens) ? db.triagens : [];
  db.consultas = Array.isArray(db.consultas) ? db.consultas : [];
  db.estoque = Array.isArray(db.estoque) ? db.estoque : [];
  db.historicoEntradas = Array.isArray(db.historicoEntradas) ? db.historicoEntradas : [];
  return db;
}

function writeDatabase(file, db) {
  const temporary = `${file}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(db, null, 2), "utf8");
  fs.renameSync(temporary, file);
}

function createWorkflowHandlers(databaseFile) {
  function listForTriage(req, res) {
    try {
      const db = readDatabase(databaseFile);
      return res.json(db.pacientes.filter(p => ACTIVE_INTAKE.has(p.status)));
    } catch (error) {
      console.error("Erro ao listar pacientes para triagem:", error);
      return res.status(500).json({ erro: "Não foi possível carregar a fila de triagem." });
    }
  }

  function createAtendimento(req, res) {
    try {
      const nome = String(req.body.nome || "").trim();
      const cpf = String(req.body.cpf || "").trim();
      const tipo = String(req.body.tipo || "").trim();
      if (!nome || !cpf || !tipo) {
        return res.status(400).json({ erro: "Informe nome, CPF e tipo de atendimento." });
      }

      const db = readDatabase(databaseFile);
      const paciente = {
        id: Date.now(), nome, cpf, tipo,
        status: "aguardando_triagem",
        createdAt: new Date().toISOString()
      };
      db.pacientes.push(paciente);
      writeDatabase(databaseFile, db);
      return res.status(201).json(paciente);
    } catch (error) {
      console.error("Erro ao salvar atendimento:", error);
      return res.status(500).json({ erro: "Não foi possível salvar o atendimento." });
    }
  }

  function deleteAtendimento(req, res) {
    try {
      const id = Number(req.params.id);
      if (!Number.isSafeInteger(id)) return res.status(400).json({ erro: "Identificador inválido." });
      const db = readDatabase(databaseFile);
      const patient = db.pacientes.find(p => Number(p.id) === id && ACTIVE_INTAKE.has(p.status));
      if (!patient) return res.status(404).json({ erro: "Paciente aguardando triagem não encontrado." });
      patient.status = "cancelado";
      patient.canceladoEm = new Date().toISOString();
      writeDatabase(databaseFile, db);
      return res.json({ mensagem: "Paciente removido da fila de triagem.", paciente: patient });
    } catch (error) {
      console.error("Erro ao remover paciente da triagem:", error);
      return res.status(500).json({ erro: "Não foi possível remover o paciente." });
    }
  }

  function saveTriagem(req, res) {
    try {
      const body = req.body || {};
      const nome = String(body.nome || "").trim();
      if (!nome) return res.status(400).json({ erro: "Informe o nome do paciente na triagem." });

      const db = readDatabase(databaseFile);
      let patient = null;
      if (body.patientId !== undefined && body.patientId !== null && body.patientId !== "") {
        patient = db.pacientes.find(p => Number(p.id) === Number(body.patientId));
        if (!patient) return res.status(404).json({ erro: "Paciente do atendimento não encontrado." });
      } else {
        const cpf = String(body.cpf || "").replace(/\D/g, "");
        let matches = db.pacientes.filter(p => ACTIVE_INTAKE.has(p.status) && cpf && String(p.cpf || "").replace(/\D/g, "") === cpf);
        if (!matches.length) {
          matches = db.pacientes.filter(p => ACTIVE_INTAKE.has(p.status) && String(p.nome || "").trim().toLocaleLowerCase("pt-BR") === nome.toLocaleLowerCase("pt-BR"));
        }
        if (matches.length > 1) return res.status(409).json({ erro: "Há mais de um paciente com esse nome. Atualize a página e selecione o paciente da fila." });
        patient = matches[0] || null;
      }

      // Keep direct triage entries supported, but link them to the intake
      // record whenever the patient came through reception.
      let triagem = patient
        ? db.triagens.find(t => Number(t.patientId) === Number(patient.id) && !FINAL_STATES.has(t.status))
        : null;
      if (!triagem && body.triagemId) {
        triagem = db.triagens.find(t => Number(t.id) === Number(body.triagemId) && !FINAL_STATES.has(t.status));
      }

      let risco = String(body.risco || "").trim();
      const temperatura = Number(body.temperatura);
      if (Number.isFinite(temperatura) && temperatura >= 39) risco = "vermelho";
      else if (Number.isFinite(temperatura) && temperatura >= 38 && risco !== "vermelho") risco = "amarelo";

      const triageFields = [
        "nome", "idade", "sintoma", "chegada", "inicio", "dor", "temperatura",
        "pressao", "frequencia", "respiratoria", "saturacao", "alergia",
        "medicamentos", "condicoes", "gestacao", "observacao", "sinais",
        "responsavel_nome", "responsavel_parentesco", "responsavel_telefone"
      ];
      const details = {};
      for (const field of triageFields) {
        if (body[field] !== undefined) details[field] = body[field];
      }
      details.nome = nome;
      details.risco = risco;

      const now = new Date().toISOString();
      if (triagem) {
        Object.assign(triagem, details, {
          patientId: patient ? patient.id : triagem.patientId,
          status: "aguardando_medico",
          atualizadoEm: now
        });
      } else {
        triagem = {
          id: Date.now(),
          ...(patient ? { patientId: patient.id, cpf: patient.cpf, tipo: patient.tipo } : {}),
          ...details,
          status: "aguardando_medico",
          createdAt: now
        };
        db.triagens.push(triagem);
      }

      if (patient) {
        // The reception record stays persisted, linked to the complete triage.
        patient.status = "aguardando_medico";
        patient.triagemId = triagem.id;
        patient.triagemAtualizadaEm = now;
      }
      writeDatabase(databaseFile, db);
      return res.status(201).json(triagem);
    } catch (error) {
      console.error("Erro ao salvar triagem:", error);
      return res.status(500).json({ erro: "Não foi possível salvar a triagem." });
    }
  }

  function listForDoctor(req, res) {
    try {
      const db = readDatabase(databaseFile);
      return res.json(db.triagens.filter(t => ACTIVE_TRIAGE.has(t.status) && !FINAL_STATES.has(t.status)));
    } catch (error) {
      console.error("Erro ao carregar triagens para o médico:", error);
      return res.status(500).json({ erro: "Não foi possível carregar a fila médica." });
    }
  }

  function discharge(req, res) {
    try {
      const db = readDatabase(databaseFile);
      const hasId = req.body.triagemId !== undefined && req.body.triagemId !== null && req.body.triagemId !== "";
      const id = Number(req.body.triagemId);
      const triagem = hasId
        ? db.triagens.find(t => Number(t.id) === id)
        : db.triagens.slice().reverse().find(t => t.nome === req.body.paciente && !FINAL_STATES.has(t.status));
      if (!triagem || FINAL_STATES.has(triagem.status)) {
        return res.status(404).json({ erro: "Ficha ativa do paciente não encontrada." });
      }

      const now = new Date().toISOString();
      triagem.status = "liberado";
      triagem.liberadoEm = now;
      if (triagem.patientId !== undefined) {
        const patient = db.pacientes.find(p => Number(p.id) === Number(triagem.patientId));
        if (patient) {
          patient.status = "liberado";
          patient.liberadoEm = now;
        }
      }
      writeDatabase(databaseFile, db);
      return res.json({ mensagem: "Paciente liberado.", triagem });
    } catch (error) {
      console.error("Erro ao concluir atendimento médico:", error);
      return res.status(500).json({ erro: "Não foi possível concluir o atendimento." });
    }
  }

  return { listForTriage, createAtendimento, deleteAtendimento, saveTriagem, listForDoctor, discharge };
}

module.exports = createWorkflowHandlers;
