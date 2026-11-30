# MYR Exchange Rate Explorer

A browser-based analytical dashboard for exploring historical Malaysian Ringgit (MYR) exchange rates published by **Bank Negara Malaysia (BNM)**.

Built with React, DuckDB-WASM and Apache ECharts, the application enables users to retrieve exact historical exchange rates, compare currency movements across different observation times, and perform statistical analysis directly in their browser.

The application requires no backend server or database infrastructure. All data processing and analytical queries are performed locally using WebAssembly.

## Overview

MYR Exchange Rate Explorer provides a unified interface for exploring BNM's historical exchange-rate datasets across four daily observation times: 09:00, 11:30, 12:00 and 17:00.

Rather than treating each dataset independently, the application combines the four sources into a unified analytical table while preserving their respective observation times.

This allows users to examine historical exchange rates, compare intraday movements, and evaluate statistical characteristics across different observation times.

## Features

### 1. Multiple BNM Data Sources

Retrieve and combine all four official BNM Parquet datasets:

| Observation Time | Dataset | Available Rate Types |
|---|---|---|
| 09:00 | Daily Exchange Rates | Buying, Middle, Selling |
| 11:30 | Commercial Bank Counter Rates | Buying, Selling |
| 12:00 | Daily Exchange Rates | Buying, Middle, Selling |
| 17:00 | Daily Exchange Rates | Buying, Middle, Selling |

The application automatically detects available currencies, date coverage, record counts and rate types for each dataset.

Users can load data directly from BNM or upload all four Parquet files locally.

### 2. Exact Exchange Rate Lookup

Retrieve an individual historical exchange rate by selecting:

- Observation date
- Observation time
- Rate type (Buying, Middle or Selling)
- Currency

The application displays the corresponding numeric value from the original dataset and supports copying the result.

Missing observations and unavailable currency values are handled explicitly without substituting another date or treating missing values as zero.

### 3. Historical Exchange Rate Analysis

Explore historical currency movements through interactive time-series charts.

Available controls include:

- Custom date-range selection
- Currency selection
- Buying, Middle and Selling rate selection
- Observation-time selection
- Interactive chart tooltips
- Time-series zooming and navigation

### 4. Multi-Currency Comparison

Compare multiple currencies across different observation times.

The application supports:

- Multi-currency selection
- Comparison across selected observation times
- Actual exchange-rate comparisons
- Indexed comparisons using a base value of 100

Indexed comparison normalizes each currency and observation-time series independently based on its first available observation within the selected date range.

### 5. Statistical Analysis

Calculate statistical summaries independently for each selected observation time.

Available statistical measures include:

| Metric | Description |
|---|---|
| Observation Count | Number of available records |
| Average | Arithmetic mean of exchange rates |
| Minimum | Lowest observed exchange rate |
| Maximum | Highest observed exchange rate |
| Standard Deviation | Dispersion of exchange-rate levels |
| Annualized Volatility | Annualized standard deviation of daily percentage changes |

Annualized volatility is calculated using:

\[
\sigma_{\text{annualized}} = \sigma_{\text{daily returns}} \times \sqrt{252}
\]

The calculations use the sample standard deviation of daily percentage changes. Missing observations are excluded from the calculations.

### 6. Filtered Exchange-Rate Data

View the underlying records based on the selected analytical filters.

The data table includes:

- Observation date
- Observation time
- Exchange rate

Additional functionality includes:

- Configurable pagination (10, 20, 30, 50, 100, 150 or 200 records per page)
- Sorting by date and observation time
- CSV export of all matching filtered records

CSV exports include all matching records rather than only the currently displayed page.

## Technology Stack

| Technology | Purpose |
|---|---|
| React | Frontend application framework |
| Vite | Development server and build tooling |
| Tailwind CSS | User interface styling |
| DuckDB-WASM | Browser-based analytical SQL engine |
| Apache ECharts | Interactive data visualization |
| ECharts for React | React chart integration |
| Perspective | Interactive data exploration infrastructure |
| Lucide React | Interface icons |
| WebAssembly | Local analytical execution |

### Architecture

The application follows a client-side architecture.

```text
                    BNM Parquet Datasets
                  ┌───────────────────────┐
                  │        09:00          │
                  │        11:30          │
                  │        12:00          │
                  │        17:00          │
                  └───────────┬───────────┘
                              │
                              ▼
                  Browser Data Ingestion
                  ┌───────────────────────┐
                  │  Direct Download      │
                  │  Local File Upload    │
                  └───────────┬───────────┘
                              │
                              ▼
                       DuckDB-WASM
                  ┌───────────────────────┐
                  │  Unified Data Table  │
                  │  rates_all            │
                  │                       │
                  │  SQL Queries          │
                  │  Data Aggregation     │
                  │  Statistical Analysis │
                  └───────────┬───────────┘
                              │
                              ▼
                     React Application
                  ┌───────────────────────┐
                  │  Exact Rate Lookup    │
                  │  Historical Analysis  │
                  │  Currency Comparison  │
                  │  Statistics           │
                  │  Filtered Data Table  │
                  └───────────────────────┘
```

