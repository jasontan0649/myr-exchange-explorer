
export const BNM_DATASETS = [
  {
    time: "0900",
    label: "09:00",
    description: "Start-of-day reference",
    url: "https://data.bnm.gov.my/dataset/exchangerates_daily_0900.parquet",
  },
  {
    time: "1130",
    label: "11:30",
    description: "Commercial bank counter rates",
    url: "https://data.bnm.gov.my/dataset/exchangerates_daily_1130.parquet",
  },
  {
    time: "1200",
    label: "12:00",
    description: "Mid-day reference",
    url: "https://data.bnm.gov.my/dataset/exchangerates_daily_1200.parquet",
  },
  {
    time: "1700",
    label: "17:00",
    description: "End-of-day reference",
    url: "https://data.bnm.gov.my/dataset/exchangerates_daily_1700.parquet",
  },
];

function quoteIdentifier(value) {
  return `"${String(value).replaceAll('"', '""')}"`;
}

async function registerDatasetFiles(db, files) {
  for (const { time, bytes } of files) {
    const fileName = `bnm_${time}_${Date.now()}.parquet`;

    await db.registerFileBuffer(fileName, bytes);

    const dataset = BNM_DATASETS.find((item) => item.time === time);

    dataset.fileName = fileName;
  }

  const selectStatements = BNM_DATASETS.map(
    (dataset) => `
      SELECT
        '${dataset.time}' AS observation_time,
        *
      FROM read_parquet('${dataset.fileName}')
    `
  );

  const connection = await db.connect();

  try {
    // Merge all four Parquet files by column name.
    // Missing columns become NULL automatically.
    await connection.query(`
      CREATE OR REPLACE TABLE rates_all AS
      ${selectStatements.join("\nUNION ALL BY NAME\n")}
    `);

    return await inspectCombinedDataset(connection);
  } finally {
    await connection.close();
  }
}

async function inspectCombinedDataset(connection) {
  const schemaResult = await connection.query(`
    DESCRIBE rates_all
  `);

  const schema = schemaResult.toArray().map((row) => ({
    name: String(row.column_name),
    type: String(row.column_type),
  }));

  const currencyColumns = schema
    .filter((column) => {
      const name = column.name.toLowerCase();

      if ([
        "date",
        "rate_type",
        "observation_time",
      ].includes(name)) {
        return false;
      }

      return /INT|FLOAT|DOUBLE|REAL|DECIMAL|NUMERIC/i.test(
        column.type
      );
    })
    .map((column) => column.name)
    .sort();

  if (!currencyColumns.length) {
    throw new Error("No currency columns were detected.");
  }

  const currencyCountExpressions = currencyColumns
    .map(
      (currency) =>
        `COUNT(${quoteIdentifier(currency)}) AS ${quoteIdentifier(currency)}`
    )
    .join(", ");

  const [summaryResult, currencyResult, rateTypeResult] =
    await Promise.all([
      connection.query(`
        SELECT
          observation_time,
          COUNT(*) AS row_count,
          CAST(MIN(CAST(date AS DATE)) AS VARCHAR) AS earliest_date,
          CAST(MAX(CAST(date AS DATE)) AS VARCHAR) AS latest_date
        FROM rates_all
        GROUP BY observation_time
      `),

      connection.query(`
        SELECT
          observation_time,
          ${currencyCountExpressions}
        FROM rates_all
        GROUP BY observation_time
      `),

      connection.query(`
        SELECT DISTINCT
          observation_time,
          LOWER(CAST(rate_type AS VARCHAR)) AS rate_type
        FROM rates_all
        ORDER BY observation_time, rate_type
      `),
    ]);

  const summaries = summaryResult.toArray();
  const currencyCounts = currencyResult.toArray();
  const rateTypeRows = rateTypeResult.toArray();

  const timeMetadata = BNM_DATASETS.map((dataset) => {
    const summary = summaries.find(
      (row) => row.observation_time === dataset.time
    );

    const currencyCount = currencyCounts.find(
      (row) => row.observation_time === dataset.time
    );

    if (!summary || !currencyCount) {
      throw new Error(
        `No records found for the ${dataset.label} dataset.`
      );
    }

    const currencies = currencyColumns.filter(
      (currency) => Number(currencyCount[currency]) > 0
    );

    const rateTypes = [
      ...new Set(
        rateTypeRows
          .filter((row) => row.observation_time === dataset.time)
          .map((row) => String(row.rate_type))
      ),
    ].sort((a, b) => {
      const order = ["buying", "middle", "selling"];
      return order.indexOf(a) - order.indexOf(b);
    });

    return {
      time: dataset.time,
      label: dataset.label,
      description: dataset.description,
      rowCount: Number(summary.row_count),
      earliestDate: String(summary.earliest_date).slice(0, 10),
      latestDate: String(summary.latest_date).slice(0, 10),
      currencies,
      currencyCount: currencies.length,
      rateTypes,
    };
  });

  return {
    rowCount: timeMetadata.reduce(
      (sum, item) => sum + item.rowCount,
      0
    ),
    currencyCount: currencyColumns.length,
    currencies: currencyColumns,
    earliestDate: timeMetadata
      .map((item) => item.earliestDate)
      .sort()[0],
    latestDate: timeMetadata
      .map((item) => item.latestDate)
      .sort()
      .at(-1),
    datasets: timeMetadata,
    schema,
  };
}

