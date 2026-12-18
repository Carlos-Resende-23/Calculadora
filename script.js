const HISTORY_STORAGE_KEY = "calculator-history"
const THEME_STORAGE_KEY = "calculator-theme"
const NOTES_STORAGE_KEY = "calculator-notes"
const QUOTE_CACHE_STORAGE_KEY = "calculator-usdbrl-cache"
const MEMORY_STORAGE_KEY = "calculator-memory"
const API_URL = "https://economia.awesomeapi.com.br/json/last/USD-BRL"
const MAX_HISTORY_ENTRIES = 50
const QUOTE_REQUEST_TIMEOUT_MS = 8000

const screen = document.querySelector(".screen")
const historyList = document.querySelector("#history")
const clearHistoryButton = document.querySelector("#clear-history")
const exportHistoryButton = document.querySelector("#export-history")
const clearNotesButton = document.querySelector("#clear-notes")
const cotacaoElement = document.querySelector("#cotacao-dolar")
const valorCotacaoElement = document.querySelector("#valor-cotacao")
const variacaoCotacaoElement = document.querySelector("#variacao-cotacao")
const atualizacaoCotacaoElement = document.querySelector("#atualizacao-cotacao")
const atualizarCotacaoButton = document.querySelector("#atualizar-cotacao")
const themeToggleButton = document.querySelector("#alternar-tema")
const btnConverter = document.getElementById("btn-converter")
const resultadoConversaoElement = document.querySelector("#resultado-conversao")
const notesInput = document.querySelector("#notes")
const appUpdateElement = document.querySelector("#atualizacao-app")
const appUpdateButton = document.querySelector("#atualizar-app")
const memoryStatusElement = document.querySelector("#memory-status")

const calculatorState = {
  displayValue: "0",
  firstOperand: null,
  operator: null,
  repeatOperator: null,
  repeatOperand: null,
  waitingForNextValue: false,
  percentageInput: null,
  expressionParts: [],
  repeatExpressionParts: null,
  expressionJustEvaluated: false,
}

let dadosCotacaoAtual = null
let cotacaoAtualizadaEm = null
let requisicaoCotacao = null
let cotacaoEstaEmCache = false
let waitingServiceWorker = null
let reloadAfterUpdate = false
let memoryValue = 0

function updateScreen() {
  if (!screen) return

  screen.textContent = calculatorState.displayValue
  screen.setAttribute(
    "aria-label",
    `Visor da calculadora com valor ${calculatorState.displayValue}`,
  )
}

function setErrorState() {
  calculatorState.displayValue = "Erro"
  calculatorState.firstOperand = null
  calculatorState.operator = null
  calculatorState.repeatOperator = null
  calculatorState.repeatOperand = null
  calculatorState.waitingForNextValue = true
  calculatorState.percentageInput = null
  calculatorState.expressionParts = []
  calculatorState.repeatExpressionParts = null
  calculatorState.expressionJustEvaluated = false
  updateScreen()
}

function resetCalculator() {
  calculatorState.displayValue = "0"
  calculatorState.firstOperand = null
  calculatorState.operator = null
  calculatorState.repeatOperator = null
  calculatorState.repeatOperand = null
  calculatorState.waitingForNextValue = false
  calculatorState.percentageInput = null
  calculatorState.expressionParts = []
  calculatorState.repeatExpressionParts = null
  calculatorState.expressionJustEvaluated = false
  updateScreen()
}

function formatResult(value) {
  return window.CalculatorCore.formatResult(value)
}

