const express = require("express");
const fs = require("fs");
const path = require("path");
const cors = require("cors");

const app = express();
const PORT = process.env.PORT || 3000;

// ======================================
// CONFIGURAÇÕES DO SERVIDOR
// ======================================

app.use(express.json());
app.use(cors());

app.use(express.static(path.join(__dirname, "../frontend")));

const DB_FILE = path.join(__dirname, "db.json");

// ======================================
// BANCO DE DADOS
// ======================================

function readDB() {
    if (!fs.existsSync(DB_FILE)) {
        const bancoInicial = {
            usuarios: [],
            pacientes: [],
            triagens: [],
            consultas: []
        };

        fs.writeFileSync(
            DB_FILE,
            JSON.stringify(bancoInicial, null, 2)
        );

        return bancoInicial;
    }

    const conteudo = fs.readFileSync(DB_FILE, "utf8").trim();

    if (!conteudo) {
        throw new Error("O arquivo db.json está vazio.");
    }

    const db = JSON.parse(conteudo);

    // Garante que todas as listas existam
    db.usuarios = db.usuarios || [];
    db.pacientes = db.pacientes || [];
    db.triagens = db.triagens || [];
    db.consultas = db.consultas || [];
    db.estoque = db.estoque || [];
    db.historicoEntradas = db.historicoEntradas || [];

    return db;
}

function writeDB(data) {
    fs.writeFileSync(
        DB_FILE,
        JSON.stringify(data, null, 2),
        "utf8"
    );
}

// ======================================
// PÁGINA INICIAL
// ======================================

app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "../frontend/index.html"));
});

// ======================================
// CADASTRAR USUÁRIO
// ======================================

app.post("/usuarios", (req, res) => {
    try {
        const { usuario, senha, tipo } = req.body;

        if (
            typeof usuario !== "string" ||
            !usuario.trim() ||
            typeof senha !== "string" ||
            !senha ||
            typeof tipo !== "string"
        ) {
            return res.status(400).json({
                erro: "Preencha usuário, senha e setor."
            });
        }

        const setoresValidos = [
            "atendimento",
            "triagem",
            "medico"
        ];

        if (!setoresValidos.includes(tipo)) {
            return res.status(400).json({
                erro: "Setor inválido."
            });
        }

        const db = readDB();

        const nomeUsuario = usuario.trim();

        const existente = db.usuarios.find(
            u =>
                u.usuario.toLowerCase() ===
                nomeUsuario.toLowerCase()
        );

        if (existente) {
            return res.status(409).json({
                erro: "Esse nome de usuário já está cadastrado."
            });
        }

        const novoUsuario = {
            id: Date.now(),
            usuario: nomeUsuario,
            senha,
            tipo
        };

        db.usuarios.push(novoUsuario);
        writeDB(db);

        return res.status(201).json({
            mensagem: "Usuário cadastrado com sucesso!",
            usuario: {
                id: novoUsuario.id,
                usuario: novoUsuario.usuario,
                tipo: novoUsuario.tipo
            }
        });

    } catch (erro) {
        console.error("Erro ao cadastrar usuário:", erro);

        return res.status(500).json({
            erro: "Erro ao salvar usuário no banco de dados."
        });
    }
});

// ======================================
// LISTAR USUÁRIOS
// ======================================

app.get("/usuarios", (req, res) => {
    try {
        const db = readDB();

        // Não envia as senhas para o navegador
        const usuarios = db.usuarios.map(
            ({ senha, ...dados }) => dados
        );

        return res.json(usuarios);

    } catch (erro) {
        console.error("Erro ao listar usuários:", erro);

        return res.status(500).json({
            erro: "Erro ao consultar usuários."
        });
    }
});

// ======================================
// LOGIN
// ======================================

app.post("/login", (req, res) => {
    try {
        const { usuario, senha } = req.body;
        const db = readDB();

        const user = db.usuarios.find(
            u =>
                u.usuario === usuario &&
                u.senha === senha
        );

        if (!user) {
            return res.status(401).json({
                erro: "Usuário ou senha inválidos."
            });
        }

        return res.json({
            usuario: user.usuario,
            tipo: user.tipo
        });

    } catch (erro) {
        console.error("Erro no login:", erro);

        return res.status(500).json({
            erro: "Erro interno ao realizar login."
        });
    }
});

// ======================================
// CADASTRO DE ATENDIMENTO
// ======================================

