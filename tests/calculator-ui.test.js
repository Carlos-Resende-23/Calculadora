const test = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const { JSDOM } = require("jsdom")

const projectRoot = path.resolve(__dirname, "..")

test("inclui arquivos e metadados de PWA", () => {
  const html = fs.readFileSync(path.join(projectRoot, "index.html"), "utf8")
  const script = fs.readFileSync(
    path.join(projectRoot, "script.js"),
    "utf8",
  )
  const manifest = JSON.parse(
    fs.readFileSync(path.join(projectRoot, "manifest.json"), "utf8"),
  )
  const serviceWorker = fs.readFileSync(
    path.join(projectRoot, "service-worker.js"),
    "utf8",
  )

  assert.match(html, /rel="manifest" href="manifest\.json"/)
  assert.equal(manifest.display, "standalone")
  assert.ok(manifest.icons.length >= 2)
  assert.match(serviceWorker, /addAll\(APP_SHELL\)/)
  assert.match(serviceWorker, /const CACHE_NAME = "calculadora-v6"/)
  assert.match(serviceWorker, /type === "SKIP_WAITING"/)
  assert.match(html, /id="atualizacao-app"/)
  assert.match(html, /id="atualizar-app"/)
  assert.match(script, /waitingServiceWorker\.postMessage/)
  assert.match(
    serviceWorker,
    /fetch\(request\)[\s\S]*\.catch\(\(\) => caches\.match\(request\)\)/,
  )
})

function click(dom, selector) {
  dom.window.document.querySelector(selector).click()
}

function clickCalculatorButton(dom, value) {
  const button = Array.from(
    dom.window.document.querySelectorAll(".calc-buttons .calc-button"),
  ).find((candidate) => candidate.textContent.trim() === value)

  assert.ok(button, `Botão ${value} não encontrado`)
  button.click()
}

async function createCalculatorDom({
  fetchImpl,
  cachedQuote,
  accelerateQuoteTimeout = false,
  selectedCurrency,
} = {}) {
  const html = fs.readFileSync(path.join(projectRoot, "index.html"), "utf8")
  const coreSource = fs.readFileSync(
    path.join(projectRoot, "calculator-core.js"),
    "utf8",
  )
  const scriptSource = fs.readFileSync(
    path.join(projectRoot, "script.js"),
    "utf8",
  )

  const dom = new JSDOM(html, {
    runScripts: "outside-only",
    url: "http://localhost/",
  })

  if (cachedQuote) {
    dom.window.localStorage.setItem(
      "calculator-usdbrl-cache",
      JSON.stringify(cachedQuote),
    )
  }

  if (selectedCurrency) {
    dom.window.localStorage.setItem("calculator-currency", selectedCurrency)
  }

  if (accelerateQuoteTimeout) {
    const nativeSetTimeout = dom.window.setTimeout.bind(dom.window)
    dom.window.setTimeout = (callback, delay, ...args) =>
      nativeSetTimeout(callback, delay === 8000 ? 10 : delay, ...args)
  }

  dom.window.fetch =
    fetchImpl ||
    (async () => ({
      ok: true,
      json: async () => ({
        USDBRL: {
          bid: "5.00",
          pctChange: "1.25",
        },
      }),
    }))

  dom.window.eval(coreSource)
  dom.window.eval(scriptSource)
  await new Promise((resolve) => dom.window.setTimeout(resolve, 0))

  return dom
}

test("realiza uma operação com os botões e salva no histórico", async () => {
  const dom = await createCalculatorDom()

  clickCalculatorButton(dom, "9")
  clickCalculatorButton(dom, "+")
  clickCalculatorButton(dom, "2")
  clickCalculatorButton(dom, "=")

  assert.equal(dom.window.document.querySelector(".screen").textContent, "11")
  assert.match(
    dom.window.document.querySelector("#history").textContent,
    /9 \+ 2 = 11/,
  )

  dom.window.close()
})

test("restaura o resultado salvo no histórico", async () => {
  const dom = await createCalculatorDom()
  dom.window.localStorage.setItem(
    "calculator-history",
    JSON.stringify(["12 + 3 = 15"]),
  )

  dom.window.location.reload
  dom.window.eval(fs.readFileSync(path.join(projectRoot, "script.js"), "utf8"))

  click(dom, ".history-restore")
  assert.equal(dom.window.document.querySelector(".screen").textContent, "15")

  dom.window.close()
})