function applyNumber(value) {
  calculatorState.percentageInput = null
  calculatorState.repeatOperator = null
  calculatorState.repeatOperand = null
  calculatorState.repeatExpressionParts = null

  if (calculatorState.displayValue === "Erro") {
    calculatorState.displayValue = "0"
    calculatorState.firstOperand = null
    calculatorState.operator = null
    calculatorState.waitingForNextValue = false
  }

  if (calculatorState.waitingForNextValue) {
    calculatorState.displayValue = "0"
    calculatorState.waitingForNextValue = false
    if (calculatorState.expressionJustEvaluated) {
      calculatorState.expressionParts = []
    }
  }

  calculatorState.expressionJustEvaluated = false

  if (value === ".") {
    if (calculatorState.displayValue.includes(".")) {
      return
    }

    calculatorState.displayValue =
      calculatorState.displayValue === "0"
        ? "0."
        : `${calculatorState.displayValue}.`
    updateScreen()
    return
  }

  calculatorState.displayValue =
    calculatorState.displayValue === "0"
      ? value
      : `${calculatorState.displayValue}${value}`
  updateScreen()
}

function handleOperator(nextOperator) {
  if (calculatorState.displayValue === "Erro") {
    return
  }

  calculatorState.repeatOperator = null
  calculatorState.repeatOperand = null
  calculatorState.repeatExpressionParts = null
  const currentValue = Number.parseFloat(calculatorState.displayValue)

  if (!Number.isFinite(currentValue)) {
    return
  }

  if (calculatorState.expressionJustEvaluated) {
    calculatorState.expressionParts = [currentValue]
    calculatorState.expressionJustEvaluated = false
  } else if (calculatorState.expressionParts.length === 0) {
    calculatorState.expressionParts = [currentValue]
  } else {
    const lastPart = calculatorState.expressionParts.at(-1)
    if (
      typeof lastPart === "string" &&
      calculatorState.waitingForNextValue
    ) {
      calculatorState.expressionParts[calculatorState.expressionParts.length - 1] =
        nextOperator
    } else if (typeof lastPart === "string") {
      calculatorState.expressionParts.push(currentValue, nextOperator)
    } else {
      calculatorState.expressionParts.push(currentValue, nextOperator)
    }
  }

  const lastOperatorIndex = calculatorState.expressionParts
    .map((part) => typeof part === "string")
    .lastIndexOf(true)
  if (lastOperatorIndex >= 0) {
    calculatorState.operator =
      calculatorState.expressionParts[lastOperatorIndex]
  } else {
    calculatorState.operator = null
  }

  if (
    calculatorState.expressionParts.length > 0 &&
    typeof calculatorState.expressionParts.at(-1) !== "string"
  ) {
    calculatorState.expressionParts.push(nextOperator)
  }

  calculatorState.firstOperand = calculatorState.expressionParts[0]
  calculatorState.operator = nextOperator
  calculatorState.waitingForNextValue = true
  calculatorState.percentageInput = null
  updateScreen()
}

function calculate(leftValue, rightValue, operator) {
  return window.CalculatorCore.calculate(leftValue, rightValue, operator)
}

function evaluateExpressionParts(parts) {
  const values = [...parts]

  for (let index = 1; index < values.length - 1; index += 2) {
    const operator = values[index]
    if (operator === "×" || operator === "÷") {
      const result = calculate(values[index - 1], values[index + 1], operator)
      values.splice(index - 1, 3, result)
      index -= 2
    }
  }

  let result = values[0]
  for (let index = 1; index < values.length - 1; index += 2) {
    result = calculate(result, values[index + 1], values[index])
  }

  return result
}

