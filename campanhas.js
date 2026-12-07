/* =====================================================================
   Calendário das campanhas (horário de Brasília)
   Até o fim do Natal ............ natal.html
   Do fim do Natal até a virada .. ano-novo.html
   Depois da virada .............. index.html (página principal)
   Qualquer uma das três páginas leva o visitante para a página da vez,
   mantendo os UTMs. Com a página aberta, a troca acontece sozinha
   quando o contador zera, e também ao voltar para a aba (o navegador
   atrasa os relógios de abas em segundo plano e de computadores que
   hibernaram).
   O endereço mostrado fica só o domínio (sem natal.html / ano-novo.html).
   Subdomínios fixos: principal.dominio, natal.dominio e anonovo.dominio
   abrem sempre a própria página (Natal e Ano Novo até o fim da campanha).
   Para abrir uma página fora do período (conferir, anúncio específico):
   acrescente ?ver=1 ao endereço.
   Para simular uma data no seu computador (só funciona em localhost):
     ?simular=2026-12-28              meia-noite do dia, horário de Brasília
     ?simular=2026-12-28T10:00        horário de Brasília (também :ss e .mmm)
     ?simular=2026-12-28T13:00Z       UTC
     ?simular=2026-12-28T10:00-03:00  fuso explícito (também -0300)
     ?simular=2026-12-28T16:00+03:00  o "+" pode ir literal ou como %2B
   Um valor inválido é ignorado (vale a data real) e gera um aviso no console.
   ===================================================================== */
var Campanha = (function () {
  // Os fins são exclusivos: às 00h00 em ponto a campanha seguinte já vale.
  var FIM_NATAL = new Date("2026-12-26T00:00:00-03:00").getTime();
  var FIM_ANO_NOVO = new Date("2027-01-01T00:00:00-03:00").getTime();
  var PAGINAS = { principal: "index.html", natal: "natal.html", anonovo: "ano-novo.html" };
  var FUSO_PADRAO = -180; // Brasília, em minutos

  // Lê "AAAA-MM-DD[THH:MM[:SS[.mmm]]][Z|±HH:MM|±HHMM]" e devolve o instante
  // em ms, ou NaN se o valor não for uma data real.
  function lerData(bruto) {
    var s = String(bruto).trim();
    // Na query string, "+" pode chegar como espaço (codificação de formulário).
    s = s.replace(/^(\d{4}-\d{2}-\d{2})[ +](?=\d{2}:\d{2})/, "$1T");          // separador data/hora
    s = s.replace(/(T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?) (\d{2}:?\d{2})$/, "$1+$2"); // fuso positivo
    var m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:?\d{2})?)?$/i.exec(s);
    if (!m) return NaN;
    var ano = +m[1], mes = +m[2], dia = +m[3];
    var h = +(m[4] || 0), min = +(m[5] || 0), seg = +(m[6] || 0);
    var ms = m[7] ? +(m[7] + "00").slice(0, 3) : 0;
    if (mes < 1 || mes > 12 || dia < 1 || h > 23 || min > 59 || seg > 59) return NaN;
    var base = Date.UTC(ano, mes - 1, dia, h, min, seg, ms);
    if (new Date(base).getUTCDate() !== dia) return NaN; // 31/11, 29/02 fora de ano bissexto...
    var fuso = FUSO_PADRAO;
    if (m[8] && m[8].toUpperCase() === "Z") fuso = 0;
    else if (m[8]) {
      var o = /^([+-])(\d{2}):?(\d{2})$/.exec(m[8]);
      if (+o[2] > 23 || +o[3] > 59) return NaN;
      fuso = (o[1] === "-" ? -1 : 1) * (+o[2] * 60 + +o[3]);
    }
    return base - fuso * 60000;
  }

  // Lê o parâmetro direto da URL (URLSearchParams trocaria o "+" literal por espaço).
  function lerParametro(busca, nome) {
    var m = new RegExp("[?&]" + nome + "=([^&#]*)").exec(busca);
    if (!m) return null;
    try { return decodeURIComponent(m[1]); } catch (e) { return m[1]; } // "%" malformado: segue cru e cai no aviso
  }

  var local = /^((?:[a-z0-9-]+\.)?localhost|127\.0\.0\.1|\[::1\]|)$/.test(location.hostname);
  var desvio = 0;
  var simulado = local ? lerParametro(location.search, "simular") : null;
  if (simulado !== null) {
    var alvoSim = lerData(simulado);
    if (isNaN(alvoSim)) {
      if (window.console) console.warn("[Campanha] ?simular inválido, usando a data real: " + simulado);
    } else {
      desvio = alvoSim - Date.now();
    }
  }
  function agora() { return Date.now() + desvio; }

  function daVez(t) {
    if (t === undefined) t = agora();
    if (t < FIM_NATAL) return "natal";
    if (t < FIM_ANO_NOVO) return "anonovo";
    return "principal";
  }
  function ir(pagina) {
    if (window.__REDIR) return;
    window.__REDIR = true; // os pixels não disparam numa página que está sendo trocada
    location.replace(PAGINAS[pagina] + location.search + location.hash);
  }

  var timer = null, ouvindo = false;
  // Mostra só o domínio na barra de endereço (sem /natal.html), mantendo UTMs e âncora.
  // Ao recarregar, o endereço raiz leva de novo à página da vez.
  function limparEndereco(arquivo) {
    var p = location.pathname, fim = "/" + arquivo;
    if (!window.history || !history.replaceState || p.slice(-fim.length) !== fim) return;
    try { history.replaceState(history.state, "", p.slice(0, -arquivo.length) + location.search + location.hash); } catch (e) {}
  }
  // Subdomínio fixo: principal.dominio, natal.dominio e anonovo.dominio abrem sempre
  // a própria página (o vercel.json manda a raiz de cada um para o arquivo certo).
  // Natal e Ano Novo só seguem o calendário depois que a campanha deles acabar.
  var SUB = (function () {
    var m = /^(principal|natal|anonovo|ano-novo)[.-]/.exec(location.hostname);
    return m ? (m[1] === "ano-novo" ? "anonovo" : m[1]) : null;
  })();
  function fimDe(pagina) { return pagina === "natal" ? FIM_NATAL : pagina === "anonovo" ? FIM_ANO_NOVO : 0; }

  function rota(estaPagina) {
    if (/[?&]ver=/.test(location.search)) return;
    if (timer) { clearTimeout(timer); timer = null; }
    var alvo = daVez();
    if (SUB && SUB === estaPagina && (estaPagina === "principal" || agora() < fimDe(estaPagina))) alvo = estaPagina;
    if (alvo !== estaPagina) { ir(alvo); return; }
    limparEndereco(PAGINAS[estaPagina]);
    var fim = fimDe(estaPagina);
    if (fim) {
      // Atrasos acima de ~24,8 dias estouram o setTimeout: limita e reagenda.
      timer = setTimeout(function () { rota(estaPagina); }, Math.min(2147483647, Math.max(0, fim - agora())));
    }
    if (!ouvindo) {
      ouvindo = true;
      var conferir = function () { if (document.visibilityState !== "hidden") rota(estaPagina); };
      document.addEventListener("visibilitychange", conferir);
      window.addEventListener("pageshow", function (e) { if (e.persisted) rota(estaPagina); }); // volta pelo histórico
      window.addEventListener("focus", conferir);
    }
  }
  return { rota: rota, agora: agora, daVez: daVez, lerData: lerData, FIM_NATAL: FIM_NATAL, FIM_ANO_NOVO: FIM_ANO_NOVO };
})();