test("exporta o histórico para CSV e desabilita a ação quando está vazio", async () => {
  const dom = await createCalculatorDom()
  try {
    const exportButton = dom.window.document.querySelector("#export-history")

    assert.equal(exportButton.disabled, true)

    dom.window.localStorage.setItem(
      "calculator-history",
      JSON.stringify(["2 + 3 = 5", 'Nota, "especial"']),
    )
    dom.window.eval(fs.readFileSync(path.join(projectRoot, "script.js"), "utf8"))
    assert.equal(exportButton.disabled, false)

    let downloadedBlob
    let downloadedFilename
    dom.window.Blob = class {
      constructor(parts, options) {
        this.parts = parts
        this.options = options
      }
    }
    dom.window.URL.createObjectURL = (blob) => {
      downloadedBlob = blob
      return "blob:http://localhost/historico"
    }
    dom.window.URL.revokeObjectURL = () => {}
    dom.window.HTMLAnchorElement.prototype.click = function () {
      downloadedFilename = this.download
    }

    exportButton.click()

    assert.equal(
      downloadedFilename,
      `calculadora-historico-${new Date().toISOString().slice(0, 10)}.csv`,
    )
    assert.equal(downloadedBlob.options.type, "text/csv;charset=utf-8")
    assert.equal(
      downloadedBlob.parts.join(""),
      '\uFEFF"Operação","Resultado"\r\n"2 + 3","5"\r\n"Nota, ""especial""",""',
    )
  } finally {
    dom.window.close()
  }
})

test("aceita operações pelo teclado e trata divisão por zero", async () => {
  const dom = await createCalculatorDom()
  const keyboard = new dom.window.KeyboardEvent("keydown", {
    key: "8",
    bubbles: true,
  })
  dom.window.document.dispatchEvent(keyboard)

  dom.window.document.dispatchEvent(
    new dom.window.KeyboardEvent("keydown", { key: "/", bubbles: true }),
  )
  dom.window.document.dispatchEvent(
    new dom.window.KeyboardEvent("keydown", { key: "0", bubbles: true }),
  )
  dom.window.document.dispatchEvent(
    new dom.window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
  )

  assert.equal(dom.window.document.querySelector(".screen").textContent, "Erro")

  dom.window.close()
})

test("salva tema e anotações no localStorage", async () => {
  const dom = await createCalculatorDom()

  click(dom, "#alternar-tema")
  assert.equal(dom.window.document.body.dataset.theme, "usa")

  const notes = dom.window.document.querySelector("#notes")
  notes.value = "Comprar dólar"
  notes.dispatchEvent(new dom.window.Event("input", { bubbles: true }))

  assert.equal(dom.window.localStorage.getItem("calculator-theme"), "usa")
  assert.equal(
    dom.window.localStorage.getItem("calculator-notes"),
    "Comprar dólar",
  )

  dom.window.close()
})

test("exibe uma cotação e converte o visor de reais para dólares", async () => {
  const dom = await createCalculatorDom()
  await new Promise((resolve) => dom.window.setTimeout(resolve, 0))

  assert.equal(
    dom.window.document.querySelector("#valor-cotacao").textContent,
    "R$ 5,00",
  )

  clickCalculatorButton(dom, "7")

  await dom.window.document.querySelector("#btn-converter").click()
  await new Promise((resolve) => dom.window.setTimeout(resolve, 0))

  assert.match(
    dom.window.document.querySelector("#resultado-conversao").textContent,
    /\$1\.40/,
  )

  dom.window.close()
})