function evaluateExpression() {
  if (calculatorState.displayValue === "Erro") {
    return
  }

  const isRepeating = calculatorState.expressionParts.length === 0 &&
    calculatorState.repeatExpressionParts !== null

  try {
    const currentValue = Number.parseFloat(calculatorState.displayValue)
    let parts
    let lastOperator = null
    let rightValue = null

    if (isRepeating) {
      parts = [currentValue]
      for (const part of calculatorState.repeatExpressionParts) {
        parts.push(part)
      }
    } else {
      if (calculatorState.expressionParts.length === 0) {
        return
      }

      parts = [...calculatorState.expressionParts]
      if (typeof parts.at(-1) === "string") {
        parts.push(currentValue)
      } else if (parts.length > 0) {
        parts.push(currentValue)
      }
    }

    if (!isRepeating) {
      for (let index = parts.length - 2; index >= 1; index -= 2) {
        if (typeof parts[index] === "string") {
          lastOperator = parts[index]
          rightValue = parts[index + 1]
          break
        }
      }
    } else {
      lastOperator = parts[1]
      rightValue = parts[2]
    }

    const result = evaluateExpressionParts(parts)
    const formattedResult = formatResult(result)
    let expressionParts

    if (isRepeating) {
      expressionParts = [
        `${currentValue}`,
        lastOperator,
        `${rightValue}`,
      ]
    } else if (calculatorState.percentageInput !== null) {
      expressionParts = parts.map((part, index) =>
        index === parts.length - 1
          ? `${calculatorState.percentageInput}%`
          : `${part}`,
      )
    } else {
      expressionParts = parts.map((part) => `${part}`)
    }

    addHistoryEntry(`${expressionParts.join(" ")} = ${formattedResult}`)

    if (!isRepeating) {
      calculatorState.repeatOperator = lastOperator
      calculatorState.repeatOperand = rightValue
      calculatorState.repeatExpressionParts =
        lastOperator !== null ? [lastOperator, rightValue] : null
    }

    calculatorState.displayValue = formattedResult
    calculatorState.firstOperand = null
    calculatorState.operator = null
    calculatorState.waitingForNextValue = true
    calculatorState.percentageInput = null
    calculatorState.expressionParts = []
    calculatorState.expressionJustEvaluated = true
    updateScreen()
  } catch (error) {
    setErrorState()
    console.error(error)
  }
}

function handlePercent() {
  if (
    calculatorState.displayValue === "Erro" ||
    calculatorState.percentageInput !== null
  ) {
    return
  }

  const currentValue = Number.parseFloat(calculatorState.displayValue)

  if (!Number.isFinite(currentValue)) {
    return
  }

  if (calculatorState.operator && calculatorState.waitingForNextValue) {
    return
  }

  try {
    let percentageValue

    if (calculatorState.operator && calculatorState.firstOperand !== null) {
      percentageValue =
        calculatorState.operator === "+" || calculatorState.operator === "−"
          ? calculate(
              calculate(calculatorState.firstOperand, currentValue, "×"),
              100,
              "÷",
            )
          : calculate(currentValue, 100, "÷")
      calculatorState.percentageInput = currentValue
    } else {
      percentageValue = calculate(currentValue, 100, "÷")
    }

    calculatorState.displayValue = formatResult(percentageValue)
    updateScreen()
  } catch (error) {
    setErrorState()
    console.error(error)
  }
}

function applyBackspace() {
  if (calculatorState.displayValue === "Erro") {
    resetCalculator()
    return
  }

  if (calculatorState.waitingForNextValue) {
    return
  }

  calculatorState.percentageInput = null

  if (calculatorState.displayValue.length <= 1) {
    calculatorState.displayValue = "0"
  } else {
    calculatorState.displayValue = calculatorState.displayValue.slice(0, -1)
  }

  updateScreen()
}

function updateMemoryStatus() {
  if (!memoryStatusElement) return

  memoryStatusElement.textContent =
    memoryValue === 0
      ? "Memória vazia"
      : `Memória: ${formatResult(memoryValue)}`
}

function saveMemory() {
  try {
    if (memoryValue === 0) {
      localStorage.removeItem(MEMORY_STORAGE_KEY)
    } else {
      localStorage.setItem(MEMORY_STORAGE_KEY, String(memoryValue))
    }
  } catch {
    console.warn("Não foi possível salvar a memória no navegador.")
  }

  updateMemoryStatus()
}

function loadMemory() {
  try {
    const storedMemory = localStorage.getItem(MEMORY_STORAGE_KEY)
    const parsedMemory = Number.parseFloat(storedMemory)
    memoryValue = Number.isFinite(parsedMemory) ? parsedMemory : 0
  } catch {
    memoryValue = 0
  }

  updateMemoryStatus()
}

