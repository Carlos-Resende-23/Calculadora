const { test, expect } = require("@playwright/test")

async function mockQuote(page) {
  await page.route("https://economia.awesomeapi.com.br/**", async (route) => {
    const pair = new URL(route.request().url()).pathname.split("/").pop()
    const currencyPair = pair.replace("-", "")
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        [currencyPair]: {
          bid: "5.00",
          pctChange: "1.25",
        },
      }),
    })
  })
}

async function clickButton(page, value) {
  const button = page.locator(".calc-button").filter({ hasText: value })
  await button.click()
}

test("calcula, salva no histórico e restaura o resultado", async ({ page }) => {
  await mockQuote(page)
  await page.goto("/")

  await clickButton(page, "9")
  await page.locator('.calc-button[aria-label="Somar"]').click()
  await clickButton(page, "2")
  await page.locator('.calc-button[aria-label="Calcular resultado"]').click()

  await expect(page.locator(".screen")).toHaveText("11")
  await expect(page.locator("#history")).toContainText("9 + 2 = 11")

  await page.locator("#clear-history").click()
  await expect(page.locator("#history")).toContainText("Nenhum cálculo ainda.")
})

test("converte o visor e alterna o tema", async ({ page }) => {
  await mockQuote(page)
  await page.goto("/")

  await clickButton(page, "7")
  await page.locator("#btn-converter").click()
  await expect(page.locator("#resultado-conversao")).toContainText("$1.40")

  await page.locator("#alternar-tema").click()
  await expect(page.locator("body")).toHaveAttribute("data-theme", "usa")
})

test("altera a moeda de conversão e persiste a escolha", async ({ page }) => {
  await mockQuote(page)
  await page.goto("/")

  await page.locator("#currency-select").selectOption("GBP")
  await expect(page.locator("#cotacao-paridade")).toHaveText("BRL por 1 GBP")
  await expect(page.locator("#btn-converter")).toHaveText("GBP")

  await clickButton(page, "7")
  await page.locator("#btn-converter").click()
  await expect(page.locator("#resultado-conversao")).toContainText("£")
  await expect(page.locator("#currency-select")).toHaveValue("GBP")
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem("calculator-currency")))
    .toBe("GBP")
})

test("usa o layout mobile com uma coluna", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await mockQuote(page)
  await page.goto("/")

  const marketColumns = await page.locator(".market-layout").evaluate((element) =>
    getComputedStyle(element).gridTemplateColumns,
  )
  const calculatorColumns = await page
    .locator(".calculator-layout")
    .evaluate((element) => getComputedStyle(element).gridTemplateColumns)

  expect(marketColumns.split(" ").length).toBe(1)
  expect(calculatorColumns.split(" ").length).toBe(1)
  await expect(page.locator(".screen")).toBeVisible()
})

test("carrega os arquivos essenciais da PWA", async ({ page }) => {
  await mockQuote(page)
  await page.goto("/")

  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
    "href",
    "manifest.json",
  )

  for (const asset of [
    "/manifest.json",
    "/service-worker.js",
    "/calculator-core.js",
    "/script.js",
    "/style.css",
  ]) {
    const response = await page.request.get(asset)
    expect(response.ok()).toBe(true)
  }
})