app.post("/atendimento", (req, res) => {
    try {
        const db = readDB();

        const paciente = {
            id: Date.now(),
            nome: req.body.nome,
            cpf: req.body.cpf,
            tipo: req.body.tipo,
            status: "triagem",
            createdAt: new Date().toISOString()
        };

        db.pacientes.push(paciente);
        writeDB(db);

        return res.status(201).json(paciente);

    } catch (erro) {
        console.error("Erro no atendimento:", erro);

        return res.status(500).json({
            erro: "Erro ao salvar atendimento."
        });
    }
});

app.get("/atendimento", (req, res) => {
    try {
        const db = readDB();
        return res.json(
            db.pacientes.filter(paciente => paciente.status === "triagem")
        );

    } catch (erro) {
        console.error("Erro ao listar pacientes do atendimento:", erro);

        return res.status(500).json({
            erro: "Erro ao consultar pacientes cadastrados."
        });
    }
});

app.delete("/atendimento/:id", (req, res) => {
    try {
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
        return res.json({
            mensagem: "Paciente removido da fila de triagem.",
            paciente: removido
        });
    } catch (erro) {
        console.error("Erro ao remover paciente da fila:", erro);
        return res.status(500).json({ erro: "Erro ao remover paciente da fila de triagem." });
    }
});

// ======================================
// CADASTRO DE TRIAGEM
// ======================================

app.post("/triagem", (req, res) => {
    try {
        const db = readDB();

        let risco = req.body.risco;

        if (Number(req.body.temperatura) >= 39) {
            risco = "vermelho";
        } else if (
            Number(req.body.temperatura) >= 38 ||
            risco === "amarelo"
        ) {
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
            createdAt: new Date().toISOString()
        };

        db.triagens.push(triagem);
        writeDB(db);

        return res.status(201).json(triagem);

    } catch (erro) {
        console.error("Erro na triagem:", erro);

        return res.status(500).json({
            erro: "Erro ao salvar triagem."
        });
    }
});

// ======================================
// LISTAR TRIAGENS
// ======================================

app.get("/triagens", (req, res) => {
    try {
        const db = readDB();
        return res.json(db.triagens);

    } catch (erro) {
        console.error("Erro ao listar triagens:", erro);

        return res.status(500).json({
            erro: "Erro ao consultar triagens."
        });
    }
});

// ======================================
// PAINEL DE CHAMADAS DA TV
// ======================================

app.get("/tv/chamada", (req, res) => {
    try {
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

        return res.json({
            chamada,
            historico
        });

    } catch (erro) {
        console.error("Erro ao carregar painel da TV:", erro);

        return res.status(500).json({
            erro: "Erro ao consultar chamadas da TV."
        });
    }
});

app.post("/tv/chamada", (req, res) => {
    try {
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

        return res.json({ chamada, historico: db.historicoChamadasTV });

    } catch (erro) {
        console.error("Erro ao chamar paciente na TV:", erro);

        return res.status(500).json({ erro: "Erro ao atualizar a chamada da TV." });
    }
});

// ======================================
// LISTA DE MEDICAÇÕES
// ======================================

app.get("/lista-medicacoes", (req, res) => {
    try {
        const db = readDB();
        const medicamentosDisponiveis = (db.estoque || [])
            .filter(item => Number.isInteger(item.quantidade) && item.quantidade > 0)
            .map(({ id, nome, quantidade, unidade }) => ({
                id,
                nome,
                quantidade,
                unidade
            }));
        return res.json(medicamentosDisponiveis);
    } catch (erro) {
        console.error("Erro ao listar medicamentos do estoque:", erro);
        return res.status(500).json({ erro: "Erro ao consultar os medicamentos do estoque." });
    }
});

// ======================================
// SALVAR CONSULTA MÉDICA
// ======================================

app.post("/consulta", (req, res) => {
    try {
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

        return res.status(201).json({ ...consulta, estoque: medicamento || null });

    } catch (erro) {
        console.error("Erro ao salvar consulta:", erro);

        return res.status(500).json({
            erro: "Erro ao salvar consulta médica."
        });
    }
});

// ======================================
// LISTAR CONSULTAS
// ======================================

app.get("/medicacoes", (req, res) => {
    try {
        const db = readDB();
        return res.json(db.consultas);

    } catch (erro) {
        console.error("Erro ao listar consultas:", erro);

        return res.status(500).json({
            erro: "Erro ao consultar registros médicos."
        });
    }
});

// ======================================
// ALMOXARIFADO
// ======================================

app.get("/estoque", (req, res) => {
    try {
        const db = readDB();
        return res.json(db.estoque);
    } catch (erro) {
        console.error("Erro ao listar estoque:", erro);
        return res.status(500).json({ erro: "Erro ao consultar o estoque." });
    }
});

