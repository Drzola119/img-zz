/**
 * PM2 ecosystem for Contabo 8GB / 4 vCPU. Start everything:
 *   pm2 start ecosystem.config.cjs
 *
 * Apps:
 *  - iape-api: 2 forks of the HTTP API (leaves 2 cores for libvips threads).
 *  - iape-worker: 1 worker process (BullMQ). Increase if Redis is set up.
 */
module.exports = {
  apps: [
    {
      name: "iape-api",
      script: "dist/server.js",
      exec_mode: "cluster",
      instances: 2,
      max_memory_restart: "1500M",
      env: {
        NODE_ENV: "production",
        UV_THREADPOOL_SIZE: "4",
        SHARP_CONCURRENCY: "1",
      },
      kill_timeout: 10000,
      wait_ready: false,
      listen_timeout: 10000,
    },
    {
      name: "iape-worker",
      script: "dist/worker.js",
      exec_mode: "fork",
      instances: 1,
      max_memory_restart: "1200M",
      env: {
        NODE_ENV: "production",
        UV_THREADPOOL_SIZE: "4",
        SHARP_CONCURRENCY: "1",
        WORKER_CONCURRENCY: "2",
      },
      kill_timeout: 30000,
    },
  ],
};
