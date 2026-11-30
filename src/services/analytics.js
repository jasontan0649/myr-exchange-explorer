
const TABLE_NAME = "rates_all";

const VALID_TIMES = ["0900", "1130", "1200", "1700"];

function quoteIdentifier(identifier) {
  return `"${String(identifier).replaceAll('"', '""')}"`;
}

function validateRange(dateFrom, dateTo) {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(dateFrom) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(dateTo)
  ) {
    throw new Error("Invalid date range.");
  }

  if (dateFrom > dateTo) {
    throw new Error("Start date must not be after end date.");
  }
}

function validateRateType(rateType) {
  const value = String(rateType).toLowerCase();

  if (!["buying", "middle", "selling"].includes(value)) {
    throw new Error("Invalid rate type.");
  }

  return value;
}

function validateTimes(times) {
  const selected = [...new Set(times)];

  if (
    selected.length === 0 ||
    selected.some((time) => !VALID_TIMES.includes(time))
  ) {
    throw new Error("Select at least one valid observation time.");
  }

  return selected;
}

function validateCurrency(currency, availableCurrencies) {
  const match = availableCurrencies.find(
    (item) => item.toLowerCase() === currency.toLowerCase()
  );

  if (!match) {
    throw new Error(`Unsupported currency: ${currency}`);
  }

  return match;
}

function timeSQL(times) {
  return times.map((time) => `'${time}'`).join(", ");
}

async function executeQuery(db, sql) {
  const connection = await db.connect();

  try {
    const result = await connection.query(sql);

    return result.toArray().map((row) =>
      typeof row.toJSON === "function"
        ? row.toJSON()
        : { ...row }
    );
  } finally {
    await connection.close();
  }
}

// Historical rates, with a separate series for every observation time.
export async function getHistoricalSeries(
  db,
  {
    dateFrom,
    dateTo,
    rateType,
    currency,
    currencies,
    observationTimes,
  }
) {
  validateRange(dateFrom, dateTo);

  const selectedCurrency = validateCurrency(currency, currencies);
  const selectedType = validateRateType(rateType);
  const times = validateTimes(observationTimes);

  const result = await executeQuery(
    db,
    `
      SELECT
        observation_time,
        CAST(date AS DATE)::VARCHAR AS observation_date,
        CAST(${quoteIdentifier(selectedCurrency)} AS VARCHAR) AS rate_text,
        TRY_CAST(${quoteIdentifier(selectedCurrency)} AS DOUBLE) AS rate
        FROM ${TABLE_NAME}
      WHERE CAST(date AS DATE)
        BETWEEN DATE '${dateFrom}' AND DATE '${dateTo}'
        AND LOWER(CAST(rate_type AS VARCHAR)) = '${selectedType}'
        AND observation_time IN (${timeSQL(times)})
      ORDER BY observation_time, CAST(date AS DATE)
    `
  );

    return result.map((row) => ({
    observationTime: String(row.observation_time),
    date: String(row.observation_date).slice(0, 10),
    rate: row.rate === null ? null : Number(row.rate),
    rateText: row.rate_text === null
        ? null
        : String(row.rate_text),
    }));
}

// Multi-currency and multi-time comparison.
export async function getCurrencyComparison(
  db,
  {
    dateFrom,
    dateTo,
    rateType,
    currencies,
    availableCurrencies,
    observationTimes,
  }
) {
  validateRange(dateFrom, dateTo);

  const selectedType = validateRateType(rateType);
  const times = validateTimes(observationTimes);

  const selectedCurrencies = [
    ...new Set(
      currencies.map((currency) =>
        validateCurrency(currency, availableCurrencies)
      )
    ),
  ];

  if (selectedCurrencies.length === 0) {
    return [];
  }

  const currencySelection = selectedCurrencies
    .map(
      (currency) =>
        `TRY_CAST(${quoteIdentifier(currency)} AS DOUBLE) AS ${quoteIdentifier(currency)}`
    )
    .join(", ");

  const result = await executeQuery(
    db,
    `
      SELECT
        observation_time,
        CAST(date AS DATE)::VARCHAR AS observation_date,
        ${currencySelection}
      FROM ${TABLE_NAME}
      WHERE CAST(date AS DATE)
        BETWEEN DATE '${dateFrom}' AND DATE '${dateTo}'
        AND LOWER(CAST(rate_type AS VARCHAR)) = '${selectedType}'
        AND observation_time IN (${timeSQL(times)})
      ORDER BY observation_time, CAST(date AS DATE)
    `
  );

  return result.map((row) => {
    const record = {
      observationTime: String(row.observation_time),
      date: String(row.observation_date).slice(0, 10),
    };

    for (const currency of selectedCurrencies) {
      record[currency] =
        row[currency] === null
          ? null
          : Number(row[currency]);
    }

    return record;
  });
}

// Separate statistical results for each observation time.
export async function getCurrencyStatistics(
  db,
  {
    dateFrom,
    dateTo,
    rateType,
    currency,
    currencies,
    observationTimes,
  }
) {
  validateRange(dateFrom, dateTo);

  const selectedCurrency = validateCurrency(currency, currencies);
  const selectedType = validateRateType(rateType);
  const times = validateTimes(observationTimes);

  const result = await executeQuery(
    db,
    `
      WITH observations AS (
        SELECT
          observation_time,
          CAST(date AS DATE) AS observation_date,
          TRY_CAST(${quoteIdentifier(selectedCurrency)} AS DOUBLE) AS rate
        FROM ${TABLE_NAME}
        WHERE CAST(date AS DATE)
          BETWEEN DATE '${dateFrom}' AND DATE '${dateTo}'
          AND LOWER(CAST(rate_type AS VARCHAR)) = '${selectedType}'
          AND observation_time IN (${timeSQL(times)})
          AND TRY_CAST(${quoteIdentifier(selectedCurrency)} AS DOUBLE) IS NOT NULL
      ),

      daily_returns AS (
        SELECT
          observation_time,
          rate,

          100.0 * (
            rate / NULLIF(
              LAG(rate) OVER (
                PARTITION BY observation_time
                ORDER BY observation_date
              ),
              0
            ) - 1.0
          ) AS daily_change_pct

        FROM observations
      )

      SELECT
        observation_time,
        COUNT(rate) AS observations,
        AVG(rate) AS average_rate,
        MIN(rate) AS minimum_rate,
        MAX(rate) AS maximum_rate,
        STDDEV_SAMP(rate) AS standard_deviation,
        STDDEV_SAMP(daily_change_pct) * SQRT(252)
          AS annualized_volatility_pct

      FROM daily_returns
      GROUP BY observation_time
      ORDER BY observation_time
    `
  );

  return result.map((row) => {
    const numberOrNull = (value) =>
      value === null || value === undefined
        ? null
        : Number(value);

    return {
      observationTime: String(row.observation_time),
      observations: Number(row.observations),
      average: numberOrNull(row.average_rate),
      minimum: numberOrNull(row.minimum_rate),
      maximum: numberOrNull(row.maximum_rate),
      standardDeviation: numberOrNull(row.standard_deviation),
      annualizedVolatility: numberOrNull(
        row.annualized_volatility_pct
      ),
    };
  });
}