function clearMemory() {
  memoryValue = 0
  saveMemory()
}

function recallMemory() {
  calculatorState.displayValue = formatResult(memoryValue)
  calculatorState.firstOperand = null
  calculatorState.operator = null
  calculatorState.repeatOperator = null
  calculatorState.repeatOperand = null
  calculatorState.waitingForNextValue = true
  calculatorState.percentageInput = null
  calculatorState.expressionParts = []
  calculatorState.repeatExpressionParts = null
  calculatorState.expressionJustEvaluated = true
  updateScreen()
}

function addToMemory(operator) {
  if (calculatorState.displayValue === "Erro") {
    return
  }

  const displayValue = Number.parseFloat(calculatorState.displayValue)
  if (!Number.isFinite(displayValue)) {
    return
  }

  try {
    memoryValue =
      operator === "M+"
        ? calculate(memoryValue, displayValue, "+")
        : calculate(memoryValue, displayValue, "−")
    memoryValue = Number(formatResult(memoryValue))
    saveMemory()
  } catch (error) {
    console.error(error)
  }
}

function handleCalculatorAction(value) {
  if (value === "MC") {
    clearMemory()
    return
  }

  if (value === "MR") {
    recallMemory()
    return
  }

  if (value === "M+" || value === "M−" || value === "M-") {
    addToMemory(value === "M+" ? "M+" : "M-")
    return
  }

  if (/[0-9]/.test(value)) {
    applyNumber(value)
    return
  }

  if (value === "." || value === ",") {
    applyNumber(".")
    return
  }

  switch (value) {
    case "C":
      resetCalculator()
      break
    case "←":
      applyBackspace()
      break
    case "%":
      handlePercent()
      break
    case "+":
    case "−":
    case "×":
    case "÷":
      handleOperator(value)
      break
    case "=":
      evaluateExpression()
      break
    default:
      break
  }
}

function addHistoryEntry(expression) {
  if (typeof expression !== "string" || expression.trim() === "") {
    return
  }

  const history = getHistory()
  history.unshift(expression)
  const recentHistory = history.slice(0, MAX_HISTORY_ENTRIES)
  saveHistory(recentHistory)
  renderHistory(recentHistory)
}

function getHistory() {
  try {
    const storedHistory = JSON.parse(localStorage.getItem(HISTORY_STORAGE_KEY))

    if (!Array.isArray(storedHistory)) {
      return []
    }

    return storedHistory
      .filter((item) => typeof item === "string" && item.trim() !== "")
      .slice(0, MAX_HISTORY_ENTRIES)
  } catch {
    return []
  }
}

function saveHistory(history) {
  try {
    localStorage.setItem(
      HISTORY_STORAGE_KEY,
      JSON.stringify(history.slice(0, MAX_HISTORY_ENTRIES)),
    )
  } catch {
    console.warn("Não foi possível salvar o histórico no navegador.")
  }
}

function renderHistory(history) {
  const safeHistory = Array.isArray(history) ? history : []

  if (exportHistoryButton) {
    exportHistoryButton.disabled = safeHistory.length === 0
  }

  if (!historyList) return

  historyList.innerHTML = ""

  if (safeHistory.length === 0) {
    const emptyItem = document.createElement("li")
    emptyItem.className = "history-empty"
    emptyItem.textContent = "Nenhum cálculo ainda."
    historyList.append(emptyItem)
    return
  }

  safeHistory.forEach((expression) => {
    const item = document.createElement("li")
    item.className = "history-item"
    const result = getHistoryResult(expression)

    if (result === null) {
      item.textContent = expression
    } else {
      const restoreButton = document.createElement("button")
      restoreButton.className = "history-restore"
      restoreButton.type = "button"
      restoreButton.textContent = expression
      restoreButton.setAttribute(
        "aria-label",
        `Restaurar resultado ${result} da operação ${expression}`,
      )
      item.append(restoreButton)
    }

    historyList.append(item)
  })
}