test("seleciona outra moeda, atualiza sua cotação e converte usando-a", async () => {
  const requestedUrls = []
  const dom = await createCalculatorDom({
    fetchImpl: async (url) => {
      requestedUrls.push(url)
      const currency = url.split("/").pop().split("-")[0]
      const rates = { USD: "5.00", EUR: "6.25", GBP: "7.50" }
      return {
        ok: true,
        json: async () => ({
          [`${currency}BRL`]: {
            bid: rates[currency],
            pctChange: "0.50",
          },
        }),
      }
    },
  })

  clickCalculatorButton(dom, "1")
  clickCalculatorButton(dom, "0")
  const currencySelect = dom.window.document.querySelector("#currency-select")
  currencySelect.value = "EUR"
  currencySelect.dispatchEvent(
    new dom.window.Event("change", { bubbles: true }),
  )
  await new Promise((resolve) => dom.window.setTimeout(resolve, 0))

  assert.ok(requestedUrls.some((url) => url.endsWith("/EUR-BRL")))
  assert.equal(
    dom.window.document.querySelector("#cotacao-paridade").textContent,
    "BRL por 1 EUR",
  )
  assert.equal(
    dom.window.document.querySelector("#valor-cotacao").textContent,
    "R$ 6,25",
  )
  assert.equal(
    dom.window.document.querySelector("#btn-converter").textContent,
    "EUR",
  )
  assert.equal(dom.window.localStorage.getItem("calculator-currency"), "EUR")

  click(dom, "#btn-converter")
  await new Promise((resolve) => dom.window.setTimeout(resolve, 0))
  assert.match(
    dom.window.document.querySelector("#resultado-conversao").textContent,
    /1,60/,
  )

  dom.window.close()
})

test("restaura a moeda escolhida salva no navegador", async () => {
  const dom = await createCalculatorDom({
    selectedCurrency: "GBP",
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({
        GBPBRL: { bid: "7.50", pctChange: "0.25" },
      }),
    }),
  })

  assert.equal(dom.window.document.querySelector("#currency-select").value, "GBP")
  assert.equal(
    dom.window.document.querySelector("#cotacao-titulo").textContent,
    "Cotação da libra esterlina",
  )
  dom.window.close()
})

test("realiza soma decimal sem artefatos de ponto flutuante", async () => {
  const dom = await createCalculatorDom()

  for (const key of ["0", ".", "1", "+", "0", ".", "2", "Enter"]) {
    dom.window.document.dispatchEvent(
      new dom.window.KeyboardEvent("keydown", { key, bubbles: true }),
    )
  }

  assert.equal(dom.window.document.querySelector(".screen").textContent, "0.3")
  dom.window.close()
})

test("repete a última operação ao pressionar igual novamente", async () => {
  const dom = await createCalculatorDom()

  for (const key of ["1", "2", "+", "3", "Enter", "Enter", "Enter"]) {
    dom.window.document.dispatchEvent(
      new dom.window.KeyboardEvent("keydown", { key, bubbles: true }),
    )
  }

  assert.equal(dom.window.document.querySelector(".screen").textContent, "21")
  assert.match(
    dom.window.document.querySelector("#history").textContent,
    /15 \+ 3 = 18/,
  )
  dom.window.close()
})

test("nova entrada limpa a operação repetida", async () => {
  const dom = await createCalculatorDom()

  for (const key of ["1", "2", "+", "3", "Enter", "5"]) {
    dom.window.document.dispatchEvent(
      new dom.window.KeyboardEvent("keydown", { key, bubbles: true }),
    )
  }

  dom.window.document.dispatchEvent(
    new dom.window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
  )

  assert.equal(dom.window.document.querySelector(".screen").textContent, "5")
  dom.window.close()
})

test("aplica precedência entre multiplicação, divisão, soma e subtração", async () => {
  const dom = await createCalculatorDom()

  for (const keys of [
    ["2", "+", "3", "*", "4", "Enter"],
    ["C", "8", "/", "2", "+", "1", "Enter"],
  ]) {
    for (const key of keys) {
      dom.window.document.dispatchEvent(
        new dom.window.KeyboardEvent("keydown", {
          key,
          bubbles: true,
        }),
      )
    }

    assert.equal(
      dom.window.document.querySelector(".screen").textContent,
      keys.includes("*") ? "14" : "5",
    )
  }

  dom.window.close()
})

test("soma, recupera, subtrai e limpa a memória persistente", async () => {
  const dom = await createCalculatorDom()

  clickCalculatorButton(dom, "C")
  for (const value of ["1", "0"]) {
    clickCalculatorButton(dom, value)
  }
  clickCalculatorButton(dom, "M+")

  assert.equal(
    dom.window.document.querySelector("#memory-status").textContent,
    "Memória: 10",
  )
  assert.equal(
    dom.window.localStorage.getItem("calculator-memory"),
    "10",
  )

  clickCalculatorButton(dom, "C")
  clickCalculatorButton(dom, "3")
  clickCalculatorButton(dom, "M−")

  assert.equal(
    dom.window.document.querySelector("#memory-status").textContent,
    "Memória: 7",
  )

  clickCalculatorButton(dom, "C")
  clickCalculatorButton(dom, "MR")
  assert.equal(dom.window.document.querySelector(".screen").textContent, "7")

  clickCalculatorButton(dom, "MC")
  assert.equal(
    dom.window.document.querySelector("#memory-status").textContent,
    "Memória vazia",
  )
  assert.equal(
    dom.window.localStorage.getItem("calculator-memory"),
    null,
  )

  dom.window.close()
})

