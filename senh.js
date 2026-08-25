let metodoPagamentoSelecionado = null;

// Tabela de preços das Unidades Sanitárias
const precosHospitais = {
    "Centro de saude de Ingonane": 1,
    "centro de saude de Cariaco": 1,
    "Centro de Saúde de Natite": 1,
    "Centro de Saúde de Mahate": 1,
    "Centro de Saúde de Maringanha": 1,
    "Centro de Saúde de Muxara": 1,
    "Chuiba Centro de Saúde Urbano C": 1,
    "Hospital Provincial de Cabo Delgado": 100
};

// Configurações Reais da PaySuite
const PAYSUITE_CONFIG = {
    URL: "https://paysuite.tech/api/v1/payments",
    TOKEN: "2452|yJhall0gMajHhMe1D0KELGCKcY7byf9ZBaH24bdi92e9a0ea",
    DESTINOS: {
        "M-Pesa": "845416137",
        "e-Mola": "869017670",
        "mKesh": "869017670" // Redirecionado para o número do eMola conforme solicitado
    }
};

// Evento de alteração de preço ao escolher o Hospital
document.getElementById("hospital").addEventListener("change", function() {
    const preco = precosHospitais[this.value] || 0;
    document.getElementById("preco").innerText = preco;
});

// Seleção do Método de Pagamento (M-Pesa, e-Mola, mKesh)
function selecionarPagamento(metodo) {
    metodoPagamentoSelecionado = metodo;
    
    // Destacar o botão ativo
    document.querySelectorAll('.Pagamento button').forEach(btn => btn.style.opacity = '0.4');
    if (metodo === 'M-Pesa') document.querySelector('.mpesa').style.opacity = '1';
    if (metodo === 'e-Mola') document.querySelector('.emola').style.opacity = '1';
    if (metodo === 'mKesh') document.querySelector('.mkesh').style.opacity = '1';
}

function getContadorHospital(hospital) {
    let dados = JSON.parse(localStorage.getItem("senhas")) || {};
    if (!dados[hospital]) dados[hospital] = [];
    return dados;
}

function gerarHoraConsulta(posicao) {
    const inicio = 7;
    const minutos = 20;

    let total = (posicao - 1) * minutos;
    let horas = inicio + Math.floor(total / 60);
    let mins = total % 60;

    if (horas >= 15) return "Esgotado";

    return String(horas).padStart(2, "0") + ":" + String(mins).padStart(2, "0");
}

/**
 * CHAMADA REAL À API DA PAYSUITE (COM REFERÊNCIA CORRIGIDA)
 */
async function efetuarPagamentoRealPaySuite(metodo, numeroCliente, valor) {
    // Define o canal correto para a API
    let channel = "mpesa";
    if (metodo === "e-Mola" || metodo === "mKesh") {
        channel = "emola";
    }

    // A referência agora contém APENAS letras e números (sem hífens ou caracteres especiais)
    const referenceClean = "SENHA" + Date.now();

    const payload = {
        amount: parseFloat(valor),
        phone: numeroCliente.trim(),
        channel: channel,
        reference: referenceClean
    };

    const response = await fetch(PAYSUITE_CONFIG.URL, {
        method: "POST",
        headers: {
            "Authorization": `Bearer ${PAYSUITE_CONFIG.TOKEN}`,
            "Content-Type": "application/json",
            "Accept": "application/json"
        },
        body: JSON.stringify(payload)
    });

    const data = await response.json();

    if (!response.ok || data.status === "error" || data.success === false) {
        throw new Error(data.message || data.error || "Erro ao processar o pagamento com a carteira móvel.");
    }

    return data;
}
/**
 * CONFIRMAR PAGAMENTO E DISPARAR O DOWNLOAD DO PDF IMEDIATAMENTE
 */