function exportHistory() {
  const history = getHistory()
  if (history.length === 0) return

  const rows = [
    ["Operação", "Resultado"],
    ...history.map((expression) => {
      const result = getHistoryResult(expression)
      const resultSeparator = expression.lastIndexOf(" = ")
      const operation =
        result === null ? expression : expression.slice(0, resultSeparator)

      return [operation, result || ""]
    }),
  ]
  const csv = rows
    .map((row) =>
      row
        .map((value) => `"${value.replace(/"/g, '""')}"`)
        .join(","),
    )
    .join("\r\n")
  const blob = new Blob([`\uFEFF${csv}`], {
    type: "text/csv;charset=utf-8",
  })
  const url = URL.createObjectURL(blob)
  const downloadLink = document.createElement("a")
  const date = new Date().toISOString().slice(0, 10)

  downloadLink.href = url
  downloadLink.download = `calculadora-historico-${date}.csv`
  document.body.append(downloadLink)
  downloadLink.click()
  downloadLink.remove()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

function getHistoryResult(expression) {
  const match = expression.match(/= (-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)$/i)

  if (!match || !Number.isFinite(Number(match[1]))) {
    return null
  }

  return match[1]
}

function restoreHistoryResult(expression) {
  const result = getHistoryResult(expression)
  if (result === null) return

  calculatorState.displayValue = result
  calculatorState.firstOperand = null
  calculatorState.operator = null
  calculatorState.repeatOperator = null
  calculatorState.repeatOperand = null
  calculatorState.waitingForNextValue = true
  updateScreen()
}

function clearHistory() {
  try {
    localStorage.removeItem(HISTORY_STORAGE_KEY)
  } catch {
    console.warn("Não foi possível limpar o histórico no navegador.")
  }

  renderHistory([])
}

function loadNotes() {
  if (!notesInput) return

  try {
    notesInput.value = localStorage.getItem(NOTES_STORAGE_KEY) || ""
  } catch {
    console.warn("Não foi possível carregar as anotações salvas no navegador.")
  }
}

function saveNotes() {
  if (!notesInput) return

  try {
    localStorage.setItem(NOTES_STORAGE_KEY, notesInput.value)
  } catch {
    console.warn("Não foi possível salvar as anotações no navegador.")
  }
}

function clearNotes() {
  if (!notesInput) return

  notesInput.value = ""

  try {
    localStorage.removeItem(NOTES_STORAGE_KEY)
  } catch {
    console.warn("Não foi possível limpar as anotações no navegador.")
  }
}

function bindCalculatorEvents() {
  const calculatorButtons = document.querySelector(".calc-buttons")

  if (calculatorButtons) {
    calculatorButtons.addEventListener("click", (event) => {
      const button = event.target.closest("button")
      if (!button) return

      const buttonValue =
        button.dataset.action || button.textContent.trim()
      handleCalculatorAction(buttonValue)
    })
  }

  if (clearHistoryButton) {
    clearHistoryButton.addEventListener("click", clearHistory)
  }

  if (exportHistoryButton) {
    exportHistoryButton.addEventListener("click", exportHistory)
  }

  if (notesInput) {
    notesInput.addEventListener("input", saveNotes)
  }

  if (clearNotesButton) {
    clearNotesButton.addEventListener("click", clearNotes)
  }

  if (historyList) {
    historyList.addEventListener("click", (event) => {
      const button = event.target.closest(".history-restore")
      if (!button) return

      restoreHistoryResult(button.textContent)
    })
  }

  if (atualizarCotacaoButton) {
    atualizarCotacaoButton.addEventListener("click", atualizarCotacaoNaTela)
  }

  if (themeToggleButton) {
    themeToggleButton.addEventListener("click", toggleTheme)
  }

  document.addEventListener("keydown", (event) => {
    if (
      event.target instanceof HTMLElement &&
      (event.target.isContentEditable || event.target.matches("input, textarea"))
    ) {
      return
    }

    const key = event.key

    if (/^[0-9]$/.test(key)) {
      event.preventDefault()
      applyNumber(key)
      return
    }

    if (key === "." || key === ",") {
      event.preventDefault()
      applyNumber(".")
      return
    }

    if (key === "%") {
      event.preventDefault()
      handlePercent()
      return
    }

    if (["+", "-", "*", "/"].includes(key)) {
      event.preventDefault()
      const mappedOperator =
        key === "/" ? "÷" : key === "*" ? "×" : key === "-" ? "−" : "+"
      handleOperator(mappedOperator)
      return
    }

    if (key === "Enter" || key === "=") {
      event.preventDefault()
      evaluateExpression()
      return
    }

    if (key === "Backspace") {
      event.preventDefault()
      applyBackspace()
      return
    }

    if (key === "Escape") {
      event.preventDefault()
      resetCalculator()
    }
  })
}

function applyTheme(theme) {
  const isUsaTheme = theme === "usa"
  document.body.dataset.theme = isUsaTheme ? "usa" : "brasil"

  if (themeToggleButton) {
    const nextTheme = isUsaTheme ? "Brasil" : "Estados Unidos"
    themeToggleButton.textContent = isUsaTheme ? "🇧🇷" : "🇺🇸"
    themeToggleButton.setAttribute("aria-label", `Ativar tema ${nextTheme}`)
    themeToggleButton.title = `Ativar tema ${nextTheme}`
  }
}

function toggleTheme() {
  const nextTheme = document.body.dataset.theme === "usa" ? "brasil" : "usa"
  applyTheme(nextTheme)

  try {
    localStorage.setItem(THEME_STORAGE_KEY, nextTheme)
  } catch {
    console.warn("Não foi possível salvar o tema no navegador.")
  }
}

function loadTheme() {
  let theme = "brasil"

  try {
    const storedTheme = localStorage.getItem(THEME_STORAGE_KEY)
    if (storedTheme === "brasil" || storedTheme === "usa") {
      theme = storedTheme
    }
  } catch {
    console.warn("Não foi possível carregar o tema salvo no navegador.")
  }

  applyTheme(theme)
}

function getCachedQuote() {
  try {
    const cached = JSON.parse(localStorage.getItem(QUOTE_CACHE_STORAGE_KEY))

    if (cached?.quote) {
      const quote = cached.quote
      const cachedAt = Number.isNaN(Date.parse(cached.cachedAt))
        ? null
        : new Date(cached.cachedAt)

      if (
        Number.isFinite(Number.parseFloat(quote.bid)) &&
        Number.parseFloat(quote.bid) > 0
      ) {
        return { quote, cachedAt }
      }
    }

    if (
      cached &&
      Number.isFinite(Number.parseFloat(cached.bid)) &&
      Number.parseFloat(cached.bid) > 0
    ) {
      return { quote: cached, cachedAt: null }
    }
  } catch {
    return null
  }

  return null
}

function saveCachedQuote(quote) {
  try {
    localStorage.setItem(
      QUOTE_CACHE_STORAGE_KEY,
      JSON.stringify({
        quote,
        cachedAt: new Date().toISOString(),
      }),
    )
  } catch {
    console.warn("Não foi possível salvar a cotação no navegador.")
  }
}

async function buscarDadosCotacao({ atualizar = false } = {}) {
  if (!atualizar && dadosCotacaoAtual) {
    return dadosCotacaoAtual
  }

  if (requisicaoCotacao) {
    return requisicaoCotacao
  }

  const solicitacao = (async () => {
    let dados
    cotacaoEstaEmCache = false
    const controller =
      typeof AbortController !== "undefined" ? new AbortController() : null
    let timeoutId = null

    try {
      const timeoutPromise = new Promise((_, reject) => {
        timeoutId = setTimeout(() => {
          controller?.abort()
          reject(new Error("Tempo limite ao consultar a cotação."))
        }, QUOTE_REQUEST_TIMEOUT_MS)
      })

      const requestPromise = (async () => {
        const resposta = await fetch(
          API_URL,
          controller
            ? { cache: "no-store", signal: controller.signal }
            : { cache: "no-store" },
        )

        if (!resposta.ok) {
          throw new Error("Falha ao consultar a cotação.")
        }

        return resposta.json()
      })()

      dados = await Promise.race([requestPromise, timeoutPromise])
    } catch (erro) {
      const cachedQuote = getCachedQuote()
      if (cachedQuote) {
        dados = { USDBRL: cachedQuote.quote }
        cotacaoAtualizadaEm = cachedQuote.cachedAt
        cotacaoEstaEmCache = true
      } else {
        throw erro
      }
    } finally {
      if (timeoutId !== null) {
        clearTimeout(timeoutId)
      }
    }

    const quote = dados?.USDBRL
    const cotacao = Number.parseFloat(quote?.bid)

    if (!Number.isFinite(cotacao) || cotacao <= 0) {
      throw new Error("Resposta da cotação incompleta.")
    }

    dadosCotacaoAtual = quote
    if (!cotacaoEstaEmCache) {
      cotacaoAtualizadaEm = new Date()
      saveCachedQuote(quote)
    }
    return quote
  })()

  requisicaoCotacao = solicitacao

  try {
    return await solicitacao
  } finally {
    if (requisicaoCotacao === solicitacao) {
      requisicaoCotacao = null
    }
  }
}

async function buscarCotacaoDolar() {
  if (!dadosCotacaoAtual) {
    await atualizarCotacaoNaTela()
  }

  const cotacao = Number.parseFloat(dadosCotacaoAtual?.bid)
  return Number.isFinite(cotacao) ? cotacao : null
}

async function atualizarCotacaoNaTela() {
  if (
    !cotacaoElement ||
    !valorCotacaoElement ||
    !variacaoCotacaoElement ||
    !atualizacaoCotacaoElement
  ) {
    return
  }

  if (atualizarCotacaoButton) {
    atualizarCotacaoButton.disabled = true
  }

  cotacaoElement.classList.add("is-loading")
  cotacaoElement.classList.remove("has-error")
  if (!dadosCotacaoAtual) {
    valorCotacaoElement.textContent = "--"
    variacaoCotacaoElement.textContent = "Buscando dados do mercado..."
    atualizacaoCotacaoElement.textContent = "Atualizando agora"
  } else {
    atualizacaoCotacaoElement.textContent = "Atualizando cotação..."
  }

  try {
    const dados = await buscarDadosCotacao({ atualizar: true })
    const cotacao = Number.parseFloat(dados.bid)
    const variacao = Number.parseFloat(dados.pctChange)

    if (!Number.isFinite(cotacao)) {
      throw new Error("Cotação inválida.")
    }

    const variacaoFormatada = Number.isNaN(variacao)
      ? "Variação indisponível"
      : `${variacao >= 0 ? "▲" : "▼"} ${Math.abs(variacao).toFixed(2).replace(".", ",")}% hoje`

    valorCotacaoElement.textContent = `R$ ${cotacao.toLocaleString("pt-BR", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`
    variacaoCotacaoElement.textContent = variacaoFormatada
    variacaoCotacaoElement.classList.toggle("is-positive", variacao >= 0)
    variacaoCotacaoElement.classList.toggle("is-negative", variacao < 0)
    atualizacaoCotacaoElement.textContent = `Atualizado às ${cotacaoAtualizadaEm.toLocaleTimeString(
      "pt-BR",
      { hour: "2-digit", minute: "2-digit" },
    )}`
    if (cotacaoEstaEmCache) {
      atualizacaoCotacaoElement.textContent = cotacaoAtualizadaEm
        ? `Cotação em cache • atualizada às ${cotacaoAtualizadaEm.toLocaleTimeString(
            "pt-BR",
            { hour: "2-digit", minute: "2-digit" },
          )}`
        : "Cotação em cache • atualização anterior indisponível"
    }
    cotacaoElement.classList.remove("is-loading", "has-error")
  } catch (erro) {
    console.error("❌ Erro ao atualizar cotação:", erro)
    if (dadosCotacaoAtual && cotacaoAtualizadaEm) {
      atualizacaoCotacaoElement.textContent =
        `Falha na atualização. Última cotação às ${cotacaoAtualizadaEm.toLocaleTimeString(
          "pt-BR",
          { hour: "2-digit", minute: "2-digit" },
        )}`
    } else {
      valorCotacaoElement.textContent = "Indisponível"
      variacaoCotacaoElement.textContent =
        "Não foi possível consultar o mercado agora."
      atualizacaoCotacaoElement.textContent = "Tente novamente em instantes"
    }
    cotacaoElement.classList.remove("is-loading")
    cotacaoElement.classList.add("has-error")
  } finally {
    if (atualizarCotacaoButton) {
      atualizarCotacaoButton.disabled = false
    }
  }
}

async function converterParaDolar() {
  if (!btnConverter || !resultadoConversaoElement || !screen) return

  const valorEmReais = Number(screen.textContent.trim())

  if (!Number.isFinite(valorEmReais)) {
    resultadoConversaoElement.textContent =
      "Digite um valor válido antes de converter."
    resultadoConversaoElement.classList.add("is-error")
    return
  }

  btnConverter.disabled = true
  resultadoConversaoElement.classList.remove("is-error")
  resultadoConversaoElement.textContent = "Consultando a cotação do dólar..."

  try {
    const cotacao = await buscarCotacaoDolar()

    if (!Number.isFinite(cotacao) || cotacao <= 0) {
      resultadoConversaoElement.textContent =
        "Não foi possível buscar a cotação do dólar. Tente novamente."
      resultadoConversaoElement.classList.add("is-error")
      return
    }

    const valorEmDolar = valorEmReais / cotacao
    const formatoBRL = new Intl.NumberFormat("pt-BR", {
      style: "currency",
      currency: "BRL",
    })
    const formatoUSD = new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
    })

    resultadoConversaoElement.textContent =
      `${formatoBRL.format(valorEmReais)} = ${formatoUSD.format(valorEmDolar)} ` +
      `(cotação: ${formatoBRL.format(cotacao)} por US$ 1)`
  } finally {
    btnConverter.disabled = false
  }
}