All data processing is performed within the browser. No application backend, server-side database or dedicated API server is required.

## Data Sources

The exchange-rate datasets are provided by Bank Negara Malaysia.

| Dataset | Direct Download |
|---|---|
| 09:00 | [Download Parquet](https://data.bnm.gov.my/dataset/exchangerates_daily_0900.parquet) |
| 11:30 | [Download Parquet](https://data.bnm.gov.my/dataset/exchangerates_daily_1130.parquet) |
| 12:00 | [Download Parquet](https://data.bnm.gov.my/dataset/exchangerates_daily_1200.parquet) |
| 17:00 | [Download Parquet](https://data.bnm.gov.my/dataset/exchangerates_daily_1700.parquet) |

Official source: [Bank Negara Malaysia Open Data](https://data.bnm.gov.my/)

The datasets are updated by their original publisher. Historical coverage and available currencies may differ between observation times.

## Getting Started

### Prerequisites

Install the following software:

- [Node.js](https://nodejs.org/) (compatible with the installed Vite version)
- npm (included with Node.js)
- [Git](https://git-scm.com/)
- A modern web browser

### Installation

Clone the repository:

```bash
git clone https://github.com/jasontan0649/myr-exchange-explorer.git
```

Navigate to the project directory:

```bash
cd myr-exchange-explorer
```

Install the dependencies:

```bash
npm install
```

Start the development server:

```bash
npm run dev
```

Open the application in your browser using the local URL provided by Vite, usually:

```text
http://localhost:5173/
```

### Production Build

Generate an optimized production build:

```bash
npm run build
```

Preview the production build locally:

```bash
npm run preview
```

## Loading Exchange Rate Data

There are two supported data-loading methods.

**Method 1: Direct Download**

1. Open the application.
2. Click **Download all four datasets**.
3. Wait for the Parquet files to be downloaded and processed.
4. The application combines the datasets into a unified analytical table.

**Method 2: Local File Upload**

1. Download all four Parquet files from the official BNM website.
2. Open the application.
3. Select **Upload four Parquet files**.
4. Select the four datasets together.
5. The application identifies each dataset using its observation-time identifier and combines them.

Direct downloading requires the BNM hosting server to permit cross-origin browser requests (CORS). Local file upload provides an alternative when direct access is unavailable.

## Statistical Considerations

Several considerations are important when analyzing the datasets:

1. Observation times must remain distinguishable because they represent different publishing or observation periods.
2. Not all observation times publish the same rate types. In particular, the 11:30 dataset does not provide a middle rate.
3. Available currencies may differ between datasets.
4. Missing observations must not be interpreted as zero.
5. Statistical calculations are performed independently for each selected observation time to avoid mixing different observation periods.
6. Indexed comparisons use the first available observation in the selected date range as the baseline.

These considerations help ensure that comparisons and statistical summaries are interpreted consistently.

## Project Structure

```text
myr-exchange-explorer/
│
├── public/
│
├── src/
│   ├── components/
│   │   └── AnalyticsSection.jsx
│   │
│   ├── services/
│   │   ├── engines.js
│   │   ├── ratesData.js
│   │   └── analytics.js
│   │
│   ├── App.jsx
│   ├── index.css
│   └── main.jsx
│
├── .gitignore
├── index.html
├── package.json
├── package-lock.json
├── vite.config.js
└── README.md
```

## Privacy and Data Processing

The application is designed to operate entirely on the client side.

- Exchange-rate files are downloaded directly from BNM or selected from the user's local device.
- Parquet processing and SQL queries are executed locally through DuckDB-WASM.
- Statistical calculations are performed in the browser.
- No application backend or remote database is required.
- The application does not require users to create an account.

When using direct download, the browser communicates with BNM to retrieve the public datasets.

## Development Status

The application is under active development.

Current implementation includes:

- Four-source BNM Parquet integration
- Browser-based analytical processing
- Exact historical exchange-rate lookup
- Multi-time historical visualization
- Multi-currency comparison
- Statistical summaries and volatility analysis
- Filtered data table with configurable pagination
- CSV export

Further development may include additional interactive data exploration capabilities, pivot tables, enhanced statistical analysis and deployment improvements.

## License

A license has not yet been specified.

The application uses publicly available exchange-rate datasets published by Bank Negara Malaysia. Refer to BNM's official data terms for the applicable data-use conditions.

---

**Project Repository:** [jasontan0649/myr-exchange-explorer](https://github.com/jasontan0649/myr-exchange-explorer)

**Data Provider:** [Bank Negara Malaysia](https://data.bnm.gov.my/)