app.post("/estoque", (req, res) => {
    try {
        const nome = String(req.body.nome || "").trim();
        const quantidade = Number(req.body.quantidade);
        const unidade = String(req.body.unidade || "unidades").trim();
        const categoria = String(req.body.categoria || "Geral").trim();

        if (!nome) {
            return res.status(400).json({ erro: "Informe o nome do medicamento." });
        }
        if (!Number.isInteger(quantidade) || quantidade <= 0) {
            return res.status(400).json({ erro: "Informe uma quantidade válida." });
        }

        const db = readDB();
        let medicamento = db.estoque.find(
            item => item.nome.toLowerCase() === nome.toLowerCase()
        );

        if (medicamento) {
            medicamento.quantidade += quantidade;
            medicamento.unidade = unidade;
            medicamento.categoria = categoria;
        } else {
            medicamento = {
                id: Date.now(),
                nome,
                quantidade,
                unidade,
                categoria
            };
            db.estoque.push(medicamento);
        }

        db.historicoEntradas.unshift({
            id: Date.now(),
            tipo: medicamento.quantidade === quantidade ? "entrada" : "reposicao",
            nome,
            qtd: quantidade,
            unidade,
            hora: new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
            responsavel: String(req.body.responsavel || "Almoxarifado"),
            createdAt: new Date().toISOString()
        });
        db.historicoEntradas = db.historicoEntradas.slice(0, 15);
        writeDB(db);

        return res.status(medicamento.quantidade === quantidade ? 201 : 200).json({
            mensagem: "Medicamento registrado no estoque!",
            medicamento
        });
    } catch (erro) {
        console.error("Erro ao registrar medicamento:", erro);
        return res.status(500).json({ erro: "Erro ao salvar o medicamento." });
    }
});

app.patch("/estoque/:id", (req, res) => {
    try {
        const id = Number(req.params.id);
        const ajuste = Number(req.body.quantidade);
        if (!Number.isFinite(ajuste) || !Number.isInteger(ajuste)) {
            return res.status(400).json({ erro: "Quantidade inválida." });
        }

        const db = readDB();
        const medicamento = db.estoque.find(item => Number(item.id) === id);
        if (!medicamento) {
            return res.status(404).json({ erro: "Medicamento não encontrado." });
        }

        const novoTotal = medicamento.quantidade + ajuste;
        if (novoTotal < 0) {
            return res.status(400).json({ erro: "O estoque não pode ficar negativo." });
        }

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

        return res.json({ mensagem: "Estoque atualizado.", medicamento });
    } catch (erro) {
        console.error("Erro ao atualizar estoque:", erro);
        return res.status(500).json({ erro: "Erro ao atualizar o estoque." });
    }
});

app.delete("/estoque/:id", (req, res) => {
    try {
        const id = Number(req.params.id);
        const db = readDB();
        const indice = db.estoque.findIndex(item => Number(item.id) === id);
        if (indice === -1) {
            return res.status(404).json({ erro: "Medicamento não encontrado." });
        }
        const removido = db.estoque.splice(indice, 1)[0];
        writeDB(db);
        return res.json({ mensagem: "Medicamento removido.", medicamento: removido });
    } catch (erro) {
        console.error("Erro ao remover medicamento:", erro);
        return res.status(500).json({ erro: "Erro ao remover o medicamento." });
    }
});

app.get("/estoque/historico", (req, res) => {
    try {
        const db = readDB();
        return res.json(db.historicoEntradas);
    } catch (erro) {
        console.error("Erro ao listar histórico:", erro);
        return res.status(500).json({ erro: "Erro ao consultar o histórico." });
    }
});

// ======================================
// ALTA DO PACIENTE
// ======================================

app.post("/liberar", (req, res) => {
    try {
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
            return res.status(404).json({
                erro: "Ficha ativa do paciente não encontrada."
            });
        }

        triagem.status = "liberado";
        triagem.liberadoEm = new Date().toISOString();
        writeDB(db);

        return res.json({ mensagem: "Paciente liberado.", triagem });
    } catch (erro) {
        console.error("Erro ao liberar paciente:", erro);

        return res.status(500).json({
            erro: "Erro ao registrar a alta do paciente."
        });
    }
});

// ======================================
// INICIAR SERVIDOR
// ======================================

app.listen(PORT, () => {
    console.log(
        `🏥 Hospital Inova Saúde rodando em http://localhost:${PORT}`
    );
});
