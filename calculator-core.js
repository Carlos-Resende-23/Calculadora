(function (root, factory) {
  const calculatorCore = factory()

  if (typeof module === "object" && module.exports) {
    module.exports = calculatorCore
  }

  if (root) {
    root.CalculatorCore = calculatorCore
  }
})(typeof window !== "undefined" ? window : globalThis, function () {
  function decimalParts(value) {
    const text = String(value)
    const isNegative = text.startsWith("-")
    const unsigned = isNegative ? text.slice(1) : text
    const exponentMatch = unsigned.match(/^(\d+)(?:\.(\d*))?(?:e([+-]?\d+))?$/i)

    if (!exponentMatch) {
      throw new Error("Operação inválida")
    }

    const [, integerPart = "0", fractionalPart = "", exponentText = "0"] =
      exponentMatch
    const exponent = Number.parseInt(exponentText, 10)
    let digits = BigInt(`${integerPart}${fractionalPart}`)
    let scale = fractionalPart.length - exponent

    if (scale < 0) {
      digits *= 10n ** BigInt(-scale)
      scale = 0
    }

    return { digits: isNegative ? -digits : digits, scale }
  }

  function numberFromDecimal(digits, scale) {
    if (digits === 0n) {
      return 0
    }

    if (scale === 0) {
      return Number(digits.toString())
    }

    const negative = digits < 0n
    const absolute = negative ? -digits : digits
    const text = absolute.toString().padStart(scale + 1, "0")
    const integerPart = text.slice(0, -scale)
    const fractionalPart = text.slice(-scale)
    const result = Number(`${negative ? "-" : ""}${integerPart}.${fractionalPart}`)
    return Number.isFinite(result) ? result : NaN
  }

  function scaleDigits(value, scale) {
    const parts = decimalParts(value)
    const exponent = scale - parts.scale

    if (exponent >= 0) {
      return parts.digits * (10n ** BigInt(exponent))
    }

    return parts.digits / (10n ** BigInt(-exponent))
  }

  function formatResult(value) {
    if (!Number.isFinite(value)) {
      return "Erro"
    }

    const rounded = Number(value.toFixed(10))
    return String(Object.is(rounded, -0) ? 0 : rounded)
  }

  function calculate(leftValue, rightValue, operator) {
    if (!Number.isFinite(leftValue) || !Number.isFinite(rightValue)) {
      throw new Error("Operação inválida")
    }

    const left = decimalParts(leftValue)
    const right = decimalParts(rightValue)

    switch (operator) {
      case "+": {
        const scale = Math.max(left.scale, right.scale)
        return numberFromDecimal(
          scaleDigits(leftValue, scale) + scaleDigits(rightValue, scale),
          scale,
        )
      }
      case "−": {
        const scale = Math.max(left.scale, right.scale)
        return numberFromDecimal(
          scaleDigits(leftValue, scale) - scaleDigits(rightValue, scale),
          scale,
        )
      }
      case "×": {
        return numberFromDecimal(left.digits * right.digits, left.scale + right.scale)
      }
      case "÷": {
        if (rightValue === 0) {
          throw new Error("Divisão por zero")
        }

        const scale = 12
        const numerator = left.digits * (10n ** BigInt(scale + right.scale))
        const denominator = right.digits * (10n ** BigInt(left.scale))
        const quotient = numerator / denominator
        return numberFromDecimal(quotient, scale)
      }
      default:
        throw new Error("Operador inválido")
    }
  }

  return { calculate, formatResult }
})