function init() {
  loadTheme()
  renderHistory(getHistory())
  loadNotes()
  loadMemory()
  updateScreen()
  bindCalculatorEvents()

  if (btnConverter) {
    btnConverter.addEventListener("click", converterParaDolar)
  }

  atualizarCotacaoNaTela()
  setInterval(atualizarCotacaoNaTela, 300000)
  registrarServiceWorker()
}

function registrarServiceWorker() {
  if (
    "serviceWorker" in navigator &&
    (location.protocol === "https:" || location.hostname === "localhost")
  ) {
    navigator.serviceWorker
      .register("./service-worker.js")
      .then((registration) => {
        if (registration.waiting) {
          waitingServiceWorker = registration.waiting
          showAppUpdate()
          return
        }

        registration.addEventListener("updatefound", () => {
          const newWorker = registration.installing
          if (!newWorker) return

          newWorker.addEventListener("statechange", () => {
            if (
              newWorker.state === "installed" &&
              navigator.serviceWorker.controller
            ) {
              waitingServiceWorker = newWorker
              showAppUpdate()
            }
          })
        })
      })
      .catch((erro) => {
        console.warn("Não foi possível ativar o modo offline.", erro)
      })

    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (reloadAfterUpdate) {
        location.reload()
      }
    })
  }
}

function showAppUpdate() {
  if (appUpdateElement) {
    appUpdateElement.hidden = false
  }
}

function applyAppUpdate() {
  if (!waitingServiceWorker) return

  reloadAfterUpdate = true
  appUpdateButton?.setAttribute("disabled", "true")
  waitingServiceWorker.postMessage({ type: "SKIP_WAITING" })
}

if (appUpdateButton) {
  appUpdateButton.addEventListener("click", applyAppUpdate)
}

init()
