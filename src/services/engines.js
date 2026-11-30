
import * as duckdb from "@duckdb/duckdb-wasm";

import perspective from "@perspective-dev/client";
import perspectiveViewer from "@perspective-dev/viewer";

import "@perspective-dev/viewer-datagrid";
import "@perspective-dev/viewer-charts";

// Perspective WebAssembly assets
import SERVER_WASM from "@perspective-dev/server/dist/wasm/perspective-server.wasm?url";
import CLIENT_WASM from "@perspective-dev/viewer/dist/wasm/perspective-viewer.wasm?url";

// DuckDB WebAssembly assets
import DUCKDB_MVP from "@duckdb/duckdb-wasm/dist/duckdb-mvp.wasm?url";
import DUCKDB_MVP_WORKER from "@duckdb/duckdb-wasm/dist/duckdb-browser-mvp.worker.js?url";

import DUCKDB_EH from "@duckdb/duckdb-wasm/dist/duckdb-eh.wasm?url";
import DUCKDB_EH_WORKER from "@duckdb/duckdb-wasm/dist/duckdb-browser-eh.worker.js?url";

let initializationPromise = null;

async function initializeDuckDB() {
  const bundles = {
    mvp: {
      mainModule: DUCKDB_MVP,
      mainWorker: DUCKDB_MVP_WORKER,
    },
    eh: {
      mainModule: DUCKDB_EH,
      mainWorker: DUCKDB_EH_WORKER,
    },
  };

  const bundle = await duckdb.selectBundle(bundles);

  const worker = new Worker(bundle.mainWorker);

  const db = new duckdb.AsyncDuckDB(
    new duckdb.ConsoleLogger(),
    worker
  );

  await db.instantiate(
    bundle.mainModule,
    bundle.pthreadWorker
  );

  return db;
}

async function initializePerspective() {
  await perspectiveViewer.init({
    server: fetch(SERVER_WASM),
    viewer: fetch(CLIENT_WASM),
  });

  return await perspective.worker();
}

export function initializeEngines() {
  if (!initializationPromise) {
    initializationPromise = Promise.all([
      initializeDuckDB(),
      initializePerspective(),
    ])
      .then(async ([db, perspectiveWorker]) => {
        // Verify DuckDB is operational
        const connection = await db.connect();

        try {
          const result = await connection.query(
            "SELECT 42 AS answer"
          );

          const answer = result.toArray()[0]?.answer;

          if (Number(answer) !== 42) {
            throw new Error("DuckDB verification failed.");
          }
        } finally {
          await connection.close();
        }

        return {
          db,
          perspectiveWorker,
        };
      })
      .catch((error) => {
        initializationPromise = null;
        throw error;
      });
  }

  return initializationPromise;
}