// Download all four official BNM datasets.
export async function loadAllBnmDatasetsFromUrl(db) {
  const downloads = await Promise.all(
    BNM_DATASETS.map(async (dataset) => {
      try {
        const response = await fetch(dataset.url, {
          cache: "no-cache",
        });

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }

        const bytes = new Uint8Array(
          await response.arrayBuffer()
        );

        return {
          time: dataset.time,
          bytes,
        };
      } catch (error) {
        throw new Error(
          `Failed to download ${dataset.label} dataset: ${error.message}. ` +
          "Check the connection or use the four-file upload option."
        );
      }
    })
  );

  return await registerDatasetFiles(db, downloads);
}

// Upload all four Parquet files together.
export async function loadAllBnmDatasetsFromFiles(db, files) {
  if (files.length !== 4) {
    throw new Error(
      "Please select exactly four Parquet files: 0900, 1130, 1200 and 1700."
    );
  }

  const matchedFiles = BNM_DATASETS.map((dataset) => {
    const matches = files.filter((file) =>
      file.name.includes(dataset.time)
    );

    if (matches.length !== 1) {
      throw new Error(
        `Could not identify exactly one ${dataset.time} file. ` +
        `Please check the filename.`
      );
    }

    if (!matches[0].name.toLowerCase().endsWith(".parquet")) {
      throw new Error(`${dataset.time} file must be Parquet format.`);
    }

    return {
      time: dataset.time,
      file: matches[0],
    };
  });

  const downloads = await Promise.all(
    matchedFiles.map(async ({ time, file }) => ({
      time,
      bytes: new Uint8Array(await file.arrayBuffer()),
    }))
  );

  return await registerDatasetFiles(db, downloads);
}

// Exact historical lookup for a selected observation time.
export async function getExactRate(
  db,
  {
    date,
    observationTime,
    rateType,
    currency,
    currencies,
  }
) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error("Invalid date.");
  }

  const dataset = BNM_DATASETS.find(
    (item) => item.time === observationTime
  );

  if (!dataset) {
    throw new Error("Invalid observation time.");
  }

  const normalizedType = String(rateType).toLowerCase();

  if (!["buying", "middle", "selling"].includes(normalizedType)) {
    throw new Error("Invalid rate type.");
  }

  const actualCurrency = currencies.find(
    (item) => item.toLowerCase() === currency.toLowerCase()
  );

  if (!actualCurrency) {
    throw new Error(
      `Currency ${currency} is not available at ${dataset.label}.`
    );
  }

  const connection = await db.connect();

  try {
    const result = await connection.query(`
      SELECT
        CAST(date AS VARCHAR) AS observation_date,
        LOWER(CAST(rate_type AS VARCHAR)) AS rate_type,
        CAST(${quoteIdentifier(actualCurrency)} AS VARCHAR) AS rate_text
      FROM rates_all
      WHERE CAST(date AS DATE) = DATE '${date}'
        AND observation_time = '${observationTime}'
        AND LOWER(CAST(rate_type AS VARCHAR)) = '${normalizedType}'
      LIMIT 1
    `);

    const row = result.toArray()[0];

    if (!row) {
      return {
        found: false,
        rateText: null,
      };
    }

    return {
      found: true,
      rateText:
        row.rate_text === null ? null : String(row.rate_text),
      date: String(row.observation_date).slice(0, 10),
      observationTime,
      rateType: String(row.rate_type),
      currency: actualCurrency,
    };
  } finally {
    await connection.close();
  }
}