async function confirmarPagamento() {
    const hospital = document.getElementById("hospital").value;
    const data = document.getElementById("dataConsulta").value;
    const especialidade = document.getElementById("especialidade").value;
    const preco = document.getElementById("preco").innerText;

    if (!hospital || !data || !metodoPagamentoSelecionado) {
        alert("Preencha a unidade sanitária, a data e selecione o método de pagamento!");
        return;
    }

    const numeroDestino = PAYSUITE_CONFIG.DESTINOS[metodoPagamentoSelecionado];
    
    // Pergunta ao utilizador o número da carteira móvel que fará o débito do valor
    const numeroCliente = prompt(
        `Pagamento por ${metodoPagamentoSelecionado}\nO valor de ${preco} MT será enviado para o número de destino ${numeroDestino}.\n\nDigite o SEU número de telefone para confirmar o pagamento (ex: 84xxxxxxx ou 86xxxxxxx):`
    );

    if (!numeroCliente) {
        alert("Operação cancelada. É necessário inserir o número para efetuar o pagamento.");
        return;
    }

    let respostaPagamento = null;

    try {
        alert("A enviar pedido de pagamento para a carteira móvel... Por favor, confirme no seu telemóvel!");
        
        // Chamada de Pagamento Real
        respostaPagamento = await efetuarPagamentoRealPaySuite(metodoPagamentoSelecionado, numeroCliente, preco);
        
        alert("Pagamento verificado com sucesso!");
    } catch (error) {
        alert("FALHA NO PAGAMENTO: " + error.message);
        return; // Interrompe imediatamente e NÃO gera a senha nem faz download do PDF
    }

    // REGISTO DA SENHA
    let dados = JSON.parse(localStorage.getItem("senhas")) || {};
    if (!dados[hospital]) dados[hospital] = [];

    const posicao = dados[hospital].length + 1;
    const hora = gerarHoraConsulta(posicao);
    const idSenha = "VF-" + String(posicao).padStart(4, "0");

    const senha = {
        id: idSenha,
        hospital: hospital,
        especialidade: especialidade,
        data: data,
        hora: hora,
        preco: preco,
        pagamento: metodoPagamentoSelecionado,
        numeroRecebedor: numeroDestino,
        txId: respostaPagamento.id || respostaPagamento.tx_id || ("PS-" + Date.now())
    };

    dados[hospital].push(senha);
    localStorage.setItem("senhas", JSON.stringify(dados));

    // 1. DISPARAR O DOWNLOAD DO PDF IMEDIATAMENTE APÓS O PAGAMENTO
    gerarPDFEBaixar(senha);

    // 2. EXIBIR COMPROVATIVO NA TELA
    mostrarCartao(senha);
}

/**
 * GERAÇÃO E DOWNLOAD AUTOMÁTICO DO PDF
 */
function gerarPDFEBaixar(s) {
    if (!window.jspdf) {
        alert("Erro: Biblioteca jsPDF não foi encontrada. Certifique-se de carregar a biblioteca jsPDF no HTML.");
        return;
    }

    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();

    // Estilo Visual do Cabeçalho
    doc.setFillColor(47, 111, 173); // Azul Principal VIDAFONTE
    doc.rect(0, 0, 210, 32, "F");

    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(20);
    doc.text("VIDAFONTE", 15, 18);

    doc.setFontSize(10);
    doc.setFont("helvetica", "normal");
    doc.text("A vida é a fonte de tudo que alimenta", 15, 26);

    // Título do PDF
    doc.setTextColor(40, 40, 40);
    doc.setFontSize(13);
    doc.setFont("helvetica", "bold");
    doc.text("COMPROVATIVO DE SENHA E PAGAMENTO", 15, 44);

    doc.setDrawColor(220, 220, 220);
    doc.line(15, 47, 195, 47);

    // Quadro de Detalhes
    doc.setFillColor(245, 247, 250);
    doc.roundedRect(15, 53, 180, 105, 4, 4, "F");

    doc.setFontSize(14);
    doc.setTextColor(47, 111, 173);
    doc.text(`CÓDIGO DA SENHA: ${s.id}`, 25, 68);

    doc.setFontSize(11);
    doc.setTextColor(50, 50, 50);
    doc.setFont("helvetica", "normal");

    doc.text(`Unidade Sanitária: ${s.hospital}`, 25, 80);
    doc.text(`Especialidade: ${s.especialidade}`, 25, 90);
    doc.text(`Data da Consulta: ${s.data}`, 25, 100);
    doc.text(`Hora Prevista: ${s.hora}`, 25, 110);
    doc.text(`Método de Pagamento: ${s.pagamento}`, 25, 120);
    doc.text(`Número Destino (Recebedor): ${s.numeroRecebedor}`, 25, 130);
    doc.text(`Ref. Transação PaySuite: ${s.txId}`, 25, 140);
    doc.text(`Valor Pago: ${s.preco} MT`, 25, 150);

    // Mensagem final de rodapé
    doc.setFontSize(9);
    doc.setTextColor(120, 120, 120);
    doc.text("Por favor, apresente este comprovativo impresso ou no telemóvel ao chegar à Unidade Sanitária.", 15, 172);

    // REALIZA O DOWNLOAD DIRETO DO FICHEIRO PDF
    doc.save(`Senha_${s.id}_VIDAFONTE.pdf`);
}

function mostrarCartao(s) {
    document.getElementById("cartaoSenha").innerHTML = `
    <div style="background:#e8f4fd; padding:20px; border-radius:10px; border: 1px solid #2f6fad; margin-top:20px;">
        <h3 style="color:#2f6fad; margin-top:0;">✓ Pagamento Confirmado & PDF Descarregado!</h3>
        <p><b>ID da Senha:</b> ${s.id}</p>
        <p><b>Unidade Sanitária:</b> ${s.hospital}</p>
        <p><b>Data / Hora:</b> ${s.data} às ${s.hora}</p>
        <p><b>Destino do Valor:</b> ${s.numeroRecebedor} (${s.pagamento})</p>
        <p><b>Ref. Transação:</b> ${s.txId}</p>
        <button onclick="gerarPDFEBaixar(window.senhaAtual)" style="background:#28a745; color:white; border:none; padding:10px 15px; border-radius:6px; cursor:pointer; margin-top:10px;">
            Baixar PDF Novamente
        </button>
    </div>
    `;
    window.senhaAtual = s;
}