test("carrega o valor da memória salvo no navegador", async () => {
  const dom = await createCalculatorDom()
  dom.window.localStorage.setItem("calculator-memory", "12.5")

  dom.window.eval(
    fs.readFileSync(path.join(projectRoot, "script.js"), "utf8"),
  )
  clickCalculatorButton(dom, "MR")

  assert.equal(dom.window.document.querySelector(".screen").textContent, "12.5")
  assert.match(
    dom.window.document.querySelector("#memory-status").textContent,
    /12\.5/,
  )

  dom.window.close()
})

test("calcula porcentagens de acordo com a operação selecionada", async () => {
  const dom = await createCalculatorDom()
  const cases = [
    { operator: "+", expected: "220" },
    { operator: "−", expected: "180" },
    { operator: "×", expected: "20" },
    { operator: "÷", expected: "2000" },
  ]

  for (const { operator, expected } of cases) {
    clickCalculatorButton(dom, "C")
    for (const value of ["2", "0", "0", operator, "1", "0"]) {
      clickCalculatorButton(dom, value)
    }

    clickCalculatorButton(dom, "%")
    clickCalculatorButton(dom, "=")

    assert.equal(dom.window.document.querySelector(".screen").textContent, expected)
  }

  assert.match(
    dom.window.document.querySelector("#history").textContent,
    /200 \+ 10% = 220/,
  )

  dom.window.close()
})

test("converte porcentagem sem operação para fração decimal", async () => {
  const dom = await createCalculatorDom()

  for (const value of ["5", "0"]) {
    clickCalculatorButton(dom, value)
  }
  clickCalculatorButton(dom, "%")

  assert.equal(dom.window.document.querySelector(".screen").textContent, "0.5")
  dom.window.close()
})

test("calcula porcentagem contextual pelo teclado", async () => {
  const dom = await createCalculatorDom()

  for (const key of ["2", "0", "0", "+", "1", "0", "%", "Enter"]) {
    dom.window.document.dispatchEvent(
      new dom.window.KeyboardEvent("keydown", { key, bubbles: true }),
    )
  }

  assert.equal(dom.window.document.querySelector(".screen").textContent, "220")
  dom.window.close()
})

test("identifica cotação carregada do cache quando a API falha", async () => {
  const dom = await createCalculatorDom({
    fetchImpl: async () => {
      throw new Error("API indisponível")
    },
    cachedQuote: {
      quote: {
        bid: "4.75",
        pctChange: "0.80",
      },
      cachedAt: "2026-12-08T19:00:00.000Z",
    },
  })

  await new Promise((resolve) => dom.window.setTimeout(resolve, 10))

  assert.equal(
    dom.window.document.querySelector("#valor-cotacao").textContent,
    "R$ 4,75",
  )
  assert.match(
    dom.window.document.querySelector("#atualizacao-cotacao").textContent,
    /Cotação em cache/,
  )

  dom.window.close()
})

test("usa cotação em cache ao exceder o timeout da API", async () => {
  const dom = await createCalculatorDom({
    accelerateQuoteTimeout: true,
    fetchImpl: async (_url, options) =>
      new Promise((_resolve, reject) => {
        if (options.signal?.aborted) {
          reject(new Error("Consulta cancelada"))
          return
        }

        options.signal?.addEventListener(
          "abort",
          () => reject(new Error("Consulta cancelada")),
          { once: true },
        )
      }),
    cachedQuote: {
      quote: {
        bid: "4.60",
        pctChange: "-0.25",
      },
      cachedAt: "2026-12-08T18:30:00.000Z",
    },
  })

  await new Promise((resolve) => dom.window.setTimeout(resolve, 30))

  assert.equal(
    dom.window.document.querySelector("#valor-cotacao").textContent,
    "R$ 4,60",
  )
  assert.match(
    dom.window.document.querySelector("#atualizacao-cotacao").textContent,
    /Cotação em cache/,
  )
  assert.equal(
    dom.window.document.querySelector("#atualizar-cotacao").disabled,
    false,
  )

  dom.window.close()
})
